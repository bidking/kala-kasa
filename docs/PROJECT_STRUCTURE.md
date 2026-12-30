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

## Diagram

```mermaid
flowchart LR
    U[Pengguna / Browser] --> FE[Frontend React + Vite\n:5173]
    FE -->|HTTP API| API[Laravel API\nSanctum :8000]
    API <--> |baca / tulis| DB[(MySQL :3306)]
    API -->|Snap / status| MT[Midtrans]
    MT -.->|webhook| API
    API -->|broadcast| RV[Laravel Reverb :8080]
    RV -.->|perlu integrasi client frontend| FE
```

Berkas sumber draw.io yang dapat diedit: [kala-rasa-flow.drawio](diagrams/kala-rasa-flow.drawio). Buka di [draw.io](https://app.diagrams.net/) jika ingin mengubah diagram. Garis putus-putus menuju frontend menandai bahwa client frontend belum diarahkan ke Reverb; `realtime.ts` masih membaca `VITE_WS_URL` dan nilai contoh saat ini kosong.

## Port lokal

| Layanan | Port | Proses |
|---|---:|---|
| Frontend Vite | `5173` | `frontend/` |
| Laravel API | `8000` | `laravel-backend/` |
| Laravel Reverb | `8080` | `laravel-backend/` |
| MySQL | `3306` (umum) | Server MySQL lokal |

Rincian langkah start, konfigurasi, dan stop ada di [README utama](../README.md).
