// Seeder data dummy MASSAL (SRS Sprint 4 Bab 2 poin 1), dipanggil dari scripts/seed-uji.mjs:
//   node scripts/seed-uji.mjs --massal                    (200 praktikan, 20 asprak, 4 aslab, 30 sesi)
//   node scripts/seed-uji.mjs --massal --praktikan-massal 300 --sesi-massal 45   (tambah lebih banyak)
//   node scripts/seed-uji.mjs --hapus-massal              (hapus hanya data massal)
//   node scripts/seed-uji.mjs --hapus                     (hapus semua data uji, termasuk massal)
//
// Semua ID berawalan "uji-massal-" dan dibuat deterministik (PRNG dengan seed tetap), jadi:
// - menjalankan ulang menimpa data yang sama (idempoten), tidak menggandakan;
// - menaikkan jumlah (mis. --praktikan-massal 300) menambah data baru di atas yang lama.
//
// Data mengikuti logika aplikasi, bukan acak:
// - Praktikan dibagi rata ke kelas A1–F2; peserta sesi = praktikan di kelas sesi itu.
// - Kelas praktikum (koleksi classes) punya 1–2 asprak pengampu; lab kelas dipilih dari lab yang
//   sub-kelasnya memuat kode kelas itu (sama seperti Matkul & Kelas).
// - Sesi di jam operasional lab (07:00–21:00), hari kerja, tanpa bentrok lab/asprak/kelas.
// - Sesi lampau berstatus ditutup (diarsipkan bila lewat > 24 jam, sama seperti cron);
//   sesi mendatang belum_dibuka.
// - Presensi: menit telat = selisih dari jam mulai − toleransi lab (sama dengan hitungKeterlambatan).
//   Telat → denda jenis telat; tidak hadir tanpa izin diterima → denda alpha; nominal = denda lab.
// - Izin diterima → tidak ada presensi dan tidak ada denda; izin ditolak → denda alpha.
// - Denda lunas punya dokumen payments settlement; kedaluwarsa punya payments expire;
//   dibatalkan punya alasan dari asprak.
// - Akun massal hanya dokumen users (tidak bisa login); dipakai untuk isi Dashboard, Rekap, dll.

export const AWALAN_MASSAL = 'uji-massal-';
const KOLEKSI_MASSAL = ['users', 'classes', 'sessions', 'attendances', 'leaveRequests', 'fines', 'payments', 'notifications'];
const KELAS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'D1', 'D2', 'E1', 'E2', 'F1', 'F2'];
const SLOT = [
  ['07:30', '09:30'],
  ['10:00', '12:00'],
  ['13:00', '15:00'],
  ['15:30', '17:30'],
  ['18:30', '20:30'],
];
// Tiap matkul membuka 6 kelas; kelas yang sama bisa mengambil beberapa matkul.
const MATKUL = [
  { nama: 'Basis Data', kelas: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] },
  { nama: 'Sistem Operasi', kelas: ['D1', 'D2', 'E1', 'E2', 'F1', 'F2'] },
  { nama: 'Jaringan Komputer', kelas: ['A1', 'A2', 'C1', 'C2', 'E1', 'E2'] },
  { nama: 'Pemrograman Mobile', kelas: ['B1', 'B2', 'D1', 'D2', 'F1', 'F2'] },
];
const NAMA_DEPAN = ['Adi', 'Ayu', 'Bagas', 'Bella', 'Citra', 'Dimas', 'Dewi', 'Eka', 'Fajar', 'Fitri', 'Galih', 'Hana', 'Indra', 'Intan', 'Joko', 'Kirana', 'Laras', 'Made', 'Nadia', 'Oki', 'Putri', 'Raka', 'Rani', 'Sari', 'Teguh', 'Umi', 'Vina', 'Wahyu', 'Yoga', 'Zahra'];
const NAMA_BELAKANG = ['Pratama', 'Lestari', 'Wijaya', 'Rahmawati', 'Santoso', 'Kusuma', 'Saputra', 'Permata', 'Hidayat', 'Anggraini', 'Nugroho', 'Maharani', 'Setiawan', 'Puspita', 'Gunawan'];
const ALASAN_IZIN = [
  ['sakit', 'Demam tinggi, ada surat keterangan dari klinik kampus.'],
  ['sakit', 'Sakit perut sejak pagi, disarankan istirahat oleh dokter.'],
  ['izin', 'Menghadiri pernikahan saudara di luar kota.'],
  ['izin', 'Mengikuti lomba mewakili fakultas.'],
  ['izin', 'Ada urusan keluarga mendadak yang tidak bisa ditinggal.'],
];
const ALASAN_BATAL = ['Izin telat ke asprak', 'Asprak telat membuka sesi', 'Kendala GPS atau aplikasi'];
const METODE_BAYAR = ['qris', 'gopay', 'bank_transfer', 'shopeepay'];

