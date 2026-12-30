<?php

use App\Models\Order;
use Illuminate\Support\Facades\Broadcast;

Broadcast::channel('waiter.orders', function ($user) {
    return $user && $user->is_active && $user->hasRole(['waiter', 'admin']);
});

Broadcast::channel('kitchen.orders', function ($user) {
    return $user && $user->is_active && $user->hasRole(['kitchen', 'admin']);
});

Broadcast::channel('customer.orders.{orderNumber}', function ($user, string $orderNumber) {
    // Allow authenticated staff OR signed customer session token header matching the order
    if ($user && $user->is_active && $user->hasRole(['waiter', 'kitchen', 'admin'])) {
        return true;
    }

    $sessionToken = request()->header('X-Customer-Session');
    if (! $sessionToken) {
        return false;
    }

    return Order::query()
        ->where('order_number', $orderNumber)
        ->where('customer_session_token', $sessionToken)
        ->exists();
});
