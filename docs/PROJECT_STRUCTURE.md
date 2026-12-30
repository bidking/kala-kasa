# Struktur Proyek Kala Rasa

Dokumen ini menjelaskan direktori yang ada di repository dan mana yang digunakan untuk menjalankan aplikasi lokal saat ini.

## Aplikasi aktif

### `frontend/`

Frontend React 19 dan TypeScript yang dijalankan dengan Vite. Konfigurasi lokal berada di `frontend/.env`; contoh variabelnya ada di `frontend/.env.example`. `VITE_API_BASE_URL` menunjuk ke Laravel API, biasanya `http://127.0.0.1:8000`.

### `laravel-backend/`

Laravel 12 REST API. Berisi route API, controller, model, migrasi dan seeder MySQL, autentikasi Sanctum, integrasi Midtrans, serta konfigurasi Laravel Reverb. File `.env` di folder ini memuat konfigurasi lokal database dan layanan.

### `docs/`

Dokumentasi migrasi Laravel, panduan struktur ini, dan diagram alur/arsitektur yang bisa diedit dengan draw.io.

## Kode lama dan file root

- `backend/` berisi backend Node.js/Express terdahulu. Jangan gunakan folder ini sebagai Laravel API.
- `src/`, `server.ts`, `public/`, `index.html`, `vite.config.ts`, dan `package.json` pada root adalah file aplikasi/runner lama yang masih disimpan.
- Setup lokal yang dijelaskan di README menggunakan `frontend/` dan `laravel-backend/` secara terpisah.

## Flowchart end-to-end

Diagram dimulai dari pengguna membuka aplikasi atau memindai QR, lalu memetakan jalur pelanggan, kasir/pelayan, dapur, dan admin sampai pesanan selesai atau transaksi dibatalkan.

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

Berkas sumber draw.io yang dapat diedit: [kala-rasa-flow.drawio](diagrams/kala-rasa-flow.drawio). Buka di [draw.io](https://app.diagrams.net/) jika ingin mengubah diagram.

Catatan realtime: Laravel dikonfigurasi untuk Reverb, sementara `frontend/src/services/realtime.ts` masih membaca `VITE_WS_URL` dan nilai contoh saat ini kosong. Jadi koneksi client frontend ke Reverb belum otomatis aktif.

## Port lokal

| Layanan | Port | Proses |
|---|---:|---|
| Frontend Vite | `5173` | `frontend/` |
| Laravel API | `8000` | `laravel-backend/` |
| Laravel Reverb | `8080` | `laravel-backend/` |
| MySQL | `3306` (umum) | Server MySQL lokal |

Rincian langkah start, konfigurasi, dan stop ada di [README utama](../README.md).
