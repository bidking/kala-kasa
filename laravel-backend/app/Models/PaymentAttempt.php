<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class PaymentAttempt extends Model
{
    protected $fillable = [
        'payment_id',
        'attempt_number',
        'midtrans_order_id',
        'snap_token',
        'snap_redirect_url',
        'status',
        'error_message',
        'expires_at',
    ];

    protected function casts(): array
    {
        return [
            'attempt_number' => 'integer',
            'expires_at' => 'datetime',
        ];
    }

    public function payment(): BelongsTo
    {
        return $this->belongsTo(Payment::class);
    }
}
