// Kotak status sesi (Beranda, Detail Sesi, Presensi, Rekap, Peta) memakai gaya ubin tebal bersama.
import { KotakTebal, type NadaKotak } from '@/components/kotak-tebal';
import type { SessionStatus } from '@/types';

const LABELS: Record<SessionStatus, string> = {
  belum_dibuka: 'Belum dibuka',
  dibuka: 'Sedang dibuka',
  ditutup: 'Sudah ditutup',
};

/** Label pendek untuk baris daftar (timeline Beranda, jadwal lab di Peta). */
export const LABEL_STATUS_SESI_SINGKAT: Record<SessionStatus, string> = {
  belum_dibuka: 'Belum',
  dibuka: 'Dibuka',
  ditutup: 'Selesai',
};

export const NADA_STATUS_SESI: Record<SessionStatus, NadaKotak> = {
  belum_dibuka: 'abu',
  dibuka: 'magenta',
  ditutup: 'hitam',
};

export function StatusBadge({ status, singkat = false }: { status: SessionStatus; singkat?: boolean }) {
  return (
    <KotakTebal
      label={singkat ? LABEL_STATUS_SESI_SINGKAT[status] : LABELS[status]}
      nada={NADA_STATUS_SESI[status]}
      kecil={singkat}
    />
  );
}
