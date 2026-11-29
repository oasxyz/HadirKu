// SRS4-06 (PIC C): utilitas murni untuk menghitung keterlambatan presensi,
// menentukan nominal denda, dan membangun snapshot informasi sesi.
import type { AppConfig, Lab, Session } from '@/types';

/** Toleransi keterlambatan bawaan (menit) bila lab dan appConfig belum mengatur nilainya. */
export const DEFAULT_GRACE_PERIOD_MENIT = 15;

/** Nominal denda bawaan (rupiah) bila lab dan appConfig belum mengatur nilainya. */
export const DEFAULT_DENDA_NOMINAL = 10_000;

export type SessionWaktuInput = Pick<Session, 'tanggal' | 'jamMulai'>;

export interface SessionSnapshot {
  praktikum: string;
  kelasLab: string;
  tanggal: string;
  jamMulai: string;
  jamSelesai: string;
  labNama: string;
}

export interface HasilKeterlambatan {
  terlambat: boolean;
  menitTerlambat: number;
  gracePeriodMenit: number;
}

export interface KonfigurasiTarifLab {
  namaLab?: string;
  gracePeriodMenit?: number;
  dendaPerKelambatan?: number;
}

function adalahAngkaNonNegatif(nilai: unknown): nilai is number {
  return typeof nilai === 'number' && Number.isFinite(nilai) && nilai >= 0;
}

function adalahAngkaPositif(nilai: unknown): nilai is number {
  return typeof nilai === 'number' && Number.isFinite(nilai) && nilai > 0;
}

/**
 * Mengubah tanggal sesi (`YYYY-MM-DD`) dan jam mulai (`HH:mm`) menjadi objek `Date` lokal.
 * Mengembalikan Invalid Date bila format tidak valid.
 */
export function parseJamMulaiSesi(session: SessionWaktuInput): Date {
  const bagianTanggal = session.tanggal.split('-').map(Number);
  const bagianJam = session.jamMulai.split(':').map(Number);

  if (bagianTanggal.length !== 3 || bagianJam.length < 2) {
    return new Date(Number.NaN);
  }

  const [tahun, bulan, hari] = bagianTanggal;
  const [jam, menit] = bagianJam;

  if (
    !Number.isInteger(tahun) ||
    !Number.isInteger(bulan) ||
    !Number.isInteger(hari) ||
    !Number.isInteger(jam) ||
    !Number.isInteger(menit)
  ) {
    return new Date(Number.NaN);
  }

  return new Date(tahun, bulan - 1, hari, jam, menit, 0, 0);
}

/**
 * Menentukan grace period (menit) dengan urutan prioritas:
 * `lab.gracePeriodMenit` -> `appConfig.gracePeriodDefault` -> `DEFAULT_GRACE_PERIOD_MENIT` (15).
 */
export function tentukanGracePeriod(
  lab?: Pick<Lab, 'gracePeriodMenit'> | null,
  appConfig?: Pick<AppConfig, 'gracePeriodDefault'> | null,
): number {
  if (adalahAngkaNonNegatif(lab?.gracePeriodMenit)) {
    return lab.gracePeriodMenit;
  }
  if (adalahAngkaNonNegatif(appConfig?.gracePeriodDefault)) {
    return appConfig.gracePeriodDefault;
  }
  return DEFAULT_GRACE_PERIOD_MENIT;
}

/**
 * Menentukan nominal denda keterlambatan (rupiah) dengan urutan prioritas:
 * `lab.dendaPerKelambatan` -> `appConfig.dendaDefault` -> `DEFAULT_DENDA_NOMINAL` (10000).
 */
export function tentukanNominalDenda(
  lab?: Pick<Lab, 'dendaPerKelambatan'> | null,
  appConfig?: Pick<AppConfig, 'dendaDefault'> | null,
): number {
  if (adalahAngkaPositif(lab?.dendaPerKelambatan)) {
    return Math.round(lab.dendaPerKelambatan);
  }
  if (adalahAngkaPositif(appConfig?.dendaDefault)) {
    return Math.round(appConfig.dendaDefault);
  }
  return DEFAULT_DENDA_NOMINAL;
}

