# Kala Rasa — QR Ordering & POS

Aplikasi pemesanan QR dan POS restoran. Runtime utama saat ini memakai **React + Vite** untuk frontend dan **Laravel 12** untuk API. Folder Express lama masih ada di repository sebagai kode migrasi/legacy.

## Struktur repository

| Folder/file | Isi |
|---|---|
| `frontend/` | React 19, TypeScript, Tailwind CSS, Vite, dan konfigurasi URL API frontend. |
| `laravel-backend/` | Laravel 12 API, autentikasi Sanctum, MySQL, Midtrans, dan Laravel Reverb. |
| `backend/` | Backend Node.js/Express lama; bukan API Laravel yang dipakai oleh setup lokal di bawah. |
| `src/`, `server.ts`, `public/`, `index.html`, `package.json` di root | Artefak aplikasi/runner lama yang masih tersimpan di repository. Untuk menjalankan aplikasi sekarang, gunakan folder `frontend/` dan `laravel-backend/`. |
| `docs/` | Catatan migrasi, struktur proyek, dan diagram arsitektur. |

Rincian struktur ada di [docs/PROJECT_STRUCTURE.md](docs/PROJECT_STRUCTURE.md). Flowchart proses pengguna end-to-end yang bisa diedit tersedia di [file draw.io](docs/diagrams/kala-rasa-flow.drawio).

```mermaid
flowchart LR
    U[Pengguna / Browser] --> FE[Frontend React + Vite<br/>:5173]
    FE -->|HTTP API| API[Laravel API\nSanctum :8000]
    API <-->|baca / tulis| DB[(MySQL :3306)]
    API -->|Snap / status| MT[Midtrans]
    MT -.->|webhook| API
    API -->|broadcast| RV[Laravel Reverb :8080]
    RV -.->|perlu integrasi client frontend| FE
```

## Flowchart end-to-end dari sisi pengguna

Flowchart draw.io editable mencakup jalur pelanggan QR, validasi dan pembayaran, login staf untuk POS/dapur/pelayan/admin, serta alur pesanan sampai selesai. Versi Mermaid di bawah tampil langsung di GitHub; sumber draw.io ada di [docs/diagrams/kala-rasa-flow.drawio](docs/diagrams/kala-rasa-flow.drawio).

```mermaid
flowchart TD
    START([Mulai: buka aplikasi / scan QR]) --> ENTRY{Pilih akses}
    ENTRY -->|Pelanggan QR| SCAN[Scan QR meja]
    SCAN --> TOKEN{Token meja valid?}
    TOKEN -->|Tidak| BADQR[Tampilkan QR tidak valid]
    BADQR --> SCAN
    TOKEN -->|Ya| MENU[Tampilkan menu meja]
    MENU --> PICK[Pilih menu dan jumlah]
    PICK --> CART[Periksa keranjang]
    CART -->|Ubah item| PICK
    CART -->|Lanjut| CHECKOUT[Isi nama dan pilih pembayaran]
    CHECKOUT --> VALIDATE[API validasi menu, stok, harga]
    VALIDATE --> AVAILABLE{Item masih tersedia?}
    AVAILABLE -->|Tidak| FIX[Tampilkan item habis]
    FIX --> PICK
    AVAILABLE -->|Ya| CREATE[Buat order menunggu pembayaran]
    CREATE --> SNAP[Buka Midtrans Snap]
    SNAP --> PAID{Pembayaran berhasil?}
    PAID -->|Gagal / kedaluwarsa| RETRY{Coba bayar lagi?}
    RETRY -->|Ya| PAYRETRY[API buat sesi pembayaran baru]
    PAYRETRY --> SNAP
    RETRY -->|Tidak| CANCEL[Batalkan transaksi]
    CANCEL --> TRACK
    PAID -->|Berhasil| WEBHOOK[Midtrans kirim webhook]
    WEBHOOK --> SIG{Signature valid?}
    SIG -->|Tidak| REJECT[Tolak notifikasi, order belum masuk dapur]
    REJECT --> TRACK
    SIG -->|Ya| CONFIRM[Tandai lunas, buat nomor antrean]
    CONFIRM --> QUEUE[Order masuk antrean KDS]
    ENTRY -->|Layar TV| TV[Buka layar antrean]
    TV --> TVVIEW[Lihat antrean dan status order]
    TVVIEW --> TVEND([Selesai: layar publik])
    ENTRY -->|Kasir / pelayan / admin / dapur| LOGIN[Login staf]
    LOGIN --> AUTH{Akun dan role valid?}
    AUTH -->|Tidak| LOGIN
    AUTH -->|Ya| ROLE{Area kerja}
    ROLE -->|Kasir| POS[Buka POS dan pilih menu]
    POS --> POSDETAIL[Pilih jenis order, meja, pembayaran]
    POSDETAIL --> POSVALID{Data dan stok valid?}
    POSVALID -->|Tidak| POS
    POSVALID -->|Ya| POSCREATE[Simpan order POS sebagai lunas]
    POSCREATE --> POSQUEUE[Order POS masuk antrean KDS]
    ROLE -->|Dapur| KDS[KDS menampilkan antrean]
    ROLE -->|Pelayan| WAITER[Pelayan pantau order]
    ROLE -->|Admin| ADMIN[Kelola menu, meja, staf, laporan]
    ADMIN --> ENDADMIN([Selesai: konfigurasi tersimpan])
    QUEUE --> KDS
    POSQUEUE --> KDS
    KDS --> COOK[Mulai proses memasak]
    COOK --> READY[Tandai pesanan siap]
    READY --> WAITER
    WAITER --> DELIVER[Antar pesanan ke meja]
    DELIVER --> COMPLETE[Tandai order selesai]
    COMPLETE --> TRACK[Pelanggan / TV lihat status order]
    TRACK --> END([Selesai])
```
Catatan realtime: Laravel dikonfigurasi untuk Reverb, sementara `frontend/src/services/realtime.ts` saat ini membaca `VITE_WS_URL` (kosong pada `.env.example`). Jadi koneksi frontend ke Reverb belum otomatis aktif hanya dengan menjalankan tiga layanan di atas.

