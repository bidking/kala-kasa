<?php

namespace App\Events;

class PaymentConfirmed extends BaseOrderBroadcastEvent
{
    public function broadcastAs(): string
    {
        return 'PaymentConfirmed';
    }
}
