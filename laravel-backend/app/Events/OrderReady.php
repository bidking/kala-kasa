<?php

namespace App\Events;

class OrderReady extends BaseOrderBroadcastEvent
{
    public function broadcastAs(): string
    {
        return 'OrderReady';
    }
}
