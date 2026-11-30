# Logika HadirKu — Sumber Kebenaran

Dokumen ini merangkum **seluruh aturan bisnis yang benar-benar berjalan di kode** HadirKu per **30 November 2026** (akhir Sprint 4). Kalau ada beda antara dokumen ini dan SRS, dokumen ini menjelaskan *apa yang terjadi sekarang*; bagian [Celah](#20-celah-yang-ditemukan-perlu-diskusi) dan [Cakupan SRS](#21-cakupan-srs-sprint-14) menjelaskan *apa yang belum sesuai*.

- Disusun dari audit kode: `src/`, `firestore.rules`, `backend-vercel/`, dan SRS di `docs/`.
- Diuji dengan 195 unit test Jest (45 di antaranya khusus audit: `__tests__/audit-logika-test.ts`) dan 107 kasus uji rules di Firestore Emulator. Lihat [Bab 19](#19-hasil-pengujian).
- Empat celah merah (CELAH-01 s.d. 04) sudah diperbaiki pada 30 Nov 2026 setelah dibahas; sisanya masih menunggu diskusi.
- Hampir semua jam memakai **jam HP pengguna** (waktu lokal). Pengecualian: **jam presensi** memakai **jam server** dan dihitung rules dalam **WIB (UTC+7)**, dan cron di server juga memakai WIB.

## Daftar Isi

1. [Peran & akses](#1-peran--akses)
2. [Akun: daftar, masuk, keluar](#2-akun-daftar-masuk-keluar)
3. [Kelas praktikan, Matkul & Kelas, bulk import](#3-kelas-praktikan-matkul--kelas-bulk-import)
4. [Laboratorium](#4-laboratorium)
5. [Sesi praktikum](#5-sesi-praktikum)
6. [Presensi](#6-presensi)
7. [Izin tidak hadir](#7-izin-tidak-hadir)
8. [Status kehadiran (Rekap & Catatan)](#8-status-kehadiran-rekap--catatan)
9. [Denda](#9-denda)
10. [Pembayaran (Midtrans)](#10-pembayaran-midtrans)
11. [Notifikasi](#11-notifikasi)
12. [Peta lab](#12-peta-lab)
13. [Dashboard aslab](#13-dashboard-aslab)
14. [Tombol Absen di tab bar](#14-tombol-absen-di-tab-bar)
15. [Perkenalan & tur Hadi](#15-perkenalan--tur-hadi)
16. [Tabel angka & batas waktu](#16-tabel-angka--batas-waktu)
17. [Hak akses Firestore (rules)](#17-hak-akses-firestore-rules)
18. [Backend Vercel & cron](#18-backend-vercel--cron)
19. [Hasil pengujian](#19-hasil-pengujian)
20. [Celah yang ditemukan (perlu diskusi)](#20-celah-yang-ditemukan-perlu-diskusi)
21. [Cakupan SRS Sprint 1–4](#21-cakupan-srs-sprint-14)

---

## 1. Peran & akses

| Peran | Nilai `users.role` | Cara mendapat peran | Tab yang terlihat |
|---|---|---|---|
| Praktikan | `praktikan` | Daftar sendiri, atau dibuat aslab lewat bulk import | Beranda, Peta, **Absen** (tombol tengah), Catatan, Izin, Profil |
| Asisten praktikum (asprak) | `asprak` (alias lama `asisten`) | **Tidak bisa daftar sendiri.** Daftar dulu sebagai praktikan, lalu aslab menaikkannya lewat Bulk Import Asprak dengan NIM yang sama | Beranda, Peta, Rekap, Izin, Profil |
| Asisten lab (aslab) | `aslab` | **Tidak bisa daftar sendiri.** Hanya lewat Firebase Console atau dinaikkan aslab lain | Beranda, Dashboard, Profil |

- `asisten` (Sprint 1–3) diperlakukan sama persis dengan `asprak` di seluruh aplikasi dan rules. Tidak ada migrasi otomatis; rules hanya *mengizinkan* pemilik akun mengubah `asisten` → `asprak`.
- Aslab tidak punya tab Izin, Peta, Rekap, dan Catatan.
- Hanya aslab yang bisa membuka Kelola Lab, Matkul & Kelas, Bulk Import, dan Distribusi Praktikan (lewat Dashboard).

## 2. Akun: daftar, masuk, keluar

**Daftar (email & kata sandi)**
- Semua kolom wajib: nama, NIM, email, kata sandi, peran.
- NIM: 6–20 angka.
- Kata sandi: minimal 6 karakter.
- Peran: **selalu Praktikan** (keputusan 30 Nov 2026). Layar Daftar dan Lengkapi Profil tidak lagi menawarkan Asisten Praktikum, dan rules menolak pendaftaran mandiri sebagai `asprak`, `asisten`, maupun `aslab`.
- Praktikan memilih kelas (A1–F2) saat daftar atau di Lengkapi Profil.
- NIM **tidak** dicek unik.

**Masuk**
- Bisa dengan email & kata sandi atau akun Google.
- Akun Google yang belum punya dokumen `users` diarahkan ke **Lengkapi Profil** (nama, NIM, peran, kelas).
- Sesi login pulih sendiri saat aplikasi dibuka ulang.

**Keluar**
- Token push perangkat dihapus dari `users.pushTokens` **sebelum** keluar, supaya notifikasi akun ini tidak nyasar ke akun berikutnya di HP yang sama.

## 3. Kelas praktikan, Matkul & Kelas, bulk import

### 3.1 Kelas praktikan (`users.kelas`)
- Daftar kelas resmi: **A1, A2, B1, B2, C1, C2, D1, D2, E1, E2, F1, F2**. Teks lama seperti "Kelas a1" dikenali sebagai `A1`.
- Praktikan mengisi kelas **sendiri hanya sekali** (saat kosong). Setelah terisi, kelas hanya bisa berubah lewat:
  1. **Pengajuan pindah kelas** oleh praktikan, atau
  2. **Pindah langsung** oleh aslab.

### 3.2 Pengajuan pindah kelas (praktikan → asprak)
- Dokumen `pengajuanKelas/{uid praktikan}`, jadi **satu pengajuan aktif per praktikan**.
- Syarat mengajukan:
  - kelas tujuan berbeda dari kelas sekarang;
  - alasan minimal **10 karakter**;
  - tidak ada pengajuan yang masih `menunggu`.
- Yang berhak memutuskan (`asistenIds`): **asprak pembuat sesi yang mencantumkan praktikan itu**. Praktikan tanpa sesi sama sekali tidak bisa mengajukan, dan aplikasi menampilkan pesannya.
- Keputusan `diterima` atau `ditolak`. Bila diterima, `users.kelas` diganti dalam satu batch bersama status pengajuan.
- Notifikasi `kelas_diterima` / `kelas_ditolak` dikirim ke praktikan.
- Setelah diputuskan, praktikan boleh mengajukan lagi (dokumen ditimpa dengan status `menunggu`).
- ⚠️ Peserta sesi mendatang **tidak** ikut disinkronkan pada jalur ini. Lihat [CELAH-10](#celah-10).

### 3.3 Pindah langsung oleh aslab (Distribusi Praktikan)
- Tanpa pengajuan dan tanpa persetujuan, langsung lewat konfirmasi pop up.
- Dalam satu batch:
  1. `users.kelas` diganti ke kelas baru;
  2. uid dihapus dari `pesertaIds` sesi kelas lama yang masih `belum_dibuka` dan bertanggal **hari ini atau setelahnya**;
  3. uid ditambahkan ke `pesertaIds` sesi kelas baru dengan syarat yang sama;
  4. notifikasi `kelas_dipindah_aslab` dikirim ke praktikan.
- Sesi yang sudah dibuka atau ditutup tidak diubah; riwayat tetap di kelas lama.
- Daftar praktikan ditampilkan 12 orang per halaman.

### 3.4 Matkul & Kelas (koleksi `classes`)
- Satu dokumen = satu mata praktikum + satu kode kelas (misal "Basis Data A1"), dengan `labId` bawaan dan `asprakIds` (pengampu, boleh lebih dari satu).
- Hanya aslab yang membuat, mengubah, menutup, dan menghapus kelas.
- **Lab bawaan** sebuah kelas hanya boleh dipilih dari lab yang `subKelas`-nya memuat kode kelas itu.
- Hak kelola sesi dibaca dari `asprakIds`. Mengganti pengampu langsung berlaku ke semua sesi yang menyimpan `kelasId` kelas itu.

### 3.5 Bulk import CSV (aslab)

| Jenis | Kolom CSV |
|---|---|
| Lab | `id,namaLab,deskripsi,latitude,longitude,radiusMeter,gracePeriodMenit,dendaNominal,subKelas` |
| Praktikan | `nama,nim,email,kelas` |
| Asprak | `nama,nim,email,kelas,labId` |

- Tiap baris divalidasi lalu diberi status siap, perlu dicek, belum diputuskan, atau ditolak.
- Aslab memutuskan per baris: **Terima**, **Edit**, atau **Tolak**. Hanya baris valid yang diterima atau diedit yang disimpan, dalam satu `writeBatch`.
- NIM yang sudah ada di `users` **digabung** ke dokumen lama (merge). NIM baru dibuat dengan ID `praktikan-{nim}` atau `asprak-{nim}`.
- Asprak hasil bulk mendapat `labIds` (digabung dengan yang lama) dan `aslabParentId` = uid aslab pengunggah.
- Praktikan baru langsung dimasukkan ke `pesertaIds` sesi `belum_dibuka` kelasnya mulai hari ini.
- Setiap import mencatat log di `bulkImports`.
- ⚠️ Akun `praktikan-{nim}` **tidak pernah disambungkan** ke akun asli saat orangnya mendaftar. Lihat [CELAH-11](#celah-11).

## 4. Laboratorium

| Field | Aturan |
|---|---|
| `namaLab`, koordinat | Koordinat dari GPS saat ini atau ketuk peta. Lintang −90..90, bujur −180..180 |
| `radiusMeter` | **20–200 m** (aplikasi & rules) |
| `gracePeriodMenit` | **0–180 menit**, bawaan **15** |
| `dendaPerKelambatan` (juga disalin ke `dendaNominal`) | ≥ 0, bawaan **Rp10.000** |
| `subKelas` | Kelas A1–F2 yang boleh memakai lab ini |

- **Tambah lab** hanya oleh aslab (bottom sheet), dan ID lab tidak boleh sudah ada.
- **Ubah lab ditolak** bila sedang ada sesi `dibuka` di lab itu. Ini hanya dicek aplikasi, bukan rules ([CELAH-12](#celah-12)).
- **Hapus lab ditolak** bila ada sesi `dibuka` atau sesi `belum_dibuka` bertanggal hari ini atau setelahnya di lab itu.
- Bulk import lab tidak boleh menimpa lab yang sedang punya sesi dibuka.

## 5. Sesi praktikum

### 5.1 Siapa membuat sesi
- **Asprak** hanya untuk dirinya sendiri, dan **wajib menautkan kelas yang dia ampu** (`kelasId` dengan uid-nya di `asprakIds`). Asprak yang belum mengampu kelas apa pun tidak bisa membuat sesi.
- **Aslab** boleh membuat sesi untuk asprak mana pun (memilih "Asprak Pengajar" di formulir) atau untuk dirinya sendiri.

### 5.2 Validasi saat membuat / mengubah

| Aturan | Pesan |
|---|---|
| Jam selesai > jam mulai | "Jam selesai harus lebih lambat dari jam mulai" |
| Di dalam jam operasional **07:00–21:00** | "Sesi harus berada di jam operasional lab…" |
| Tidak di tanggal lalu, dan bila hari ini jam mulai belum lewat | "Tanggal/Jam mulai sudah lewat" |
| Pengajar tidak mengajar sesi lain yang jamnya tumpang tindih (lab mana pun) | "…sudah mengajar … Pilih jam lain." |
| Kelas yang sama tidak punya dua sesi di jam yang tumpang tindih | "…sudah membuat sesi … pilih jam lain." |
| Lab yang sama tidak dipakai dua sesi di jam yang tumpang tindih | "… sudah dipakai … Pilih jam atau lab lain." |
| Minimal satu peserta | "Pilih minimal satu praktikan sebagai peserta" |

- Sesi yang **bersambung** (selesai 10:00, berikutnya mulai 10:00) **tidak** dianggap bentrok.
- Saat **mengubah** sesi, aturan "sudah lewat" hanya dicek bila tanggal atau jam mulai diganti. Jadi sesi yang sedang berjalan tetap bisa diperpanjang jam selesainya.
- Peserta dipilih dari praktikan yang `users.kelas`-nya sama dengan kelas sesi, dan bisa ditambah atau dikurangi manual.
- Tanggal sesi dipilih dengan date picker (tanpa batas atas, minimal hari ini).

### 5.3 Ubah & hapus
- Mengubah tanggal, jam, atau lab mengirim notifikasi **`jadwal_berubah`** ke semua peserta.
- Rules melarang mengganti pembuat sesi (`asistenId`).
- **Hapus sesi**: tombolnya muncul untuk semua staf di semua status. Rules hanya mengizinkan **pembuat sesi atau aslab**. Lihat [CELAH-08](#celah-08).

### 5.4 Siklus status

```
belum_dibuka ──Buka──▶ dibuka ──Tutup (manual/otomatis)──▶ ditutup
```

- Status hanya boleh maju. Sesi `ditutup` tidak bisa dibuka lagi (dijaga rules).
- Pengelola sesi:
  - aslab;
  - pembuat sesi;
  - asprak pengampu kelas sesi itu (lewat `kelasId`).

**Buka sesi**
- Hanya **15 menit sebelum jam mulai sampai sebelum jam selesai**, di tanggal sesi.
- Kode **6 digit acak** dibuat dan disimpan di `sessionCodes/{sessionId}`, yang tidak bisa dibaca praktikan.
- Status `dibuka` ditulis dalam **satu writeBatch** bersama kode itu.
- Asprak menampilkan **QR berisi kode** sekaligus angkanya.
- Notifikasi **`sesi_dibuka`** dikirim ke semua peserta.

**Tutup sesi**
- Asprak bisa menutup manual kapan saja.
- Tutup otomatis terjadi tepat pada **jam selesai + 15 menit**, *selama layar detail sesi pengelola terbuka*. Kalau tidak ada yang membuka layar itu, status tetap `dibuka` di Firestore, tetapi aplikasi praktikan sudah menolak presensi setelah batas itu.
- Saat ditutup dari HP, **denda alpha** dibuat ([Bab 9](#9-denda)).

**Arsip**
- Cron menandai sesi `diarsipkan: true` bila:
  - jam selesai sudah lewat **lebih dari 24 jam**, atau
  - status `ditutup` dan `updatedAt` lebih dari 24 jam lalu.
- Sesi arsip **tidak tampil di Beranda**, tetapi tetap dibaca Catatan, Rekap, dan Dashboard.
- Keputusan tim: sesi diarsipkan, tidak dihapus.

## 6. Presensi

### 6.1 Syarat (dicek berurutan di layar presensi)
1. Sesi berstatus `dibuka` **dan** belum lewat **jam selesai + 15 menit**.
2. Pengguna termasuk `pesertaIds`.
3. Belum punya presensi di sesi itu.
4. **Tidak punya izin `menunggu` atau `diterima`** untuk sesi itu. Kalau punya, presensi dikunci dengan kartu penjelasan.
5. Izin lokasi diberikan, GPS aktif, dan koordinat didapat:
   - Aplikasi memakai **posisi terakhir yang tersimpan (last known)** lebih dulu.
   - Kalau tidak ada, aplikasi meminta posisi baru dengan **batas tunggu 8 detik**.
6. Bukan lokasi palsu (*mock/Fake GPS*) bila flag `enforceMockLocationBlock` aktif (bawaan aktif).
7. Jarak Haversine ke titik lab **≤ radius lab + buffer akurasi GPS (bawaan 10 m)**.

Bila salah satu syarat gagal, pindai QR **dan** ketik kode sama-sama terkunci.

### 6.2 Cara presensi
- **Utama:** pindai QR.
- **Cadangan:** "Kamera bermasalah? Ketik kode 6 digit".
- Tombol **Absen** di tab bar langsung membuka kamera begitu lokasi valid.
- Kode harus tepat 6 angka. Kode yang salah ditolak rules dengan pesan "Kode sesi tidak sesuai atau sesi sudah ditutup".
- Ketukan ganda dicegah dengan kunci `isSubmittingRef`.

### 6.3 Transaksi presensi (`runTransaction`)
1. Baca izin `leaveRequests/{sessionId_uid}`:
   - `diterima` → batal ("Pengajuan izin Anda sudah diterima").
   - `menunggu` → dihapus di transaksi yang sama. Jalur ini praktis tidak terpakai karena layar sudah mengunci presensi bila ada izin menunggu.
2. Presensi sudah ada → batal ("Anda sudah presensi di sesi ini").
3. Baca konfigurasi lab dan `appConfig/runtime`, lalu hitung keterlambatan.
4. Tulis `attendances/{sessionId_uid}` berisi:
   - `waktuPresensi` = **`serverTimestamp()` (jam server)**, `kode`, `metode` (`qr`/`kode`);
   - `menitTerlambat`, `fineId`;
   - `jarakMeter`, `radiusSaatPresensi`;
   - `sessionSnapshot` (praktikum, kelas, tanggal, jam, nama lab).
5. Bila terlambat dan belum ada denda, tulis `fines/{sessionId_uid}` di transaksi yang sama.

**Pemeriksaan ulang di rules (30 Nov 2026).** HP menghitung telat/tidaknya dari jam HP, lalu rules menghitung ulang dari jam server:
- Telat menurut server tetapi HP tidak membuat denda → presensi **ditolak**.
- Tidak telat menurut server tetapi HP membuat denda → presensi **ditolak**.
- Nominal denda tidak sama dengan setting lab → **ditolak**.

Pesan yang muncul: "Presensi ditolak. Pastikan kode benar, sesi masih dibuka, dan jam HP memakai waktu otomatis, lalu coba lagi." Kalau jam HP hanya selisih beberapa detik di sekitar batas menit, mencoba lagi sesaat kemudian akan berhasil.

Hasilnya ditampilkan di pop up "Presensi Berhasil". Kalau telat, pop up menunjukkan menit telat dan nominal denda, lalu notifikasi `tagihan_baru` dikirim ke praktikan itu.

### 6.4 Rumus keterlambatan

```
menitTerlambat = max(0, floor((waktuPresensi − (tanggal + jamMulai)) / 60 000) − grace)
terlambat      = menitTerlambat > 0
grace          = lab.gracePeriodMenit → appConfig.gracePeriodDefault → 15
```

Rules memakai rumus yang sama dengan jam server, dengan tanggal dan jam sesi dibaca sebagai **WIB**.

Contoh dengan grace 15 dan jam mulai 08:00:
- presensi 08:15 → tidak telat;
- presensi 08:16 → telat 1 menit;
- presensi 08:40 → telat 25 menit.

## 7. Izin tidak hadir

> Izin **hanya untuk tidak hadir**, bukan untuk telat. Kalau telat karena hal mendesak, praktikan **bilang langsung ke asprak**, lalu asprak membatalkan dendanya dengan alasan ([9.4](#94-pembatalan-denda)). Keputusan PM, 30 Nov 2026.

### 7.1 Kapan bisa mengajukan
Praktikan memilih tanggal di kalender. Sesi pada tanggal itu bisa diajukan izin bila **semua** syarat ini terpenuhi:
- status sesi **bukan `ditutup`** (boleh `belum_dibuka` atau `dibuka`);
- **belum lewat jam selesai + 15 menit**;
- praktikan **belum presensi** di sesi itu;
- belum punya izin **`menunggu` atau `diterima`** untuk sesi itu.

**Batas paling akhir mengajukan izin = jam selesai sesi + 15 menit, atau saat sesi ditutup bila ditutup lebih awal.** Tidak ada batas minimal sebelum sesi dibuka: izin bisa diajukan jauh hari sebelumnya.

### 7.2 Isi pengajuan
- Alasan minimal **10 karakter**.
- **Kategori AI** (`sakit` / `izin`) dikirim ke API AI dengan batas tunggu `aiTimeoutMs` (bawaan **10 detik**). Kalau gagal atau habis waktu, kategori `null` dan izin tetap tersimpan.
- **Sentimen** (`positif` / `netral` / `negatif`) dihitung **di HP** dengan model on-device. Kalau tidak terbaca, nilainya `null`.
- Dokumen `leaveRequests/{sessionId_uid}` disimpan dengan status `menunggu`.
- Selama izin `menunggu` atau `diterima`, **presensi sesi itu terkunci**.

### 7.3 Keputusan izin
- Yang memutuskan: **pengelola sesi itu** (pembuat sesi, pengampu kelasnya, atau aslab). Sejak 30 Nov 2026 ini juga dijaga rules: asprak lain ditolak, keputusan hanya sekali dari `menunggu`, dan statusnya hanya `diterima` atau `ditolak`. Mereka melihat alasan, kategori AI, dan sentimen.
- **Aslab tidak memutuskan izin** karena tidak punya tab Izin. Ini masih pertanyaan terbuka ke PM.
- **Batas keputusan: sampai pukul 23:59:59 pada tanggal sesi + 3 hari (H+3)**, menurut jam HP asprak. Contoh: sesi 1 Des → bisa diputuskan sampai 4 Des 23:59:59.
- Setelah lewat H+3, izin `menunggu` **dibekukan**:
  - tidak bisa diterima atau ditolak lagi;
  - tidak dihitung di jumlah "menunggu";
  - praktikan melihat keterangannya.
- Status izin yang dibekukan tetap `menunggu` di data, tetapi bila sesi sudah selesai praktikan dihitung **Alpha**.
- **Diterima** dijalankan dalam satu transaksi: status izin berubah, dan denda `{sessionId_uid}` yang **belum lunas** (`pending`/`processing`/`failed`/`expired`) diubah ke `cancelled` dengan alasan "Izin diterima otomatis membatalkan denda". Denda yang **sudah lunas tidak dikembalikan**.
- Notifikasi `izin_diterima` / `izin_ditolak` dikirim ke praktikan. Bila ada denda yang batal, `tagihan_dibatalkan` juga dikirim.
- Izin **ditolak tidak bisa diajukan ulang** (rules menolak). Lihat [CELAH-09](#celah-09).

## 8. Status kehadiran (Rekap & Catatan)

Satu fungsi yang sama dipakai Rekap asprak dan Catatan praktikan. Urutan prioritasnya:

| Urutan | Status | Syarat |
|---|---|---|
| 1 | **Hadir** | Ada dokumen `attendances` (telat pun tetap Hadir) |
| 2 | **Sakit** | Izin `diterima` dengan kategori `sakit` |
| 3 | **Izin** | Izin `diterima` dengan kategori `izin`, kosong, atau kategori lama Sprint 2 |
| 4 | **Alpha** | Tidak hadir, tidak punya izin diterima, **dan sesi sudah selesai**: `ditutup`, atau `dibuka` tetapi lewat jam selesai + 15 menit |
| 5 | **Belum Hadir** | Selain di atas: sesi `belum_dibuka` (walau jamnya lewat) atau masih berlangsung |

- Izin `menunggu` atau `ditolak` tidak mengubah status.
- Status dihitung ulang terus-menerus. Izin yang diterima setelah sesi ditutup (masih ≤ H+3) otomatis mengubah Alpha → Sakit/Izin.

## 9. Denda

### 9.1 Jenis
| Jenis | Kapan dibuat | Siapa yang menulis |
|---|---|---|
| **Telat** (`jenis` kosong / `telat`) | Saat presensi, bila `menitTerlambat > 0` | HP praktikan itu sendiri, di transaksi presensi |
| **Alpha** (`jenis: 'alpha'`, `jumlahMenitTerlambat: 0`) | Saat sesi **ditutup**, untuk peserta yang tidak presensi **dan** tidak punya izin diterima | HP asprak/aslab yang menutup sesi; cadangannya cron server |

- ID denda selalu **`{sessionId}_{uid}`**, jadi **satu sesi = maksimal satu denda per praktikan**. Praktikan yang telat tidak bisa kena alpha di sesi yang sama.
- Denda alpha hanya untuk sesi yang **pernah dibuka**. Sesi yang tidak pernah dibuka tidak mendenda siapa pun.
- Praktikan yang izinnya masih `menunggu` saat sesi ditutup **tetap kena denda alpha dulu**. Bila izinnya diterima ≤ H+3, dendanya otomatis batal.

### 9.2 Nominal
- Denda telat: `lab.dendaPerKelambatan` → `appConfig.dendaDefault` → **Rp10.000**.
- Denda alpha: `lab.dendaPerKelambatan` (atau `dendaNominal`) → **Rp10.000**. `appConfig.dendaDefault` tidak dipakai, sedikit beda dari denda telat.
- Nominal **tetap per kejadian**, tidak dikali menit.
- Sejak 30 Nov 2026 rules menolak denda telat yang nominalnya tidak sama dengan urutan di atas, dan menolak denda telat yang tidak dibuat bersama presensinya.

### 9.3 Status denda

| Status | Arti | Label di aplikasi |
|---|---|---|
| `pending` | Belum dibayar | Menunggu |
| `processing` | Snap Midtrans sudah dibuat / menunggu pembayaran | Diproses |
| `paid` | Lunas | Berhasil |
| `failed` | Pembayaran gagal/ditolak/dibatalkan, bisa dibayar lagi | Gagal |
| `expired` | Pembayaran kedaluwarsa, bisa dibayar lagi | Gagal |
| `cancelled` | Dibatalkan (izin diterima atau oleh asprak) | Batal |

### 9.4 Pembatalan denda
- **Otomatis** saat izin diterima ([7.3](#73-keputusan-izin)).
- **Manual** oleh pengelola sesi (pembuat, pengampu kelas, atau aslab; dijaga rules sejak 30 Nov 2026) dari Detail Sesi (kartu Status Denda Peserta) atau Detail Tagihan mode staf:
  - Bisa untuk denda berstatus `pending`, `processing`, `failed`, atau `expired`.
  - Alasan **wajib, minimal 5 karakter**. Ada pilihan alasan cepat.
  - Disimpan sebagai `cancelledReason = "alasan — nama asprak"` dan `cancelledBy`.
  - Praktikan mendapat notifikasi `tagihan_dibatalkan` beserta alasannya.
- Denda **`paid` tidak bisa dibatalkan** dan tidak ada refund.
- Halaman tagihan praktikan menampilkan catatan "Ada alasan mendesak?" yang mengarahkan praktikan untuk menghubungi asprak.

## 10. Pembayaran (Midtrans)

1. Praktikan menekan **Bayar** di `/tagihan/[fineId]`.
2. Aplikasi memanggil `POST /api/midtrans-create` dengan ID token Firebase.
3. Server memeriksa:
   - token valid;
   - denda milik pemanggil;
   - status denda (lihat tabel di bawah).
4. `order_id = fine_{sessionId}_{uid}_{epochMs}` (maksimal 50 karakter), `gross_amount = nominal`.
5. Server menulis `payments/{orderId}` dan mengubah denda ke `processing` beserta `snapToken`/`redirectUrl`.
6. Halaman Snap dibuka di browser (`expo-web-browser`).
7. **Webhook** `POST /api/midtrans-webhook`:
   - memverifikasi `signature_key = sha512(order_id + status_code + gross_amount + ServerKey)`;
   - idempoten: status yang sama tidak ditulis ulang dan tidak membuat notifikasi ganda.
8. **Perbarui Status** (`/api/refresh-fine-status`) menanyakan status langsung ke Midtrans bila webhook terlambat.

Status denda yang diperiksa di langkah 3:

| Status denda | Hasil `midtrans-create` |
|---|---|
| `pending`, `failed`, `expired` | Membuat transaksi Snap baru |
| `processing` dengan Snap lengkap | Mengembalikan Snap yang sama (idempoten) |
| `paid` | Ditolak 409 "sudah lunas" |
| `cancelled` | Ditolak 409 "sudah dibatalkan" |

| Status Midtrans | Status denda | Notifikasi |
|---|---|---|
| `settlement`, `capture` (accept) | `paid` | `pembayaran_sukses` |
| `capture` (challenge), `pending` | `processing` | — |
| `capture` (deny), `cancel`, `deny`, `failure` | `failed` | `pembayaran_gagal` |
| `expire` | `expired` | `pembayaran_gagal` |

- Denda `paid` tidak pernah turun status.
- Denda `cancelled` tetap `cancelled`, **kecuali** pembayaran ternyata lunas: menjadi `paid` (uang masuk, tidak dikembalikan).
- Notifikasi pembayaran hanya ditulis ke koleksi `notifications` (in-app), tanpa push ke HP. Lihat [CELAH-14](#celah-14).
- Error `midtrans-create`:
  - Midtrans menolak kunci → HTTP 502 "Gagal membuat transaksi di Midtrans Snap";
  - token Firebase tidak valid → 401;
  - aplikasi menampilkan pesan gangguan.

## 11. Notifikasi

| Tipe | Pemicu | Penerima | Ketuk → |
|---|---|---|---|
| `sesi_dibuka` | Pengelola membuka sesi | Semua peserta | `/jadwal/[id]` (Detail Sesi, yang juga punya presensi) |
| `jadwal_berubah` | Tanggal/jam/lab sesi diubah | Semua peserta | `/jadwal/[id]` |
| `izin_diterima` / `izin_ditolak` | Asprak memutuskan izin | Pemohon | `/izin` |
| `kelas_diterima` / `kelas_ditolak` | Asprak memutuskan pindah kelas | Pemohon | `/profil` |
| `kelas_dipindah_aslab` | Aslab memindah kelas | Praktikan itu | `/profil` |
| `tagihan_baru` | Denda telat (dari HP praktikan) atau alpha (dari HP asprak) | Praktikan yang didenda | `/tagihan/[fineId]` |
| `tagihan_dibatalkan` | Izin diterima atau asprak membatalkan denda | Praktikan | `/tagihan/[fineId]` |
| `pembayaran_sukses` / `pembayaran_gagal` | Webhook Midtrans (server) | Praktikan | `/pembayaran` |
| `tagihan_jatuh_tempo` | **Tidak pernah dikirim** (tipe ada, pemicunya belum ada) | — | `/tagihan/[fineId]` |

- Setiap notifikasi ditulis ke `notifications` (in-app) **dan** dikirim sebagai push lewat Expo Push ke `pushTokens` penerima. Pengecualiannya notifikasi pembayaran, yang hanya in-app.
- Push gagal tidak membatalkan aksinya.
- Tipe yang tidak dikenal membuka Beranda. Notifikasi tagihan tanpa `fineId` membuka daftar pembayaran.
- **Profil** menampilkan **3** notifikasi terbaru. "Lihat semua" membuka `/notifikasi`.
- **Hapus notifikasi** tidak menghapus dokumen: uid pengguna ditambahkan ke `hiddenFor`, dengan tombol urungkan selama **4 detik**.
- Tanda dibaca disimpan di `readBy`. Rules hanya mengizinkan pengguna menambah atau menghapus uid-nya sendiri.

## 12. Peta lab
- Semua lab digambar (Leaflet + OpenStreetMap, tanpa kunci Google) beserta lingkaran radiusnya.
- Posisi pengguna dipantau **hanya selama tab Peta terbuka** (`useFocusEffect`), dan berhenti saat pindah tab.
- Lab yang titiknya sama (5 angka desimal ≈ 1 m) dikelompokkan jadi satu penanda.
- Panel lab menampilkan:
  - **Sedang berlangsung**: sesi `dibuka` yang belum lewat batas tutup, atau sesi `belum_dibuka` yang jamnya sedang berjalan. Sesi `ditutup` tidak dihitung.
  - **Berikutnya**: sesi terdekat setelah sekarang.
- Jadwal lab per tanggal ditampilkan berikut jeda kosong di antara sesi.
- Praktikan melihat sesi yang dia ikuti saja. Asprak dan aslab melihat semua sesi di tiap lab.

## 13. Dashboard aslab
- **Ringkasan**: jumlah lab (dan yang sedang dipakai), jumlah praktikan, rentang kelas, jumlah asprak (dan yang sedang mengajar), serta sesi berlangsung ([definisi 12](#12-peta-lab)).
- **Jadwal lab hari ini**: per lab, urut jam.
- **Kelola**: Kelola Lab, Matkul & Kelas, Distribusi Praktikan, dan pemetaan asprak tanpa kelas.
- **Keuangan denda**:
  - pengelompokan `paid` = lunas; `pending`/`processing` = belum; `failed`/`expired`/`cancelled` = "batal" ([CELAH-15](#celah-15));
  - grafik batang per **Hari ini / Minggu ini / Bulan ini**;
  - persentase lunas.
- **Riwayat**: 10 sesi `ditutup` terakhir dan 10 pembayaran terakhir.
- Beranda aslab punya segmen **Sesi saya** (sesi yang dia ajar atau kelas yang dia ampu) dan **Semua sesi**.

## 14. Tombol Absen di tab bar
- Hanya untuk praktikan, di tengah tab bar.
- Memilih sesi yang `dibuka`, belum lewat batas tutup, dan memuat praktikan sebagai peserta:
  - Utamakan sesi yang belum dipresensi.
  - Kalau ada beberapa, pilih yang jam mulainya paling dekat dengan sekarang.
- Tidak ada sesi aktif → tombol abu-abu, tidak bisa diketuk.
- Semua sesi aktif sudah dipresensi → tombol bertanda **Sudah**.
- Mengetuk tombol membuka `/presensi/[id]?kamera=1`, dan kamera langsung terbuka **sekali** begitu presensi tidak terkunci.

## 15. Perkenalan & tur Hadi
- **Perkenalan** (3 halaman) tampil sekali per **perangkat** sebelum Login. Penandanya berkas `hadirku-perkenalan.json` di penyimpanan aplikasi.
- **Tur Beranda bersama Hadi** tampil sekali per **akun + peran + perangkat** setelah Beranda selesai dimuat (jeda 0,7 detik). Penandanya berkas `hadirku-tur-{peran}-{uid}.json`.
  - Praktikan: sesi terdekat, kalender, timeline, Peta, Absen, Izin, Catatan, Profil.
  - Asprak: tombol +, sesi terdekat, kalender, timeline, Peta, Rekap, Izin, Profil.
  - Aslab: segmen sesi, tombol +, sesi terdekat, kalender, timeline, Dashboard, Profil.
  - Langkah yang elemennya tidak ada di layar dilewati otomatis.
  - "Lewati", "Nanti saja", atau tombol kembali Android juga dihitung sudah lihat.
  - Bisa diputar ulang dari **Profil → Ulangi tur**.

## 16. Tabel angka & batas waktu

| Aturan | Nilai | Sumber |
|---|---|---|
| Jam operasional sesi | 07:00–21:00 | `utils/waktu-sesi.ts` |
| Sesi boleh dibuka | 15 menit sebelum jam mulai s.d. sebelum jam selesai | `MENIT_BUKA_LEBIH_AWAL` |
| Presensi/izin ditutup & sesi ditutup otomatis | Jam selesai + **15 menit** | `TOLERANSI_TUTUP_MENIT` |
| Batas keputusan izin | Tanggal sesi + **3 hari**, pukul 23:59:59 | `BATAS_HARI_KEPUTUSAN_IZIN` |
| Alasan izin minimal | 10 karakter | `pengajuan-izin.tsx` |
| Alasan pindah kelas minimal | 10 karakter | `kartu-kelas-praktikan.tsx` |
| Alasan batal denda minimal | 5 karakter | `MIN_ALASAN_BATAL` |
| Grace period bawaan | 15 menit (lab 0–180) | `DEFAULT_GRACE_PERIOD_MENIT` |
| Denda bawaan | Rp10.000 | `DEFAULT_DENDA_NOMINAL` |
| Radius lab | 20–200 m | `use-labs.ts` + rules |
| Buffer akurasi GPS | 10 m (`appConfig.gpsAccuracyBufferMeter`) | `config.ts` |
| Rules: toleransi jarak presensi | radius + 10 m | `firestore.rules` |
| Batas tunggu GPS | 8 detik | `useLocationValidation.ts` |
| Batas tunggu AI kategori | 10 detik (`appConfig.aiTimeoutMs`) | `config.ts` |
| Kode sesi | 6 digit angka acak | `session-controls.tsx` |
| NIM | 6–20 angka | `register.tsx` |
| Kata sandi | ≥ 6 karakter | `register.tsx` |
| Notifikasi di Profil | 3 terbaru | `MAKS_NOTIF` |
| Urungkan hapus notifikasi | 4 detik | `notifikasi.tsx` |
| Praktikan per halaman Distribusi | 12 | `distribusi-praktikan.tsx` |
| Sesi diarsipkan | > 24 jam setelah jam selesai / ditutup | `cleanup-sessions.ts` |
| Jadwal cron | tiap 6 jam (cron-job.org) | SRS 4 |
| Zona waktu cron | WIB (UTC+7) | `cleanup-sessions.ts` |
| Tanda "di luar lab" (Sprint 2, sudah tidak dipakai di alur baru) | 60 m | `constants/lokasi.ts` |

## 17. Hak akses Firestore (rules)

| Koleksi | Baca | Tulis |
|---|---|---|
| `users` | Pemilik; semua staf | Daftar mandiri **hanya praktikan**; pemilik mengubah profil (role tetap, kelas hanya pertama kali); asprak pemutus pengajuan mengganti `kelas` sesuai `kelasBaru`; aslab bebas (termasuk menaikkan role); tidak ada hapus |
| `labs` | Semua yang login | Aslab (validasi koordinat, radius 20–200, grace 0–180, denda ≥ 0) |
| `classes` | Staf | Aslab |
| `sessions` | Staf; praktikan peserta | Buat: aslab bebas / asprak untuk dirinya + kelas yang dia ampu. Ubah: pengelola, status hanya maju, pembuat tetap; aslab boleh sinkron `pesertaIds` sesi `belum_dibuka`. Hapus: pembuat / aslab |
| `sessionCodes` | Staf pengelola sesi | Staf; `asistenId` = penulis |
| `attendances` | Staf; pemilik | Buat: praktikan, ID `sessionId_uid`, kode cocok, sesi `dibuka`, peserta, `waktuPresensi` = jam server, denda wajib ikut tersimpan bila telat menurut server, `jarakMeter ≤ radius + 10` (bila dikirim). Tidak bisa diubah/dihapus |
| `leaveRequests` | Staf; pemilik | Buat: praktikan, milik sendiri, status `menunggu`. Ubah: pengelola sesi, hanya `status`/`diputuskanOleh`/`diputuskanAt`, sekali dari `menunggu` ke `diterima`/`ditolak`. Hapus: pemilik bila `menunggu` |
| `pengajuanKelas` | Pemilik; staf yang ada di `asistenIds` | Praktikan membuat/mengajukan ulang miliknya; asprak di `asistenIds` memutuskan |
| `fines` | Staf; pemilik | Telat: praktikan, milik sendiri, `pending`, menit > 0, dibuat bersama presensinya, telat menurut jam server, nominal = setting lab/appConfig. Alpha: pengelola sesi, sesi `ditutup`, peserta, tanpa presensi, tanpa izin diterima. Batal: pengelola sesi dari `pending`/`processing`/`failed`/`expired`. Praktikan: hanya field Snap + status `pending`/`processing` |
| `payments` | Staf; pemilik | Hanya server (Admin SDK) |
| `notifications` | Staf; target | Staf ke siapa pun; praktikan hanya ke dirinya sendiri. Ubah: target, hanya uid sendiri di `readBy`/`hiddenFor` |
| `appConfig` | Semua yang login | Aslab |
| `bulkImports` | Aslab | Aslab (buat saja) |

## 18. Backend Vercel & cron

| Endpoint | Pengaman | Fungsi |
|---|---|---|
| `POST /api/midtrans-create` | Bearer ID token Firebase | Buat/ambil transaksi Snap ([Bab 10](#10-pembayaran-midtrans)) |
| `POST /api/midtrans-webhook` | Signature SHA-512 | Sinkron status pembayaran + notifikasi in-app |
| `POST /api/refresh-fine-status` | Bearer ID token | Tanya status ke Midtrans secara manual |
| `GET/POST /api/cleanup-sessions` | Header `x-cron-secret` | (1) Denda alpha cadangan untuk sesi pernah dibuka yang jam selesainya lewat; (2) arsip sesi > 24 jam |

- Env yang dibutuhkan di dashboard Vercel:
  - `MIDTRANS_SERVER_KEY`, `MIDTRANS_CLIENT_KEY`, `MIDTRANS_IS_PRODUCTION`;
  - `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`;
  - `CRON_SECRET`, `ALLOWED_ORIGIN`.
- Untuk `vercel dev` lokal, env yang sama ditaruh di `backend-vercel/.env.local` (di-ignore git).
- Tidak ada rahasia di `.env.local` aplikasi RN.

## 19. Hasil pengujian

Dijalankan 30 Nov 2026.

| Jenis | Hasil |
|---|---|
| Jest (semua) | **16 suite, 195 test lulus** |
| Jest audit (`__tests__/audit-logika-test.ts`) | 45 test positif & negatif, **2 di antaranya `it.failing` = CELAH yang terbukti** |
| Rules (Firestore Emulator, `demo-hadirku`) | Audit awal: 101/101 sesuai harapan, **12 celah terbukti**. Setelah perbaikan celah merah: **107/107 sesuai harapan**, 30 positif diizinkan, 72 negatif ditolak, **5 celah tersisa** (L06, S13, A10, I04, D20) |
| `npx expo lint` | 0 error, 1 warning (`src/services/firebase.ts:173`, `Array<T>`) |
| `npx tsc --noEmit` | Kode aplikasi bersih. 6 error di `backend-vercel/` karena paket `@vercel/node` tidak terpasang di root |

Contoh kasus rules yang **ditolak dengan benar**:
- daftar sebagai aslab, asprak, atau asisten;
- presensi dengan jam HP, presensi telat tanpa denda, denda Rp1, denda tanpa presensi, denda padahal belum telat;
- asprak yang bukan pengelola memutuskan izin atau membatalkan denda; status izin sembarang; membalik izin yang sudah diputuskan;
- praktikan menaikkan role atau mengganti kelas yang sudah terisi;
- presensi dengan kode salah, di sesi belum dibuka atau ditutup, bukan peserta, jarak 200 m, atau ID dokumen salah;
- presensi kedua;
- aslab menulis presensi;
- izin langsung diterima, atau izin atas nama orang lain;
- denda untuk orang lain, denda 0 menit, praktikan menandai lunas atau membatalkan dendanya sendiri;
- denda alpha untuk yang hadir, yang izinnya diterima, saat sesi masih dibuka, atau oleh asprak lain;
- membatalkan denda lunas;
- membuka ulang sesi ditutup, atau mengganti pembuat sesi;
- praktikan membaca kode sesi;
- membaca notifikasi, izin, denda, atau presensi orang lain;
- menambahkan uid orang lain ke `readBy`.

Skrip uji rules disimpan di luar repo (scratchpad). Bila tim mau, skrip bisa dipindah ke `scripts/` dengan persetujuan PM karena butuh `firebase-tools` lewat `npx`.

## 20. Celah yang ditemukan (perlu diskusi)

Tingkat: 🔴 tinggi (bisa disalahgunakan / data salah), 🟠 sedang, 🟡 rendah.

<a id="celah-01"></a>
**CELAH-01 🔴 Siapa pun bisa daftar sebagai asprak.** ✅ *Diperbaiki 30 Nov 2026: daftar mandiri hanya praktikan (layar + rules); asprak dibuat aslab lewat bulk import NIM.*
- Layar Daftar dan Lengkapi Profil menawarkan peran Asisten Praktikum, dan rules mengizinkannya (uji U03).
- Akun asprak palsu langsung bisa:
  - membaca semua data praktikan (nama, NIM, email);
  - memutuskan **izin siapa pun**;
  - **membatalkan denda siapa pun**.
- Usulan: daftar mandiri hanya untuk praktikan, sedangkan asprak dibuat aslab lewat bulk import atau dinaikkan aslab.

<a id="celah-02"></a>
**CELAH-02 🔴 Asprak mana pun bisa memutuskan izin dan membatalkan denda sesi milik asprak lain.** ✅ *Diperbaiki 30 Nov 2026: rules mewajibkan pengelola sesi.*
- Rules `leaveRequests` update dan `fines` cancel hanya mengecek "staf", bukan pengelola sesi (uji I07, D14).
- Aplikasi memang hanya menampilkan sesi milik sendiri, tetapi klien yang diubah bisa melewatinya.
- Usulan: tambahkan `pengelolaSesi(get(sessions/…))` ke kedua rule itu.

<a id="celah-03"></a>
**CELAH-03 🔴 Jam presensi dan keterlambatan dihitung dari jam HP praktikan.** ✅ *Diperbaiki 30 Nov 2026: `waktuPresensi` = jam server, rules menghitung ulang telat; bila tidak cocok presensi ditolak dan praktikan diminta mencoba lagi (keputusan Opsi A).*
- `waktuPresensi` memakai jam HP, bukan `serverTimestamp()` seperti yang diminta SRS 3.
- Rules tidak mewajibkan denda dibuat saat telat (uji A12). Praktikan yang memundurkan jam HP, atau memakai klien yang diubah, bisa lolos dari denda.
- Usulan:
  - tulis `waktuPresensi: serverTimestamp()` dan validasi `request.time` di rules;
  - atau biarkan cron server memeriksa ulang keterlambatan.

<a id="celah-04"></a>
**CELAH-04 🔴 Nominal denda telat ditentukan HP praktikan.** ✅ *Diperbaiki 30 Nov 2026: rules mencocokkan nominal dengan setting lab/appConfig.* Rules hanya mewajibkan `nominal > 0`, jadi denda Rp1 lolos (uji D02). Usulan: rules mencocokkan `nominal` dengan `labs/{labId}.dendaPerKelambatan`.

<a id="celah-05"></a>
**CELAH-05 🟠 Hard-blocking lokasi hanya di aplikasi.**
- Rules menerima presensi tanpa `jarakMeter` (uji A10).
- Aplikasi memakai **posisi GPS terakhir yang tersimpan** lebih dulu. Posisi itu bisa berumur lama, misalnya dari saat praktikan masih di lab kemarin.
- Usulan:
  - `getLastKnownPositionAsync({ maxAge: 60000 })`, atau selalu minta posisi baru;
  - jadikan `jarakMeter` dan `radiusSaatPresensi` wajib di rules.
- Catatan: tombol "simulasi di lab" hanya muncul di build development (`__DEV__`).

<a id="celah-06"></a>
**CELAH-06 🟠 Sesi bisa tetap `dibuka` di Firestore setelah jam selesai + 15.**
- Tutup otomatis hanya terjadi bila layar detail sesi pengelola sedang terbuka, dan cron tidak mengubah status.
- Rules presensi hanya mengecek status `dibuka`. Klien yang diubah masih bisa presensi berjam-jam setelahnya.
- Usulan: cron (atau rules dengan `request.time`) ikut menutup sesi yang lewat batas.

<a id="celah-07"></a>
**CELAH-07 🟠 Cron mendenda alpha terlalu cepat.**
- Cron memakai *jam selesai* saja, tanpa +15 menit, padahal presensi masih diterima sampai jam selesai + 15 menit.
- Kalau cron jalan di menit itu, praktikan yang lalu presensi sudah punya denda alpha. Transaksi presensinya tidak membuat denda baru, tetapi denda alphanya tetap ada.
- Terbukti di uji `it.failing` Jest.
- Usulan: tambahkan `TOLERANSI_TUTUP_MENIT` di `perluDendaAlpha`. Ini perbaikan satu baris di file Annis.

<a id="celah-08"></a>
**CELAH-08 🟠 Sesi yang sudah berjalan bisa dihapus.**
- Tombol Hapus Sesi muncul untuk semua staf di semua status.
- Rules mengizinkan pembuat atau aslab menghapus sesi `ditutup` (uji S13). Presensi, izin, dan denda sesi itu jadi yatim: denda alpha tetap tertagih padahal sesinya hilang.
- Asprak pengampu non-pembuat melihat tombolnya tetapi selalu gagal.
- Usulan: hapus hanya untuk sesi `belum_dibuka`. Tombol mengikuti rules.

<a id="celah-09"></a>
**CELAH-09 🟠 Izin yang ditolak tidak bisa diajukan ulang, tetapi aplikasi menawarkannya.**
- Sesi dengan izin `ditolak` masih muncul di daftar "bisa diajukan". Saat disimpan, `setDoc` ke dokumen yang sama ditolak rules (uji I05), dan praktikan melihat galat.
- Keputusan bisnis yang dibutuhkan: **boleh ajukan ulang setelah ditolak atau tidak?**
  - Kalau tidak: sembunyikan sesinya dan tampilkan "Izin sudah ditolak".
  - Kalau boleh: izinkan pemilik menimpa dokumen `ditolak` → `menunggu` di rules.

<a id="celah-10"></a>
**CELAH-10 🟠 Pindah kelas lewat pengajuan (asprak) tidak menyinkronkan peserta sesi.**
- Jalur aslab memindahkan praktikan dari `pesertaIds` sesi mendatang kelas lama ke kelas baru.
- Jalur pengajuan hanya mengganti `users.kelas`, sehingga praktikan tetap tercatat di sesi kelas lama dan tidak masuk sesi kelas baru. Rules juga tidak mengizinkan asprak mengubah `pesertaIds` sesi orang lain.
- Usulan: setelah pengajuan diterima, minta aslab menyinkronkan, atau perluas rules agar pemutus bisa sinkron.

<a id="celah-11"></a>
**CELAH-11 🟠 Akun hasil bulk import tidak tersambung ke akun asli.**
- Bulk membuat `users/praktikan-{nim}`. Saat orangnya mendaftar, dia mendapat dokumen baru dengan uid Firebase.
- Akibatnya ada **dua akun dengan NIM sama**, dan sesi yang memuat `praktikan-{nim}` tidak terlihat oleh akun aslinya.
- SRS 5.1 meminta rekonsiliasi lewat NIM saat login; ini belum ada.
- NIM juga tidak dicek unik saat daftar.

<a id="celah-12"></a>
**CELAH-12 🟡 Larangan ubah lab saat ada sesi dibuka, dan batas H+3 keputusan izin, hanya dicek di aplikasi** (uji L06).
- H+3 juga memakai jam HP asprak.
- Nilai `status` izin sembarang kini sudah ditolak rules (ikut perbaikan CELAH-02).

<a id="celah-13"></a>
**CELAH-13 🟡 Notifikasi `sesi_dibuka` membuka Detail Sesi, bukan halaman presensi.**
- SRS 4 Bab 2 poin 2 meminta `/presensi/[sessionId]`.
- Detail Sesi praktikan juga memuat presensi, jadi fungsinya jalan, tetapi tidak persis seperti SRS dan tidak memakai `?kamera=1`.
- Terbukti di uji `it.failing` Jest.

<a id="celah-14"></a>
**CELAH-14 🟡 Notifikasi pembayaran sukses/gagal tidak muncul sebagai push.**
- Webhook hanya menulis dokumen in-app.
- SRS meminta aplikasi yang mendengarkan lalu mengirim push, dan itu belum ada.

<a id="celah-15"></a>
**CELAH-15 🟡 Dashboard menghitung denda `failed`/`expired` sebagai "batal".** Padahal denda itu masih harus dibayar. Akibatnya total "belum dibayar" di Dashboard lebih kecil dari kenyataan.

<a id="celah-16"></a>
**CELAH-16 🟡 Celah pembayaran kecil.**
- Webhook tidak mencocokkan `order_id` dengan `fines.midtransOrderId` terbaru. Webhook *expire* dari order lama bisa membuat denda tampak kedaluwarsa padahal order baru masih menunggu, sehingga ada risiko bayar dobel.
- Asprak bisa membatalkan denda yang sedang `processing`. Kalau praktikan tetap membayar di Snap, status jadi `paid` (uang masuk ke denda yang sudah dibatalkan).
- Praktikan bisa mengembalikan dendanya yang `paid` ke `pending` (uji D20). Ini hanya merugikan dirinya sendiri, tetapi status lunas bisa kacau.

<a id="celah-17"></a>
**CELAH-17 🟡 Konsistensi kecil.**
- Denda alpha mengabaikan `appConfig.dendaDefault` (denda telat memakainya).
- `tagihan_jatuh_tempo` tidak punya pemicu.
- Seeder lama `seedDummyPraktikan200IfNeeded` masih berjalan otomatis setiap akun ber-role `asisten` masuk: membaca seluruh `users`, padahal SRS 4 meminta seeder hanya dijalankan PM.
- Berkas sisa Sprint 1 (`src/data/dummy.ts`, `src/context/reducers/session.ts`, tipe `AppState`/`AppAction`) masih ada walau tidak dipakai.

## 21. Cakupan SRS Sprint 1–4

**Sprint 1.** Berkas `docs/SRS-Sprint-1.md` yang dirujuk SRS 4 **tidak ada di repo**, jadi tidak bisa dicek per poin. Fitur Sprint 1 (data dummy, alur dasar presensi) sudah digantikan Sprint 2, dan sisa berkasnya dicatat di CELAH-17.

**Sprint 2.**
- Semua tujuan tercapai lalu dikembangkan di Sprint 3–4: login, sesi realtime, presensi QR/kode, rekap, izin + AI, rules.
- Penanda "di luar lab 60 m" diganti hard-blocking radius Sprint 3. Ini disengaja.

**Sprint 3.** Belum sesuai:
- `serverTimestamp()` kini dipakai untuk `waktuPresensi` (30 Nov 2026). `createdAt` izin dan `diputuskanAt` masih jam HP.
- Koleksi kode bernama `sessionCodes` dengan field `kode`, bukan `sessionSecrets.kodeSesi`. Fungsinya sama, dan namanya sudah dialiaskan di kode.
- Peta memakai Leaflet + OSM (keputusan tim), sehingga flag `useOsmFallbackTiles` tidak dipakai.
- `AppProvider` sudah dihapus, tetapi berkas dummy sisanya masih ada ([CELAH-17](#celah-17)).

**Sprint 4.**

| Poin SRS 4 | Status |
|---|---|
| Seeder massal 200 praktikan/20 asprak/4 aslab/30 sesi + denda, payments, notif | ✅ Ada (`--massal`), **belum dijalankan ke Firestore** |
| Deep link notifikasi | ⚠️ Semua jalan; `sesi_dibuka` ke Detail Sesi, bukan `/presensi` ([CELAH-13](#celah-13)) |
| Profil 3 notif + Lihat semua + hapus (`hiddenFor`) | ✅ |
| Date picker bisa maju lintas bulan/tahun | ✅ (minimal hari ini, tanpa batas atas) |
| Tambah Lab khusus aslab | ✅ |
| KeyboardAvoidingView di semua form | ✅ login, register, lengkapi profil, form sesi, kelola lab, izin |
| Tombol Absen di tengah tab bar | ✅ |
| Hapus sesi selesai, log dipertahankan | ✅ Diganti **arsip** (keputusan tim 28 Nov) + `sessionSnapshot` di presensi & denda |
| Role aslab/asprak/praktikan + rules | ✅ Celah daftar asprak & kepemilikan sudah ditutup 30 Nov 2026 |
| Migrasi lazy `asisten` → `asprak` | ⚠️ Tidak ada penulisan otomatis; `asisten` dibaca sebagai alias di semua tempat (fungsi setara) |
| Bulk insert lab/praktikan/asprak + accept/deny/edit | ✅ |
| Rekonsiliasi akun bulk lewat NIM saat login | ❌ Belum ada ([CELAH-11](#celah-11)) |
| Pindah praktikan top-down oleh aslab | ✅ |
| Dashboard aslab (statistik, grafik Hari/Minggu/Bulan, status lab, riwayat 10) | ✅ (catatan [CELAH-15](#celah-15)) |
| Asprak hanya kelola sesinya, tanpa Kelola Lab/Dashboard | ✅ |
| Keterlambatan + grace + denda 1 kejadian = 1 tagihan | ✅ Kini diperiksa ulang rules dengan jam server |
| Izin diterima membatalkan denda (atomik) | ✅ (status bernama `cancelled`, bukan `dibatalkan_izin`) |
| Batas keputusan izin H+3 | ✅ (hanya di aplikasi) |
| Midtrans create/webhook/refresh + idempoten | ✅ Kode lengkap; **pembayaran asli masih gagal karena `MIDTRANS_SERVER_KEY` di Vercel ditolak Midtrans (401)** |
| Notifikasi pembayaran sebagai push | ❌ In-app saja ([CELAH-14](#celah-14)) |
| Halaman riwayat pembayaran + filter | ✅ `/pembayaran` (Menunggu/Berhasil/Gagal/Batal) |
| AI sentimen | ✅ On-device (opsi B) |
| Logger domain `PAY` & `AI_SENTIMEN` | ❌ Belum ditambahkan (domain masih AUTH/GEO/MAP/FCM/FIRESTORE/AI/UI) |
| `appConfig.midtransClientKey` | ⚠️ Tipe ada, tidak dipakai (Snap lewat redirect URL dari server) |
| Lint 0 warning, tsc 0 error | ⚠️ 1 warning lint ([Bab 19](#19-hasil-pengujian)); tsc root error di `backend-vercel` karena `@vercel/node` tidak terpasang |
| Jest per utilitas baru + Maestro per alur | ✅ Jest; Maestro ada untuk bayar denda, bulk import, distribusi (dibuka lalu dibatalkan), dashboard |
| Keputusan tambahan PM 30 Nov (denda alpha, batal denda dengan alasan, izin hanya untuk tidak hadir, aslab buat sesi untuk asprak lain) | ✅ |

**Yang masih harus dilakukan di luar kode:**
1. Perbaiki `MIDTRANS_SERVER_KEY` di Vercel, lalu redeploy.
2. Publish `firestore.rules` terbaru di Firebase Console (berisi perbaikan celah merah; aplikasi versi baru dan rules baru harus naik bersamaan, karena aplikasi lama mengirim jam HP dan akan ditolak rules baru).
3. Redeploy Vercel agar cron denda alpha aktif.
4. Jalankan seeder massal bila dibutuhkan untuk demo.
5. Jawab pertanyaan PM: apakah aslab ikut memutuskan izin?
