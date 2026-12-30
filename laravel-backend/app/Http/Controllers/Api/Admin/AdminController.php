<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Http\Resources\ApiTransformer;
use App\Models\Category;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Payment;
use App\Models\Product;
use App\Models\RestaurantSetting;
use App\Models\RestaurantTable;
use App\Models\Role;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

class AdminController extends Controller
{
    public function dashboard(): JsonResponse
    {
        return response()->json($this->buildSummary(7));
    }

    public function reports(Request $request): JsonResponse
    {
        $days = max(1, min(90, (int) $request->input('days', 7)));
        return response()->json($this->buildSummary($days));
    }

    public function transactions(Request $request): JsonResponse
    {
        $query = Payment::query()->with(['order', 'webhooks', 'attempts'])->orderByDesc('created_at');
        if ($request->filled('status')) {
            $query->where('status', $request->string('status'));
        }
        if ($request->filled('from')) {
            $query->whereDate('created_at', '>=', $request->string('from'));
        }
        if ($request->filled('to')) {
            $query->whereDate('created_at', '<=', $request->string('to'));
        }

        $items = $query->limit(200)->get()->map(fn (Payment $p) => [
            'payment' => ApiTransformer::payment($p),
            'order' => $p->order ? ApiTransformer::order($p->order) : null,
            'webhooks' => $p->webhooks->map(fn ($w) => [
                'id' => (string) $w->id,
                'paymentId' => (string) $w->payment_id,
                'idempotencyKey' => $w->idempotency_key,
                'eventType' => $w->event_type,
                'signatureValid' => (bool) $w->signature_valid,
                'payloadSummary' => "{$w->event_type} / {$w->midtrans_order_id}",
                'duplicateIgnored' => (bool) $w->duplicate_ignored,
                'processedAt' => $w->processed_at?->toIso8601String(),
            ])->values()->all(),
        ]);

        return response()->json(['transactions' => $items]);
    }

    public function roles(): JsonResponse
    {
        $roles = Role::query()->with('permissions')->get()->map(fn ($r) => [
            'key' => $r->key,
            'name' => $r->name,
            'description' => $r->description ?? '',
            'permissions' => $r->permissions->pluck('key')->all(),
        ]);

        return response()->json(['roles' => $roles]);
    }

    public function users(): JsonResponse
    {
        $users = User::query()->with('role')->orderBy('name')->get()->map(fn ($u) => ApiTransformer::user($u));
        $roles = Role::query()->with('permissions')->get()->map(fn ($r) => [
            'key' => $r->key,
            'name' => $r->name,
            'description' => $r->description ?? '',
            'permissions' => $r->permissions->pluck('key')->all(),
        ]);

        return response()->json(['users' => $users, 'roles' => $roles]);
    }

