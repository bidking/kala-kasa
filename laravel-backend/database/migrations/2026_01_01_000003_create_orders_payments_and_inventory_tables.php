<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('orders', function (Blueprint $table) {
            $table->id();
            $table->string('order_number', 40)->unique();
            $table->string('queue_number', 16)->nullable()->index();
            $table->date('business_date')->index();
            $table->enum('source', ['qr', 'cashier'])->index();
            $table->enum('order_type', ['dine_in', 'takeaway'])->default('dine_in');
            $table->foreignId('table_id')->nullable()->constrained('tables')->nullOnDelete();
            $table->string('table_token_snapshot', 64)->nullable();
            $table->string('customer_session_token', 80)->nullable()->index();
            $table->string('idempotency_key', 120)->nullable()->unique();
            $table->string('customer_name', 120)->default('Tamu');
            $table->text('notes')->nullable();
            $table->enum('order_status', [
                'awaiting_payment',
                'pending',
                'processing',
                'ready',
                'delivering',
                'completed',
                'cancelled',
            ])->default('awaiting_payment')->index();
            $table->enum('payment_status', [
                'pending',
                'paid',
                'failed',
                'expired',
                'refunded',
            ])->default('pending')->index();
            $table->decimal('subtotal', 14, 2);
            $table->decimal('service_charge', 14, 2)->default(0.00);
            $table->decimal('tax_amount', 14, 2)->default(0.00);
            $table->decimal('total_amount', 14, 2);
            $table->foreignId('assigned_waiter_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('called_at')->nullable();
            $table->timestamp('completed_at')->nullable();
            $table->timestamps();
            $table->softDeletes();

            $table->index(['business_date', 'order_status']);
            $table->index(['assigned_waiter_id', 'order_status']);
        });

        Schema::create('order_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('order_id')->constrained('orders')->cascadeOnDelete();
            $table->foreignId('product_id')->nullable()->constrained('products')->nullOnDelete();
            $table->foreignId('product_variant_id')->nullable()->constrained('product_variants')->nullOnDelete();
            $table->string('product_name', 150);
            $table->string('variant_name', 100)->nullable();
            $table->decimal('unit_price', 14, 2);
            $table->unsignedInteger('quantity');
            $table->decimal('subtotal', 14, 2);
            $table->string('notes', 255)->nullable();
            $table->timestamps();
        });

        Schema::create('queue_numbers', function (Blueprint $table) {
            $table->id();
            $table->date('business_date');
            $table->unsignedInteger('sequence');
            $table->string('queue_code', 16); // e.g., A001
            $table->foreignId('order_id')->unique()->constrained('orders')->cascadeOnDelete();
            $table->timestamp('issued_at');
            $table->timestamps();

            $table->unique(['business_date', 'sequence']);
            $table->unique(['business_date', 'queue_code']);
        });

        Schema::create('order_status_histories', function (Blueprint $table) {
            $table->id();
            $table->foreignId('order_id')->constrained('orders')->cascadeOnDelete();
            $table->string('from_status', 32)->nullable();
            $table->string('to_status', 32);
            $table->foreignId('changed_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('changed_by_name', 120);
            $table->string('changed_by_role', 40);
            $table->text('note')->nullable();
            $table->timestamps();
            $table->index(['order_id', 'created_at']);
        });

        Schema::create('payments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('order_id')->unique()->constrained('orders')->cascadeOnDelete();
            $table->string('invoice_number', 50)->unique();
            $table->enum('method', ['qris', 'ewallet', 'cash', 'card']);
            $table->enum('provider', ['midtrans', 'pos'])->default('midtrans');
            $table->char('currency', 3)->default('IDR');
            $table->decimal('amount', 14, 2);
            $table->enum('status', ['pending', 'paid', 'failed', 'expired', 'refunded'])->default('pending')->index();
            $table->string('midtrans_order_id', 64)->nullable()->unique();
            $table->string('midtrans_transaction_id', 80)->nullable()->index();
            $table->string('payment_type', 40)->nullable();
            $table->string('fraud_status', 32)->nullable();
            $table->string('snap_token', 255)->nullable();
            $table->text('snap_redirect_url')->nullable();
            $table->text('last_error')->nullable();
            $table->unsignedInteger('attempt_count')->default(0);
            $table->timestamp('expires_at')->nullable()->index();
            $table->timestamp('paid_at')->nullable();
            $table->timestamps();
            $table->softDeletes();
        });

        Schema::create('payment_attempts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('payment_id')->constrained('payments')->cascadeOnDelete();
            $table->unsignedInteger('attempt_number');
            $table->string('midtrans_order_id', 64)->unique();
            $table->string('snap_token', 255)->nullable();
            $table->text('snap_redirect_url')->nullable();
            $table->enum('status', ['pending', 'paid', 'failed', 'expired', 'refunded'])->default('pending');
            $table->text('error_message')->nullable();
            $table->timestamp('expires_at')->nullable();
            $table->timestamps();
            $table->unique(['payment_id', 'attempt_number']);
        });

        Schema::create('payment_webhooks', function (Blueprint $table) {
            $table->id();
            $table->foreignId('payment_id')->nullable()->constrained('payments')->nullOnDelete();
            $table->string('provider', 32)->default('midtrans');
            $table->string('idempotency_key', 160)->unique();
            $table->string('event_type', 60);
            $table->string('midtrans_order_id', 64)->nullable()->index();
            $table->string('status_code', 16)->nullable();
            $table->decimal('gross_amount', 14, 2)->nullable();
            $table->boolean('signature_valid')->default(false);
            $table->boolean('duplicate_ignored')->default(false);
            $table->json('payload');
            $table->timestamp('processed_at')->nullable();
            $table->timestamps();
        });

        Schema::create('inventory_transactions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('product_id')->constrained('products')->cascadeOnDelete();
            $table->foreignId('product_variant_id')->nullable()->constrained('product_variants')->nullOnDelete();
            $table->foreignId('order_id')->nullable()->constrained('orders')->nullOnDelete();
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->enum('type', ['sale', 'restock', 'adjustment', 'refund']);
            $table->integer('quantity_delta'); // negative for deduction, positive for restock
            $table->integer('balance_after');
            $table->string('note', 255)->nullable();
            $table->timestamps();
            $table->index(['product_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('inventory_transactions');
        Schema::dropIfExists('payment_webhooks');
        Schema::dropIfExists('payment_attempts');
        Schema::dropIfExists('payments');
        Schema::dropIfExists('order_status_histories');
        Schema::dropIfExists('queue_numbers');
        Schema::dropIfExists('order_items');
        Schema::dropIfExists('orders');
    }
};
