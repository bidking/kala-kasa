<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\ApiTransformer;
use App\Models\Order;
use Illuminate\Http\JsonResponse;

class DisplayController extends Controller
{
    public function queue(): JsonResponse
    {
        $processing = Order::query()
            ->whereIn('order_status', ['pending', 'processing'])
            ->orderBy('created_at')
            ->get();

        $ready = Order::query()
            ->whereIn('order_status', ['ready', 'delivering'])
            ->orderByDesc('called_at')
            ->get();

        $completed = Order::query()
            ->where('order_status', 'completed')
            ->where('updated_at', '>=', now()->subHours(4))
            ->orderByDesc('updated_at')
            ->limit(8)
            ->get();

        return response()->json([
            'processing' => $processing->map(fn ($o) => ApiTransformer::displayOrder($o)),
            'ready' => $ready->map(fn ($o) => ApiTransformer::displayOrder($o)),
            'completed' => $completed->map(fn ($o) => ApiTransformer::displayOrder($o)),
            'serverTime' => now()->toIso8601String(),
        ]);
    }

    public function orders(): JsonResponse
    {
        $orders = Order::query()
            ->whereIn('order_status', ['pending', 'processing', 'ready', 'delivering'])
            ->orderBy('created_at')
            ->get();

        return response()->json([
            'orders' => $orders->map(fn ($o) => ApiTransformer::displayOrder($o)),
            'serverTime' => now()->toIso8601String(),
        ]);
    }
}
