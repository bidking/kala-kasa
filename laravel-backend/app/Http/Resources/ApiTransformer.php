<?php

namespace App\Http\Resources;

use App\Models\Order;
use App\Models\Payment;
use App\Models\Product;
use App\Models\RestaurantTable;
use App\Models\User;

class ApiTransformer
{
    public static function user(User $user, ?string $token = null): array
    {
        $user->loadMissing('role.permissions');
        $base = [
            'id' => (string) $user->id,
            'name' => $user->name,
            'email' => $user->email,
            'role' => $user->role?->key,
            'isActive' => (bool) $user->is_active,
            'createdAt' => $user->created_at?->toIso8601String(),
        ];

        if ($token !== null) {
            $base['token'] = $token;
            $base['permissions'] = $user->permissionKeys();
        }

        return $base;
    }

    public static function product(Product $product): array
    {
        return [
            'id' => (string) $product->id,
            'categoryId' => (string) $product->category_id,
            'name' => $product->name,
            'slug' => $product->slug,
            'description' => $product->description ?? '',
            'price' => (float) $product->price,
            'imageUrl' => $product->image_url,
            'imageAccent' => $product->image_accent,
            'stock' => $product->stock,
            'isAvailable' => (bool) $product->is_available,
            'isFeatured' => (bool) $product->is_featured,
            'prepMinutes' => $product->prep_minutes,
            'createdAt' => $product->created_at?->toIso8601String(),
            'updatedAt' => $product->updated_at?->toIso8601String(),
        ];
    }

    public static function table(RestaurantTable $table): array
    {
        return [
            'id' => (string) $table->id,
            'number' => $table->number,
            'name' => $table->name,
            'zone' => $table->zone,
            'capacity' => $table->capacity,
            'status' => $table->status,
            'qrToken' => $table->qr_token,
            'updatedAt' => $table->updated_at?->toIso8601String(),
        ];
    }

    public static function payment(?Payment $payment): ?array
    {
        if (! $payment) {
            return null;
        }
        $payment->loadMissing('attempts');

        return [
            'id' => (string) $payment->id,
            'orderId' => (string) $payment->order_id,
            'invoiceNumber' => $payment->invoice_number,
            'method' => $payment->method,
            'provider' => $payment->provider,
            'currency' => $payment->currency,
            'amount' => (float) $payment->amount,
            'status' => $payment->status,
            'midtransOrderId' => $payment->midtrans_order_id,
            'midtransTransactionId' => $payment->midtrans_transaction_id,
            'paymentType' => $payment->payment_type,
            'fraudStatus' => $payment->fraud_status,
            'snapToken' => $payment->snap_token,
            'snapRedirectUrl' => $payment->snap_redirect_url,
            'lastError' => $payment->last_error,
            'attemptCount' => $payment->attempt_count,
            'attempts' => $payment->attempts->map(fn ($a) => [
                'attemptNumber' => $a->attempt_number,
                'midtransOrderId' => $a->midtrans_order_id,
                'snapToken' => $a->snap_token,
                'snapRedirectUrl' => $a->snap_redirect_url,
                'status' => $a->status,
                'errorMessage' => $a->error_message,
                'createdAt' => $a->created_at?->toIso8601String(),
                'expiresAt' => $a->expires_at?->toIso8601String(),
            ])->values()->all(),
            'qrisReference' => $payment->midtrans_order_id,
            'qrisPayload' => null,
            'expiresAt' => $payment->expires_at?->toIso8601String(),
            'paidAt' => $payment->paid_at?->toIso8601String(),
            'createdAt' => $payment->created_at?->toIso8601String(),
            'updatedAt' => $payment->updated_at?->toIso8601String(),
        ];
    }

    public static function order(Order $order): array
    {
        $order->loadMissing(['items', 'payment.attempts', 'table', 'assignedWaiter', 'statusHistories']);

        return [
            'id' => (string) $order->id,
            'orderNumber' => $order->order_number,
            'queueNumber' => $order->queue_number ?? '-',
            'source' => $order->source,
            'orderType' => $order->order_type,
            'tableId' => $order->table_id ? (string) $order->table_id : null,
            'tableNumber' => $order->table?->number,
            'tableToken' => $order->table_token_snapshot,
            'customerName' => $order->customer_name,
            'notes' => $order->notes ?? '',
            'orderStatus' => $order->order_status,
            'paymentStatus' => $order->payment_status,
            'subtotal' => (float) $order->subtotal,
            'serviceCharge' => (float) $order->service_charge,
            'taxAmount' => (float) $order->tax_amount,
            'totalAmount' => (float) $order->total_amount,
            'assignedWaiterId' => $order->assigned_waiter_id ? (string) $order->assigned_waiter_id : null,
            'assignedWaiterName' => $order->assignedWaiter?->name,
            'calledAt' => $order->called_at?->toIso8601String(),
            'createdAt' => $order->created_at?->toIso8601String(),
            'updatedAt' => $order->updated_at?->toIso8601String(),
            'items' => $order->items->map(fn ($i) => [
                'id' => (string) $i->id,
                'productId' => (string) ($i->product_id ?? ''),
                'productName' => $i->product_name,
                'unitPrice' => (float) $i->unit_price,
                'quantity' => $i->quantity,
                'subtotal' => (float) $i->subtotal,
                'notes' => $i->notes ?? '',
            ])->values()->all(),
            'payment' => self::payment($order->payment),
            'statusHistory' => $order->statusHistories->map(fn ($h) => [
                'id' => (string) $h->id,
                'orderId' => (string) $h->order_id,
                'fromStatus' => $h->from_status,
                'toStatus' => $h->to_status,
                'changedByName' => $h->changed_by_name,
                'changedByRole' => $h->changed_by_role,
                'note' => $h->note ?? '',
                'createdAt' => $h->created_at?->toIso8601String(),
            ])->values()->all(),
        ];
    }

    /**
     * Public TV read-only representation — never exposes customer private data or payment details.
     */
    public static function displayOrder(Order $order): array
    {
        $order->loadMissing('table');

        return [
            'id' => (string) $order->id,
            'orderNumber' => $order->order_number,
            'queueNumber' => $order->queue_number ?? '-',
            'orderType' => $order->order_type,
            'tableNumber' => $order->table?->number,
            'orderStatus' => $order->order_status,
            'calledAt' => $order->called_at?->toIso8601String(),
            'updatedAt' => $order->updated_at?->toIso8601String(),
        ];
    }
}
