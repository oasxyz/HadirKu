// Penanda "tur Beranda sudah dilihat", per akun dan per peran, disimpan sebagai berkas kecil di
// penyimpanan aplikasi (pola sama dengan utils/perkenalan.ts, tanpa paket atau field Firestore baru).
// Bila berkas tidak bisa dibaca/ditulis, tur dianggap belum dilihat: paling buruk tur muncul lagi.
import { File, Paths } from 'expo-file-system';

import type { Role } from '@/types';
import { isAslabLike, isAsprakLike } from '@/types';
import { Logger } from '@/utils/logger';

export type PeranTur = 'praktikan' | 'asprak' | 'aslab';

/** Peran tur dari role akun ('asisten' = alias lama asprak). */
export function peranTur(role: Role | null | undefined): PeranTur | null {
  if (isAslabLike(role)) return 'aslab';
  if (isAsprakLike(role)) return 'asprak';
  if (role === 'praktikan') return 'praktikan';
  return null;
}

function berkas(uid: string, peran: PeranTur): File {
  // uid Firebase hanya berisi huruf dan angka, aman dipakai sebagai nama berkas.
  return new File(Paths.document, `hadirku-tur-${peran}-${uid.replace(/[^A-Za-z0-9_-]/g, '')}.json`);
}

export function sudahLihatTur(uid: string, peran: PeranTur): boolean {
  try {
    return berkas(uid, peran).exists;
  } catch (error) {
    Logger.warn('UI', 'tur', 'Penanda tur tidak bisa dibaca', { error: String(error) });
    return false;
  }
}

export function tandaiTurDilihat(uid: string, peran: PeranTur): void {
  try {
    const f = berkas(uid, peran);
    if (!f.exists) f.create();
    f.write(JSON.stringify({ dilihatPada: new Date().toISOString() }));
  } catch (error) {
    Logger.warn('UI', 'tur', 'Penanda tur tidak bisa disimpan', { error: String(error) });
  }
}
