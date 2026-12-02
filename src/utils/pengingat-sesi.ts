// Pengingat sesi untuk praktikan (PIC B — Annis, 2 Des 2026): logika murni, tanpa expo-notifications,
// supaya bisa diuji. Penjadwalannya di services/pengingat-sesi.ts.
import type { Session } from '@/types';

/** Pengingat muncul sekian menit sebelum jam mulai (sama dengan sesi paling awal bisa dibuka). */
export const MENIT_PENGINGAT = 15;
/** iOS membatasi 64 notifikasi terjadwal per aplikasi; sisakan ruang untuk yang lain. */
export const MAKS_PENGINGAT = 40;
export const AWALAN_PENGINGAT = 'pengingat-sesi-';

export interface Pengingat {
  /** Identifier notifikasi; memuat waktu, jadi jadwal yang berubah menghasilkan id baru. */
  id: string;
  sessionId: string;
  waktu: Date;
  judul: string;
  isi: string;
}

function waktuMulai(s: Pick<Session, 'tanggal' | 'jamMulai'>): Date | null {
  const [y, m, d] = s.tanggal.split('-').map(Number);
  const [jam, menit] = s.jamMulai.split(':').map(Number);
  if ([y, m, d, jam, menit].some((n) => !Number.isFinite(n))) return null;
  return new Date(y, m - 1, d, jam, menit);
}

/**
 * Pengingat untuk sesi mendatang milik praktikan: dia peserta, sesi belum dibuka, tidak
 * diarsipkan, dan waktu pengingatnya belum lewat. Urut dari yang terdekat.
 */
export function daftarPengingat(
  sessions: Session[],
  userId: string,
  sekarang: Date,
  menit: number = MENIT_PENGINGAT,
): Pengingat[] {
  const hasil: Pengingat[] = [];
  for (const s of sessions) {
    if (s.status !== 'belum_dibuka' || s.diarsipkan === true) continue;
    if (!s.pesertaIds.includes(userId)) continue;
    const mulai = waktuMulai(s);
    if (!mulai) continue;
    const waktu = new Date(mulai.getTime() - menit * 60_000);
    if (waktu.getTime() <= sekarang.getTime()) continue;
    hasil.push({
      id: `${AWALAN_PENGINGAT}${s.id}-${waktu.getTime()}`,
      sessionId: s.id,
      waktu,
      judul: `Praktikum ${menit} menit lagi`,
      isi: `${s.praktikum} ${s.kelasLab} mulai pukul ${s.jamMulai}. Siapkan diri dan nyalakan GPS untuk presensi.`,
    });
  }
  return hasil.sort((a, b) => a.waktu.getTime() - b.waktu.getTime()).slice(0, MAKS_PENGINGAT);
}

/** Selisih jadwal lama vs baru: yang perlu dibatalkan dan yang perlu dijadwalkan. */
export function selisihPengingat(
  idTerjadwal: string[],
  rencana: Pengingat[],
): { batalkan: string[]; jadwalkan: Pengingat[] } {
  const lama = new Set(idTerjadwal.filter((id) => id.startsWith(AWALAN_PENGINGAT)));
  const baru = new Set(rencana.map((p) => p.id));
  return {
    batalkan: [...lama].filter((id) => !baru.has(id)),
    jadwalkan: rencana.filter((p) => !lama.has(p.id)),
  };
}
