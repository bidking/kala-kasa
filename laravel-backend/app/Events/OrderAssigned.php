<?php

namespace App\Events;

class OrderAssigned extends BaseOrderBroadcastEvent
{
    public function broadcastAs(): string
    {
        return 'OrderAssigned';
    }
}