const pad = (n, w = 2) => String(n).padStart(w, '0');

/** PRNG deterministik (mulberry32) supaya data sama setiap dijalankan. */
function buatAcak(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function tanggalLokal(geserHari) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + geserHari);
  return d;
}
const keYmd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
function waktu(ymd, hm, tambahMenit = 0) {
  const [y, m, d] = ymd.split('-').map(Number);
  const [h, mi] = hm.split(':').map(Number);
  return new Date(y, m - 1, d, h, mi + tambahMenit, 0, 0);
}

/** Lab yang boleh dipakai kelas: sub-kelas memuat kode itu, atau sub-kelas kosong (sama dengan labUntukKelas). */
function labUntukKelas(labs, kelas) {
  return labs.filter((l) => !Array.isArray(l.subKelas) || l.subKelas.length === 0 || l.subKelas.includes(kelas));
}

function ambilAngka(nama, bawaan) {
  const i = process.argv.indexOf(`--${nama}`);
  const n = i >= 0 ? Number(process.argv[i + 1]) : NaN;
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : bawaan;
}

async function tulisBertahap(db, dokumen) {
  for (let i = 0; i < dokumen.length; i += 400) {
    const batch = db.batch();
    dokumen.slice(i, i + 400).forEach(({ koleksi, id, data }) => batch.set(db.collection(koleksi).doc(id), data));
    await batch.commit();
  }
}

