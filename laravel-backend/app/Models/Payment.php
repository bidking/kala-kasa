<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class Payment extends Model
{
    use SoftDeletes;

    protected $fillable = [
        'order_id',
        'invoice_number',
        'method',
        'provider',
        'currency',
        'amount',
        'status',
        'midtrans_order_id',
        'midtrans_transaction_id',
        'payment_type',
        'fraud_status',
        'snap_token',
        'snap_redirect_url',
        'last_error',
        'attempt_count',
        'expires_at',
        'paid_at',
    ];

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'attempt_count' => 'integer',
            'expires_at' => 'datetime',
            'paid_at' => 'datetime',
        ];
    }

    public function order(): BelongsTo
    {
        return $this->belongsTo(Order::class);
    }

    public function attempts(): HasMany
    {
        return $this->hasMany(PaymentAttempt::class)->orderBy('attempt_number');
    }

    public function webhooks(): HasMany
    {
        return $this->hasMany(PaymentWebhook::class)->orderByDesc('created_at');
    }
}
