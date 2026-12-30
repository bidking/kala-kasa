<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\ApiTransformer;
use App\Models\Order;
use App\Services\PaymentService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PaymentController extends Controller
{
    public function __construct(private readonly PaymentService $paymentService) {}

    public function publicConfig(): JsonResponse
    {
        return response()->json([
            'isConfigured' => config('midtrans.server_key') !== '',
            'isProduction' => (bool) config('midtrans.is_production'),
            'hasSignatureKey' => config('midtrans.signature_key') !== '',
            'hasNotificationUrl' => config('midtrans.notification_url') !== '',
            'hasClientKey' => config('midtrans.client_key') !== '',
        ]);
    }

    public function midtransWebhook(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'order_id' => ['required', 'string'],
            'status_code' => ['required', 'string'],
            'gross_amount' => ['required', 'string'],
            'signature_key' => ['required', 'string'],
            'transaction_status' => ['required', 'string'],
            'transaction_id' => ['nullable', 'string'],
            'fraud_status' => ['nullable', 'string'],
            'payment_type' => ['nullable', 'string'],
            'currency' => ['nullable', 'string'],
        ]);

        $result = $this->paymentService->handleMidtransWebhook($validated);
        $httpStatus = $result['http_status'] ?? 200;
        unset($result['http_status']);

        if (isset($result['order']) && $result['order'] instanceof Order) {
            $result['order'] = ApiTransformer::order($result['order']);
        }

        return response()->json($result, $httpStatus);
    }

    public function cancelUnpaid(string $orderId): JsonResponse
    {
        $order = Order::query()->findOrFail($orderId);
        $cancelled = $this->paymentService->cancelUnpaidOrder($order);

        return response()->json(['order' => ApiTransformer::order($cancelled)]);
    }
}
