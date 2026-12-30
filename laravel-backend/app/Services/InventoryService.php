<?php

namespace App\Services;

use App\Models\InventoryTransaction;
use App\Models\Order;
use App\Models\Product;
use App\Models\ProductVariant;
use Illuminate\Validation\ValidationException;

class InventoryService
{
    /**
     * Deducts stock once for every tracked item in a confirmed order, with row-level locks.
     */
    public function deductForOrder(Order $order, ?int $actorUserId = null): void
    {
        $alreadyDeducted = InventoryTransaction::query()
            ->where('order_id', $order->id)
            ->where('type', 'sale')
            ->exists();

        if ($alreadyDeducted) {
            return;
        }

        $order->loadMissing('items');

        foreach ($order->items as $item) {
            if (! $item->product_id) {
                continue;
            }

            if ($item->product_variant_id) {
                $variant = ProductVariant::query()
                    ->whereKey($item->product_variant_id)
                    ->lockForUpdate()
                    ->first();

                if ($variant && $variant->stock !== null) {
                    if ($variant->stock < $item->quantity) {
                        throw ValidationException::withMessages([
                            'items' => "Stok varian {$variant->name} tidak mencukupi (tersisa {$variant->stock}).",
                        ]);
                    }
                    $variant->stock = max(0, $variant->stock - $item->quantity);
                    if ($variant->stock === 0) {
                        $variant->is_available = false;
                    }
                    $variant->save();

                    InventoryTransaction::query()->create([
                        'product_id' => $item->product_id,
                        'product_variant_id' => $variant->id,
                        'order_id' => $order->id,
                        'user_id' => $actorUserId,
                        'type' => 'sale',
                        'quantity_delta' => -$item->quantity,
                        'balance_after' => $variant->stock,
                        'note' => "Penjualan order {$order->order_number}",
                    ]);
                    continue;
                }
            }

            $product = Product::query()
                ->whereKey($item->product_id)
                ->lockForUpdate()
                ->first();

            if (! $product || $product->stock === null) {
                continue;
            }

            if ($product->stock < $item->quantity) {
                throw ValidationException::withMessages([
                    'items' => "Stok {$product->name} tersisa {$product->stock} porsi.",
                ]);
            }

            $product->stock = max(0, $product->stock - $item->quantity);
            if ($product->stock === 0) {
                $product->is_available = false;
            }
            $product->save();

            InventoryTransaction::query()->create([
                'product_id' => $product->id,
                'order_id' => $order->id,
                'user_id' => $actorUserId,
                'type' => 'sale',
                'quantity_delta' => -$item->quantity,
                'balance_after' => $product->stock,
                'note' => "Penjualan order {$order->order_number}",
            ]);
        }
    }
}
