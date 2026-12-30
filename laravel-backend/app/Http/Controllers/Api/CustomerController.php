<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\ApiTransformer;
use App\Models\Category;
use App\Models\Order;
use App\Models\Product;
use App\Models\RestaurantTable;
use App\Services\MidtransService;
use App\Services\OrderService;
use App\Services\PaymentService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class CustomerController extends Controller
{
    public function __construct(
        private readonly OrderService $orderService,
        private readonly PaymentService $paymentService,
        private readonly MidtransService $midtransService,
    ) {}

    public function categories(): JsonResponse
    {
        $categories = Category::query()->where('is_active', true)->orderBy('sort_order')->get();

        return response()->json([
            'categories' => $categories->map(fn ($c) => [
                'id' => (string) $c->id,
                'name' => $c->name,
                'slug' => $c->slug,
                'description' => $c->description ?? '',
                'sortOrder' => $c->sort_order,
                'isActive' => (bool) $c->is_active,
            ]),
        ]);
    }

    public function menu(): JsonResponse
    {
        $categories = Category::query()->where('is_active', true)->orderBy('sort_order')->get();
        $products = Product::query()->orderBy('name')->get();

        return response()->json([
            'categories' => $categories->map(fn ($c) => [
                'id' => (string) $c->id,
                'name' => $c->name,
                'slug' => $c->slug,
                'description' => $c->description ?? '',
                'sortOrder' => $c->sort_order,
                'isActive' => (bool) $c->is_active,
            ]),
            'products' => $products->map(fn ($p) => ApiTransformer::product($p)),
        ]);
    }

    public function tables(): JsonResponse
    {
        $tables = RestaurantTable::query()->orderBy('number')->get();

        return response()->json([
            'tables' => $tables->map(fn ($table) => ApiTransformer::table($table)),
        ]);
    }

    public function tableMenu(string $token): JsonResponse
    {
        $table = RestaurantTable::query()->where('qr_token', $token)->first();
        if (! $table) {
            return response()->json(['message' => 'QR meja tidak ditemukan atau sudah diganti.'], 404);
        }
        if ($table->status === 'inactive') {
            return response()->json(['message' => 'Meja ini sedang tidak aktif untuk pemesanan.'], 403);
        }

        $categories = Category::query()->where('is_active', true)->orderBy('sort_order')->get();
        $products = Product::query()->orderBy('name')->get();

        return response()->json([
            'table' => ApiTransformer::table($table),
            'categories' => $categories->map(fn ($c) => [
                'id' => (string) $c->id,
                'name' => $c->name,
                'slug' => $c->slug,
                'description' => $c->description ?? '',
                'sortOrder' => $c->sort_order,
                'isActive' => (bool) $c->is_active,
            ]),
            'products' => $products->map(fn ($p) => ApiTransformer::product($p)),
        ]);
    }

    public function storeOrder(Request $request): JsonResponse
    {
        $data = $request->validate([
            'table_token' => ['required', 'string'],
            'order_type' => ['sometimes', 'in:dine_in,takeaway'],
            'customer_name' => ['nullable', 'string', 'max:120'],
            'notes' => ['nullable', 'string', 'max:300'],
            'payment_method' => ['required', 'in:qris,ewallet'],
            'idempotency_key' => ['nullable', 'string', 'min:4', 'max:120'],
            'items' => ['required', 'array', 'min:1'],
            'items.*.product_id' => ['required', 'integer', 'exists:products,id'],
            'items.*.product_variant_id' => ['nullable', 'integer', 'exists:product_variants,id'],
            'items.*.quantity' => ['required', 'integer', 'min:1', 'max:99'],
            'items.*.notes' => ['nullable', 'string', 'max:200'],
        ]);

        $order = $this->orderService->createOrder([
            ...$data,
            'source' => 'qr',
            'order_type' => $data['order_type'] ?? 'dine_in',
        ]);

        try {
            $result = $this->paymentService->initiateSnapPayment($order, $data['payment_method']);
            return response()->json([
                'order' => ApiTransformer::order($result['order']),
                'payment' => ApiTransformer::payment($result['order']->payment),
                'snap' => $result['snap'],
            ], 201);
        } catch (\Throwable $e) {
            $fresh = $order->fresh(['items', 'payment.attempts', 'table', 'statusHistories']);
            return response()->json([
                'message' => 'Gagal menghubungkan ke Midtrans: '.$this->midtransService->redactError($e),
                'order' => ApiTransformer::order($fresh),
                'payment' => ApiTransformer::payment($fresh->payment),
                'snap' => null,
            ], 502);
        }
    }

    public function showOrder(string $orderNumber): JsonResponse
    {
        $order = Order::query()->where('order_number', strtoupper($orderNumber))->first();
        if (! $order) {
            return response()->json(['message' => 'Nomor pesanan tidak ditemukan.'], 404);
        }

        return response()->json(['order' => ApiTransformer::order($order)]);
    }

    public function retryPayment(Request $request, string $orderNumber): JsonResponse
    {
        $order = Order::query()->where('order_number', strtoupper($orderNumber))->firstOrFail();
        $result = $this->paymentService->initiateSnapPayment($order, $request->input('payment_method'));

        return response()->json([
            'order' => ApiTransformer::order($result['order']),
            'payment' => ApiTransformer::payment($result['order']->payment),
            'snap' => $result['snap'],
            'alreadyPaid' => $result['already_paid'],
        ]);
    }
}