/**
 * Mengekstrak konfigurasi keterlambatan dari dokumen mentah koleksi `labs`.
 * Mendukung `dendaPerKelambatan` (kontrak `src/types/index.ts`) dengan fallback
 * aman ke `dendaNominal` bila dokumen seed lama masih memakainya.
 */
export function bacaKonfigurasiLab(
  data: Record<string, unknown> | undefined,
): KonfigurasiTarifLab {
  if (!data) return {};

  const namaLab = typeof data.namaLab === 'string' && data.namaLab.trim() ? data.namaLab.trim() : undefined;
  const gracePeriodMenit = adalahAngkaNonNegatif(data.gracePeriodMenit)
    ? data.gracePeriodMenit
    : undefined;

  let dendaPerKelambatan: number | undefined;
  if (adalahAngkaPositif(data.dendaPerKelambatan)) {
    dendaPerKelambatan = data.dendaPerKelambatan;
  } else if (adalahAngkaPositif(data.dendaNominal)) {
    dendaPerKelambatan = data.dendaNominal;
  }

  return {
    namaLab,
    gracePeriodMenit,
    dendaPerKelambatan,
  };
}

/**
 * Mengekstrak nilai bawaan denda & grace period dari dokumen mentah `appConfig/runtime`.
 */
export function bacaKonfigurasiDendaApp(
  data: Record<string, unknown> | undefined,
): Pick<AppConfig, 'gracePeriodDefault' | 'dendaDefault'> {
  if (!data) return {};

  return {
    gracePeriodDefault: adalahAngkaNonNegatif(data.gracePeriodDefault)
      ? data.gracePeriodDefault
      : undefined,
    dendaDefault: adalahAngkaPositif(data.dendaDefault) ? data.dendaDefault : undefined,
  };
}

function keTimestampMs(waktu: Date | string | number): number {
  if (waktu instanceof Date) return waktu.getTime();
  if (typeof waktu === 'number') return waktu;
  return new Date(waktu).getTime();
}

/**
 * Menghitung keterlambatan presensi berdasarkan `waktuPresensi`, `session.tanggal` +
 * `session.jamMulai`, dan `gracePeriodMenit`.
 *
 * Rumus:
 * `menitTerlambat = Math.max(0, Math.floor((waktuPresensiMs - jamMulaiMs) / 60000) - gracePeriodMenit)`
 * `terlambat = menitTerlambat > 0`
 */
export function hitungKeterlambatan(params: {
  waktuPresensi: Date | string | number;
  session: SessionWaktuInput;
  gracePeriodMenit?: number | null;
  appConfig?: Pick<AppConfig, 'gracePeriodDefault'> | null;
}): HasilKeterlambatan {
  const gracePeriodMenit = tentukanGracePeriod(
    params.gracePeriodMenit != null ? { gracePeriodMenit: params.gracePeriodMenit } : null,
    params.appConfig,
  );

  const waktuPresensiMs = keTimestampMs(params.waktuPresensi);
  const jamMulaiMs = parseJamMulaiSesi(params.session).getTime();

  if (!Number.isFinite(waktuPresensiMs) || !Number.isFinite(jamMulaiMs)) {
    return { terlambat: false, menitTerlambat: 0, gracePeriodMenit };
  }

  const selisihMenit = Math.floor((waktuPresensiMs - jamMulaiMs) / 60_000);
  const menitTerlambat = Math.max(0, selisihMenit - gracePeriodMenit);

  return {
    terlambat: menitTerlambat > 0,
    menitTerlambat,
    gracePeriodMenit,
  };
}

/**
 * Membangun objek ringkasan sesi (`SessionSnapshot`) untuk tampilan UI dan pelaporan
 * keterlambatan tanpa mengubah kontrak skema Firestore.
 */
export function buildSessionSnapshot(
  session: Pick<Session, 'praktikum' | 'kelasLab' | 'tanggal' | 'jamMulai' | 'jamSelesai'>,
  labNama?: string | null,
): SessionSnapshot {
  const namaLabBersih = typeof labNama === 'string' && labNama.trim() ? labNama.trim() : '-';

  return {
    praktikum: session.praktikum,
    kelasLab: session.kelasLab,
    tanggal: session.tanggal,
    jamMulai: session.jamMulai,
    jamSelesai: session.jamSelesai,
    labNama: namaLabBersih,
  };
}
