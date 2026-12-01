# Skenario Uji Lengkap & Demo HadirKu (Sprint 1–4)

Dipakai untuk uji akhir dengan APK preview dan presentasi Tahap 2. Aturan logika lengkap ada di `docs/LOGIKA-HADIRKU.md`.

**Perangkat:**
- **HP 1:** Annis (praktikan), login terus.
- **HP 2:** aslab dulu, lalu logout dan login sebagai Nissa (asprak).

Setiap baris uji punya kolom **Hasil**. Isi ✅ atau ❌, lalu ambil screenshot untuk bab "Screenshot & Checklist Pengujian" di laporan.

---

## 0. Persiapan (sekali)

1. Uninstall HadirKu lama di kedua HP, lalu pasang APK preview terbaru.
2. Login sekali dengan ketiga akun di APK baru supaya profil dan token push tersimpan. Izinkan notifikasi, kamera, dan lokasi. Tur Hadi akan muncul; jalani sampai selesai sekali untuk tiap akun.
3. Vercel sudah di-redeploy dan `MIDTRANS_SERVER_KEY` sandbox sudah benar.
4. Nyalakan GPS dan internet di kedua HP.

### Data uji

Jalankan **±30 menit sebelum uji atau demo**, karena jam sesi mengikuti jam komputer.

```powershell
$env:GOOGLE_APPLICATION_CREDENTIALS = "<path kunci service account di luar repo>"
node scripts/seed-uji.mjs --asisten <email-aslab> --praktikan <email-annis>
node scripts/seed-demo-aslab.mjs --asprak <email-nissa>
```

**Kenapa `seed-uji` memakai email aslab, bukan Nissa?**

`seed-uji` membuat sesi yang sedang dibuka dan sesi yang mulai 10 menit lagi atas nama asistennya. Kalau sesi itu milik Nissa, Nissa tidak bisa membuat sesi baru saat demo, karena satu asprak hanya boleh mengajar satu sesi pada jam yang sama.

Dengan susunan di atas:
- Annis tetap punya riwayat rekap (hadir, sakit, izin, alpha), satu denda telat, dan notifikasi;
- Nissa punya sesi kemarin dengan 4 izin menunggu, salah satunya dengan denda pending;
- jadwal Nissa hari ini kosong untuk demo.

Untuk menghapus data uji setelah selesai:

```powershell
node scripts/seed-uji.mjs --hapus --praktikan <email-annis>
node scripts/seed-demo-aslab.mjs --hapus
```

---

## 1. Akun & akses (Sprint 2, 4)

| # | Langkah | Hasil yang diharapkan | Hasil |
|---|---|---|---|
| A1 | Buka Daftar | Tidak ada pilihan peran; akun baru selalu praktikan | |
| A2 | Daftar dengan NIM huruf / kata sandi 5 karakter | Ditolak dengan pesan jelas | |
| A3 | Login Annis | Ada tab Izin (ajukan) dan Catatan; tombol Absen di tengah tab bar | |
| A4 | Login Nissa | Ada tab Rekap dan Izin (periksa); tidak ada Dashboard/Kelola Lab | |
| A5 | Login aslab | Ada tab Dashboard; tidak ada tab Izin | |
| A6 | Profil → Ulangi tur | Tur Hadi berjalan dari awal sesuai peran | |
| A7 | Logout lalu login lagi | Kembali ke Beranda tanpa galat | |

## 2. Aslab (HP 2): Dashboard, lab, matkul, bulk (Sprint 4)

| # | Langkah | Hasil yang diharapkan | Hasil |
|---|---|---|---|
| B1 | Buka Dashboard | Ringkasan hari ini, sesi berlangsung, riwayat, grafik denda terisi data seeder | |
| B2 | Grafik denda: ganti periode | Grafik berubah tanpa galat | |
| B3 | Riwayat: ketuk kotak filter | Daftar tersaring; ketuk lagi untuk membatalkan | |
| B4 | **Kelola Lab → Tambah lab "Ruang Presentasi"** di titik sekarang, radius 50 m | Lab tersimpan dan muncul di peta. **Wajib untuk uji presensi** | |
| B5 | Tambah lab dengan radius 300 | Ditolak (batas 20–200 m) | |
| B6 | Matkul & Kelas → buka satu matkul → atur asprak kelas → Simpan | Pop up konfirmasi muncul dengan daftar perubahan; tersimpan | |
| B7 | Kotak filter "Perlu diatur" | Hanya kelas tanpa asprak yang tampil | |
| B8 | Bulk Praktikan → pilih CSV | Pratinjau dengan pilihan terima/tolak/ubah per baris | |
| B9 | Distribusi praktikan → pindahkan satu praktikan uji ke kelas lain | Pop up konfirmasi; kelas berubah | |
| B10 | Logout | Kembali ke layar login | |

