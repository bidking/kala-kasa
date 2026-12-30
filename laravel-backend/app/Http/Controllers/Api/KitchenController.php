<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\ApiTransformer;
use App\Models\Order;
use App\Services\OrderService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class KitchenController extends Controller
{
    public function __construct(private readonly OrderService $orderService) {}

    public function orders(): JsonResponse
    {
        $orders = Order::query()
            ->whereIn('order_status', ['pending', 'processing', 'ready'])
            ->orderBy('created_at')
            ->get();

        return response()->json([
            'orders' => $orders->map(fn ($o) => ApiTransformer::order($o)),
        ]);
    }

    public function show(string $id): JsonResponse
    {
        $order = Order::query()->findOrFail($id);
        return response()->json(['order' => ApiTransformer::order($order)]);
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
            'status' => ['required', 'in:processing,ready,cancelled'],
            'note' => ['nullable', 'string', 'max:255'],
        ]);

        $order = Order::query()->findOrFail($id);
        $updated = $this->orderService->transitionStatus(
            $order,
            $data['status'],
            $request->user(),
            $data['note'] ?? null
        );

        return response()->json(['order' => ApiTransformer::order($updated)]);
    }
}