    public function storeUser(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'email' => ['required', 'email', 'unique:users,email'],
            'password' => ['required', 'string', 'min:6'],
            'role' => ['required', 'in:admin,waiter,kitchen'],
        ]);

        $role = Role::query()->where('key', $data['role'])->firstOrFail();
        $user = User::query()->create([
            'role_id' => $role->id,
            'name' => $data['name'],
            'email' => strtolower($data['email']),
            'password' => Hash::make($data['password']),
            'is_active' => true,
        ]);

        return response()->json(['user' => ApiTransformer::user($user)], 201);
    }

    public function updateUser(Request $request, string $id): JsonResponse
    {
        $user = User::query()->findOrFail($id);
        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:120'],
            'role' => ['sometimes', 'in:admin,waiter,kitchen'],
            'isActive' => ['sometimes', 'boolean'],
            'password' => ['sometimes', 'string', 'min:6'],
        ]);

        if (isset($data['role'])) {
            $user->role_id = Role::query()->where('key', $data['role'])->firstOrFail()->id;
        }
        if (isset($data['name'])) {
            $user->name = $data['name'];
        }
        if (array_key_exists('isActive', $data)) {
            $user->is_active = (bool) $data['isActive'];
        }
        if (! empty($data['password'])) {
            $user->password = Hash::make($data['password']);
            $user->tokens()->delete(); // revoke existing Sanctum tokens on password change
        }
        $user->save();

        return response()->json(['user' => ApiTransformer::user($user)]);
    }

    public function categories(): JsonResponse
    {
        $categories = Category::query()->orderBy('sort_order')->get()->map(fn ($c) => [
            'id' => (string) $c->id,
            'name' => $c->name,
            'slug' => $c->slug,
            'description' => $c->description ?? '',
            'sortOrder' => $c->sort_order,
            'isActive' => (bool) $c->is_active,
        ]);
        return response()->json(['categories' => $categories]);
    }

    public function storeCategory(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:100'],
            'description' => ['nullable', 'string', 'max:300'],
            'sortOrder' => ['nullable', 'integer', 'min:0'],
            'isActive' => ['nullable', 'boolean'],
        ]);
        $c = Category::query()->create([
            'name' => $data['name'],
            'slug' => Str::slug($data['name']).'-'.strtolower(Str::random(4)),
            'description' => $data['description'] ?? '',
            'sort_order' => $data['sortOrder'] ?? 0,
            'is_active' => $data['isActive'] ?? true,
        ]);
        return response()->json(['category' => [
            'id' => (string) $c->id, 'name' => $c->name, 'slug' => $c->slug,
            'description' => $c->description, 'sortOrder' => $c->sort_order, 'isActive' => $c->is_active,
        ]], 201);
    }

    public function updateCategory(Request $request, string $id): JsonResponse
    {
        $c = Category::query()->findOrFail($id);
        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:100'],
            'description' => ['sometimes', 'nullable', 'string', 'max:300'],
            'sortOrder' => ['sometimes', 'integer', 'min:0'],
            'isActive' => ['sometimes', 'boolean'],
        ]);
        $c->update(array_filter([
            'name' => $data['name'] ?? null,
            'description' => $data['description'] ?? null,
            'sort_order' => $data['sortOrder'] ?? null,
            'is_active' => $data['isActive'] ?? null,
        ], fn ($v) => $v !== null));

        return response()->json(['category' => [
            'id' => (string) $c->id, 'name' => $c->name, 'slug' => $c->slug,
            'description' => $c->description ?? '', 'sortOrder' => $c->sort_order, 'isActive' => $c->is_active,
        ]]);
    }

    public function deleteCategory(string $id): JsonResponse
    {
        Category::query()->findOrFail($id)->delete();
        return response()->json(['ok' => true]);
    }

    public function storeProduct(Request $request): JsonResponse
    {
        $data = $request->validate([
            'categoryId' => ['required', 'integer', 'exists:categories,id'],
            'name' => ['required', 'string', 'max:150'],
            'description' => ['nullable', 'string', 'max:500'],
            'price' => ['required', 'numeric', 'min:0'],
            'imageUrl' => ['nullable', 'string', 'max:255'],
            'imageAccent' => ['nullable', 'string', 'max:20'],
            'stock' => ['nullable', 'integer', 'min:0'],
            'isAvailable' => ['nullable', 'boolean'],
            'isFeatured' => ['nullable', 'boolean'],
            'prepMinutes' => ['nullable', 'integer', 'min:1', 'max:120'],
        ]);
        $p = Product::query()->create([
            'category_id' => $data['categoryId'],
            'name' => $data['name'],
            'slug' => Str::slug($data['name']).'-'.strtolower(Str::random(4)),
            'description' => $data['description'] ?? '',
            'price' => $data['price'],
            'image_url' => $data['imageUrl'] ?? null,
            'image_accent' => $data['imageAccent'] ?? '#3D5A45',
            'stock' => $data['stock'] ?? null,
            'is_available' => $data['isAvailable'] ?? true,
            'is_featured' => $data['isFeatured'] ?? false,
            'prep_minutes' => $data['prepMinutes'] ?? 10,
        ]);
        return response()->json(['product' => ApiTransformer::product($p)], 201);
    }

    public function updateProduct(Request $request, string $id): JsonResponse
    {
        $p = Product::query()->findOrFail($id);
        $data = $request->validate([
            'categoryId' => ['sometimes', 'integer', 'exists:categories,id'],
            'name' => ['sometimes', 'string', 'max:150'],
            'description' => ['sometimes', 'nullable', 'string', 'max:500'],
            'price' => ['sometimes', 'numeric', 'min:0'],
            'imageUrl' => ['sometimes', 'nullable', 'string', 'max:255'],
            'imageAccent' => ['sometimes', 'string', 'max:20'],
            'stock' => ['sometimes', 'nullable', 'integer', 'min:0'],
            'isAvailable' => ['sometimes', 'boolean'],
            'isFeatured' => ['sometimes', 'boolean'],
            'prepMinutes' => ['sometimes', 'integer', 'min:1', 'max:120'],
        ]);
        $map = [
            'categoryId' => 'category_id', 'name' => 'name', 'description' => 'description',
            'price' => 'price', 'imageUrl' => 'image_url', 'imageAccent' => 'image_accent',
            'stock' => 'stock', 'isAvailable' => 'is_available', 'isFeatured' => 'is_featured',
            'prepMinutes' => 'prep_minutes',
        ];
        foreach ($map as $in => $col) {
            if (array_key_exists($in, $data)) {
                $p->{$col} = $data[$in];
            }
        }
        $p->save();

        return response()->json(['product' => ApiTransformer::product($p)]);
    }

    public function deleteProduct(string $id): JsonResponse
    {
        Product::query()->findOrFail($id)->delete();
        return response()->json(['ok' => true]);
    }

    public function storeTable(Request $request): JsonResponse
    {
        $data = $request->validate([
            'number' => ['required', 'string', 'max:20', 'unique:tables,number'],
            'name' => ['nullable', 'string', 'max:60'],
            'zone' => ['nullable', 'string', 'max:60'],
            'capacity' => ['required', 'integer', 'min:1', 'max:30'],
            'status' => ['nullable', 'in:available,occupied,reserved,inactive'],
        ]);
        $num = strtoupper($data['number']);
        $table = RestaurantTable::query()->create([
            'number' => $num,
            'name' => $data['name'] ?? "Meja {$num}",
            'zone' => $data['zone'] ?? 'Indoor Utama',
            'capacity' => $data['capacity'],
            'status' => $data['status'] ?? 'available',
            'qr_token' => $this->generateQrToken($num),
        ]);
        return response()->json(['table' => ApiTransformer::table($table)], 201);
    }

    public function updateTable(Request $request, string $id): JsonResponse
    {
        $table = RestaurantTable::query()->findOrFail($id);
        $data = $request->validate([
            'number' => ['sometimes', 'string', 'max:20'],
            'name' => ['sometimes', 'string', 'max:60'],
            'zone' => ['sometimes', 'string', 'max:60'],
            'capacity' => ['sometimes', 'integer', 'min:1', 'max:30'],
            'status' => ['sometimes', 'in:available,occupied,reserved,inactive'],
        ]);
        $table->update($data);
        return response()->json(['table' => ApiTransformer::table($table)]);
    }

    public function regenerateQr(string $id): JsonResponse
    {
        $table = RestaurantTable::query()->findOrFail($id);
        $table->update(['qr_token' => $this->generateQrToken($table->number)]);
        return response()->json(['table' => ApiTransformer::table($table)]);
    }

    public function deleteTable(string $id): JsonResponse
    {
        RestaurantTable::query()->findOrFail($id)->delete();
        return response()->json(['ok' => true]);
    }

    public function settings(): JsonResponse
    {
        return response()->json(['settings' => RestaurantSetting::query()->orderBy('key')->get()]);
    }

    public function updateSettings(Request $request): JsonResponse
    {
        $data = $request->validate([
            'settings' => ['required', 'array'],
            'settings.*.key' => ['required', 'string', 'max:80'],
            'settings.*.value' => ['nullable'],
            'settings.*.type' => ['nullable', 'in:string,decimal,integer,boolean,json'],
        ]);
        foreach ($data['settings'] as $item) {
            RestaurantSetting::setValue($item['key'], $item['value'], $item['type'] ?? 'string');
        }
        return response()->json(['settings' => RestaurantSetting::query()->orderBy('key')->get()]);
    }

    private function generateQrToken(string $tableNumber): string
    {
        $slug = preg_replace('/[^A-Z0-9]/', '', strtoupper($tableNumber)) ?: 'T';
        return "KR-{$slug}-".strtoupper(Str::random(8));
    }

    private function buildSummary(int $days): array
    {
        $since = now()->subDays($days - 1)->startOfDay();
        $paidOrders = Order::query()->where('payment_status', 'paid')->where('created_at', '>=', $since)->get();
        $totalRevenue = (float) $paidOrders->sum('total_amount');
        $totalOrders = Order::query()->where('created_at', '>=', $since)->count();

        $topProducts = OrderItem::query()
            ->select('product_id', 'product_name', DB::raw('SUM(quantity) as quantity_sold'), DB::raw('SUM(subtotal) as revenue'))
            ->whereHas('order', fn ($q) => $q->where('payment_status', 'paid')->where('created_at', '>=', $since))
            ->groupBy('product_id', 'product_name')
            ->orderByDesc('revenue')
            ->limit(6)
            ->get()
            ->map(fn ($row) => [
                'productId' => (string) ($row->product_id ?? ''),
                'productName' => $row->product_name,
                'quantitySold' => (int) $row->quantity_sold,
                'revenue' => (float) $row->revenue,
            ]);

        return [
            'totalTransactions' => $paidOrders->count(),
            'totalRevenue' => $totalRevenue,
            'totalOrders' => $totalOrders,
            'activeOrders' => Order::query()->whereIn('order_status', ['pending', 'processing', 'ready', 'delivering'])->count(),
            'completedOrders' => Order::query()->where('order_status', 'completed')->where('created_at', '>=', $since)->count(),
            'cancelledOrders' => Order::query()->where('order_status', 'cancelled')->where('created_at', '>=', $since)->count(),
            'qrOrderCount' => $paidOrders->where('source', 'qr')->count(),
            'cashierOrderCount' => $paidOrders->where('source', 'cashier')->count(),
            'averageOrderValue' => $paidOrders->count() > 0 ? round($totalRevenue / $paidOrders->count(), 2) : 0,
            'revenueByDay' => [],
            'topProducts' => $topProducts,
            'recentOrders' => Order::query()->orderByDesc('created_at')->limit(8)->get()->map(fn ($o) => ApiTransformer::order($o)),
        ];
    }
}
