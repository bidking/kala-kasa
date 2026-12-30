<?php

use App\Http\Controllers\Api\Admin\AdminController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\CustomerController;
use App\Http\Controllers\Api\DisplayController;
use App\Http\Controllers\Api\KitchenController;
use App\Http\Controllers\Api\PaymentController;
use App\Http\Controllers\Api\WaiterController;
use Illuminate\Support\Facades\Route;

// Health check
Route::get('/health', fn () => response()->json(['status' => 'ok', 'service' => 'kala-rasa-laravel']));

// Authentication (Sanctum)
Route::prefix('auth')->group(function () {
    Route::post('/login', [AuthController::class, 'login']);
    Route::middleware('auth:sanctum')->group(function () {
        Route::post('/logout', [AuthController::class, 'logout']);
        Route::get('/me', [AuthController::class, 'me']);
    });
});

// Public Customer QR Ordering & TV Display
Route::get('/menu', [CustomerController::class, 'menu']);
Route::get('/categories', [CustomerController::class, 'categories']);
Route::get('/tables', [CustomerController::class, 'tables']);
Route::get('/tables/{token}/menu', [CustomerController::class, 'tableMenu']);
Route::post('/customer/orders', [CustomerController::class, 'storeOrder']);
Route::get('/customer/orders/{orderNumber}', [CustomerController::class, 'showOrder']);
Route::post('/customer/orders/{orderNumber}/payments', [CustomerController::class, 'retryPayment']);

Route::get('/display/queue', [DisplayController::class, 'queue']);
Route::get('/display/orders', [DisplayController::class, 'orders']);

// Payment gateway public config & official Midtrans webhook
Route::get('/payments/config', [PaymentController::class, 'publicConfig']);
Route::post('/webhooks/midtrans', [PaymentController::class, 'midtransWebhook']);
Route::post('/orders/{orderId}/cancel-payment', [PaymentController::class, 'cancelUnpaid']);

// Waiter & POS (Sanctum + waiter/admin role)
Route::prefix('waiter')->middleware(['auth:sanctum', 'role:waiter,admin'])->group(function () {
    Route::get('/dashboard', [WaiterController::class, 'dashboard']);
    Route::get('/orders', [WaiterController::class, 'orders']);
    Route::get('/orders/{id}', [WaiterController::class, 'show']);
    Route::post('/orders', [WaiterController::class, 'store']);
    Route::post('/orders/{id}/call', [WaiterController::class, 'call']);
    Route::patch('/orders/{id}/assign', [WaiterController::class, 'assign']);
    Route::patch('/orders/{id}/status', [WaiterController::class, 'updateStatus']);
    Route::post('/orders/{id}/deliver', [WaiterController::class, 'deliver']);
});

// Kitchen Display System (Sanctum + kitchen/admin role)
Route::prefix('kitchen')->middleware(['auth:sanctum', 'role:kitchen,admin'])->group(function () {
    Route::get('/orders', [KitchenController::class, 'orders']);
    Route::get('/orders/{id}', [KitchenController::class, 'show']);
    Route::post('/orders/{id}/call', [KitchenController::class, 'call']);
    Route::patch('/orders/{id}/status', [KitchenController::class, 'updateStatus']);
});

// Backoffice / Admin (Sanctum + admin role)
Route::prefix('admin')->middleware(['auth:sanctum', 'role:admin'])->group(function () {
    Route::get('/dashboard', [AdminController::class, 'dashboard']);
    Route::get('/reports', [AdminController::class, 'reports']);
    Route::get('/transactions', [AdminController::class, 'transactions']);
    Route::get('/roles', [AdminController::class, 'roles']);
    Route::get('/users', [AdminController::class, 'users']);
    Route::post('/users', [AdminController::class, 'storeUser']);
    Route::patch('/users/{id}', [AdminController::class, 'updateUser']);
    Route::get('/categories', [AdminController::class, 'categories']);
    Route::post('/categories', [AdminController::class, 'storeCategory']);
    Route::patch('/categories/{id}', [AdminController::class, 'updateCategory']);
    Route::delete('/categories/{id}', [AdminController::class, 'deleteCategory']);
    Route::post('/products', [AdminController::class, 'storeProduct']);
    Route::patch('/products/{id}', [AdminController::class, 'updateProduct']);
    Route::delete('/products/{id}', [AdminController::class, 'deleteProduct']);
    Route::post('/tables', [AdminController::class, 'storeTable']);
    Route::patch('/tables/{id}', [AdminController::class, 'updateTable']);
    Route::post('/tables/{id}/regenerate-qr', [AdminController::class, 'regenerateQr']);
    Route::delete('/tables/{id}', [AdminController::class, 'deleteTable']);
    Route::get('/settings', [AdminController::class, 'settings']);
    Route::put('/settings', [AdminController::class, 'updateSettings']);
});
