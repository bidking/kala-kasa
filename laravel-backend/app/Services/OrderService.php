<?php

namespace App\Services;

use App\Events\OrderAssigned;
use App\Events\OrderCancelled;
use App\Events\OrderCompleted;
use App\Events\OrderCreated;
use App\Events\OrderDelivering;
use App\Events\OrderProcessing;
use App\Events\OrderReady;
use App\Events\OrderSentToKitchen;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\OrderStatusHistory;
use App\Models\Payment;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\RestaurantSetting;
use App\Models\RestaurantTable;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class OrderService
{
    public const ALLOWED_TRANSITIONS = [
        'awaiting_payment' => ['pending', 'cancelled'],
        'pending' => ['processing', 'cancelled'],
        'processing' => ['ready', 'cancelled'],
        'ready' => ['delivering', 'completed'],
        'delivering' => ['completed'],
        'completed' => [],
        'cancelled' => [],
    ];

    public function __construct(
        private readonly QueueService $queueService,
        private readonly InventoryService $inventoryService,
    ) {}

    /**
     * Centralized order creation for BOTH Customer QR and Waiter/Cashier POS.
     * Prices, service charge, and PB1 tax are always computed authoritatively on the server.
     */
    public function createOrder(array $data, ?User $actor = null): Order
    {
        $idempotencyKey = $data['idempotency_key'] ?? null;
        if ($idempotencyKey) {
            $existing = Order::query()
                ->with(['items', 'payment.attempts', 'table', 'assignedWaiter', 'statusHistories'])
                ->where('idempotency_key', $idempotencyKey)
                ->first();
            if ($existing) {
                return $existing;
            }
        }

        return DB::transaction(function () use ($data, $actor, $idempotencyKey): Order {
            $source = $data['source']; // qr | cashier
            $orderType = $data['order_type']; // dine_in | takeaway
            $table = null;

            if ($source === 'qr') {
                $table = RestaurantTable::query()
                    ->where('qr_token', $data['table_token'] ?? '')
                    ->where('status', '!=', 'inactive')
                    ->first();

                if (! $table) {
                    throw ValidationException::withMessages([
                        'table_token' => 'QR meja tidak valid atau sudah diganti.',
                    ]);
                }
            } elseif ($orderType === 'dine_in') {
                $table = RestaurantTable::query()
                    ->whereKey($data['table_id'] ?? 0)
                    ->where('status', '!=', 'inactive')
                    ->first();

                if (! $table) {
                    throw ValidationException::withMessages([
                        'table_id' => 'Meja yang dipilih tidak tersedia.',
                    ]);
                }
            }

            $preparedItems = [];
            $subtotal = 0.0;

            foreach ($data['items'] as $reqItem) {
                $product = Product::query()->whereKey($reqItem['product_id'])->lockForUpdate()->first();
                if (! $product || ! $product->is_available) {
                    throw ValidationException::withMessages([
                        'items' => 'Salah satu menu tidak ditemukan atau sedang habis.',
                    ]);
                }

                $variant = null;
                $unitPrice = (float) $product->price;
                if (! empty($reqItem['product_variant_id'])) {
                    $variant = ProductVariant::query()
                        ->whereKey($reqItem['product_variant_id'])
                        ->where('product_id', $product->id)
                        ->lockForUpdate()
                        ->first();
                    if (! $variant || ! $variant->is_available) {
                        throw ValidationException::withMessages([
                            'items' => "Varian untuk {$product->name} sedang tidak tersedia.",
                        ]);
                    }
                    $unitPrice += (float) $variant->price_delta;
                    if ($variant->stock !== null && $variant->stock < (int) $reqItem['quantity']) {
                        throw ValidationException::withMessages([
                            'items' => "Stok {$variant->name} tersisa {$variant->stock} porsi.",
                        ]);
                    }
                } elseif ($product->stock !== null && $product->stock < (int) $reqItem['quantity']) {
                    throw ValidationException::withMessages([
                        'items' => "Stok {$product->name} tersisa {$product->stock} porsi.",
                    ]);
                }

                $qty = (int) $reqItem['quantity'];
                $lineSubtotal = round($unitPrice * $qty, 2);
                $subtotal += $lineSubtotal;

                $preparedItems[] = [
                    'product_id' => $product->id,
                    'product_variant_id' => $variant?->id,
                    'product_name' => $product->name,
                    'variant_name' => $variant?->name,
                    'unit_price' => number_format($unitPrice, 2, '.', ''),
                    'quantity' => $qty,
                    'subtotal' => number_format($lineSubtotal, 2, '.', ''),
                    'notes' => trim((string) ($reqItem['notes'] ?? '')),
                ];
            }

            $serviceRate = $orderType === 'dine_in'
                ? (float) RestaurantSetting::getValue('service_charge_rate', 0.05)
                : 0.0;
            $taxRate = (float) RestaurantSetting::getValue('tax_rate', 0.10);

            $serviceCharge = round($subtotal * $serviceRate, 0);
            $taxAmount = round(($subtotal + $serviceCharge) * $taxRate, 0);
            $totalAmount = round($subtotal + $serviceCharge + $taxAmount, 0);

            $needsGateway = $source === 'qr' && in_array($data['payment_method'], ['qris', 'ewallet'], true);
            $initialOrderStatus = $needsGateway ? 'awaiting_payment' : 'pending';
            $initialPaymentStatus = $needsGateway ? 'pending' : 'paid';
            $today = now()->toDateString();

            $order = Order::query()->create([
                'order_number' => $this->nextOrderNumber(),
                'queue_number' => null,
                'business_date' => $today,
                'source' => $source,
                'order_type' => $orderType,
                'table_id' => $table?->id,
                'table_token_snapshot' => $table?->qr_token,
                'customer_session_token' => $source === 'qr' ? Str::random(40) : null,
                'idempotency_key' => $idempotencyKey,
                'customer_name' => trim((string) ($data['customer_name'] ?? ($table ? "Tamu Meja {$table->number}" : 'Tamu Walk-in'))),
                'notes' => trim((string) ($data['notes'] ?? '')),
                'order_status' => $initialOrderStatus,
                'payment_status' => $initialPaymentStatus,
                'subtotal' => number_format($subtotal, 2, '.', ''),
                'service_charge' => number_format($serviceCharge, 2, '.', ''),
                'tax_amount' => number_format($taxAmount, 2, '.', ''),
                'total_amount' => number_format($totalAmount, 2, '.', ''),
                'assigned_waiter_id' => $source === 'cashier' ? $actor?->id : null,
            ]);

            foreach ($preparedItems as $line) {
                $order->items()->create($line);
            }

            Payment::query()->create([
                'order_id' => $order->id,
                'invoice_number' => $this->nextInvoiceNumber(),
                'method' => $data['payment_method'],
                'provider' => $needsGateway ? 'midtrans' : 'pos',
                'currency' => 'IDR',
                'amount' => number_format($totalAmount, 2, '.', ''),
                'status' => $initialPaymentStatus,
                'paid_at' => $needsGateway ? null : now(),
            ]);

            OrderStatusHistory::query()->create([
                'order_id' => $order->id,
                'from_status' => null,
                'to_status' => $initialOrderStatus,
                'changed_by_user_id' => $actor?->id,
                'changed_by_name' => $actor?->name ?? 'Customer QR',
                'changed_by_role' => $actor?->role?->key ?? 'customer',
                'note' => $needsGateway
                    ? 'Order dibuat. Menunggu pembayaran & validasi webhook Midtrans.'
                    : 'Pesanan kasir lunas & diteruskan ke dapur.',
            ]);

            if (! $needsGateway) {
                $this->queueService->issueOnce($order);
                $this->inventoryService->deductForOrder($order, $actor?->id);
                if ($table) {
                    $table->update(['status' => 'occupied']);
                }
                $order->load(['items', 'payment.attempts', 'table', 'assignedWaiter', 'statusHistories']);
                DB::afterCommit(fn () => event(new OrderSentToKitchen($order)));
            } else {
                $order->load(['items', 'payment.attempts', 'table', 'assignedWaiter', 'statusHistories']);
                DB::afterCommit(fn () => event(new OrderCreated($order)));
            }

            return $order;
        });
    }

    public function assignToWaiter(Order $order, User $waiter): Order
    {
        return DB::transaction(function () use ($order, $waiter): Order {
            $locked = Order::query()->whereKey($order->id)->lockForUpdate()->firstOrFail();
            $locked->assigned_waiter_id = $waiter->id;
            $locked->save();

            OrderStatusHistory::query()->create([
                'order_id' => $locked->id,
                'from_status' => $locked->order_status,
                'to_status' => $locked->order_status,
                'changed_by_user_id' => $waiter->id,
                'changed_by_name' => $waiter->name,
                'changed_by_role' => $waiter->role?->key ?? 'waiter',
                'note' => "Order di-assign ke {$waiter->name}.",
            ]);

            $locked->load(['items', 'payment.attempts', 'table', 'assignedWaiter', 'statusHistories']);
            DB::afterCommit(fn () => event(new OrderAssigned($locked)));

            return $locked;
        });
    }

    public function transitionStatus(Order $order, string $newStatus, User $actor, ?string $note = null): Order
    {
        return DB::transaction(function () use ($order, $newStatus, $actor, $note): Order {
            $locked = Order::query()->whereKey($order->id)->lockForUpdate()->firstOrFail();
            $from = $locked->order_status;

            if ($from === $newStatus) {
                return $locked->load(['items', 'payment.attempts', 'table', 'assignedWaiter', 'statusHistories']);
            }

            $allowed = self::ALLOWED_TRANSITIONS[$from] ?? [];
            if (! in_array($newStatus, $allowed, true)) {
                throw ValidationException::withMessages([
                    'status' => "Transisi status dari '{$from}' ke '{$newStatus}' tidak diizinkan.",
                ]);
            }

            $locked->order_status = $newStatus;
            if ($newStatus === 'ready') {
                $locked->called_at = now();
            }
            if ($newStatus === 'completed') {
                $locked->completed_at = now();
                if ($locked->table_id) {
                    $hasOtherActive = Order::query()
                        ->where('table_id', $locked->table_id)
                        ->where('id', '!=', $locked->id)
                        ->whereIn('order_status', ['pending', 'processing', 'ready', 'delivering'])
                        ->exists();
                    if (! $hasOtherActive) {
                        RestaurantTable::query()->whereKey($locked->table_id)->update(['status' => 'available']);
                    }
                }
            }
            $locked->save();

            OrderStatusHistory::query()->create([
                'order_id' => $locked->id,
                'from_status' => $from,
                'to_status' => $newStatus,
                'changed_by_user_id' => $actor->id,
                'changed_by_name' => $actor->name,
                'changed_by_role' => $actor->role?->key ?? 'staff',
                'note' => $note ?: "Status diperbarui ke {$newStatus}.",
            ]);

            $locked->load(['items', 'payment.attempts', 'table', 'assignedWaiter', 'statusHistories']);

            DB::afterCommit(function () use ($locked, $newStatus): void {
                match ($newStatus) {
                    'processing' => event(new OrderProcessing($locked)),
                    'ready' => event(new OrderReady($locked)),
                    'delivering' => event(new OrderDelivering($locked)),
                    'completed' => event(new OrderCompleted($locked)),
                    'cancelled' => event(new OrderCancelled($locked)),
                    default => null,
                };
            });

            return $locked;
        });
    }

    private function nextOrderNumber(): string
    {
        $prefix = 'ORD-'.now()->format('Ymd').'-';
        $count = Order::withTrashed()->where('order_number', 'like', "{$prefix}%")->count() + 1;
        return $prefix.str_pad((string) $count, 4, '0', STR_PAD_LEFT).'-'.strtoupper(Str::random(3));
    }

    private function nextInvoiceNumber(): string
    {
        $prefix = 'INV-'.now()->format('Ymd').'-';
        $count = Payment::withTrashed()->where('invoice_number', 'like', "{$prefix}%")->count() + 1;
        return $prefix.str_pad((string) $count, 4, '0', STR_PAD_LEFT).'-'.strtoupper(Str::random(3));
    }
}
