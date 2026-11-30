// SRS3-04 (PIC B — Annis): badge status kehadiran dan kategori izin.
// Warna seragam tim: magenta, merah muda, ungu muda, hitam, putih, abu-abu.
// Merah tidak dipakai di sini karena hanya untuk pesan error.
import { KotakTebal, type NadaKotak } from '@/components/kotak-tebal';
import { Palette } from '@/constants/theme';
import type { FinalAttendanceStatus } from '@/types';

/** Warna angka di kotak ringkasan rekap, selaras dengan badge. */
export const WARNA_ANGKA_STATUS: Record<FinalAttendanceStatus, string> = {
  hadir: Palette.primary,
  sakit: '#A3148F',
  izin: '#6B4FA0',
  alpha: Palette.ink,
  belum_hadir: Palette.textMuted,
};

export const LABEL_STATUS_KEHADIRAN: Record<FinalAttendanceStatus, string> = {
  hadir: 'Hadir',
  sakit: 'Sakit',
  izin: 'Izin',
  alpha: 'Alpha',
  belum_hadir: 'Belum Hadir',
};

// Gaya ubin tebal bersama (kotak-tebal.tsx): Hadir magenta pekat, Sakit lilac, Izin lavender,
// Alpha hitam, Belum Hadir abu.
const NADA_STATUS: Record<FinalAttendanceStatus, NadaKotak> = {
  hadir: 'magentaPekat',
  sakit: 'lilac',
  izin: 'lavender',
  alpha: 'hitam',
  belum_hadir: 'abu',
};

export function StatusKehadiranBadge({ status }: { status: FinalAttendanceStatus }) {
  return <KotakTebal label={LABEL_STATUS_KEHADIRAN[status]} nada={NADA_STATUS[status]} />;
}

/** Kategori hasil AI yang sudah dinormalisasi (`normalizeLeaveCategory`). */
export function KategoriIzinBadge({ kategori }: { kategori: 'sakit' | 'izin' | null }) {
  if (kategori === 'sakit') return <KotakTebal label="Sakit" nada="lilac" />;
  if (kategori === 'izin') return <KotakTebal label="Izin" nada="lavender" />;
  return <KotakTebal label="Belum terklasifikasi" nada="abu" />;
}
