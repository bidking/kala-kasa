<?php

namespace App\Services;

use App\Events\OrderSentToKitchen;
use App\Events\PaymentConfirmed;
use App\Models\Order;
use App\Models\OrderStatusHistory;
use App\Models\Payment;
use App\Models\PaymentAttempt;
use App\Models\PaymentWebhook;
use App\Models\RestaurantTable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;

class PaymentService
{
    public function __construct(
        private readonly MidtransService $midtrans,
        private readonly QueueService $queueService,
        private readonly InventoryService $inventoryService,
    ) {}

    /**
     * Initiates or retries a Midtrans Snap payment attempt for an awaiting_payment order.
     */
    public function initiateSnapPayment(Order $order, ?string $preferredMethod = null): array
    {
        $payment = Payment::query()->where('order_id', $order->id)->firstOrFail();

        if ($payment->status === 'paid' || $order->payment_status === 'paid') {
            return ['already_paid' => true, 'order' => $order->fresh(['items', 'payment.attempts', 'table']), 'snap' => null];
        }

        // Check previous Midtrans attempt before generating a new token
        if ($payment->midtrans_order_id && config('midtrans.server_key')) {
            try {
                $remote = $this->midtrans->fetchStatus($payment->midtrans_order_id);
                $remoteStatus = $this->midtrans->mapStatus(
                    (string) ($remote->transaction_status ?? ''),
                    $remote->fraud_status ?? null
                );
                if ($remoteStatus === 'paid') {
                    $confirmedOrder = $this->confirmPaid($payment, $remote->transaction_id ?? null, $remote->payment_type ?? null, $remote->fraud_status ?? null);
                    return ['already_paid' => true, 'order' => $confirmedOrder, 'snap' => null];
                }
            } catch (\Throwable $e) {
                Log::info('Prior Midtrans status check skipped during retry', ['order' => $order->order_number]);
            }
        }

        $attemptNumber = $payment->attempt_count + 1;
        $method = $preferredMethod ?: $payment->method;

        try {
            $snap = $this->midtrans->createSnapTransaction($order, $method, $attemptNumber);

            DB::transaction(function () use ($payment, $order, $method, $attemptNumber, $snap): void {
                PaymentAttempt::query()->create([
                    'payment_id' => $payment->id,
                    'attempt_number' => $attemptNumber,
                    'midtrans_order_id' => $snap['midtrans_order_id'],
                    'snap_token' => $snap['snap_token'],
                    'snap_redirect_url' => $snap['snap_redirect_url'],
                    'status' => 'pending',
                    'expires_at' => $snap['expires_at'],
                ]);

                $payment->update([
                    'method' => $method,
                    'status' => 'pending',
                    'midtrans_order_id' => $snap['midtrans_order_id'],
                    'snap_token' => $snap['snap_token'],
                    'snap_redirect_url' => $snap['snap_redirect_url'],
                    'attempt_count' => $attemptNumber,
                    'last_error' => null,
                    'expires_at' => $snap['expires_at'],
                ]);

                $order->update(['payment_status' => 'pending']);
            });

            return [
                'already_paid' => false,
                'order' => $order->fresh(['items', 'payment.attempts', 'table']),
                'snap' => [
                    'token' => $snap['snap_token'],
                    'redirectUrl' => $snap['snap_redirect_url'],
                    'midtransOrderId' => $snap['midtrans_order_id'],
                    'clientKey' => $snap['client_key'],
                    'isProduction' => $snap['is_production'],
                    'expiresAt' => $snap['expires_at']->toIso8601String(),
                ],
            ];
        } catch (\Throwable $e) {
            $safeMessage = $this->midtrans->redactError($e);
            Log::error('Midtrans Snap creation failed', [
                'order_number' => $order->order_number,
                'error' => $safeMessage,
            ]);

            DB::transaction(function () use ($payment, $order, $attemptNumber, $safeMessage): void {
                PaymentAttempt::query()->create([
                    'payment_id' => $payment->id,
                    'attempt_number' => $attemptNumber,
                    'midtrans_order_id' => $this->midtrans->buildOrderId($order->order_number, $attemptNumber).'-ERR',
                    'status' => 'failed',
                    'error_message' => $safeMessage,
                ]);
                $payment->update([
                    'status' => 'failed',
                    'attempt_count' => $attemptNumber,
                    'last_error' => $safeMessage,
                ]);
                $order->update(['payment_status' => 'failed']);
            });

            throw $e;
        }
    }

