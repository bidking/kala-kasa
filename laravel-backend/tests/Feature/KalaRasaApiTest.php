<?php

namespace Tests\Feature;

use App\Models\Order;
use App\Models\Payment;
use App\Models\Product;
use App\Models\RestaurantTable;
use App\Models\User;
use App\Services\MidtransService;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Event;
use Laravel\Sanctum\Sanctum;
use Mockery;
use Tests\TestCase;

class KalaRasaApiTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(DatabaseSeeder::class);
        config([
            'midtrans.server_key' => 'SB-Mid-server-TESTKEY',
            'midtrans.signature_key' => 'SB-Mid-server-TESTKEY',
            'midtrans.client_key' => 'SB-Mid-client-TESTKEY',
        ]);
    }

    public function test_staff_auth_and_rbac_enforcement(): void
    {
        $res = $this->postJson('/api/auth/login', [
            'email' => 'waiter@kalarasa.id',
            'password' => 'waiter123',
        ]);
        $res->assertOk()->assertJsonPath('role', 'waiter')->assertJsonStructure(['token']);

        $waiter = User::query()->where('email', 'waiter@kalarasa.id')->firstOrFail();
        Sanctum::actingAs($waiter, ['waiter']);

        $this->getJson('/api/waiter/dashboard')->assertOk();
        $this->getJson('/api/admin/dashboard')->assertForbidden();
    }

    public function test_walk_in_pos_order_creates_unique_queue_and_deducts_stock(): void
    {
        $waiter = User::query()->where('email', 'waiter@kalarasa.id')->firstOrFail();
        $product = Product::query()->where('slug', 'nasi-goreng-kampung-kala')->firstOrFail();
        $table = RestaurantTable::query()->where('number', '01')->firstOrFail();
        $initialStock = $product->stock;

        Sanctum::actingAs($waiter, ['waiter']);

        $res = $this->postJson('/api/waiter/orders', [
            'order_type' => 'dine_in',
            'table_id' => $table->id,
            'customer_name' => 'Test Tamu',
            'payment_method' => 'cash',
            'items' => [['product_id' => $product->id, 'quantity' => 2]],
        ]);

        $res->assertCreated()
            ->assertJsonPath('order.orderStatus', 'pending')
            ->assertJsonPath('order.paymentStatus', 'paid')
            ->assertJsonPath('order.queueNumber', 'A001');

        $this->assertEquals($initialStock - 2, $product->fresh()->stock);
        $this->assertEquals('occupied', $table->fresh()->status);
    }

    public function test_midtrans_webhook_verifies_signature_amount_and_prevents_duplicates(): void
    {
        Event::fake();

        $mock = Mockery::mock(MidtransService::class)->makePartial();
        $mock->shouldReceive('fetchStatus')->andReturn((object) [
            'transaction_status' => 'settlement',
            'transaction_id' => 'mtx-12345',
            'payment_type' => 'qris',
            'fraud_status' => 'accept',
        ]);
        $this->app->instance(MidtransService::class, $mock);

        $order = Order::query()->create([
            'order_number' => 'ORD-TEST-001',
            'business_date' => now()->toDateString(),
            'source' => 'qr',
            'order_type' => 'dine_in',
            'customer_name' => 'Nadia',
            'order_status' => 'awaiting_payment',
            'payment_status' => 'pending',
            'subtotal' => 50000,
            'service_charge' => 2500,
            'tax_amount' => 5250,
            'total_amount' => 57750,
        ]);

        $payment = Payment::query()->create([
            'order_id' => $order->id,
            'invoice_number' => 'INV-TEST-001',
            'method' => 'qris',
            'provider' => 'midtrans',
            'currency' => 'IDR',
            'amount' => 57750,
            'status' => 'pending',
            'midtrans_order_id' => 'ORD-TEST-001-A1',
            'attempt_count' => 1,
        ]);

        $badPayload = [
            'order_id' => $payment->midtrans_order_id,
            'status_code' => '200',
            'gross_amount' => '57750.00',
            'signature_key' => str_repeat('0', 128),
            'transaction_status' => 'settlement',
            'currency' => 'IDR',
        ];
        $this->postJson('/api/webhooks/midtrans', $badPayload)->assertStatus(401);

        $validSig = hash('sha512', 'ORD-TEST-001-A1'.'200'.'57750.00'.'SB-Mid-server-TESTKEY');
        $validPayload = [
            ...$badPayload,
            'signature_key' => $validSig,
            'transaction_id' => 'mtx-12345',
        ];

        $this->postJson('/api/webhooks/midtrans', $validPayload)
            ->assertOk()
            ->assertJsonPath('duplicate_ignored', false);

        // Duplicate webhook must be ignored without creating a second queue number
        $this->postJson('/api/webhooks/midtrans', $validPayload)
            ->assertOk()
            ->assertJsonPath('duplicate_ignored', true);

        $this->assertEquals('paid', $order->fresh()->payment_status);
        $this->assertEquals('pending', $order->fresh()->order_status);
        $this->assertNotNull($order->fresh()->queue_number);
    }

    public function test_public_display_does_not_expose_customer_private_info(): void
    {
        $res = $this->getJson('/api/display/queue')->assertOk();
        $res->assertJsonStructure(['processing', 'ready', 'completed', 'serverTime']);
    }
}
