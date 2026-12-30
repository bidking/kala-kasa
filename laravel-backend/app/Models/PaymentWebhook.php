<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class PaymentWebhook extends Model
{
    protected $fillable = [
        'payment_id',
        'provider',
        'idempotency_key',
        'event_type',
        'midtrans_order_id',
        'status_code',
        'gross_amount',
        'signature_valid',
        'duplicate_ignored',
        'payload',
        'processed_at',
    ];

    protected function casts(): array
    {
        return [
            'gross_amount' => 'decimal:2',
            'signature_valid' => 'boolean',
            'duplicate_ignored' => 'boolean',
            'payload' => 'array',
            'processed_at' => 'datetime',
        ];
    }

    public function payment(): BelongsTo
    {
        return $this->belongsTo(Payment::class);
    }
}
