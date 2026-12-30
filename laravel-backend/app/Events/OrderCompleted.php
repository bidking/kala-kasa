<?php

namespace App\Events;

class OrderCompleted extends BaseOrderBroadcastEvent
{
    public function broadcastAs(): string
    {
        return 'OrderCompleted';
    }
}
