# Kala Rasa — QR Ordering & POS System

Struktur direktori sudah dipisahkan agar **Frontend** dapat di-deploy langsung ke **Vercel** dan **Backend** ke **VPS**.

```text
├── frontend/          # Deploy ke Vercel (Root Directory: frontend)
│   ├── index.html
│   ├── public/
│   ├── src/           # React 19 + TypeScript + Tailwind (semua 5 modul UI)
│   ├── vercel.json    # Rewrite SPA & header keamanan
│   ├── vite.config.ts
│   ├── tsconfig.json
│   ├── package.json
│   └── .env.example
├── backend/           # Deploy ke VPS (berdiri sendiri)
│   ├── server.ts      # Express API + WebSocket (/ws) + Webhook Midtrans
│   ├── store.ts       # Penyimpanan JSON (backend/data/store.json)
│   ├── services/      # Integrasi Midtrans Snap & Core API
│   ├── types/         # Salinan domain.ts agar backend mandiri di VPS
│   ├── data/
│   ├── tsconfig.json
│   ├── package.json
│   └── .env.example
├── docs/              # Referensi desain (Google Stitch)
├── package.json       # Runner lokal gabungan (dev & build di port 3000)
├── vite.config.ts
└── tsconfig.json
```

## Deploy Frontend ke Vercel
1. Import repository ke Vercel.
2. Atur **Root Directory** ke `frontend`.
3. Isi Environment Variables sesuai `frontend/.env.example`:
   - `VITE_API_BASE_URL` (contoh: `https://api.domain-anda.com`)
   - `VITE_WS_URL` (contoh: `wss://api.domain-anda.com/ws`)
   - `VITE_MIDTRANS_CLIENT_KEY` (Public Client Key saja)
   - `VITE_MIDTRANS_IS_PRODUCTION` (`false` untuk Sandbox, `true` untuk Production)
4. Deploy. `frontend/vercel.json` otomatis menangani rewrite SPA.

## Deploy Backend ke VPS
1. Salin folder `backend/` ke VPS (membutuhkan Node.js 22+ agar `node server.ts` berjalan langsung).
2. Salin `backend/.env.example` menjadi `backend/.env` dan lengkapi nilainya, termasuk `CORS_ORIGIN` (domain Vercel) dan kredensial Midtrans.
3. Jalankan:
   ```bash
   cd backend
   npm install
   npm start
   ```
4. Arahkan reverse proxy (Nginx) HTTPS ke port `3000` dengan dukungan upgrade WebSocket pada path `/ws`, lalu daftarkan `https://api.domain-anda.com/api/webhooks/midtrans` sebagai **Payment Notification URL** di Midtrans Dashboard.

## Jalankan Lokal (Gabungan)
```bash
npm install
npm run dev
```
> Catatan: Bila mengubah tipe data bersama, samakan `frontend/src/types/domain.ts` dan `backend/types/domain.ts`.