    /**
     * Authoritatively processes a Midtrans webhook notification with:
     * signature check, currency check, exact amount validation, Core API re-verification,
     * idempotency logging, row locks, and never downgrading paid transactions.
     */
    public function handleMidtransWebhook(array $payload): array
    {
        if (! $this->midtrans->verifySignature($payload)) {
            return ['http_status' => 401, 'message' => 'Signature Midtrans tidak valid.'];
        }

        $midtransOrderId = (string) $payload['order_id'];
        $statusCode = (string) $payload['status_code'];
        $txStatus = (string) $payload['transaction_status'];
        $currency = strtoupper((string) ($payload['currency'] ?? 'IDR'));
        $grossAmount = (float) ($payload['gross_amount'] ?? 0);
        $idempotencyKey = "midtrans:{$midtransOrderId}:{$txStatus}:{$statusCode}:".($payload['transaction_id'] ?? '');

        $attempt = PaymentAttempt::query()->where('midtrans_order_id', $midtransOrderId)->first();
        $payment = $attempt
            ? Payment::query()->whereKey($attempt->payment_id)->first()
            : Payment::query()->where('midtrans_order_id', $midtransOrderId)->first();

        if (! $payment) {
            return ['http_status' => 404, 'message' => 'Transaksi pembayaran tidak ditemukan.'];
        }

        if ($currency !== 'IDR') {
            return ['http_status' => 422, 'message' => 'Mata uang pembayaran tidak valid.'];
        }

        if (abs($grossAmount - (float) $payment->amount) > 0.01) {
            return ['http_status' => 422, 'message' => 'Nominal pembayaran tidak cocok dengan tagihan server.'];
        }

        // Idempotency check
        $existingHook = PaymentWebhook::query()->where('idempotency_key', $idempotencyKey)->first();
        if ($existingHook) {
            return ['http_status' => 200, 'duplicate_ignored' => true, 'message' => 'Webhook duplikat diabaikan.'];
        }

        // Authoritative double-check directly with Midtrans Core API
        try {
            $verified = $this->midtrans->fetchStatus($midtransOrderId);
            $verifiedStatus = (string) ($verified->transaction_status ?? $txStatus);
            $verifiedFraud = $verified->fraud_status ?? ($payload['fraud_status'] ?? null);
            $verifiedTxId = $verified->transaction_id ?? ($payload['transaction_id'] ?? null);
            $verifiedType = $verified->payment_type ?? ($payload['payment_type'] ?? null);
        } catch (\Throwable $e) {
            Log::warning('Midtrans Core API verification unreachable; asking Midtrans to retry', [
                'midtrans_order_id' => $midtransOrderId,
                'error' => $this->midtrans->redactError($e),
            ]);
            return ['http_status' => 503, 'message' => 'Gagal memverifikasi status ke Midtrans, silakan retry.'];
        }

        $mappedStatus = $this->midtrans->mapStatus($verifiedStatus, $verifiedFraud);

        return DB::transaction(function () use ($payment, $attempt, $payload, $idempotencyKey, $midtransOrderId, $statusCode, $grossAmount, $mappedStatus, $verifiedStatus, $verifiedTxId, $verifiedType, $verifiedFraud): array {
            $lockedPayment = Payment::query()->whereKey($payment->id)->lockForUpdate()->firstOrFail();

            PaymentWebhook::query()->create([
                'payment_id' => $lockedPayment->id,
                'provider' => 'midtrans',
                'idempotency_key' => $idempotencyKey,
                'event_type' => $verifiedStatus,
                'midtrans_order_id' => $midtransOrderId,
                'status_code' => $statusCode,
                'gross_amount' => number_format($grossAmount, 2, '.', ''),
                'signature_valid' => true,
                'duplicate_ignored' => false,
                'payload' => $payload,
                'processed_at' => now(),
            ]);

            // Never downgrade an already-paid transaction
            if ($lockedPayment->status === 'paid' && in_array($mappedStatus, ['pending', 'failed', 'expired'], true)) {
                return ['http_status' => 200, 'duplicate_ignored' => true, 'message' => 'Pembayaran sudah lunas.'];
            }

            if ($mappedStatus === 'paid') {
                $order = $this->confirmPaid($lockedPayment, $verifiedTxId, $verifiedType, $verifiedFraud);
                if ($attempt) {
                    $attempt->update(['status' => 'paid']);
                }
                return ['http_status' => 200, 'duplicate_ignored' => false, 'order' => $order];
            }

            $lockedPayment->update([
                'status' => $mappedStatus,
                'midtrans_transaction_id' => $verifiedTxId ?: $lockedPayment->midtrans_transaction_id,
                'payment_type' => $verifiedType ?: $lockedPayment->payment_type,
                'fraud_status' => $verifiedFraud ?: $lockedPayment->fraud_status,
            ]);
            if ($attempt) {
                $attempt->update(['status' => $mappedStatus]);
            }

            Order::query()->whereKey($lockedPayment->order_id)->update(['payment_status' => $mappedStatus]);

            return ['http_status' => 200, 'duplicate_ignored' => false, 'status' => $mappedStatus];
        });
    }

