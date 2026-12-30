<?php

namespace App\Jobs;

use App\Models\Order;
use App\Models\Payment;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\DB;

class ExpireUnpaidPaymentsJob implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public function handle(): void
    {
        $expiredPayments = Payment::query()
            ->where('status', 'pending')
            ->where('provider', 'midtrans')
            ->whereNotNull('expires_at')
            ->where('expires_at', '<', now())
            ->get();

        foreach ($expiredPayments as $payment) {
            DB::transaction(function () use ($payment): void {
                $locked = Payment::query()->whereKey($payment->id)->lockForUpdate()->first();
                if (! $locked || $locked->status !== 'pending') {
                    return;
                }

                $locked->update(['status' => 'expired']);
                Order::query()
                    ->whereKey($locked->order_id)
                    ->where('payment_status', '!=', 'paid')
                    ->update(['payment_status' => 'expired']);
            });
        }
    }
}
