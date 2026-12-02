// Demo revisi presentasi 2 Des 2026 (PIC B — Annis): menyiapkan data, mengecek hasil, dan
// membersihkan data untuk mencoba semua perubahan berikut di HP:
//   1. Hanya asprak yang buka/tutup sesi; aslab membuat, mengedit, dan menghapus sesi.
//   2. Peserta sesi otomatis dari kelas (tidak dipilih manual).
//   3. Pengajuan pindah kelas diputuskan aslab di Distribusi Praktikan, sesi mendatang ikut tersinkron.
//   4. Sesi berulang tiap minggu, minggu yang bentrok dilewati.
//   5. Pengingat lokal 15 menit sebelum sesi untuk praktikan.
//
// Persiapan sama dengan seed-uji.mjs (kunci service account di luar repo):
//   $env:GOOGLE_APPLICATION_CREDENTIALS = "D:\...\kunci-admin.json"
//
// Pakai:
//   node scripts/demo-revisi.mjs siapkan --aslab <email> --asprak <email> --praktikan <email> [--lab <labId>] [--menit 30]
//   node scripts/demo-revisi.mjs cek --praktikan <email>
//   node scripts/demo-revisi.mjs bersihkan --praktikan <email>
//
// Semua dokumen buatan skrip ber-ID awalan "demo-rev-". Sesi berulang yang dibuat lewat aplikasi
// (ID acak) dikenali dari kelas, lab, dan jamnya, lalu ikut dihapus saat bersihkan.
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const AWALAN = 'demo-rev-';
const KELAS_AWAL = 'D1';
const KELAS_TUJUAN = 'E1';
// Jam sesi berulang: di luar slot seeder massal (07:30, 10:00, 13:00, 15:30, 18:30) supaya
// satu-satunya bentrok adalah sesi bentrok buatan skrip ini.
const JAM_ULANG = { mulai: '12:00', selesai: '13:00' };
const PERTEMUAN_ULANG = 4;
const MINGGU_BENTROK = 2; // pertemuan ke-3 (indeks 2) sengaja dibuat bentrok
// Form sesi aslab mengambil pilihan praktikum & kelas dari koleksi classes (Matkul & Kelas),
// jadi skrip menyiapkan kelas E1 demo yang diampu asprak demo.
const ID_KELAS_DEMO = `${AWALAN}kelas-e1`;
const PRAKTIKUM_DEMO = 'Demo Revisi';

const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