## 3. Asprak (HP 2, Nissa): sesi (Sprint 2–4)

| # | Langkah | Hasil yang diharapkan | Hasil |
|---|---|---|---|
| C1 | Beranda | Kalender dan timeline; sesi kemarin tampil "Selesai" | |
| C2 | Tambah sesi: kelas D1, lab Ruang Presentasi, hari ini, mulai 5 menit lagi, durasi 2 jam | Sesi tersimpan; peserta otomatis praktikan kelas D1 (termasuk Annis) | |
| C3 | Tambah sesi kedua di jam yang sama | Ditolak: "Kamu sudah mengajar … di hari yang sama" | |
| C4 | Tambah sesi besok untuk kelas D1 | Tersimpan (dipakai Annis untuk izin di E1) | |
| C5 | Tanggal: geser ke bulan/tahun berikutnya | Bisa maju; tanggal lampau tidak bisa dipilih | |
| C6 | Buka sesi C2 | Status "Sedang dibuka"; QR dan kode 6 digit tampil | |
| C7 | **HP 1 menerima push** "Sesi … dibuka" | Notifikasi masuk walau aplikasi di latar belakang | |

## 4. Praktikan (HP 1, Annis): presensi (Sprint 2–4)

| # | Langkah | Hasil yang diharapkan | Hasil |
|---|---|---|---|
| D1 | Ketuk notifikasi dari C7 | Langsung ke halaman presensi dengan kamera terbuka | |
| D2 | Scan QR di HP 2 | GPS dicek, lalu status **Hadir** dengan jarak ke lab | |
| D3 | Coba presensi lagi di sesi yang sama | Tidak bisa (sudah tercatat) | |
| D4 | Presensi sesi seeder "Pemrograman Mobile" (Dekanat FSM) | **Ditolak karena di luar radius** (uji negatif) | |
| D5 | Masukkan kode salah di sesi C2 (jika belum presensi) | Ditolak, kode tidak cocok | |
| D6 | Matikan GPS lalu coba presensi | Pesan minta GPS dinyalakan, tidak tercatat | |
| D7 | Peta: pilih lab | Panel lab menampilkan jadwal hari itu dan status sesi | |
| D8 | Catatan: ketuk kotak Hadir/Sakit/Izin/Alpha | Daftar tersaring; "Tampilkan semua" mengembalikan | |
| D9 | Profil: 3 notifikasi terbaru → Lihat semua → geser hapus → Urungkan | Hapus dan urungkan berjalan (4 detik) | |

## 5. Izin (Sprint 2–4)

| # | Langkah | Hasil yang diharapkan | Hasil |
|---|---|---|---|
| E1 | HP 1: Ajukan izin untuk sesi besok (C4), alasan "Demam tinggi sejak semalam, ada surat dokter" | Lembar bawah; kategori AI muncul; status Menunggu | |
| E2 | Ajukan izin dengan alasan < 10 karakter | Ditolak dengan pesan | |
| E3 | Ajukan izin kedua untuk sesi yang sama | Tidak bisa (satu pengajuan per sesi) | |
| E4 | HP 2 (Nissa): tab Izin → filter "Hari ini" | Izin Annis dan 4 izin seeder tampil, dengan label sentimen | |
| E5 | Terima izin Annis | HP 1 mendapat push "Izin diterima"; status jadi Diterima | |
| E6 | Terima izin seeder yang punya denda pending | Dendanya ikut batal otomatis | |
| E7 | Tolak satu izin seeder | Status Ditolak; praktikan itu tidak bisa mengajukan ulang | |

## 6. Denda & pembayaran (Sprint 4)

