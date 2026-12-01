// Denda alpha & pembatalan denda (PIC B — Annis, keputusan PM 30 Nov 2026):
// - Praktikan yang tidak presensi sampai sesi ditutup dan tidak punya izin diterima kena denda
//   alpha dengan nominal sama seperti denda telat lab itu.
// - Izin yang masih menunggu tetap didenda dulu; bila nanti diterima (≤ H+3), denda batal lewat
//   alur izin yang sudah ada (ID denda sama: {sessionId}_{uid}).
// - Asprak/aslab boleh membatalkan denda yang belum lunas, dengan alasan wajib (mis. izin telat).
import type { Fine, FineStatus, SessionStatus } from '@/types';

/** Peserta yang kena denda alpha saat sesi ditutup. */
export function pesertaAlpha(params: {
  pesertaIds: string[];
  /** uid yang sudah presensi (hadir tepat waktu atau telat). */
  hadirIds: Set<string>;
  /** uid yang izinnya sudah diterima. */
  izinDiterimaIds: Set<string>;
  /** uid yang sudah punya dokumen denda di sesi ini (tidak dibuat ulang). */
  sudahDidendaIds: Set<string>;
}): string[] {
  const { pesertaIds, hadirIds, izinDiterimaIds, sudahDidendaIds } = params;
  return [...new Set(pesertaIds)].filter(
    (uid) => !hadirIds.has(uid) && !izinDiterimaIds.has(uid) && !sudahDidendaIds.has(uid),
  );
}

/**
 * Denda alpha hanya untuk sesi yang benar-benar berlangsung (pernah dibuka lalu ditutup).
 * Sesi yang tidak pernah dibuka asprak tidak mendenda siapa pun.
 */
export function sesiBolehDendaAlpha(status: SessionStatus, pernahDibuka: boolean): boolean {
  return status === 'ditutup' && pernahDibuka;
}

/**
 * Status denda yang masih boleh dibatalkan asprak/aslab (belum lunas, belum dibatalkan).
 * Keputusan PM 30 Nov 2026: tidak saat `processing` (praktikan sedang membayar di Midtrans),
 * supaya uang tidak masuk ke denda yang sudah dibatalkan.
 */
export function dendaBisaDibatalkan(status: FineStatus): boolean {
  return status === 'pending' || status === 'failed' || status === 'expired';
}

export const MIN_ALASAN_BATAL = 5;

/** Alasan pembatalan wajib diisi supaya praktikan bisa membacanya. */
export function cekAlasanBatal(alasan: string): string | null {
  return alasan.trim().length < MIN_ALASAN_BATAL ? `Tulis alasan minimal ${MIN_ALASAN_BATAL} karakter.` : null;
}

/** Apakah denda ini denda alpha (tidak hadir), bukan denda telat. */
export function isDendaAlpha(fine: Pick<Fine, 'jenis' | 'jumlahMenitTerlambat'>): boolean {
  // Denda telat selalu > 0 menit, jadi 0 menit tanpa `jenis` (data seeder lama) juga denda alpha.
  return fine.jenis === 'alpha' || (fine.jenis !== 'telat' && !(fine.jumlahMenitTerlambat > 0));
}

/** Keterangan singkat penyebab denda, mis. "Terlambat 12 menit" atau "Tidak hadir tanpa izin". */
export function keteranganDenda(fine: Pick<Fine, 'jenis' | 'jumlahMenitTerlambat'>): string {
  return isDendaAlpha(fine) ? 'Tidak hadir tanpa izin' : `Terlambat ${fine.jumlahMenitTerlambat} menit`;
}
