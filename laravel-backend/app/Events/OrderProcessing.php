<?php

namespace App\Events;

class OrderProcessing extends BaseOrderBroadcastEvent
{
    public function broadcastAs(): string
    {
        return 'OrderProcessing';
    }
}
