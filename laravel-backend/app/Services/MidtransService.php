<?php

namespace App\Services;

use App\Models\Order;
use Midtrans\Config as MidtransConfig;
use Midtrans\Snap;
use Midtrans\Transaction;
use RuntimeException;

class MidtransService
{
    public function __construct()
    {
        MidtransConfig::$serverKey = (string) config('midtrans.server_key');
        MidtransConfig::$isProduction = (bool) config('midtrans.is_production');
        MidtransConfig::$isSanitized = true;
        MidtransConfig::$is3ds = true;

        $overrideUrl = (string) config('midtrans.notification_url');
        if ($overrideUrl !== '') {
            MidtransConfig::$overrideNotifUrl = $overrideUrl;
        }
    }

    public function buildOrderId(string $orderNumber, int $attemptNumber): string
    {
        return substr("{$orderNumber}-A{$attemptNumber}", 0, 50);
    }

    /**
     * Requests a Snap token using strictly backend-calculated totals and item details.
     */
    public function createSnapTransaction(Order $order, string $paymentMethod, int $attemptNumber): array
    {
        $serverKey = (string) config('midtrans.server_key');
        if ($serverKey === '') {
            throw new RuntimeException('MIDTRANS_SERVER_KEY belum dikonfigurasi.');
        }

        $order->loadMissing('items');
        $midtransOrderId = $this->buildOrderId($order->order_number, $attemptNumber);
        $grossAmount = (int) round((float) $order->total_amount);

        $itemDetails = [];
        $runningSum = 0;
        foreach ($order->items as $item) {
            $unitPrice = (int) round((float) $item->unit_price);
            $qty = (int) $item->quantity;
            $runningSum += $unitPrice * $qty;
            $itemDetails[] = [
                'id' => (string) ($item->product_id ?? $item->id),
                'price' => $unitPrice,
                'quantity' => $qty,
                'name' => mb_substr($item->product_name, 0, 50),
            ];
        }

        $serviceCharge = (int) round((float) $order->service_charge);
        if ($serviceCharge > 0) {
            $runningSum += $serviceCharge;
            $itemDetails[] = [
                'id' => 'service-charge',
                'price' => $serviceCharge,
                'quantity' => 1,
                'name' => 'Biaya Layanan',
            ];
        }

        $taxAmount = (int) round((float) $order->tax_amount);
        if ($taxAmount > 0) {
            $runningSum += $taxAmount;
            $itemDetails[] = [
                'id' => 'pb1-tax',
                'price' => $taxAmount,
                'quantity' => 1,
                'name' => 'PB1',
            ];
        }

        $diff = $grossAmount - $runningSum;
        if ($diff !== 0) {
            $itemDetails[] = [
                'id' => 'rounding',
                'price' => $diff,
                'quantity' => 1,
                'name' => 'Penyesuaian Pembulatan',
            ];
        }

        $enabledPayments = $paymentMethod === 'qris'
            ? (array) config('midtrans.enabled_qris_channels', ['other_qris', 'gopay'])
            : ['other_qris', 'gopay', 'shopeepay', 'bca_va', 'bni_va', 'bri_va', 'mandiri_va'];

        $expiryMinutes = (int) config('midtrans.expiry_minutes', 15);
        $params = [
            'transaction_details' => [
                'order_id' => $midtransOrderId,
                'gross_amount' => $grossAmount,
            ],
            'item_details' => $itemDetails,
            'customer_details' => [
                'first_name' => mb_substr($order->customer_name, 0, 50),
            ],
            'enabled_payments' => $enabledPayments,
            'expiry' => [
                'unit' => 'minutes',
                'duration' => $expiryMinutes,
            ],
        ];

        $response = Snap::createTransaction($params);
        if (empty($response->token)) {
            throw new RuntimeException('Midtrans tidak mengembalikan Snap token yang valid.');
        }

        return [
            'midtrans_order_id' => $midtransOrderId,
            'snap_token' => (string) $response->token,
            'snap_redirect_url' => (string) ($response->redirect_url ?? ''),
            'expires_at' => now()->addMinutes($expiryMinutes),
            'client_key' => (string) config('midtrans.client_key'),
            'is_production' => (bool) config('midtrans.is_production'),
        ];
    }

    /**
     * Verifies SHA512(order_id + status_code + gross_amount + signature_key) in constant time.
     * Fails closed if MIDTRANS_SIGNATURE_KEY is not configured.
     */
    public function verifySignature(array $payload): bool
    {
        $secret = (string) config('midtrans.signature_key');
        if ($secret === '') {
            return false;
        }

        $orderId = (string) ($payload['order_id'] ?? '');
        $statusCode = (string) ($payload['status_code'] ?? '');
        $grossAmount = (string) ($payload['gross_amount'] ?? '');
        $received = strtolower(trim((string) ($payload['signature_key'] ?? '')));

        if (! preg_match('/^[0-9a-f]{128}$/', $received)) {
            return false;
        }

        $expected = strtolower(hash('sha512', $orderId.$statusCode.$grossAmount.$secret));
        return hash_equals($expected, $received);
    }

    public function fetchStatus(string $midtransOrderId): object
    {
        return (object) Transaction::status($midtransOrderId);
    }

    public function mapStatus(string $transactionStatus, ?string $fraudStatus = null): string
    {
        $status = strtolower($transactionStatus);
        $fraud = strtolower((string) $fraudStatus);

        return match ($status) {
            'settlement' => 'paid',
            'capture' => $fraud === 'accept' || $fraud === '' ? 'paid' : ($fraud === 'challenge' ? 'pending' : 'failed'),
            'pending' => 'pending',
            'expire' => 'expired',
            'cancel', 'deny', 'failure' => 'failed',
            'refund', 'partial_refund' => 'refunded',
            default => 'pending',
        };
    }

    public function redactError(\Throwable $e): string
    {
        $msg = $e->getMessage();
        foreach ([(string) config('midtrans.server_key'), (string) config('midtrans.signature_key'), (string) config('midtrans.client_key')] as $secret) {
            if ($secret !== '') {
                $msg = str_replace($secret, '[REDACTED]', $msg);
            }
        }
        return mb_substr($msg, 0, 240);
    }
}
