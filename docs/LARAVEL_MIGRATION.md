# Kala Rasa — Migrasi Backend Express → Laravel 12

## Status Lingkungan Saat Ini (Transparan)
Container AI Studio Build saat ini hanya menyediakan **Node.js v22.24.0** (tanpa PHP 8.2+, Composer, MySQL 8, atau Docker). Sesuai **Migration Safety Rule #18**, backend Express (`backend/`) **tidak dihapus** agar preview aplikasi Kala Rasa tetap berjalan.

Seluruh source backend **Laravel 12 + MySQL 8 + Sanctum + Reverb + Midtrans** telah dibuat lengkap di folder **`laravel-backend/`** dan siap dipasang, diuji, lalu dijalankan di lingkungan PHP 8.2+ / VPS.

## 1. Pemetaan Endpoint (Express → Laravel 12)

| Modul | Express (Saat Ini) | Laravel 12 (`laravel-backend/`) |
|---|---|---|
| Auth | `POST /api/auth/login`, `/logout`, `GET /me` | `POST /api/auth/login`, `/logout`, `GET /api/auth/me` (Sanctum) |
| Menu Publik | `GET /api/menu`, `/tables/by-token/:token` | `GET /api/menu`, `GET /api/categories`, `GET /api/tables/{token}/menu` |
| Order QR | `POST /api/orders`, `GET /api/orders/number/:no` | `POST /api/customer/orders`, `GET /api/customer/orders/{orderNumber}` |
| Retry Bayar | `POST /api/orders/:id/retry-payment` | `POST /api/customer/orders/{orderNumber}/payments` |
| Midtrans Webhook | `POST /api/webhooks/midtrans` | `POST /api/webhooks/midtrans` (SHA512 + Core API + DB Lock) |
| Waiter / POS | `GET/POST /api/orders`, `/:id/assign`, `/:id/status` | `GET /api/waiter/dashboard`, `GET/POST /api/waiter/orders`, `PATCH /:id/assign`, `PATCH /:id/status`, `POST /:id/deliver` |
| Kitchen (KDS) | `GET /api/kitchen/orders`, `PATCH /api/orders/:id/status` | `GET /api/kitchen/orders`, `GET /api/kitchen/orders/{id}`, `PATCH /api/kitchen/orders/{id}/status` |
| Display TV | `GET /api/display/queue` | `GET /api/display/queue`, `GET /api/display/orders` (tanpa data pribadi) |
| Admin | `/api/admin/*` | `/api/admin/*` + `GET/PUT /api/admin/settings` |
| Realtime | Express `ws` (`/ws`) | **Laravel Reverb** (`private-waiter.orders`, `private-kitchen.orders`, `private-customer.orders.{orderNumber}`, `restaurant.display`) |

## 2. Tabel MySQL 8 (16 Tabel Domain + Sanctum + Queue)
`roles`, `permissions`, `permission_role`, `users`, `personal_access_tokens`, `categories`, `products`, `product_variants`, `tables`, `restaurant_settings`, `orders`, `order_items`, `queue_numbers`, `order_status_histories`, `payments`, `payment_attempts`, `payment_webhooks`, `inventory_transactions`, `jobs`, `failed_jobs`, `cache`.

Semua nominal uang memakai tipe `DECIMAL(14, 2)` (tanpa floating-point).

## 3. Instalasi & Pengujian di Mesin Lokal / VPS (PHP 8.2+ & MySQL 8)
```bash
cd laravel-backend
cp .env.example .env
composer install
php artisan key:generate
php artisan install:api     # bila belum ada file kernel Sanctum/bootstrap tambahan
php artisan migrate --seed
php artisan test
```

Menjalankan layanan secara lokal:
```bash
php artisan serve --port=8000
php artisan reverb:start --port=8080
php artisan queue:work
php artisan schedule:work
```

## 4. Produksi dengan Docker Compose + Nginx
```bash
cd laravel-backend
cp .env.example .env
# Lengkapi DB_*, REVERB_*, CORS_ALLOWED_ORIGINS, dan MIDTRANS_*
docker compose up -d --build
docker compose exec laravel-api php artisan migrate --seed --force
```
Aktifkan HTTPS/WSS melalui Certbot/TLS reverse proxy di depan Nginx, dan jadwalkan `docker/backup-mysql.sh` di cron harian VPS.

## 5. Checklist Pengalihan Frontend & Pensiun Express
1. Pasang `laravel-echo` & `pusher-js` di `frontend/` saat siap terhubung ke Reverb.
2. Ubah `VITE_API_BASE_URL=https://api.domain-anda.com/api` dan `VITE_REVERB_*` di `frontend/.env` / Vercel.
3. Jalankan seluruh pengujian E2E (QR order → Midtrans Sandbox → webhook → KDS → TV Display → Waiter selesai, serta walk-in POS).
4. Setelah 100% terverifikasi terhadap Laravel 12 + MySQL + Reverb, hapus folder `backend/` (Express lama).
