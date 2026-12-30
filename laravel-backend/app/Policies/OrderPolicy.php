<?php

namespace App\Policies;

use App\Models\Order;
use App\Models\User;

class OrderPolicy
{
    public function view(User $user, Order $order): bool
    {
        return $user->hasRole(['admin', 'waiter', 'kitchen']);
    }

    public function createPos(User $user): bool
    {
        return $user->hasRole(['admin', 'waiter']);
    }

    public function assign(User $user, Order $order): bool
    {
        return $user->hasRole(['admin', 'waiter']);
    }

    public function updateStatus(User $user, Order $order): bool
    {
        return $user->hasRole(['admin', 'waiter', 'kitchen']);
    }

    public function deliver(User $user, Order $order): bool
    {
        return $user->hasRole(['admin', 'waiter']);
    }
}
