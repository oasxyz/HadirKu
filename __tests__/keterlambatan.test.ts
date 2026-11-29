import {
  bacaKonfigurasiDendaApp,
  bacaKonfigurasiLab,
  buildSessionSnapshot,
  DEFAULT_DENDA_NOMINAL,
  DEFAULT_GRACE_PERIOD_MENIT,
  hitungKeterlambatan,
  tentukanGracePeriod,
  tentukanNominalDenda,
} from '@/utils/keterlambatan';

const SESI_PAGI = {
  tanggal: '2026-11-29',
  jamMulai: '08:00',
};

function waktuLokal(jam: number, menit: number, detik = 0): Date {
  return new Date(2026, 10, 29, jam, menit, detik, 0);
}

describe('hitungKeterlambatan', () => {
  it('tepat waktu saat presensi lebih awal dari jam mulai', () => {
    const hasil = hitungKeterlambatan({
      waktuPresensi: waktuLokal(7, 50),
      session: SESI_PAGI,
      gracePeriodMenit: 15,
    });

    expect(hasil).toEqual({
      terlambat: false,
      menitTerlambat: 0,
      gracePeriodMenit: 15,
    });
  });

  it('tepat waktu saat presensi persis di jam mulai', () => {
    const hasil = hitungKeterlambatan({
      waktuPresensi: waktuLokal(8, 0, 0),
      session: SESI_PAGI,
      gracePeriodMenit: 15,
    });

    expect(hasil).toEqual({
      terlambat: false,
      menitTerlambat: 0,
      gracePeriodMenit: 15,
    });
  });

  it('tepat waktu saat presensi tepat di batas grace period', () => {
    const tepatBatas = hitungKeterlambatan({
      waktuPresensi: waktuLokal(8, 15, 0),
      session: SESI_PAGI,
      gracePeriodMenit: 15,
    });
    const detikTerakhirBatas = hitungKeterlambatan({
      waktuPresensi: waktuLokal(8, 15, 59),
      session: SESI_PAGI,
      gracePeriodMenit: 15,
    });

    expect(tepatBatas).toEqual({
      terlambat: false,
      menitTerlambat: 0,
      gracePeriodMenit: 15,
    });
    expect(detikTerakhirBatas).toEqual({
      terlambat: false,
      menitTerlambat: 0,
      gracePeriodMenit: 15,
    });
  });

  it('terlambat 1 menit setelah melewati batas grace period', () => {
    const hasil = hitungKeterlambatan({
      waktuPresensi: waktuLokal(8, 16, 0),
      session: SESI_PAGI,
      gracePeriodMenit: 15,
    });

    expect(hasil).toEqual({
      terlambat: true,
      menitTerlambat: 1,
      gracePeriodMenit: 15,
    });
  });

  it('terlambat lebih dari 15 menit setelah melewati grace period', () => {
    const hasil = hitungKeterlambatan({
      waktuPresensi: waktuLokal(8, 35, 0),
      session: SESI_PAGI,
      gracePeriodMenit: 15,
    });

    expect(hasil).toEqual({
      terlambat: true,
      menitTerlambat: 20,
      gracePeriodMenit: 15,
    });
  });

  it('mendukung input waktuPresensi berupa ISO string dan epoch ms', () => {
    const target = waktuLokal(8, 22, 0);
    const dariIso = hitungKeterlambatan({
      waktuPresensi: target.toISOString(),
      session: SESI_PAGI,
      gracePeriodMenit: 15,
    });
    const dariEpoch = hitungKeterlambatan({
      waktuPresensi: target.getTime(),
      session: SESI_PAGI,
      gracePeriodMenit: 15,
    });

    expect(dariIso).toEqual({ terlambat: true, menitTerlambat: 7, gracePeriodMenit: 15 });
    expect(dariEpoch).toEqual({ terlambat: true, menitTerlambat: 7, gracePeriodMenit: 15 });
  });

  it('menggunakan fallback gracePeriodDefault dari appConfig lalu default 15 menit', () => {
    const dariConfig = hitungKeterlambatan({
      waktuPresensi: waktuLokal(8, 12, 0),
      session: SESI_PAGI,
      gracePeriodMenit: undefined,
      appConfig: { gracePeriodDefault: 10 },
    });
    const dariDefault = hitungKeterlambatan({
      waktuPresensi: waktuLokal(8, 17, 0),
      session: SESI_PAGI,
    });

    expect(dariConfig).toEqual({ terlambat: true, menitTerlambat: 2, gracePeriodMenit: 10 });
    expect(dariDefault).toEqual({
      terlambat: true,
      menitTerlambat: 2,
      gracePeriodMenit: DEFAULT_GRACE_PERIOD_MENIT,
    });
  });
});

