// SRS4-01 (PIC A — Yoas): pengujian parser CSV, validator 3 tipe bulk import,
// serta logika murni distribusi praktikan antar kelas (top-down oleh Aslab).
import {
  hitungPerubahanSesiPindahKelas,
  parseBulkCsv,
  parseCsvMatrix,
  revalidateDraftRows,
  SAMPLE_DEMO_CSV,
  slugifyLabId,
  TEMPLATE_CSV,
  toAuditRows,
  type SesiRingkasDistribusi,
} from '@/utils/csv';

describe('slugifyLabId', () => {
  it('mengubah nama lab menjadi slug huruf kecil yang rapi', () => {
    expect(slugifyLabId('Lab Multimedia 1')).toBe('lab-multimedia-1');
    expect(slugifyLabId('  Gedung AP / Lantai 2  ')).toBe('gedung-ap-lantai-2');
    expect(slugifyLabId('---')).toBe('');
  });
});

describe('parseCsvMatrix', () => {
  it('mendukung kutip ganda, koma di dalam teks, escape kutip, dan UTF-8 BOM', () => {
    const csv = '\uFEFFnama,deskripsi\r\n"Lab A, Lt 2","Ruang ""Utama"" FSM"\r\n\r\n';
    expect(parseCsvMatrix(csv)).toEqual([
      ['nama', 'deskripsi'],
      ['Lab A, Lt 2', 'Ruang "Utama" FSM'],
    ]);
  });

  it('mendeteksi pemisah titik-koma (;) ekspor Excel Indonesia secara otomatis', () => {
    const csv = 'nama;nim;email;kelas\nBudi Santoso;24060123120001;budi@students.undip.ac.id;A1';
    expect(parseCsvMatrix(csv)).toEqual([
      ['nama', 'nim', 'email', 'kelas'],
      ['Budi Santoso', '24060123120001', 'budi@students.undip.ac.id', 'A1'],
    ]);
  });
});

describe('parseBulkCsv & revalidateDraftRows (3 tipe)', () => {
  it('menerima semua baris dari TEMPLATE_CSV bawaan sebagai valid dan accepted', () => {
    const labs = parseBulkCsv('lab', TEMPLATE_CSV.lab);
    expect(labs).toHaveLength(2);
    expect(labs.every((r) => r.valid && r.decision === 'accepted')).toBe(true);
    expect(labs[0].payload.subKelas).toEqual(['A1', 'A2']);

    const praktikan = parseBulkCsv('praktikan', TEMPLATE_CSV.praktikan);
    expect(praktikan).toHaveLength(3);
    expect(praktikan.every((r) => r.valid && r.decision === 'accepted')).toBe(true);

    const asprak = parseBulkCsv('asprak', TEMPLATE_CSV.asprak, {
      knownLabIds: ['lab-informatika-b', 'lab-informatika-c'],
    });
    expect(asprak).toHaveLength(2);
    expect(asprak.every((r) => r.valid && r.decision === 'accepted')).toBe(true);
  });

  it('menandai baris tidak valid sebagai pending di SAMPLE_DEMO_CSV', () => {
    const demoPraktikan = parseBulkCsv('praktikan', SAMPLE_DEMO_CSV.praktikan);
    expect(demoPraktikan).toHaveLength(4);
    expect(demoPraktikan[0].valid).toBe(true);
    expect(demoPraktikan[3].valid).toBe(false);
    expect(demoPraktikan[3].decision).toBe('pending');
    expect(demoPraktikan[3].errors.length).toBeGreaterThan(0);
  });

  it('mendeteksi NIM ganda dan memulihkan baris kembarannya jika salah satu ditolak', () => {
    const csvDuplikat = [
      'nama,nim,email,kelas',
      'Andi,24060123120099,andi1@students.undip.ac.id,A1',
      'Andi Kembar,24060123120099,andi2@students.undip.ac.id,A2',
    ].join('\n');

    const awal = parseBulkCsv('praktikan', csvDuplikat);
    expect(awal[0].valid).toBe(false);
    expect(awal[1].valid).toBe(false);

    // Tolak baris kedua -> baris pertama menjadi valid dan bisa diterima
    const setelahTolak = revalidateDraftRows(
      'praktikan',
      awal.map((r, i) =>
        i === 1 ? { ...r, decision: 'rejected' } : { ...r, decision: 'edited' },
      ),
    );
    expect(setelahTolak[0].valid).toBe(true);
    expect(setelahTolak[0].decision).toBe('edited');
    expect(setelahTolak[1].decision).toBe('rejected');

    const audit = toAuditRows(setelahTolak);
    expect(audit[0].status).toBe('edited');
    expect(audit[1].status).toBe('rejected');
  });
});