export async function hapusMassal(db) {
  let total = 0;
  for (const koleksi of KOLEKSI_MASSAL) {
    const snap = await db.collection(koleksi).get();
    const target = snap.docs.filter((d) => d.id.startsWith(AWALAN_MASSAL));
    for (let i = 0; i < target.length; i += 400) {
      const batch = db.batch();
      target.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
    total += target.length;
    console.log(`  ${koleksi}: ${target.length} dokumen massal dihapus`);
  }
  console.log(`Selesai, ${total} dokumen massal dihapus.`);
}

export async function isiMassal(db) {
  const jumlah = {
    praktikan: ambilAngka('praktikan-massal', 200),
    asprak: ambilAngka('asprak-massal', 20),
    aslab: ambilAngka('aslab-massal', 4),
    sesi: ambilAngka('sesi-massal', 30),
  };
  const acak = buatAcak(20261130);
  const pilih = (arr) => arr[Math.floor(acak() * arr.length)];
  const sekarangIso = new Date().toISOString();

  // ---- Lab nyata dari Firestore (dibuat aslab lewat Kelola Lab / Bulk CSV) ----
  const labSnap = await db.collection('labs').get();
  const labs = labSnap.docs.map((d) => {
    const x = d.data();
    return {
      id: d.id,
      namaLab: typeof x.namaLab === 'string' ? x.namaLab : d.id,
      subKelas: Array.isArray(x.subKelas) ? x.subKelas : [],
      grace: typeof x.gracePeriodMenit === 'number' ? x.gracePeriodMenit : 15,
      denda: typeof x.dendaPerKelambatan === 'number' && x.dendaPerKelambatan > 0
        ? x.dendaPerKelambatan
        : typeof x.dendaNominal === 'number' && x.dendaNominal > 0 ? x.dendaNominal : 10000,
      radius: typeof x.radiusMeter === 'number' ? x.radiusMeter : 50,
    };
  });
  if (labs.length === 0) throw new Error('Belum ada lab di Firestore. Tambahkan lab lewat Kelola Lab dulu.');

  const dokumen = [];
  const tambah = (koleksi, id, data) => dokumen.push({ koleksi, id, data });

  // ---- Akun (dokumen users saja) ----
  const namaUnik = (i) => `${NAMA_DEPAN[i % NAMA_DEPAN.length]} ${NAMA_BELAKANG[Math.floor(i / NAMA_DEPAN.length) % NAMA_BELAKANG.length]}`;
  const praktikan = [];
  for (let i = 1; i <= jumlah.praktikan; i += 1) {
    const id = `${AWALAN_MASSAL}praktikan-${pad(i, 3)}`;
    const kelas = KELAS[(i - 1) % KELAS.length];
    const p = { id, nama: `${namaUnik(i - 1)} (uji)`, kelas };
    praktikan.push(p);
    tambah('users', id, {
      nama: p.nama, nim: `2406012599${pad(i, 4)}`, email: `praktikan${pad(i, 3)}@massal.uji`, role: 'praktikan', kelas,
    });
  }
  const asprak = [];
  for (let i = 1; i <= jumlah.asprak; i += 1) {
    const id = `${AWALAN_MASSAL}asprak-${pad(i)}`;
    const nama = `${namaUnik(i + 100)} (asprak uji)`;
    asprak.push({ id, nama });
    tambah('users', id, { nama, nim: `2406012198${pad(i, 4)}`, email: `asprak${pad(i)}@massal.uji`, role: 'asprak' });
  }
  for (let i = 1; i <= jumlah.aslab; i += 1) {
    const id = `${AWALAN_MASSAL}aslab-${pad(i)}`;
    tambah('users', id, { nama: `${namaUnik(i + 200)} (aslab uji)`, nim: `2406012097${pad(i, 4)}`, email: `aslab${pad(i)}@massal.uji`, role: 'aslab' });
  }

  // ---- Kelas praktikum: tiap asprak mengampu ≤ 2 kelas; kelas awal diampu 2 asprak ----
  const kelasDocs = [];
  let giliran = 0;
  MATKUL.forEach((mk, m) => {
    mk.kelas.forEach((kl, k) => {
      const id = `${AWALAN_MASSAL}kelas-${pad(m * 6 + k + 1)}`;
      const pengampu = [asprak[giliran % asprak.length].id];
      giliran += 1;
      if ((m * 6 + k) % 4 === 0 && asprak.length > 1) {
        pengampu.push(asprak[giliran % asprak.length].id);
        giliran += 1;
      }
      const labBoleh = labUntukKelas(labs, kl);
      const lab = (labBoleh.length ? labBoleh : labs)[k % (labBoleh.length || labs.length)];
      const doc = { id, praktikum: mk.nama, kelasLab: kl, labId: lab.id, asprakIds: [...new Set(pengampu)], createdAt: sekarangIso, updatedAt: sekarangIso };
      kelasDocs.push(doc);
      const { id: _abaikan, ...data } = doc;
      tambah('classes', id, data);
    });
  });

  // ---- Sesi: tersebar −42 s.d. +18 hari, hari kerja, tanpa bentrok ----
  const terpakai = new Set();
  const kunci = (jenis, siapa, ymd, slot) => `${jenis}|${siapa}|${ymd}|${slot}`;
  const sesiDocs = [];
  let hari = -42;
  let idxKelas = 0;
  let percobaan = 0;
  while (sesiDocs.length < jumlah.sesi && percobaan < jumlah.sesi * 50) {
    percobaan += 1;
    const tgl = tanggalLokal(hari);
    hari += 2;
    if (hari > 18) hari = -41 + (percobaan % 2);
    if (tgl.getDay() === 0 || tgl.getDay() === 6) continue;
    const ymd = keYmd(tgl);
    const kls = kelasDocs[idxKelas % kelasDocs.length];
    const slotIdx = Math.floor(acak() * SLOT.length);
    const pengajar = kls.asprakIds[0];
    const bentrok = [kunci('lab', kls.labId, ymd, slotIdx), kunci('asprak', pengajar, ymd, slotIdx), kunci('kelas', kls.kelasLab, ymd, slotIdx)];
    if (bentrok.some((b) => terpakai.has(b))) continue;
    bentrok.forEach((b) => terpakai.add(b));
    idxKelas += 1;

    const [jamMulai, jamSelesai] = SLOT[slotIdx];
    const selesai = waktu(ymd, jamSelesai);
    const sudahLewat = selesai.getTime() < Date.now();
    const lab = labs.find((l) => l.id === kls.labId);
    const id = `${AWALAN_MASSAL}sesi-${pad(sesiDocs.length + 1, 3)}`;
    const s = {
      id,
      praktikum: kls.praktikum,
      kelasLab: kls.kelasLab,
      kelasId: kls.id,
      labId: kls.labId,
      tanggal: ymd,
      jamMulai,
      jamSelesai,
      asistenId: pengajar,
      asistenNama: asprak.find((a) => a.id === pengajar)?.nama ?? 'Asprak',
      pesertaIds: praktikan.filter((p) => p.kelas === kls.kelasLab).map((p) => p.id),
      status: sudahLewat ? 'ditutup' : 'belum_dibuka',
      asistenCoords: null,
      kodeSesi: null,
      createdAt: sekarangIso,
      updatedAt: sudahLewat ? waktu(ymd, jamSelesai, 5).toISOString() : sekarangIso,
      ...(sudahLewat && Date.now() - selesai.getTime() > 24 * 3600 * 1000
        ? { diarsipkan: true, diarsipkanAt: sekarangIso }
        : {}),
      _lab: lab,
    };
    sesiDocs.push(s);
  }

  // ---- Presensi, izin, denda, pembayaran untuk sesi yang sudah lewat ----
  const ringkas = { presensi: 0, izin: 0, denda: 0, bayar: 0, notif: 0 };
  const notifikasi = [];
  let nomorOrder = 0;
  for (const s of sesiDocs) {
    const { _lab: lab, id: sesiId, ...dataSesi } = s;
    tambah('sessions', sesiId, dataSesi);
    if (s.status !== 'ditutup') continue;
    const snapshot = { praktikum: s.praktikum, kelasLab: s.kelasLab, tanggal: s.tanggal, jamMulai: s.jamMulai, jamSelesai: s.jamSelesai, labNama: lab.namaLab };
    const akhirSesi = waktu(s.tanggal, s.jamSelesai).toISOString();

    for (const uid of s.pesertaIds) {
      const docId = `${sesiId}_${uid}`;
      const r = acak();
      let denda = null;

      if (r < 0.06) {
        // Izin diterima: tidak hadir, tidak didenda.
        const [kategori, alasan] = pilih(ALASAN_IZIN);
        tambah('leaveRequests', docId, {
          sessionId: sesiId, userId: uid, alasan, kategoriAi: kategori, sentimenAi: 'netral', status: 'diterima',
          createdAt: waktu(s.tanggal, '06:30', -24 * 60).toISOString(),
          diputuskanOleh: s.asistenNama, diputuskanAt: waktu(s.tanggal, '07:00').toISOString(),
        });
        ringkas.izin += 1;
        if (notifikasi.length < 20) notifikasi.push({ type: 'izin_diterima', uid, sesi: s, waktuIso: waktu(s.tanggal, '07:00').toISOString() });
        continue;
      }
      if (r < 0.08) {
        // Izin ditolak lalu tidak hadir → alpha.
        const [kategori, alasan] = pilih(ALASAN_IZIN);
        tambah('leaveRequests', docId, {
          sessionId: sesiId, userId: uid, alasan, kategoriAi: kategori, sentimenAi: 'netral', status: 'ditolak',
          createdAt: waktu(s.tanggal, '06:30', -24 * 60).toISOString(),
          diputuskanOleh: s.asistenNama, diputuskanAt: waktu(s.tanggal, '07:00').toISOString(),
        });
        ringkas.izin += 1;
        denda = { jenis: 'alpha', menit: 0, dibuat: akhirSesi };
      } else if (r < 0.14) {
        // Tidak hadir tanpa izin → alpha.
        denda = { jenis: 'alpha', menit: 0, dibuat: akhirSesi };
      } else {
        // Hadir: 13% telat lewat toleransi lab, sisanya tepat waktu (selisih ≤ toleransi).
        const telat = acak() < 0.13;
        const selisih = telat ? lab.grace + 1 + Math.floor(acak() * 25) : Math.floor(acak() * (lab.grace + 1));
        const menitTerlambat = Math.max(0, selisih - lab.grace);
        const waktuPresensi = waktu(s.tanggal, s.jamMulai, selisih).toISOString();
        if (menitTerlambat > 0) denda = { jenis: 'telat', menit: menitTerlambat, dibuat: waktuPresensi };
        tambah('attendances', docId, {
          sessionId: sesiId, userId: uid, waktuPresensi, kode: '123456', metode: acak() < 0.85 ? 'qr' : 'kode',
          menitTerlambat, fineId: denda ? docId : null,
          jarakMeter: Math.floor(3 + acak() * Math.max(5, lab.radius - 5)), radiusSaatPresensi: lab.radius,
          sessionSnapshot: snapshot,
        });
        ringkas.presensi += 1;
      }

      if (!denda) continue;
      // Status denda: 25% lunas, 6% kedaluwarsa, 8% dibatalkan asprak, sisanya menunggu.
      const rs = acak();
      const status = rs < 0.25 ? 'paid' : rs < 0.31 ? 'expired' : rs < 0.39 ? 'cancelled' : 'pending';
      const fine = {
        sessionId: sesiId, userId: uid, labId: s.labId, praktikum: s.praktikum, kelasLab: s.kelasLab,
        jumlahMenitTerlambat: denda.menit, jenis: denda.jenis, nominal: lab.denda, status,
        createdAt: denda.dibuat, updatedAt: denda.dibuat, midtransOrderId: null, snapToken: null, snapRedirectUrl: null,
        sessionSnapshot: snapshot,
      };
      if (status === 'cancelled') {
        fine.cancelledReason = `${pilih(ALASAN_BATAL)} — ${s.asistenNama}`;
        fine.cancelledBy = s.asistenId;
      }
      if (status === 'paid' || status === 'expired') {
        nomorOrder += 1;
        const orderId = `${AWALAN_MASSAL}order-${pad(nomorOrder, 3)}`;
        const dibuat = new Date(new Date(denda.dibuat).getTime() + 2 * 3600 * 1000).toISOString();
        const lunas = new Date(new Date(dibuat).getTime() + 10 * 60 * 1000).toISOString();
        fine.midtransOrderId = orderId;
        fine.updatedAt = status === 'paid' ? lunas : dibuat;
        tambah('payments', orderId, {
          fineId: docId, userId: uid, nominal: lab.denda, midtransOrderId: orderId, midtransTransactionId: `${orderId}-trx`,
          paymentType: pilih(METODE_BAYAR), status: status === 'paid' ? 'settlement' : 'expire',
          createdAt: dibuat, ...(status === 'paid' ? { settledAt: lunas } : {}),
        });
        ringkas.bayar += 1;
        if (status === 'paid' && notifikasi.length < 20) notifikasi.push({ type: 'pembayaran_sukses', uid, sesi: s, fineId: docId, nominal: lab.denda, waktuIso: lunas });
      }
      tambah('fines', docId, fine);
      ringkas.denda += 1;
      if (notifikasi.length < 20) notifikasi.push({ type: 'tagihan_baru', uid, sesi: s, fineId: docId, nominal: lab.denda, jenis: denda.jenis, menit: denda.menit, waktuIso: denda.dibuat });
    }
  }

  // ---- Pemberitahuan contoh (teksnya sama dengan pembuat pesan di aplikasi) ----
  const rp = (n) => 'Rp' + Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  notifikasi.forEach((n, i) => {
    const sesi = `${n.sesi.praktikum} (${n.sesi.kelasLab})`;
    const isi =
      n.type === 'tagihan_baru'
        ? { title: 'Tagihan denda baru', body: n.jenis === 'alpha'
            ? `Kamu tidak hadir di sesi ${sesi} tanpa izin. Denda ${rp(n.nominal)} menunggu pembayaran.`
            : `Kamu terlambat ${n.menit} menit di ${sesi}. Denda ${rp(n.nominal)} menunggu pembayaran.` }
        : n.type === 'pembayaran_sukses'
          ? { title: 'Pembayaran berhasil', body: `Denda ${sesi} sebesar ${rp(n.nominal)} sudah lunas.` }
          : { title: 'Izin diterima', body: `Izin untuk ${sesi} diterima oleh ${n.sesi.asistenNama}.` };
    tambah('notifications', `${AWALAN_MASSAL}notif-${pad(i + 1, 3)}`, {
      type: n.type, targetUserIds: [n.uid], sessionId: n.sesi.id, ...(n.fineId ? { fineId: n.fineId } : {}),
      ...isi, createdAt: n.waktuIso, readBy: [],
    });
    ringkas.notif += 1;
  });

  await tulisBertahap(db, dokumen);
  console.log('');
  console.log(`Data massal ditulis: ${jumlah.praktikan} praktikan, ${jumlah.asprak} asprak, ${jumlah.aslab} aslab, ` +
    `${kelasDocs.length} kelas, ${sesiDocs.length} sesi, ${ringkas.presensi} presensi, ${ringkas.izin} izin, ` +
    `${ringkas.denda} denda, ${ringkas.bayar} pembayaran, ${ringkas.notif} pemberitahuan.`);
  if (sesiDocs.length < jumlah.sesi) {
    console.warn(`Peringatan: hanya ${sesiDocs.length} dari ${jumlah.sesi} sesi muat tanpa bentrok jadwal.`);
  }
  console.log('Hapus lagi dengan: node scripts/seed-uji.mjs --hapus-massal');
}