## Prasyarat

- PHP 8.2 atau lebih baru, Composer, dan ekstensi PHP yang dibutuhkan Laravel.
- Node.js dan npm.
- MySQL yang aktif.
- Kredensial Midtrans Sandbox bila ingin mencoba alur pembayaran.

## Menjalankan lokal di Windows PowerShell

### 1. Siapkan Laravel API

```powershell
cd laravel-backend
Copy-Item .env.example .env # jalankan hanya jika file .env belum ada
composer install
php artisan key:generate
```

Atur koneksi MySQL di `laravel-backend/.env` (`DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD`). Buat database `kala_rasa`, lalu jalankan:

```powershell
php artisan migrate --seed
php artisan serve --host=127.0.0.1 --port=8000
```

Biarkan terminal ini tetap berjalan. API tersedia di `http://127.0.0.1:8000`.

### 2. Jalankan Laravel Reverb

Buka terminal PowerShell kedua:

```powershell
cd laravel-backend
php artisan reverb:start --host=127.0.0.1 --port=8080
```

Reverb diperlukan untuk broadcast realtime. Biarkan terminal ini tetap berjalan.

### 3. Jalankan frontend

Buka terminal PowerShell ketiga:

```powershell
cd frontend
Copy-Item .env.example .env # jalankan hanya jika file .env belum ada
npm install
npm run dev -- --host 127.0.0.1
```

Buka `http://127.0.0.1:5173`. Pastikan `VITE_API_BASE_URL` di `frontend/.env` menunjuk ke `http://127.0.0.1:8000`.

Jika PowerShell belum mengenali `node` atau `npm`, instal Node.js lalu buka terminal baru. Jika Node sudah terpasang tetapi belum masuk `PATH`, jalankan Vite dengan path executable Node, misalnya:

```powershell
& 'C:\Program Files\nodejs\node.exe' .\node_modules\vite\bin\vite.js --host 127.0.0.1
```

### Menghentikan dan menjalankan ulang

Tekan `Ctrl+C` di terminal layanan yang ingin dihentikan. Untuk menjalankan ulang, ulangi perintah layanan di terminal tersebut. Jalankan maksimal satu proses Vite untuk project ini pada port `5173`.

## Konfigurasi rahasia

Simpan konfigurasi lokal dalam `.env` masing-masing folder. File `.env` dan kredensial Midtrans tidak boleh dimasukkan ke Git. Gunakan `MIDTRANS_IS_PRODUCTION=false` untuk Sandbox dan isi `MIDTRANS_SERVER_KEY`, `MIDTRANS_CLIENT_KEY`, serta nilai terkait hanya dengan kredensial milik akun Anda. Nilai dalam `.env.example` adalah contoh lokal.

## Deploy

Deploy frontend dan Laravel API secara terpisah. Atur URL API, CORS, database, Reverb/WSS, dan kredensial Midtrans sesuai domain serta environment deploy. Folder Express `backend/` tidak menjadi pengganti deploy Laravel pada konfigurasi sekarang. Lihat [catatan migrasi Laravel](docs/LARAVEL_MIGRATION.md) untuk pemetaan endpoint dan detail migrasi.
