<?php

namespace Database\Seeders;

use App\Models\Category;
use App\Models\Permission;
use App\Models\Product;
use App\Models\RestaurantSetting;
use App\Models\RestaurantTable;
use App\Models\Role;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        $permissions = [
            'menu.manage' => 'Kelola Menu & Kategori',
            'tables.manage' => 'Kelola Meja & QR',
            'tables.view' => 'Lihat Meja',
            'users.manage' => 'Kelola Pengguna',
            'transactions.view' => 'Lihat Transaksi & Webhook',
            'reports.export' => 'Lihat Laporan Penjualan',
            'orders.view' => 'Lihat Pesanan',
            'orders.create_pos' => 'Buat Pesanan Kasir',
            'orders.assign' => 'Ambil Pesanan',
            'orders.deliver' => 'Antar Pesanan',
            'orders.complete' => 'Selesaikan Pesanan',
            'orders.manage' => 'Kelola Semua Pesanan',
            'kitchen.view' => 'Lihat KDS Dapur',
            'kitchen.process' => 'Proses Masak',
            'kitchen.ready' => 'Tandai Siap Saji',
        ];

        $permModels = [];
        foreach ($permissions as $key => $name) {
            $permModels[$key] = Permission::query()->firstOrCreate(['key' => $key], ['name' => $name]);
        }

        $roleDefs = [
            'admin' => [
                'name' => 'Administrator',
                'description' => 'Akses penuh ke menu, meja, QR, pengguna, transaksi, laporan, dan pengaturan restoran.',
                'perms' => array_keys($permissions),
            ],
            'waiter' => [
                'name' => 'Pelayan / Kasir',
                'description' => 'Mengelola pesanan masuk QR, input walk-in POS, pengantaran, dan penyelesaian pesanan.',
                'perms' => ['orders.view', 'orders.create_pos', 'orders.assign', 'orders.deliver', 'orders.complete', 'tables.view'],
            ],
            'kitchen' => [
                'name' => 'Staf Dapur',
                'description' => 'Menerima tiket KDS realtime, memasak, dan menandai pesanan siap disajikan.',
                'perms' => ['kitchen.view', 'kitchen.process', 'kitchen.ready'],
            ],
        ];

        $roleModels = [];
        foreach ($roleDefs as $key => $def) {
            $role = Role::query()->firstOrCreate(['key' => $key], [
                'name' => $def['name'],
                'description' => $def['description'],
            ]);
            $role->permissions()->sync(array_map(fn ($p) => $permModels[$p]->id, $def['perms']));
            $roleModels[$key] = $role;
        }

        $users = [
            ['name' => 'Raka Pratama', 'email' => 'admin@kalarasa.id', 'password' => 'admin123', 'role' => 'admin'],
            ['name' => 'Nadia Kusuma', 'email' => 'waiter@kalarasa.id', 'password' => 'waiter123', 'role' => 'waiter'],
            ['name' => 'Bima Saputra', 'email' => 'bima@kalarasa.id', 'password' => 'waiter123', 'role' => 'waiter'],
            ['name' => 'Chef Dimas Wijaya', 'email' => 'kitchen@kalarasa.id', 'password' => 'kitchen123', 'role' => 'kitchen'],
        ];
        foreach ($users as $u) {
            User::query()->firstOrCreate(
                ['email' => $u['email']],
                [
                    'role_id' => $roleModels[$u['role']]->id,
                    'name' => $u['name'],
                    'password' => Hash::make($u['password']),
                    'is_active' => true,
                ]
            );
        }

        RestaurantSetting::setValue('restaurant_name', 'Kala Rasa', 'string', 'Nama restoran');
        RestaurantSetting::setValue('service_charge_rate', '0.05', 'decimal', 'Tarif biaya layanan dine-in (5%)');
        RestaurantSetting::setValue('tax_rate', '0.10', 'decimal', 'Tarif PB1 (10%)');

        $cats = [
            'hidangan-utama' => ['Hidangan Utama', 'Nasi, mie, dan hidangan khas Nusantara hangat.', 1],
            'camilan-pembuka' => ['Camilan & Pembuka', 'Sajian ringan untuk berbagi di meja.', 2],
            'kopi-espresso' => ['Kopi & Espresso', 'Seduhan biji kopi pilihan dengan gula aren organik.', 3],
            'minuman-segar' => ['Minuman Segar', 'Teh rempah, jus dingin, dan racikan botanikal.', 4],
            'pencuci-mulut' => ['Pencuci Mulut', 'Penutup manis tradisional modern.', 5],
        ];
        $catModels = [];
        foreach ($cats as $slug => [$name, $desc, $order]) {
            $catModels[$slug] = Category::query()->firstOrCreate(['slug' => $slug], [
                'name' => $name,
                'description' => $desc,
                'sort_order' => $order,
                'is_active' => true,
            ]);
        }

        $products = [
            ['hidangan-utama', 'Nasi Goreng Kampung Kala', 'nasi-goreng-kampung-kala', 54000, '/src/assets/images/dish_nasi_goreng_1798596026780.jpg', '#3D5A45', 40, true, true, 12],
            ['hidangan-utama', 'Rendang Daging Melati', 'rendang-daging-melati', 78000, '/src/assets/images/dish_rendang_bowl_1798596029830.jpg', '#5C3A28', 22, true, true, 10],
            ['hidangan-utama', 'Mie Goreng Tek-Tek Jawa', 'mie-goreng-tek-tek-jawa', 48000, '/src/assets/images/dish_mie_tektek_1798596030346.jpg', '#70582E', 30, true, true, 11],
            ['hidangan-utama', 'Ayam Bakar Taliwang', 'ayam-bakar-taliwang', 68000, null, '#6B3E26', 16, true, false, 16],
            ['hidangan-utama', 'Soto Betawi Santan Ringan', 'soto-betawi-santan-ringan', 62000, null, '#7B6340', 0, false, false, 10],
            ['camilan-pembuka', 'Tahu Gejrot Cirebon', 'tahu-gejrot-cirebon', 28000, null, '#5C4D3C', null, true, false, 6],
            ['camilan-pembuka', 'Lumpia Semarang Rebung', 'lumpia-semarang-rebung', 34000, null, '#664B2C', 25, true, false, 8],
            ['kopi-espresso', 'Es Kopi Susu Gula Aren', 'es-kopi-susu-gula-aren', 32000, '/src/assets/images/dish_es_kopi_susu_1798596029116.jpg', '#4B3621', null, true, true, 4],
            ['kopi-espresso', 'Kopi Tubruk Single Origin', 'kopi-tubruk-single-origin', 26000, null, '#332924', null, true, false, 4],
            ['minuman-segar', 'Es Teh Serai Jeruk Nipis', 'es-teh-serai-jeruk-nipis', 24000, null, '#3C5944', null, true, false, 3],
            ['minuman-segar', 'Wedang Uwuh Hangat', 'wedang-uwuh-hangat', 28000, null, '#6E2D32', 30, true, false, 5],
            ['pencuci-mulut', 'Pisang Goreng Karamel', 'pisang-goreng-karamel', 38000, '/src/assets/images/dish_pisang_goreng_1798596029725.jpg', '#7C5630', 18, true, true, 8],
        ];
        foreach ($products as [$catSlug, $name, $slug, $price, $img, $accent, $stock, $avail, $featured, $prep]) {
            Product::query()->firstOrCreate(['slug' => $slug], [
                'category_id' => $catModels[$catSlug]->id,
                'name' => $name,
                'description' => $name,
                'price' => $price,
                'image_url' => $img,
                'image_accent' => $accent,
                'stock' => $stock,
                'is_available' => $avail,
                'is_featured' => $featured,
                'prep_minutes' => $prep,
            ]);
        }

        $tables = [
            ['01', 'Meja 01', 'Indoor Utama', 2, 'available', 'KR-01-A91F2C'],
            ['02', 'Meja 02', 'Indoor Utama', 4, 'available', 'KR-02-B73E4D'],
            ['03', 'Meja 03', 'Indoor Utama', 4, 'available', 'KR-03-C54A8E'],
            ['04', 'Meja 04', 'Teras Taman', 4, 'available', 'KR-04-D28B1F'],
            ['05', 'Meja 05', 'Teras Taman', 6, 'available', 'KR-05-E61C9A'],
            ['06', 'Meja 06', 'Teras Taman', 2, 'reserved', 'KR-06-F82D3B'],
            ['07', 'Meja 07', 'Ruang Tengah', 4, 'available', 'KR-07-G19E5C'],
            ['08', 'Meja 08', 'Ruang Tengah', 8, 'available', 'KR-08-H47F6D'],
        ];
        foreach ($tables as [$number, $name, $zone, $capacity, $status, $token]) {
            RestaurantTable::query()->firstOrCreate(['number' => $number], [
                'name' => $name,
                'zone' => $zone,
                'capacity' => $capacity,
                'status' => $status,
                'qr_token' => $token,
            ]);
        }
    }
}
