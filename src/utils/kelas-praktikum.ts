// Matkul & Kelas (PIC B — Annis): logika murni kelas praktikum, tanpa React/Firebase.
// Diuji di __tests__/kelas-praktikum-test.ts.
import { DAFTAR_KELAS } from '@/constants/kelas';
import type { Kelas, Session } from '@/types';

/** Urutan kode kelas sesuai daftar resmi (A1, A2, B1, …), kode asing di akhir. */
export function urutKelas(a: string, b: string): number {
  const daftar = DAFTAR_KELAS as readonly string[];
  const ia = daftar.indexOf(a);
  const ib = daftar.indexOf(b);
  return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
}

export type Matkul = {
  nama: string;
  kelas: Kelas[];
  /** Jumlah kelas yang belum punya asprak pengampu. */
  tanpaAsprak: number;
  /** Asprak unik yang mengampu salah satu kelas matkul ini. */
  asprakIds: string[];
};

/** Kelompokkan dokumen kelas per mata praktikum, urut nama matkul lalu kode kelas. */
export function kelompokkanMatkul(daftar: Kelas[]): Matkul[] {
  const peta = new Map<string, Kelas[]>();
  daftar.forEach((k) => {
    const isi = peta.get(k.praktikum) ?? [];
    isi.push(k);
    peta.set(k.praktikum, isi);
  });
  return [...peta.entries()]
    .map(([nama, kelas]) => {
      const urut = [...kelas].sort((a, b) => urutKelas(a.kelasLab, b.kelasLab));
      return {
        nama,
        kelas: urut,
        tanpaAsprak: urut.filter((k) => k.asprakIds.length === 0).length,
        asprakIds: [...new Set(urut.flatMap((k) => k.asprakIds))],
      };
    })
    .sort((a, b) => a.nama.localeCompare(b.nama));
}

export function kelasDiampu(daftar: Kelas[], uid: string): Kelas[] {
  return daftar.filter((k) => k.asprakIds.includes(uid));
}

/**
 * Sesi yang boleh dikelola pengguna: buatannya sendiri, atau sesi kelas yang dia ampu.
 * Rules Firestore memakai aturan yang sama (lihat pengampuSesi di firestore.rules).
 */
export function sesiMilik(s: Pick<Session, 'asistenId' | 'kelasId'>, uid: string, kelasIdSaya: Set<string>): boolean {
  return s.asistenId === uid || (!!s.kelasId && kelasIdSaya.has(s.kelasId));
}

export type OpsiForm = {
  /** null = tidak dibatasi (belum ada kelas sama sekali, atau pengguna aslab). */
  praktikum: string[] | null;
  kelasPer: (praktikum: string) => string[] | null;
  kelasDari: (praktikum: string, kelasLab: string) => Kelas | undefined;
};

/**
 * Pilihan form Tambah Sesi.
 * - Belum ada kelas sama sekali di Firestore: tidak dibatasi (perilaku lama tetap jalan).
 * - Aslab: semua kelas yang sudah dibuat.
 * - Asprak: hanya kelas yang dia ampu.
 */
/**
 * Lab yang boleh dipakai sebuah kelas: lab yang sub-kelasnya memuat kode kelas itu.
 * Lab tanpa sub-kelas dianggap menerima semua kelas.
 */
export function labUntukKelas<L extends { subKelas?: string[] }>(labs: L[], kelasLab: string): L[] {
  return labs.filter((l) => !l.subKelas || l.subKelas.length === 0 || l.subKelas.includes(kelasLab));
}

export function opsiFormSesi(daftar: Kelas[], uid: string, aslab: boolean): OpsiForm {
  // Aslab tanpa kelas sama sekali: form memakai daftar lengkap. Asprak selalu dibatasi kelas yang
  // dia ampu, jadi tanpa kelas diampu daftarnya kosong dan sesi tidak bisa dibuat.
  if (aslab && daftar.length === 0) {
    return { praktikum: null, kelasPer: () => null, kelasDari: () => undefined };
  }
  const sumber = aslab ? daftar : kelasDiampu(daftar, uid);
  const praktikum = [...new Set(sumber.map((k) => k.praktikum))].sort((a, b) => a.localeCompare(b));
  return {
    praktikum,
    kelasPer: (p) =>
      sumber
        .filter((k) => k.praktikum === p)
        .map((k) => k.kelasLab)
        .sort(urutKelas),
    kelasDari: (p, kl) => daftar.find((k) => k.praktikum === p && k.kelasLab === kl),
  };
}

type Rencana = { kelasId: string; tanggal: string; jamMulai: string; jamSelesai: string };

/**
 * Satu kelas hanya satu sesi di jam yang sama. Mengembalikan sesi kelas yang sama (dibuat
 * siapa pun, termasuk rekan pengampu) yang jamnya tumpang tindih, atau null.
 */
export function cariBentrokKelas(sessions: Session[], rencana: Rencana, abaikanId?: string): Session | null {
  return (
    sessions.find(
      (s) =>
        s.id !== abaikanId &&
        s.kelasId === rencana.kelasId &&
        s.tanggal === rencana.tanggal &&
        rencana.jamMulai < s.jamSelesai &&
        s.jamMulai < rencana.jamSelesai,
    ) ?? null
  );
}
