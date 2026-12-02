// Uji sesi berulang mingguan: deret tanggal dan pemilahan tanggal yang bentrok.
import type { Session } from '@/types';
import { pilahTanggalBerulang, tanggalMingguan } from '@/utils/sesi-berulang';

let urutan = 0;
function sesi(data: Partial<Session>): Session {
  urutan += 1;
  return {
    id: `sesi-${urutan}`,
    praktikum: 'Basis Data',
    kelasLab: 'B1',
    labId: 'lab-a',
    tanggal: '2026-12-07',
    jamMulai: '07:30',
    jamSelesai: '09:30',
    asistenId: 'asprak-1',
    pesertaIds: [],
    status: 'belum_dibuka',
    ...data,
  };
}

const rencana = { labId: 'lab-a', jamMulai: '07:30', jamSelesai: '09:30', asistenIds: ['asprak-1', 'asprak-3'], kelasId: 'kls-b1' };

describe('tanggalMingguan', () => {
  it('membuat deret tiap 7 hari mulai tanggal awal', () => {
    expect(tanggalMingguan('2026-12-07', 3)).toEqual(['2026-12-07', '2026-12-14', '2026-12-21']);
  });

  it('melewati akhir bulan dan akhir tahun dengan benar', () => {
    expect(tanggalMingguan('2026-12-28', 3)).toEqual(['2026-12-28', '2027-01-04', '2027-01-11']);
  });

  it('hari tetap sama sepanjang deret', () => {
    const hari = tanggalMingguan('2027-02-01', 8).map((t) => {
      const [y, m, d] = t.split('-').map(Number);
      return new Date(y, m - 1, d).getDay();
    });
    expect(new Set(hari).size).toBe(1);
  });
});

describe('pilahTanggalBerulang', () => {
  const tanggal = ['2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28'];

  it('semua tanggal dibuat bila tidak ada sesi lain', () => {
    const hasil = pilahTanggalBerulang([], rencana, tanggal);
    expect(hasil.dibuat).toEqual(tanggal);
    expect(hasil.dilewati).toEqual([]);
  });

  it('tanggal yang labnya dipakai dilewati', () => {
    const lain = sesi({ tanggal: '2026-12-14', asistenId: 'asprak-2', jamMulai: '08:00', jamSelesai: '10:00' });
    const hasil = pilahTanggalBerulang([lain], rencana, tanggal);
    expect(hasil.dilewati).toEqual([{ tanggal: '2026-12-14', alasan: 'lab', dengan: lain }]);
    expect(hasil.dibuat).toHaveLength(3);
  });

  it('tanggal saat asprak mengajar di lab lain dilewati', () => {
    const lain = sesi({ tanggal: '2026-12-21', labId: 'lab-b' });
    expect(pilahTanggalBerulang([lain], rencana, tanggal).dilewati).toEqual([
      { tanggal: '2026-12-21', alasan: 'asprak', dengan: lain, asprakId: 'asprak-1' },
    ]);
  });

  it('pengampu kedua yang sedang mengajar juga membuat tanggal dilewati', () => {
    const lain = sesi({ tanggal: '2026-12-14', labId: 'lab-b', asistenId: 'asprak-3' });
    expect(pilahTanggalBerulang([lain], rencana, tanggal).dilewati).toEqual([
      { tanggal: '2026-12-14', alasan: 'asprak', dengan: lain, asprakId: 'asprak-3' },
    ]);
  });

  it('tanggal saat kelas sudah punya sesi lain dilewati', () => {
    const lain = sesi({ tanggal: '2026-12-28', labId: 'lab-b', asistenId: 'asprak-2', kelasId: 'kls-b1' });
    expect(pilahTanggalBerulang([lain], rencana, tanggal).dilewati).toEqual([
      { tanggal: '2026-12-28', alasan: 'kelas', dengan: lain },
    ]);
  });

  it('jam yang hanya bersentuhan tidak dianggap bentrok', () => {
    const lain = sesi({ tanggal: '2026-12-07', jamMulai: '09:30', jamSelesai: '11:30', asistenId: 'asprak-2' });
    expect(pilahTanggalBerulang([lain], rencana, tanggal).dibuat).toEqual(tanggal);
  });
});
