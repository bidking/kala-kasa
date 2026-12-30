<?php

namespace App\Events;

class OrderCancelled extends BaseOrderBroadcastEvent
{
    public function broadcastAs(): string
    {
        return 'OrderCancelled';
    }
}
