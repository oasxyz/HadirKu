# HadirKu

**Sistem Informasi Praktikum — Presensi Praktikum Berbasis Mobile**

![Expo SDK](https://img.shields.io/badge/Expo-SDK%2057-000020?logo=expo&logoColor=white)
![React Native](https://img.shields.io/badge/React%20Native-0.86-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178C6?logo=typescript&logoColor=white)
![Backend](https://img.shields.io/badge/Backend-Vercel%20Serverless-000000?logo=vercel&logoColor=white)
![Platform](https://img.shields.io/badge/Platform-Android-blue)

Aplikasi mobile untuk mencatat kehadiran praktikum di laboratorium, lengkap dengan pengelolaan
denda keterlambatan dan pembayaran melalui payment gateway.

## Tentang

HadirKu memindahkan proses presensi praktikum manual ke satu aplikasi mobile. Alur umumnya:

```
Aslab atur lab & distribusi kelas  →  Asprak buka sesi  →
Praktikan presensi dengan lokasi  →  Keterlambatan → denda otomatis  →
Praktikan bayar via Midtrans  →  Asprak tutup sesi & lihat rekap
```

Aplikasi mendukung tiga peran:

| Peran | Kegiatan utama |
| --- | --- |
| **Aslab** | CRUD lab, bulk insert praktikan/asprak (CSV), pindah kelas top-down, atur radius & grace period, dashboard keuangan |
| **Asprak** | Buka/tutup sesi di lab tanggung jawabnya, pantau presensi, kelola pengajuan izin |
| **Praktikan** | Presensi berbasis lokasi, ajukan izin, bayar denda, lihat riwayat |

## Fitur Sprint 4 (Terbaru)

1. **Role Aslab** — CRUD lab, bulk insert via CSV, perpindahan praktikan antar kelas
2. **Dashboard Keberlangsungan Lab** — statistik, histori keuangan denda, filter harian/mingguan/bulanan
3. **Pengelolaan Sesi oleh Asprak** — buka/tutup sesi pada lab tanggung jawab saja
4. **Perhitungan Keterlambatan & Denda** — grace period konfigurabel, 1 kejadian = 1 tagihan
5. **Payment Gateway (Midtrans Sandbox)** — via backend Vercel Serverless Functions
6. **Push Notification + Deep Linking** — klik notif → langsung ke halaman relevan
7. **AI Analisis Sentimen Alasan Izin** — label `positif`/`netral`/`negatif` sebagai bantuan Asprak
8. **Perbaikan dari Sprint 3** — auto-hapus sesi selesai, floating button presensi, keyboard-aware form

Rincian lengkap: [docs/SRS Sprint 4.md](docs/SRS%20Sprint%204.md).

## Tech Stack

### Mobile (folder root `src/`)

| Lapisan | Teknologi |
| --- | --- |
| Framework | Expo SDK 57 |
| UI | React Native 0.86 + React 19 |
| Navigasi | Expo Router (Stack + Tabs) |
| Bahasa | TypeScript 6 (strict) |
| Autentikasi | Firebase Authentication (React Native Firebase) + Google Sign-In |
| Data | Cloud Firestore (real-time listener) |
| Notifikasi | Firebase Cloud Messaging via `@react-native-firebase/messaging` + `expo-notifications` |
| Lokasi | `expo-location` + `react-native-maps` |
| Kamera | `expo-camera` (QR) |
| Payment | WebView ke Midtrans Snap Sandbox (`expo-web-browser`) |
| AI | API Gemini via `src/services/ai.ts` |

### Backend (folder `backend-vercel/`)

| Komponen | Teknologi |
| --- | --- |
| Runtime | Vercel Serverless Functions (region `sin1` Singapore) |
| Bahasa | TypeScript |
| Firebase | `firebase-admin` 13 (verifyIdToken, Firestore write) |
| Payment | `midtrans-client` 1.4 (Snap Sandbox) |
| Cron | cron-job.org eksternal, header `x-cron-secret` |

Endpoint yang tersedia:
- `POST /api/midtrans-create` — buat Snap token untuk tagihan
- `POST /api/midtrans-webhook` — terima notifikasi status pembayaran
- `POST /api/cleanup-sessions` — hapus sesi selesai (cron 6 jam)
- `POST /api/refresh-fine-status` — sinkronisasi status denda
- `POST /api/sinkron-akun` — sinkronisasi data akun

## Struktur Proyek

```
HadirKu/
├── src/                        # APLIKASI MOBILE
│   ├── app/                    # Route dan layar (Expo Router)
│   ├── components/             # Komponen bersama (ui.tsx, dll)
│   ├── constants/              # Tema, warna, spasi
│   ├── context/                # Provider state global
│   ├── data/                   # Data referensi
│   ├── hooks/                  # Custom hooks
│   ├── services/               # firebase.ts, ai.ts, payment.ts, notifications.ts
│   ├── types/                  # Tipe entitas dan state
│   └── utils/                  # Format tanggal/jam, generator kode sesi
├── backend-vercel/             # BACKEND SERVERLESS
│   ├── api/                    # Endpoint HTTP
│   ├── lib/                    # firebase-admin, midtrans client
│   └── vercel.json             # Konfigurasi region & function
├── docs/                       # SRS Sprint 2, 3, 4 + pembagian tugas
├── scripts/                    # Seeder uji & helper
├── plugins/                    # Config plugin Expo (Firebase BoM)
├── assets/                     # Gambar, font
├── app.json                    # Konfigurasi Expo
├── eas.json                    # Konfigurasi EAS Build
├── firestore.rules             # Security rules Firestore
├── google-services.json        # Config Firebase Android (di-commit untuk tim)
└── .env.local.example          # Template environment variables
```

Setiap berkas di `src/app/` adalah layar. Kode non-route diletakkan di luar folder tersebut.

---

## Prasyarat

Pastikan sudah terpasang di laptop:

| Kebutuhan | Versi minimal | Catatan |
| --- | --- | --- |
| **Node.js** | 22.11 LTS | Beserta `npm` |
| **Git** | 2.40+ | Clone & branch |
| **Android Studio** (opsional) | — | Hanya jika ingin emulator; alternatif: HP Android fisik |
| **Akun Expo** | gratis | Daftar di https://expo.dev untuk EAS build |
| **Akun Vercel** | gratis (Hobby) | Untuk deploy backend; https://vercel.com |
| **Akun Firebase** | sudah dibuat PM | Project `hadirku-8aa3e`, config di-share PM |
| **Akun Midtrans** | sandbox | Hanya dibutuhkan PM untuk ambil Server Key & Client Key |

### Akses yang perlu diminta ke PM

- `google-services.json` (sudah ada di repo)
- `.env.local` untuk aplikasi (berisi API key AI, base URL backend, Midtrans Client Key)
- Link APK development build (jika tidak mau build sendiri)
- Invite ke project Vercel (jika ingin deploy sendiri)

---

## Instalasi — Aplikasi Mobile

### 1. Clone repo & install dependency

```powershell
git clone https://github.com/oasxyz/HadirKu.git
cd HadirKu
npm install
```

### 2. Siapkan environment variables

Salin template dan isi dari PM:

```powershell
Copy-Item .env.local.example .env.local
```

Isi `.env.local` (minta nilai ke PM):

```
EXPO_PUBLIC_AI_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai
EXPO_PUBLIC_AI_API_KEY=<minta ke PM>
EXPO_PUBLIC_AI_MODEL=gemini-flash-lite-latest
EXPO_PUBLIC_MIDTRANS_CLIENT_KEY=SB-Mid-client-xxxxx
EXPO_PUBLIC_MIDTRANS_IS_PRODUCTION=false
EXPO_PUBLIC_VERCEL_BASE_URL=https://hadirku-backend.vercel.app
```

> **Penting:** `.env.local` TIDAK boleh di-commit (sudah masuk `.gitignore`).

### 3. Pastikan `google-services.json` ada di root

Berkas ini sudah di-commit. Jangan ganti dengan project Firebase milik sendiri.

### 4. Pasang APK Development Client di HP

Pilih salah satu cara:

**A. Pasang APK dari PM** (paling cepat) — minta link, install di HP Android, izinkan "Install unknown apps".

**B. Build sendiri via EAS** (butuh akun Expo, memakan ~15 menit):

```powershell
npx eas-cli@latest login
npx eas-cli@latest build --profile development --platform android
```

Tunggu di dashboard EAS, lalu scan QR untuk install ke HP.

> **Kenapa pakai dev client?** Sprint 2+ pakai modul native (Firebase, Google Sign-In, Maps). Expo Go **tidak akan jalan**.

### 5. Jalankan Metro dev server

```powershell
npx expo start --dev-client
```

Kalau HP tidak bisa connect ke Metro (WiFi beda / firewall):

```powershell
npx expo start --dev-client --tunnel
```

Lalu buka APK dev client di HP → scan QR atau pilih server yang muncul.

### 6. Perintah pendukung

```powershell
npx tsc --noEmit         # cek tipe TypeScript
npx expo-doctor          # periksa konfigurasi
npx expo install --fix   # selaraskan versi paket dengan SDK
npm run lint             # ESLint
npm test                 # Jest
npx expo start --clear   # restart dengan cache bersih
```

---

## Instalasi — Backend Vercel

Hanya PM atau programmer yang ingin testing endpoint secara lokal yang perlu ini.

### 1. Masuk folder backend & install

```powershell
cd backend-vercel
npm install
```

### 2. Siapkan `.env.local` backend

Minta ke PM, isi akan berbentuk:

```
MIDTRANS_SERVER_KEY=SB-Mid-server-xxxxx
MIDTRANS_CLIENT_KEY=SB-Mid-client-xxxxx
MIDTRANS_IS_PRODUCTION=false

FIREBASE_PROJECT_ID=hadirku-8aa3e
FIREBASE_CLIENT_EMAIL=firebase-adminsdk-xxxx@hadirku-8aa3e.iam.gserviceaccount.com
FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"

CRON_SECRET=<rahasia cron>
ALLOWED_ORIGIN=*
```

> **Server Key berbeda dengan Client Key.** Server Key HANYA di backend (`.env.local` backend atau Vercel Dashboard), **jangan pernah** ditaruh di `.env.local` aplikasi mobile.

### 3. Deploy ke Vercel

```powershell
npx vercel login
npx vercel link                  # hubungkan ke project di dashboard
npx vercel deploy --prod         # deploy production
```

Atau aktifkan auto-deploy via GitHub integration di Vercel Dashboard (setiap push ke `main` → auto deploy).

### 4. Testing endpoint lokal (opsional)

```powershell
npx vercel dev
```

Catatan Windows: kalau muncul error `EPERM symlink`, jalankan PowerShell sebagai Administrator atau aktifkan **Windows Developer Mode** (Settings → System → For developers).

### 5. Set environment variables di Vercel Dashboard

Untuk production, isi 7 variable yang sama di Vercel Dashboard → Project → Settings → Environment Variables, lalu **Redeploy** agar efektif.

---

## Deploy Checklist (per rilis)

Sebelum demo:

- [ ] `.env.local` aplikasi punya `EXPO_PUBLIC_VERCEL_BASE_URL` yang benar
- [ ] Vercel env vars lengkap (7 variabel) dan redeploy
- [ ] Midtrans Server Key & Client Key terisi benar (bukan Signature Key)
- [ ] `firestore.rules` sudah di-deploy ke Firebase
- [ ] APK development dibagikan ke penguji
- [ ] Cron `/api/cleanup-sessions` di cron-job.org aktif

---

## Aturan Tim

- Setiap fitur di branch `feature/<nama>`. Jangan push langsung ke `main`.
- Format commit: `git commit -m "feat(scope): deskripsi"`. Satu commit satu perubahan.
- Kerjakan hanya berkas milik PIC masing-masing (lihat `docs/Pembagian SRS Sprint 4.md`).
- `src/app/_layout.tsx`: edit hanya di blok komentar SRS sendiri, `import` tetap di paling atas.
- Butuh tipe data, koleksi Firestore, atau paket baru: lapor PM dulu.
- Pasang paket **hanya** dengan `npx expo install <nama-paket>` (bukan `npm install`).
- Jangan menamai komponen `Text`, `View`, `Image`, atau `Button`.
- **JANGAN COMMIT**: `.env.local`, `node_modules/`, `service-account.json`, atau key apa pun.

## Tim

- **PM:** Varissa Nabila Kifli
- **PIC A:** Yoas
- **PIC B:** Annis Fakhiroh Akbar
- **PIC C:** Yustinus Hendi Setyawan

## Lisensi

Dikembangkan untuk Praktikum Pemrograman dan Pengembangan Kualitas Perangkat Lunak.
Lihat [LICENSE](./LICENSE).