describe('hitungPerubahanSesiPindahKelas (SRS4-01 Bab 5.1)', () => {
  const SESI_UJI: SesiRingkasDistribusi[] = [
    {
      id: 'sesi-a1-mendatang',
      kelasLab: 'A1',
      tanggal: '2026-12-10',
      status: 'belum_dibuka',
      pesertaIds: ['u-1', 'u-2'],
    },
    {
      id: 'sesi-a1-sudah-ditutup',
      kelasLab: 'A1',
      tanggal: '2026-12-10',
      status: 'ditutup',
      pesertaIds: ['u-1', 'u-2'],
    },
    {
      id: 'sesi-a1-lampau',
      kelasLab: 'A1',
      tanggal: '2026-11-01',
      status: 'belum_dibuka',
      pesertaIds: ['u-1'],
    },
    {
      id: 'sesi-b2-mendatang',
      kelasLab: 'B2',
      tanggal: '2026-12-12',
      status: 'belum_dibuka',
      pesertaIds: ['u-9'],
    },
    {
      id: 'sesi-b2-sedang-dibuka',
      kelasLab: 'B2',
      tanggal: '2026-12-01',
      status: 'dibuka',
      pesertaIds: ['u-9'],
    },
    {
      id: 'sesi-b2-diarsipkan',
      kelasLab: 'B2',
      tanggal: '2026-12-15',
      status: 'belum_dibuka',
      pesertaIds: ['u-9'],
      diarsipkan: true,
    },
  ];

  it('hanya melepas dan menambahkan peserta pada sesi masa depan berstatus belum_dibuka', () => {
    const perubahan = hitungPerubahanSesiPindahKelas({
      sessions: SESI_UJI,
      userId: 'u-1',
      kelasLama: 'A1',
      kelasBaru: 'B2',
      hariIniYmd: '2026-12-01',
    });

    expect(perubahan).toEqual([
      {
        sessionId: 'sesi-a1-mendatang',
        aksi: 'hapus',
        pesertaIdsBaru: ['u-2'],
      },
      {
        sessionId: 'sesi-b2-mendatang',
        aksi: 'tambah',
        pesertaIdsBaru: ['u-9', 'u-1'],
      },
    ]);
  });

  it('mengembalikan array kosong bila kelas asal sama dengan kelas tujuan', () => {
    expect(
      hitungPerubahanSesiPindahKelas({
        sessions: SESI_UJI,
        userId: 'u-1',
        kelasLama: 'A1',
        kelasBaru: 'a1',
        hariIniYmd: '2026-12-01',
      }),
    ).toEqual([]);
  });

  it('melewati sesi hari ini yang jam selesainya sudah lewat, tapi tetap memindahkan sesi yang belum selesai', () => {
    const sesiHariIni: SesiRingkasDistribusi[] = [
      { id: 'pagi-sudah-lewat', kelasLab: 'A1', tanggal: '2026-12-03', jamSelesai: '10:00', status: 'belum_dibuka', pesertaIds: ['u-1'] },
      { id: 'siang-belum-selesai', kelasLab: 'A1', tanggal: '2026-12-03', jamSelesai: '15:00', status: 'belum_dibuka', pesertaIds: ['u-1'] },
      { id: 'besok', kelasLab: 'B2', tanggal: '2026-12-04', jamSelesai: '08:00', status: 'belum_dibuka', pesertaIds: [] },
    ];
    const perubahan = hitungPerubahanSesiPindahKelas({
      sessions: sesiHariIni,
      userId: 'u-1',
      kelasLama: 'A1',
      kelasBaru: 'B2',
      hariIniYmd: '2026-12-03',
      jamSekarang: '14:00',
    });
    expect(perubahan.map((p) => p.sessionId)).toEqual(['siang-belum-selesai', 'besok']);
  });
});
