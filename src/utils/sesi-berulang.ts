// Sesi berulang mingguan (PIC B — Annis, 2 Des 2026): aslab membuat sekali, aplikasi menyiapkan
// N sesi biasa di hari & jam yang sama tiap minggu. Tiap sesi berdiri sendiri (tanpa penanda
// seri), jadi tetap bisa diedit atau dihapus satu per satu. Tanggal yang bentrok dilewati.
import type { Session } from '@/types';
import { cariBentrokAsisten, cariBentrokLab } from '@/utils/bentrok-lab';
import { cariBentrokKelas } from '@/utils/kelas-praktikum';

export const MIN_PERTEMUAN = 2;
export const MAKS_PERTEMUAN = 16;

/** Tanggal YYYY-MM-DD mulai `tanggalAwal`, lalu tiap 7 hari, sebanyak `jumlah`. */
export function tanggalMingguan(tanggalAwal: string, jumlah: number): string[] {
  const [y, m, d] = tanggalAwal.split('-').map(Number);
  const hasil: string[] = [];
  for (let i = 0; i < jumlah; i++) {
    // Date lokal + setDate aman melewati akhir bulan/tahun.
    const t = new Date(y, m - 1, d + i * 7);
    hasil.push(
      `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`,
    );
  }
  return hasil;
}

export type AlasanLewat = 'lab' | 'asprak' | 'kelas';

export interface RencanaBerulang {
  labId: string;
  jamMulai: string;
  jamSelesai: string;
  /** Semua asprak pengampu kelas; tanggal dilewati bila salah satunya sedang mengajar. */
  asistenIds: string[];
  kelasId?: string;
}

export interface TanggalDilewati {
  tanggal: string;
  alasan: AlasanLewat;
  /** Sesi yang sudah ada dan bentrok dengan rencana di tanggal ini. */
  dengan: Session;
  /** Untuk alasan 'asprak': pengampu yang sedang mengajar di sesi itu. */
  asprakId?: string;
}

/** Pisahkan tanggal yang bisa dibuat dan yang dilewati karena bentrok lab, asprak, atau kelas. */
export function pilahTanggalBerulang(
  sessions: Session[],
  rencana: RencanaBerulang,
  daftarTanggal: string[],
): { dibuat: string[]; dilewati: TanggalDilewati[] } {
  const dibuat: string[] = [];
  const dilewati: TanggalDilewati[] = [];
  for (const tanggal of daftarTanggal) {
    const r = { labId: rencana.labId, tanggal, jamMulai: rencana.jamMulai, jamSelesai: rencana.jamSelesai };
    const lab = cariBentrokLab(sessions, r);
    let asprak: Session | null = null;
    let asprakId: string | undefined;
    if (!lab) {
      for (const id of rencana.asistenIds) {
        asprak = cariBentrokAsisten(sessions, id, r);
        if (asprak) {
          asprakId = id;
          break;
        }
      }
    }
    const kelas =
      lab || asprak || !rencana.kelasId ? null : cariBentrokKelas(sessions, { ...r, kelasId: rencana.kelasId });
    if (lab) dilewati.push({ tanggal, alasan: 'lab', dengan: lab });
    else if (asprak) dilewati.push({ tanggal, alasan: 'asprak', dengan: asprak, asprakId });
    else if (kelas) dilewati.push({ tanggal, alasan: 'kelas', dengan: kelas });
    else dibuat.push(tanggal);
  }
  return { dibuat, dilewati };
}