| # | Langkah | Hasil yang diharapkan | Hasil |
|---|---|---|---|
| F1 | HP 1: Profil → Riwayat pembayaran | Kotak filter Menunggu/Lunas/…; denda telat seeder tampil | |
| F2 | Buka denda → Bayar | Halaman Midtrans sandbox terbuka | |
| F3 | Selesaikan pembayaran di simulator sandbox | Kembali ke aplikasi; status **Lunas**; push "Pembayaran berhasil" | |
| F4 | Batalkan pembayaran di tengah jalan (denda lain) | Status gagal/kedaluwarsa, tetap bisa dibayar ulang | |
| F5 | HP 2 (Nissa): sesi kemarin → Status Denda Peserta | Daftar ringkas dengan kotak filter | |
| F6 | Batalkan denda dengan alasan < 5 karakter | Ditolak | |
| F7 | Batalkan denda dengan alasan valid | Pop up konfirmasi, lalu denda berstatus Dibatalkan | |
| F8 | Denda yang sedang dibayar | Tertulis "Sedang dibayar, belum bisa dibatalkan" | |

## 7. Penutupan & rekap (Sprint 2–4)

| # | Langkah | Hasil yang diharapkan | Hasil |
|---|---|---|---|
| G1 | HP 2: Tutup sesi C2 | Status Sudah ditutup; presensi baru ditolak | |
| G2 | Rekap sesi C2 | Annis Hadir; peserta lain Belum/Alpha; kotak filter berjalan | |
| G3 | Hapus sesi yang sudah ditutup | Tidak ada tombol hapus (hanya sesi belum dibuka) | |
| G4 | Hapus sesi C4 (belum dibuka) | Pop up konfirmasi; sesi terhapus | |
| G5 | Login aslab lagi → Dashboard | Angka hadir dan denda ikut berubah | |

---

## Skenario demo (±12 menit)

Sisa waktu dari 25 menit dipakai untuk tanya jawab. Jalankan data uji ±30 menit sebelumnya. Pastikan tiga akun sudah selesai tur, dan HP 2 sudah login sebagai aslab.

| Menit | HP | Yang ditunjukkan | Sprint |
|---|---|---|---|
| 0–2 | HP 2 aslab | Dashboard (B1–B3); Tambah lab Ruang Presentasi (B4); Matkul & Kelas dengan pop up (B6); pratinjau Bulk (B8). Logout | 4 |
| 2–4 | HP 2 Nissa | Beranda; Tambah sesi D1 di Ruang Presentasi (C2); Buka sesi (C6) | 2–3 |
| 4–6 | HP 1 Annis | Push masuk → ketuk → kamera → scan QR → Hadir (C7, D1, D2); Peta; Catatan | 2–4 |
| 6–8 | HP 1 → HP 2 | Ajukan izin (E1) → Nissa menerima (E5); izin seeder dengan denda ikut batal (E6) | 2–4 |
| 8–10 | HP 1 | Bayar denda lewat Midtrans sandbox → Lunas + push (F2, F3) | 4 |
| 10–12 | HP 2 | Tutup sesi (G1); Rekap (G2); Status Denda → Batalkan denda dengan pop up (F7) | 2–4 |

**Siapkan di laptop:** VS Code dengan repo terbuka, `docs/LOGIKA-HADIRKU.md`, `firestore.rules`, dan dashboard Vercel (log webhook).

**Kalau ada yang gagal saat demo:**

| Gejala | Penyebab | Jalan keluar |
|---|---|---|
| Presensi ditolak "di luar radius" | Lab tidak di titik ruangan / GPS belum akurat | Tunggu GPS stabil di dekat jendela; atau ubah titik lab sebelum sesi dibuka |
| Presensi ditolak "jam tidak cocok" | Jam HP tidak otomatis | Kartu penolakan → "Atur jam HP" → nyalakan waktu otomatis |
| Push tidak masuk | Token belum tersimpan / notifikasi diblokir | Logout–login di APK baru; izinkan notifikasi di Pengaturan Android |
| Pembayaran gagal | `MIDTRANS_SERVER_KEY` / Vercel belum redeploy | Tunjukkan alur & kode `backend-vercel/api/midtrans-*.ts` |
| Tidak bisa membuat sesi "sudah mengajar" | Ada sesi lain Nissa di jam itu | Hapus sesi belum dibuka itu, atau pilih jam lain |
