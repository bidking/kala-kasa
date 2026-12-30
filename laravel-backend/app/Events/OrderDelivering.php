<?php

namespace App\Events;

class OrderDelivering extends BaseOrderBroadcastEvent
{
    public function broadcastAs(): string
    {
        return 'OrderDelivering';
    }
}
