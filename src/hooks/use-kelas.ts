// Matkul & Kelas (PIC B — Annis): data realtime koleksi `classes` dan aksi kelola oleh aslab.
// Dibaca staf lab (asprak dan aslab); hanya aslab yang menulis (lihat firestore.rules).
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  updateDoc,
  writeBatch,
} from '@react-native-firebase/firestore';
import { useEffect, useState } from 'react';

import { useCurrentUser } from '@/context/auth-context';
import { COLLECTIONS, db } from '@/services/firebase';
import type { Kelas } from '@/types';
import { isStafLab } from '@/types';
import { Logger } from '@/utils/logger';

type State = { uid: string | null; kelas: Kelas[]; siap: boolean; gagal: boolean };

function keKelas(id: string, data: Record<string, unknown>): Kelas {
  return {
    id,
    praktikum: typeof data.praktikum === 'string' ? data.praktikum : '',
    kelasLab: typeof data.kelasLab === 'string' ? data.kelasLab : '',
    labId: typeof data.labId === 'string' ? data.labId : null,
    asprakIds: Array.isArray(data.asprakIds) ? data.asprakIds.filter((x): x is string => typeof x === 'string') : [],
    createdAt: typeof data.createdAt === 'string' ? data.createdAt : undefined,
    updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : undefined,
  };
}

/** Semua kelas praktikum, realtime. Kosong untuk praktikan (rules tidak mengizinkan baca). */
export function useKelasPraktikum() {
  const currentUser = useCurrentUser();
  const uid = currentUser && isStafLab(currentUser.role) ? currentUser.id : null;
  const [state, setState] = useState<State>({ uid: null, kelas: [], siap: false, gagal: false });

  useEffect(() => {
    if (!uid) return;
    return onSnapshot(
      collection(db, COLLECTIONS.classes),
      (snap) => {
        const kelas: Kelas[] = [];
        snap?.forEach((d) => {
          const k = keKelas(d.id, (d.data() ?? {}) as Record<string, unknown>);
          // Dokumen lama Sprint 1-3 tanpa praktikum/kode kelas dilewati.
          if (k.praktikum && k.kelasLab) kelas.push(k);
        });
        setState({ uid, kelas, siap: true, gagal: false });
      },
      (err) => {
        Logger.error('FIRESTORE', 'useKelasPraktikum', err);
        setState({ uid, kelas: [], siap: true, gagal: true });
      },
    );
  }, [uid]);

  const cocok = uid !== null && state.uid === uid;
  return {
    kelas: cocok ? state.kelas : [],
    // Praktikan tidak memuat kelas: anggap siap supaya layar tidak menunggu.
    siap: uid === null ? true : cocok && state.siap,
    gagal: cocok && state.gagal,
  };
}

// ---------------------------------------------------------------------------
// Aksi aslab
// ---------------------------------------------------------------------------

const sekarang = () => new Date().toISOString();

/**
 * Tambah mata praktikum baru beserta kelas yang dibuka (asprak diatur kemudian).
 * `labBawaan` memberi lab awal per kelas (lab pertama yang menerima kelas itu).
 */
export async function tambahMatkul(praktikum: string, daftarKelas: string[], labBawaan: (kelasLab: string) => string | null) {
  const nama = praktikum.trim();
  const batch = writeBatch(db);
  const waktu = sekarang();
  daftarKelas.forEach((kl) => {
    batch.set(doc(collection(db, COLLECTIONS.classes)), {
      praktikum: nama,
      kelasLab: kl,
      labId: labBawaan(kl),
      asprakIds: [],
      createdAt: waktu,
      updatedAt: waktu,
    });
  });
  await batch.commit();
}

/** Buka satu kelas baru di matkul yang sudah ada. */
export async function bukaKelas(praktikum: string, kelasLab: string, labIdBawaan: string | null) {
  const waktu = sekarang();
  const batch = writeBatch(db);
  batch.set(doc(collection(db, COLLECTIONS.classes)), {
    praktikum,
    kelasLab,
    labId: labIdBawaan,
    asprakIds: [],
    createdAt: waktu,
    updatedAt: waktu,
  });
  await batch.commit();
}

/** Simpan lab bawaan dan asprak pengampu satu kelas. */
export async function simpanKelas(id: string, data: { labId: string | null; asprakIds: string[] }) {
  await updateDoc(doc(db, COLLECTIONS.classes, id), { ...data, updatedAt: sekarang() });
}

/** Tutup (hapus) satu kelas. Sesi lama tetap ada; hanya tidak bisa dipilih untuk sesi baru. */
export async function tutupKelas(id: string) {
  await deleteDoc(doc(db, COLLECTIONS.classes, id));
}

/**
 * Ganti nama mata praktikum. ID dokumen kelas tidak berubah, jadi sesi yang sudah menyimpan
 * kelasId tetap terhubung (hak asprak pengampu tetap jalan). Sesi lama tetap memakai nama lama.
 */
export async function ubahNamaMatkul(kelasMatkul: Kelas[], namaBaru: string) {
  const nama = namaBaru.trim();
  const batch = writeBatch(db);
  const waktu = sekarang();
  kelasMatkul.forEach((k) => batch.update(doc(db, COLLECTIONS.classes, k.id), { praktikum: nama, updatedAt: waktu }));
  await batch.commit();
}

/** Hapus mata praktikum beserta semua kelasnya. */
export async function hapusMatkul(kelasMatkul: Kelas[]) {
  const batch = writeBatch(db);
  kelasMatkul.forEach((k) => batch.delete(doc(db, COLLECTIONS.classes, k.id)));
  await batch.commit();
}