function ambilArg(nama) {
  const i = process.argv.indexOf(`--${nama}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

/** Senin terdekat yang paling cepat besok. */
function seninDepan() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + 1);
  while (d.getDay() !== 1) d.setDate(d.getDate() + 1);
  return d;
}

function tanggalUlang() {
  const awal = seninDepan();
  return Array.from({ length: PERTEMUAN_ULANG }, (_, i) => {
    const d = new Date(awal);
    d.setDate(awal.getDate() + i * 7);
    return ymd(d);
  });
}

function formatTgl(t) {
  const [y, m, d] = t.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long' });
}

initializeApp({ credential: applicationDefault() });
const db = getFirestore();

async function cariAkun(email, peran) {
  if (!email) throw new Error(`Email ${peran} belum diisi (--${peran} <email>).`);
  const akun = await getAuth().getUserByEmail(email);
  const snap = await db.collection('users').doc(akun.uid).get();
  if (!snap.exists) throw new Error(`Akun ${email} belum punya profil di users. Login dulu di aplikasi.`);
  const data = snap.data();
  const cocok =
    data.role === peran || (peran === 'asprak' && data.role === 'asisten');
  if (!cocok) throw new Error(`Akun ${email} berperan "${data.role}", bukan "${peran}".`);
  return { uid: akun.uid, nama: data.nama ?? email, nim: data.nim ?? '', kelas: data.kelas ?? null };
}

async function pilihLab() {
  const id = ambilArg('lab');
  if (id) {
    const snap = await db.collection('labs').doc(id).get();
    if (!snap.exists) throw new Error(`Lab "${id}" tidak ada di koleksi labs.`);
    return { id, nama: snap.data().namaLab ?? id };
  }
  const snap = await db.collection('labs').get();
  if (snap.empty) throw new Error('Belum ada lab. Impor demo_lab.csv atau tambah lewat Kelola Lab dulu.');
  const lab = snap.docs.sort((a, b) => a.id.localeCompare(b.id))[0];
  return { id: lab.id, nama: lab.data().namaLab ?? lab.id };
}

// ---------------------------------------------------------------------------
// siapkan
// ---------------------------------------------------------------------------
async function siapkan() {
  const aslab = await cariAkun(ambilArg('aslab'), 'aslab');
  const asprak = await cariAkun(ambilArg('asprak'), 'asprak');
  const praktikan = await cariAkun(ambilArg('praktikan'), 'praktikan');
  const lab = await pilihLab();
  const menit = Number(ambilArg('menit') ?? 30);

  const mulai = new Date(Date.now() + menit * 60_000);
  mulai.setSeconds(0, 0);
  const selesai = new Date(mulai.getTime() + 90 * 60_000);
  if (mulai.getHours() < 7 || selesai.getHours() > 21 || ymd(selesai) !== ymd(mulai)) {
    console.warn('Peringatan: sesi demo di luar jam operasional lab 07:00–21:00. Jalankan antara 06:30–19:00.');
  }

  const sekarangIso = new Date().toISOString();
  const lusa = new Date();
  lusa.setDate(lusa.getDate() + 3);
  const tglUlang = tanggalUlang();
  const dasar = { labId: lab.id, asistenId: asprak.uid, asistenNama: asprak.nama, status: 'belum_dibuka', asistenCoords: null, kodeSesi: null, updatedAt: sekarangIso };

  // Kelas praktikum E1 demo (Matkul & Kelas) supaya muncul di form Tambah Sesi aslab.
  const kelasDemo = {
    praktikum: PRAKTIKUM_DEMO,
    kelasLab: KELAS_TUJUAN,
    labId: lab.id,
    asprakIds: [asprak.uid],
    createdAt: sekarangIso,
    updatedAt: sekarangIso,
  };

  const sesi = [
    // A. Sesi kelas tujuan, mulai sebentar lagi: buka/tutup oleh asprak + pengingat praktikan.
    //    Praktikan belum peserta; baru masuk setelah pindah kelas diterima aslab.
    { id: `${AWALAN}segera`, praktikum: 'Demo Revisi: Buka Sesi', kelasLab: KELAS_TUJUAN, tanggal: ymd(mulai), jamMulai: hm(mulai), jamSelesai: hm(selesai), pesertaIds: [], ...dasar },
    // B. Sesi mendatang kelas asal: praktikan harus TERLEPAS setelah pindah kelas.
    { id: `${AWALAN}kelas-asal`, praktikum: 'Demo Revisi: Kelas Asal', kelasLab: KELAS_AWAL, tanggal: ymd(lusa), jamMulai: '14:00', jamSelesai: '15:00', pesertaIds: [praktikan.uid], ...dasar },
    // C. Sesi mendatang kelas tujuan: praktikan harus MASUK setelah pindah kelas.
    { id: `${AWALAN}kelas-tujuan`, praktikum: 'Demo Revisi: Kelas Tujuan', kelasLab: KELAS_TUJUAN, tanggal: ymd(lusa), jamMulai: '16:00', jamSelesai: '17:00', pesertaIds: [], ...dasar },
    // D. Pemakai lab lain di minggu ke-3 sesi berulang, supaya minggu itu dilewati.
    { id: `${AWALAN}bentrok`, praktikum: 'Demo Revisi: Pemakai Lab Lain', kelasLab: 'F2', tanggal: tglUlang[MINGGU_BENTROK], jamMulai: JAM_ULANG.mulai, jamSelesai: JAM_ULANG.selesai, pesertaIds: [], ...dasar, asistenId: `${AWALAN}asprak-lain`, asistenNama: 'Asprak Lain (demo)' },
  ];

  const batch = db.batch();
  batch.set(db.collection('classes').doc(ID_KELAS_DEMO), kelasDemo);
  sesi.forEach(({ id, ...data }) => batch.set(db.collection('sessions').doc(id), data));
  // Praktikan mulai di kelas asal, dengan pengajuan pindah ke kelas tujuan yang menunggu aslab.
  batch.update(db.collection('users').doc(praktikan.uid), { kelas: KELAS_AWAL, kelasKuliah: KELAS_AWAL.slice(0, 1) });
  batch.set(db.collection('pengajuanKelas').doc(praktikan.uid), {
    userId: praktikan.uid,
    nama: praktikan.nama,
    nim: praktikan.nim,
    kelasLama: KELAS_AWAL,
    kelasBaru: KELAS_TUJUAN,
    alasan: 'Jadwal kelas D1 bentrok dengan mata kuliah wajib (demo revisi).',
    asistenIds: [asprak.uid],
    status: 'menunggu',
    createdAt: sekarangIso,
    diputuskanOleh: null,
    diputuskanAt: null,
  });
  await batch.commit();

  const pengingat = new Date(mulai.getTime() - 15 * 60_000);
  console.log(`\nData demo siap (lab: ${lab.nama}).`);
  console.log(`  Aslab     : ${aslab.nama}`);
  console.log(`  Asprak    : ${asprak.nama}`);
  console.log(`  Praktikan : ${praktikan.nama} (kelas ${KELAS_AWAL}, pengajuan pindah ke ${KELAS_TUJUAN} menunggu)`);
  console.log(`\nSesi demo:`);
  console.log(`  A ${formatTgl(ymd(mulai))} ${hm(mulai)}–${hm(selesai)}  kelas ${KELAS_TUJUAN}  (buka/tutup + pengingat)`);
  console.log(`  B ${formatTgl(ymd(lusa))} 14:00–15:00  kelas ${KELAS_AWAL}  (praktikan harus terlepas)`);
  console.log(`  C ${formatTgl(ymd(lusa))} 16:00–17:00  kelas ${KELAS_TUJUAN}  (praktikan harus masuk)`);
  console.log(`  D ${formatTgl(tglUlang[MINGGU_BENTROK])} ${JAM_ULANG.mulai}–${JAM_ULANG.selesai}  pemakai lab lain (bentrok sesi berulang)`);
  console.log(`\nIsian form sesi berulang (langkah 4 panduan):`);
  console.log(`  Praktikum "${PRAKTIKUM_DEMO}", kelas ${KELAS_TUJUAN}, asprak ${asprak.nama}, lab ${lab.nama},`);
  console.log(`  tanggal ${formatTgl(tglUlang[0])}, ${JAM_ULANG.mulai}–${JAM_ULANG.selesai},`);
  console.log(`  centang "Ulangi tiap minggu", jumlah pertemuan ${PERTEMUAN_ULANG}.`);
  console.log(`  Harapan: ${PERTEMUAN_ULANG - 1} sesi dibuat, ${formatTgl(tglUlang[MINGGU_BENTROK])} dilewati karena lab dipakai.`);
  console.log(`\nWaktu penting:`);
  console.log(`  Terima pindah kelas SEBELUM ${hm(pengingat)} supaya pengingat sesi A sempat terjadwal.`);
  console.log(`  ${hm(pengingat)}  pengingat muncul di HP praktikan, tombol Buka Sesi aktif di HP asprak.`);
  console.log(`\nSetelah mencoba di HP: node scripts/demo-revisi.mjs cek --praktikan ${ambilArg('praktikan')}`);
}

// ---------------------------------------------------------------------------
// cek
// ---------------------------------------------------------------------------
async function cek() {
  const praktikan = await cariAkun(ambilArg('praktikan'), 'praktikan');
  const hasil = [];
  const catat = (lolos, teks, ket = '') => hasil.push({ lolos, teks, ket });

  const ambil = async (id) => {
    const s = await db.collection('sessions').doc(id).get();
    return s.exists ? s.data() : null;
  };
  const [segera, asal, tujuan, bentrok] = await Promise.all(
    ['segera', 'kelas-asal', 'kelas-tujuan', 'bentrok'].map((x) => ambil(`${AWALAN}${x}`)),
  );
  if (!segera || !asal || !tujuan || !bentrok) {
    throw new Error('Data demo tidak lengkap. Jalankan "siapkan" dulu.');
  }

  // 3. Pindah kelas oleh aslab
  const pengajuan = (await db.collection('pengajuanKelas').doc(praktikan.uid).get()).data();
  catat(pengajuan?.status === 'diterima', 'Pengajuan pindah kelas diterima', `status: ${pengajuan?.status ?? '-'}, oleh ${pengajuan?.diputuskanOleh ?? '-'}`);
  catat(praktikan.kelas === KELAS_TUJUAN, `Kelas praktikan jadi ${KELAS_TUJUAN}`, `kelas sekarang: ${praktikan.kelas}`);
  catat(!asal.pesertaIds.includes(praktikan.uid), `Praktikan terlepas dari sesi mendatang kelas ${KELAS_AWAL} (B)`);
  catat(tujuan.pesertaIds.includes(praktikan.uid), `Praktikan masuk ke sesi mendatang kelas ${KELAS_TUJUAN} (C)`);
  catat(segera.pesertaIds.includes(praktikan.uid) || segera.status !== 'belum_dibuka', `Praktikan masuk ke sesi A (${KELAS_TUJUAN}, hari ini)`, 'sesi yang sudah dibuka tidak disinkron, wajar bila terima setelah dibuka');

  // 1. Buka/tutup oleh asprak
  catat(segera.status !== 'belum_dibuka', 'Sesi A sudah dibuka asprak', `status: ${segera.status}`);
  const kode = await db.collection('sessionCodes').doc(`${AWALAN}segera`).get();
  if (kode.exists) {
    catat(kode.data().asistenId === segera.asistenId, 'Kode sesi A dibuat oleh asprak pengajar (bukan aslab)');
  }

  // 4. Sesi berulang
  const tgl = tanggalUlang();
  const snapUlang = await db
    .collection('sessions')
    .where('kelasLab', '==', KELAS_TUJUAN)
    .where('labId', '==', bentrok.labId)
    .get();
  const ulang = snapUlang.docs
    .filter((d) => !d.id.startsWith(AWALAN))
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((s) => s.jamMulai === JAM_ULANG.mulai && tgl.includes(s.tanggal));
  const harapan = tgl.filter((_, i) => i !== MINGGU_BENTROK);
  const adaSemua = harapan.every((t) => ulang.some((s) => s.tanggal === t));
  catat(adaSemua, `Sesi berulang dibuat ${harapan.length}x tiap Senin`, `ditemukan ${ulang.length}: ${ulang.map((s) => s.tanggal).sort().join(', ') || '-'}`);
  catat(!ulang.some((s) => s.tanggal === tgl[MINGGU_BENTROK]), `Minggu bentrok (${tgl[MINGGU_BENTROK]}) dilewati`);
  catat(ulang.length > 0 && ulang.every((s) => s.pesertaIds.includes(praktikan.uid)), 'Peserta sesi berulang otomatis memuat praktikan kelas E1');
  const peranPengajar = await Promise.all(
    [...new Set(ulang.map((s) => s.asistenId))].map(async (uid) => (await db.collection('users').doc(uid).get()).data()?.role),
  );
  catat(
    ulang.length > 0 && ulang.every((s) => s.status === 'belum_dibuka') && peranPengajar.every((r) => r === 'asprak' || r === 'asisten'),
    'Sesi berulang belum dibuka dan pengajarnya asprak (bukan aslab)',
    `peran pengajar: ${peranPengajar.join(', ') || '-'}`,
  );

  console.log('\nHasil cek demo revisi:');
  hasil.forEach((h) => console.log(`  ${h.lolos ? 'LOLOS' : 'GAGAL'}  ${h.teks}${h.ket ? `  (${h.ket})` : ''}`));
  const gagal = hasil.filter((h) => !h.lolos).length;
  console.log(`\n${hasil.length - gagal}/${hasil.length} lolos.`);
  console.log('Hal yang hanya bisa dicek di layar (tombol, pengingat, rules aslab) ada di panduan demo.');
  process.exitCode = gagal > 0 ? 1 : 0;
}

// ---------------------------------------------------------------------------
// bersihkan
// ---------------------------------------------------------------------------
async function bersihkan() {
  const praktikan = await cariAkun(ambilArg('praktikan'), 'praktikan');
  const bentrok = (await db.collection('sessions').doc(`${AWALAN}bentrok`).get()).data();
  const idSesi = ['segera', 'kelas-asal', 'kelas-tujuan', 'bentrok'].map((x) => `${AWALAN}${x}`);

  // Sesi berulang buatan aplikasi (ID acak) yang cocok persis dengan isian demo dan belum dibuka.
  const tgl = tanggalUlang();
  if (bentrok) {
    const snap = await db.collection('sessions').where('kelasLab', '==', KELAS_TUJUAN).where('labId', '==', bentrok.labId).get();
    snap.docs
      .filter((d) => {
        const s = d.data();
        return !d.id.startsWith(AWALAN) && s.jamMulai === JAM_ULANG.mulai && s.jamSelesai === JAM_ULANG.selesai && tgl.includes(s.tanggal) && s.status === 'belum_dibuka';
      })
      .forEach((d) => idSesi.push(d.id));
  }

  const batch = db.batch();
  let total = 0;
  for (const id of idSesi) {
    batch.delete(db.collection('sessions').doc(id));
    batch.delete(db.collection('sessionCodes').doc(id));
    total += 1;
    for (const koleksi of ['attendances', 'fines', 'leaveRequests']) {
      const snap = await db.collection(koleksi).where('sessionId', '==', id).get();
      snap.docs.forEach((d) => batch.delete(d.ref));
    }
  }
  const notif = await db.collection('notifications').where('targetUserIds', 'array-contains', praktikan.uid).get();
  const notifDemo = notif.docs.filter((d) => {
    const n = d.data();
    return idSesi.includes(n.sessionId) || ['kelas_diterima', 'kelas_ditolak', 'kelas_dipindah_aslab'].includes(n.type);
  });
  notifDemo.forEach((d) => batch.delete(d.ref));
  batch.delete(db.collection('pengajuanKelas').doc(praktikan.uid));
  batch.delete(db.collection('classes').doc(ID_KELAS_DEMO));
  batch.update(db.collection('users').doc(praktikan.uid), { kelas: KELAS_AWAL, kelasKuliah: KELAS_AWAL.slice(0, 1) });
  await batch.commit();
  console.log(`Bersih: ${total} sesi demo (termasuk sesi berulang), kelas E1 demo, ${notifDemo.length} notifikasi, pengajuan pindah kelas dihapus; kelas praktikan kembali ${KELAS_AWAL}.`);
}

const mode = process.argv[2];
const jalankan = { siapkan, cek, bersihkan }[mode];
if (!jalankan) {
  console.log('Pakai: node scripts/demo-revisi.mjs <siapkan|cek|bersihkan> --praktikan <email> [--aslab <email> --asprak <email>]');
  process.exit(1);
}
jalankan().catch((e) => {
  console.error(e.message ?? e);
  process.exit(1);
});
