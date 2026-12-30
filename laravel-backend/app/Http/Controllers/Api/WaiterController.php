<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\ApiTransformer;
use App\Models\Order;
use App\Models\RestaurantTable;
use App\Services\OrderService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class WaiterController extends Controller
{
    public function __construct(private readonly OrderService $orderService) {}

    public function dashboard(): JsonResponse
    {
        $active = Order::query()
            ->whereIn('order_status', ['pending', 'processing', 'ready', 'delivering'])
            ->get();

        return response()->json([
            'incomingQr' => $active->where('source', 'qr')->where('order_status', 'pending')->count(),
            'processing' => $active->where('order_status', 'processing')->count(),
            'ready' => $active->where('order_status', 'ready')->count(),
            'delivering' => $active->where('order_status', 'delivering')->count(),
            'occupiedTables' => RestaurantTable::query()->where('status', 'occupied')->count(),
        ]);
    }

    public function orders(Request $request): JsonResponse
    {
        $query = Order::query()->orderByDesc('created_at');
        if (! $request->boolean('includeAwaiting')) {
            $query->where('order_status', '!=', 'awaiting_payment');
        }
        if ($request->filled('source')) {
            $query->where('source', $request->string('source'));
        }
        if ($request->filled('status')) {
            $query->where('order_status', $request->string('status'));
        }

        return response()->json([
            'orders' => $query->limit(200)->get()->map(fn ($o) => ApiTransformer::order($o)),
        ]);
    }

    public function show(string $id): JsonResponse
    {
        $order = Order::query()->findOrFail($id);
        return response()->json(['order' => ApiTransformer::order($order)]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'order_type' => ['required', 'in:dine_in,takeaway'],
            'table_id' => ['nullable', 'integer', 'exists:tables,id'],
            'customer_name' => ['nullable', 'string', 'max:120'],
            'notes' => ['nullable', 'string', 'max:300'],
            'payment_method' => ['required', 'in:cash,card,qris,ewallet'],
            'items' => ['required', 'array', 'min:1'],
            'items.*.product_id' => ['required', 'integer', 'exists:products,id'],
            'items.*.product_variant_id' => ['nullable', 'integer', 'exists:product_variants,id'],
            'items.*.quantity' => ['required', 'integer', 'min:1', 'max:99'],
            'items.*.notes' => ['nullable', 'string', 'max:200'],
        ]);

        $order = $this->orderService->createOrder([...$data, 'source' => 'cashier'], $request->user());

        return response()->json([
            'order' => ApiTransformer::order($order),
            'payment' => ApiTransformer::payment($order->payment),
        ], 201);
    }

    public function assign(Request $request, string $id): JsonResponse
    {
        $order = Order::query()->findOrFail($id);
        $updated = $this->orderService->assignToWaiter($order, $request->user());

        return response()->json(['order' => ApiTransformer::order($updated)]);
    }

    public function call(string $id): JsonResponse
    {
        $order = Order::query()->findOrFail($id);
        $order->forceFill(['called_at' => now()])->save();

        return response()->json(['order' => ApiTransformer::order($order)]);
    }

    public function updateStatus(Request $request, string $id): JsonResponse
    {
        $data = $request->validate([
            'status' => ['required', 'in:pending,processing,ready,delivering,completed,cancelled'],
            'note' => ['nullable', 'string', 'max:255'],
        ]);
        $order = Order::query()->findOrFail($id);
        $updated = $this->orderService->transitionStatus($order, $data['status'], $request->user(), $data['note'] ?? null);

        return response()->json(['order' => ApiTransformer::order($updated)]);
    }

    public function deliver(Request $request, string $id): JsonResponse
    {
        $order = Order::query()->findOrFail($id);
        $updated = $this->orderService->transitionStatus($order, 'delivering', $request->user(), 'Pesanan sedang diantar pelayan.');

        return response()->json(['order' => ApiTransformer::order($updated)]);
    }
}
