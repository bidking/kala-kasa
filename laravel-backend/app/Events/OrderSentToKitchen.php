<?php

namespace App\Events;

class OrderSentToKitchen extends BaseOrderBroadcastEvent
{
    public function broadcastAs(): string
    {
        return 'OrderSentToKitchen';
    }
}
