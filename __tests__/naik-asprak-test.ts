// Bulk import asprak: praktikan yang dinaikkan menjadi asprak dilepas dari sesi mendatang,
// dan CSV asprak cukup berisi identitas (kolom kelas/labId lama diabaikan).
import {
  hitungSesiLepasPeserta,
  parseBulkCsv,
  SAMPLE_DEMO_CSV,
  TEMPLATE_CSV,
  type SesiRingkasDistribusi,
} from '@/utils/csv';

const sesi = (s: Partial<SesiRingkasDistribusi> & { id: string }): SesiRingkasDistribusi => ({
  kelasLab: 'D1',
  tanggal: '2026-12-05',
  status: 'belum_dibuka',
  pesertaIds: ['budi', 'ani'],
  ...s,
});

describe('hitungSesiLepasPeserta', () => {
  it('melepas akun dari semua sesi mendatang, apa pun kelasnya', () => {
    const hasil = hitungSesiLepasPeserta({
      sessions: [sesi({ id: 'd1' }), sesi({ id: 'b2', kelasLab: 'B2', pesertaIds: ['budi'] })],
      userIds: ['budi'],
      hariIniYmd: '2026-12-03',
    });
    expect(hasil).toEqual([
      { sessionId: 'd1', aksi: 'hapus', pesertaIdsBaru: ['ani'] },
      { sessionId: 'b2', aksi: 'hapus', pesertaIdsBaru: [] },
    ]);
  });

  it('tidak menyentuh sesi lampau, berlangsung, selesai, diarsipkan, atau yang tidak memuat akun', () => {
    const hasil = hitungSesiLepasPeserta({
      sessions: [
        sesi({ id: 'kemarin', tanggal: '2026-12-02' }),
        sesi({ id: 'dibuka', status: 'dibuka' }),
        sesi({ id: 'ditutup', status: 'ditutup' }),
        sesi({ id: 'arsip', diarsipkan: true }),
        sesi({ id: 'tanpa-budi', pesertaIds: ['ani'] }),
        sesi({ id: 'pagi-lewat', tanggal: '2026-12-03', jamSelesai: '10:00' }),
        sesi({ id: 'sore-nanti', tanggal: '2026-12-03', jamSelesai: '16:00' }),
      ],
      userIds: ['budi'],
      hariIniYmd: '2026-12-03',
      jamSekarang: '14:00',
    });
    expect(hasil.map((h) => h.sessionId)).toEqual(['sore-nanti']);
  });

  it('mengembalikan daftar kosong bila tidak ada akun yang dinaikkan', () => {
    expect(hitungSesiLepasPeserta({ sessions: [sesi({ id: 'd1' })], userIds: [], hariIniYmd: '2026-12-03' })).toEqual([]);
  });
});

describe('CSV asprak', () => {
  it('template baru hanya nama, nim, email dan semua barisnya valid', () => {
    expect(TEMPLATE_CSV.asprak.split('\n')[0]).toBe('nama,nim,email');
    const rows = parseBulkCsv('asprak', TEMPLATE_CSV.asprak);
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.valid)).toBe(true);
  });

  it('CSV format lama (kelas & labId) tetap terbaca dan kolom tersebut diabaikan', () => {
    const csv = 'nama,nim,email,kelas,labId\nBagas Wijaya,24060121130011,bagas@students.undip.ac.id,Z1,';
    const [row] = parseBulkCsv('asprak', csv);
    expect(row.valid).toBe(true);
    expect(row.payload).toEqual({ nama: 'Bagas Wijaya', nim: '24060121130011', email: 'bagas@students.undip.ac.id' });
  });

  it('contoh demo tetap punya satu baris yang perlu diperbaiki', () => {
    const rows = parseBulkCsv('asprak', SAMPLE_DEMO_CSV.asprak);
    expect(rows.filter((r) => !r.valid)).toHaveLength(1);
  });
});
