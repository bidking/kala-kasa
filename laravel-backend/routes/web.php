<?php

use Illuminate\Support\Facades\Route;

Route::get('/', fn () => response()->json([
    'service' => 'Kala Rasa Laravel 12 API',
    'status' => 'ok',
    'health' => '/api/health',
]));