    public function confirmPaid(
        Payment $payment,
        ?string $transactionId = null,
        ?string $paymentType = null,
        ?string $fraudStatus = null
    ): Order {
        return DB::transaction(function () use ($payment, $transactionId, $paymentType, $fraudStatus): Order {
            $lockedPayment = Payment::query()->whereKey($payment->id)->lockForUpdate()->firstOrFail();
            $order = Order::query()->whereKey($lockedPayment->order_id)->lockForUpdate()->firstOrFail();

            if ($lockedPayment->status === 'paid' && $order->order_status !== 'awaiting_payment') {
                return $order->load(['items', 'payment.attempts', 'table', 'assignedWaiter', 'statusHistories']);
            }

            $lockedPayment->update([
                'status' => 'paid',
                'midtrans_transaction_id' => $transactionId ?: $lockedPayment->midtrans_transaction_id,
                'payment_type' => $paymentType ?: $lockedPayment->payment_type,
                'fraud_status' => $fraudStatus ?: $lockedPayment->fraud_status,
                'paid_at' => $lockedPayment->paid_at ?? now(),
                'last_error' => null,
            ]);

            $this->queueService->issueOnce($order);
            $this->inventoryService->deductForOrder($order);

            $prevStatus = $order->order_status;
            $order->order_status = $prevStatus === 'awaiting_payment' ? 'pending' : $prevStatus;
            $order->payment_status = 'paid';
            $order->save();

            if ($order->table_id) {
                RestaurantTable::query()->whereKey($order->table_id)->update(['status' => 'occupied']);
            }

            OrderStatusHistory::query()->create([
                'order_id' => $order->id,
                'from_status' => $prevStatus,
                'to_status' => $order->order_status,
                'changed_by_name' => 'Midtrans Webhook',
                'changed_by_role' => 'system',
                'note' => "Pembayaran terverifikasi. Nomor antrean: {$order->queue_number}.",
            ]);

            $order->load(['items', 'payment.attempts', 'table', 'assignedWaiter', 'statusHistories']);

            DB::afterCommit(function () use ($order): void {
                event(new PaymentConfirmed($order));
                event(new OrderSentToKitchen($order));
            });

            return $order;
        });
    }

    public function cancelUnpaidOrder(Order $order, ?string $reason = null): Order
    {
        return DB::transaction(function () use ($order, $reason): Order {
            $locked = Order::query()->whereKey($order->id)->lockForUpdate()->firstOrFail();
            $payment = Payment::query()->where('order_id', $locked->id)->lockForUpdate()->first();

            if ($locked->payment_status === 'paid' || $payment?->status === 'paid') {
                throw ValidationException::withMessages([
                    'payment' => 'Pembayaran sudah lunas dan tidak dapat dibatalkan dari halaman checkout.',
                ]);
            }

            $prev = $locked->order_status;
            $locked->update([
                'order_status' => 'cancelled',
                'payment_status' => 'failed',
            ]);
            if ($payment) {
                $payment->update(['status' => 'failed']);
            }

            OrderStatusHistory::query()->create([
                'order_id' => $locked->id,
                'from_status' => $prev,
                'to_status' => 'cancelled',
                'changed_by_name' => 'Customer QR',
                'changed_by_role' => 'customer',
                'note' => $reason ?: 'Transaksi dibatalkan sebelum pembayaran terkonfirmasi.',
            ]);

            return $locked->fresh(['items', 'payment.attempts', 'table', 'statusHistories']);
        });
    }
}
