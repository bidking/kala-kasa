<?php

namespace App\Services;

use App\Models\Order;
use App\Models\QueueNumber;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

class QueueService
{
    /**
     * Issues a daily unique queue number (e.g., A001) exactly once per order.
     * Uses database row locking inside a transaction to prevent duplicates under concurrency.
     */
    public function issueOnce(Order $order): QueueNumber
    {
        return DB::transaction(function () use ($order): QueueNumber {
            $existing = QueueNumber::query()
                ->where('order_id', $order->id)
                ->lockForUpdate()
                ->first();

            if ($existing) {
                return $existing;
            }

            $today = Carbon::today()->toDateString();
            $lastSequence = (int) QueueNumber::query()
                ->where('business_date', $today)
                ->lockForUpdate()
                ->max('sequence');

            $nextSeq = $lastSequence + 1;
            $queueCode = 'A'.str_pad((string) $nextSeq, 3, '0', STR_PAD_LEFT);

            $record = QueueNumber::query()->create([
                'business_date' => $today,
                'sequence' => $nextSeq,
                'queue_code' => $queueCode,
                'order_id' => $order->id,
                'issued_at' => now(),
            ]);

            $order->queue_number = $queueCode;
            $order->business_date = $today;
            $order->save();

            return $record;
        });
    }
}
