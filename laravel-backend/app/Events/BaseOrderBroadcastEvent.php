<?php

namespace App\Events;

use App\Models\Order;
use Illuminate\Broadcasting\Channel;
use Illuminate\Broadcasting\InteractsWithSockets;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

abstract class BaseOrderBroadcastEvent implements ShouldBroadcastNow
{
    use Dispatchable, InteractsWithSockets, SerializesModels;

    public function __construct(public readonly Order $order) {}

    public function broadcastOn(): array
    {
        return [
            new PrivateChannel('waiter.orders'),
            new PrivateChannel('kitchen.orders'),
            new PrivateChannel("customer.orders.{$this->order->order_number}"),
            new Channel('restaurant.display'),
        ];
    }

    public function broadcastWith(): array
    {
        return [
            'orderId' => $this->order->id,
            'orderNumber' => $this->order->order_number,
            'queueNumber' => $this->order->queue_number,
            'orderStatus' => $this->order->order_status,
            'paymentStatus' => $this->order->payment_status,
            'tableNumber' => $this->order->table?->number,
            'calledAt' => $this->order->called_at?->toIso8601String(),
            'timestamp' => now()->toIso8601String(),
        ];
    }
}