describe('fallback grace period dan nominal denda', () => {
  it('tentukanGracePeriod mengikuti prioritas lab -> appConfig -> default 15', () => {
    expect(tentukanGracePeriod({ gracePeriodMenit: 5 }, { gracePeriodDefault: 10 })).toBe(5);
    expect(tentukanGracePeriod({ gracePeriodMenit: 0 }, { gracePeriodDefault: 10 })).toBe(0);
    expect(tentukanGracePeriod({}, { gracePeriodDefault: 12 })).toBe(12);
    expect(tentukanGracePeriod(null, null)).toBe(DEFAULT_GRACE_PERIOD_MENIT);
    expect(tentukanGracePeriod({ gracePeriodMenit: -5 }, { gracePeriodDefault: Number.NaN })).toBe(
      DEFAULT_GRACE_PERIOD_MENIT,
    );
  });

  it('tentukanNominalDenda mengikuti prioritas lab -> appConfig -> default 10000', () => {
    expect(tentukanNominalDenda({ dendaPerKelambatan: 15_000 }, { dendaDefault: 12_000 })).toBe(
      15_000,
    );
    expect(tentukanNominalDenda({}, { dendaDefault: 12_500 })).toBe(12_500);
    expect(tentukanNominalDenda(null, null)).toBe(DEFAULT_DENDA_NOMINAL);
    expect(tentukanNominalDenda({ dendaPerKelambatan: 0 }, { dendaDefault: -1000 })).toBe(
      DEFAULT_DENDA_NOMINAL,
    );
  });

  it('bacaKonfigurasiLab dan bacaKonfigurasiDendaApp mengekstrak field dengan aman', () => {
    expect(
      bacaKonfigurasiLab({
        namaLab: 'Lab Informatika B',
        gracePeriodMenit: 10,
        dendaPerKelambatan: 20_000,
      }),
    ).toEqual({
      namaLab: 'Lab Informatika B',
      gracePeriodMenit: 10,
      dendaPerKelambatan: 20_000,
    });

    expect(
      bacaKonfigurasiLab({
        namaLab: 'Dekanat FSM',
        dendaNominal: 15_000,
      }),
    ).toEqual({
      namaLab: 'Dekanat FSM',
      gracePeriodMenit: undefined,
      dendaPerKelambatan: 15_000,
    });

    expect(
      bacaKonfigurasiDendaApp({
        gracePeriodDefault: 12,
        dendaDefault: 12_000,
      }),
    ).toEqual({
      gracePeriodDefault: 12,
      dendaDefault: 12_000,
    });
  });
});

describe('buildSessionSnapshot', () => {
  it('membangun snapshot sesi lengkap dengan nama lab dan fallback tanda hubung', () => {
    const sesi = {
      praktikum: 'Pemrograman Mobile',
      kelasLab: 'D1',
      tanggal: '2026-11-29',
      jamMulai: '08:00',
      jamSelesai: '10:00',
    };

    expect(buildSessionSnapshot(sesi, 'Lab Informatika B')).toEqual({
      praktikum: 'Pemrograman Mobile',
      kelasLab: 'D1',
      tanggal: '2026-11-29',
      jamMulai: '08:00',
      jamSelesai: '10:00',
      labNama: 'Lab Informatika B',
    });

    expect(buildSessionSnapshot(sesi, null)).toEqual({
      praktikum: 'Pemrograman Mobile',
      kelasLab: 'D1',
      tanggal: '2026-11-29',
      jamMulai: '08:00',
      jamSelesai: '10:00',
      labNama: '-',
    });
  });
});
