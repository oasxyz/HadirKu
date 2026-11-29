import { useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from '@react-native-firebase/firestore';

import { DAFTAR_KELAS } from '@/constants/kelas';
import { COLLECTIONS, db } from '@/services/firebase';
import type { Lab } from '@/types';
import { toAuditRows, type BulkDraftRow } from '@/utils/csv';
import { Logger } from '@/utils/logger';

export const DEFAULT_GRACE_PERIOD_MENIT = 15;
export const DEFAULT_DENDA_NOMINAL = 10000;

export interface LabDetail extends Lab {
  /** Daftar sub-kelas valid di lab ini, mis. ['B1', 'B2']. */
  subKelas?: string[];
  /** UID aslab pengelola lab. */
  aslabId?: string;
  /** Mirror field nominal denda sesuai penamaan di dokumen SRS. */
  dendaNominal?: number;
}

export interface UpdateLabInput {
  latitude: number;
  longitude: number;
  radiusMeter: number;
  namaLab?: string;
  deskripsi?: string;
  gracePeriodMenit?: number;
  dendaPerKelambatan?: number;
  subKelas?: string[];
}

export interface CreateLabInput extends UpdateLabInput {
  id?: string;
  namaLab: string;
}

/** Bentuk slug ID dokumen lab yang rapi dari nama lab, mis. "Lab Multimedia 1" -> "lab-multimedia-1". */
export function slugLabId(teks: string): string {
  return teks
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

function todayYmd(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function bersihkanSubKelas(subKelas?: string[]): string[] {
  if (!subKelas) return [];
  const validSet = new Set<string>(DAFTAR_KELAS);
  const unik = new Set<string>();
  for (const item of subKelas) {
    const kode = item.trim().toUpperCase();
    if (validSet.has(kode)) unik.add(kode);
  }
  return Array.from(unik).sort();
}

function validasiParameterLab(input: {
  latitude: number;
  longitude: number;
  radiusMeter: number;
  gracePeriodMenit?: number;
  dendaPerKelambatan?: number;
}): void {
  if (!Number.isFinite(input.latitude) || input.latitude < -90 || input.latitude > 90) {
    throw new Error('Latitude harus berupa angka desimal valid (-90 s.d. 90).');
  }
  if (!Number.isFinite(input.longitude) || input.longitude < -180 || input.longitude > 180) {
    throw new Error('Longitude harus berupa angka desimal valid (-180 s.d. 180).');
  }
  if (!Number.isFinite(input.radiusMeter) || input.radiusMeter < 20 || input.radiusMeter > 200) {
    throw new Error('Radius presensi harus antara 20 sampai 200 meter.');
  }
  if (
    input.gracePeriodMenit !== undefined &&
    (!Number.isFinite(input.gracePeriodMenit) ||
      input.gracePeriodMenit < 0 ||
      input.gracePeriodMenit > 180)
  ) {
    throw new Error('Toleransi keterlambatan harus antara 0 sampai 180 menit.');
  }
  if (
    input.dendaPerKelambatan !== undefined &&
    (!Number.isFinite(input.dendaPerKelambatan) || input.dendaPerKelambatan < 0)
  ) {
    throw new Error('Nominal denda keterlambatan tidak boleh bernilai negatif.');
  }
}

export function useLabs() {
  const [labs, setLabs] = useState<LabDetail[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const labsRef = collection(db, COLLECTIONS.labs);
    const unsubscribe = onSnapshot(
      labsRef,
      (snapshot) => {
        const items: LabDetail[] = [];
        snapshot.forEach((docSnap) => {
          const data = (docSnap.data() ?? {}) as Record<string, unknown>;
          const rawGrace = data.gracePeriodMenit;
          const rawDenda =
            typeof data.dendaPerKelambatan === 'number'
              ? data.dendaPerKelambatan
              : typeof data.dendaNominal === 'number'
                ? data.dendaNominal
                : DEFAULT_DENDA_NOMINAL;
          const subKelas = Array.isArray(data.subKelas)
            ? data.subKelas.filter((x): x is string => typeof x === 'string')
            : [];

          items.push({
            id: docSnap.id,
            namaLab: typeof data.namaLab === 'string' && data.namaLab ? data.namaLab : docSnap.id,
            deskripsi: typeof data.deskripsi === 'string' ? data.deskripsi : undefined,
            latitude: Number(data.latitude ?? 0),
            longitude: Number(data.longitude ?? 0),
            radiusMeter: Number(data.radiusMeter ?? 50),
            gracePeriodMenit:
              typeof rawGrace === 'number' && Number.isFinite(rawGrace)
                ? rawGrace
                : DEFAULT_GRACE_PERIOD_MENIT,
            dendaPerKelambatan: Number.isFinite(rawDenda) ? rawDenda : DEFAULT_DENDA_NOMINAL,
            dendaNominal: Number.isFinite(rawDenda) ? rawDenda : DEFAULT_DENDA_NOMINAL,
            subKelas,
            aslabId: typeof data.aslabId === 'string' ? data.aslabId : undefined,
            updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : undefined,
            updatedAt: data.updatedAt ? String(data.updatedAt) : undefined,
          });
        });
        items.sort((a, b) => a.id.localeCompare(b.id));
        setLabs(items);
        setLoading(false);
        setError(null);
      },
      (err) => {
        Logger.error('FIRESTORE', 'USE_LABS_SNAPSHOT', err);
        setError('Gagal memuat data laboratorium.');
        setLoading(false);
      },
    );

    return () => unsubscribe();
  }, []);

  /**
   * Menambahkan laboratorium baru (SRS4-01 — khusus Aslab).
   */
  async function createLab(
    input: CreateLabInput,
    aslabUid: string,
    updatedBy?: string,
  ): Promise<string> {
    const namaBersih = input.namaLab.trim();
    if (namaBersih.length < 3) {
      throw new Error('Nama laboratorium minimal 3 karakter.');
    }

    const id = slugLabId(input.id?.trim() ? input.id : namaBersih);
    if (!id) {
      throw new Error('ID laboratorium tidak valid. Gunakan huruf atau angka.');
    }

    validasiParameterLab(input);

    const labDocRef = doc(db, COLLECTIONS.labs, id);
    const existing = await getDoc(labDocRef);
    if (existing.exists()) {
      throw new Error(`Laboratorium dengan ID "${id}" sudah terdaftar.`);
    }

    const grace = Math.round(input.gracePeriodMenit ?? DEFAULT_GRACE_PERIOD_MENIT);
    const denda = Math.round(input.dendaPerKelambatan ?? DEFAULT_DENDA_NOMINAL);
    const subKelas = bersihkanSubKelas(input.subKelas);

    await setDoc(labDocRef, {
      id,
      namaLab: namaBersih,
      deskripsi: input.deskripsi?.trim() ?? '',
      latitude: input.latitude,
      longitude: input.longitude,
      radiusMeter: Math.round(input.radiusMeter),
      gracePeriodMenit: grace,
      dendaPerKelambatan: denda,
      dendaNominal: denda,
      subKelas,
      aslabId: aslabUid,
      updatedBy: updatedBy ?? aslabUid,
      updatedAt: serverTimestamp(),
    });

    return id;
  }

  /**
   * Mengubah koordinat, radius, toleransi telat, nominal denda, dan sub-kelas lab.
   * Aturan bisnis SRS 5.1: Ditolak jika ada sesi yang statusnya sedang 'dibuka' pada lab tersebut.
   */
  async function updateLab(
    labId: string,
    input: UpdateLabInput,
    updatedBy?: string,
  ): Promise<void> {
    validasiParameterLab(input);

    const sessionsRef = collection(db, COLLECTIONS.sessions);
    const activeSessionsQuery = query(
      sessionsRef,
      where('labId', '==', labId),
      where('status', '==', 'dibuka'),
    );
    const activeSnap = await getDocs(activeSessionsQuery);
    if (!activeSnap.empty) {
      throw new Error(
        'Pengaturan tidak dapat diubah karena sedang ada praktikum yang dibuka di laboratorium ini.',
      );
    }

    const labDocRef = doc(db, COLLECTIONS.labs, labId);
    const updatePayload: Record<string, unknown> = {
      latitude: input.latitude,
      longitude: input.longitude,
      radiusMeter: Math.round(input.radiusMeter),
      updatedAt: serverTimestamp(),
    };
    if (input.namaLab !== undefined && input.namaLab.trim().length >= 3) {
      updatePayload.namaLab = input.namaLab.trim();
    }
    if (input.deskripsi !== undefined) {
      updatePayload.deskripsi = input.deskripsi.trim();
    }
    if (input.gracePeriodMenit !== undefined) {
      updatePayload.gracePeriodMenit = Math.round(input.gracePeriodMenit);
    }
    if (input.dendaPerKelambatan !== undefined) {
      const dendaBulat = Math.round(input.dendaPerKelambatan);
      updatePayload.dendaPerKelambatan = dendaBulat;
      updatePayload.dendaNominal = dendaBulat;
    }
    if (input.subKelas !== undefined) {
      updatePayload.subKelas = bersihkanSubKelas(input.subKelas);
    }
    if (updatedBy) {
      updatePayload.updatedBy = updatedBy;
    }

    await updateDoc(labDocRef, updatePayload);
  }

  /**
   * Menghapus laboratorium (SRS 5.1):
   * Dilarang jika sedang ada sesi 'dibuka' atau masih dirujuk oleh sesi masa depan ('belum_dibuka').
   */
  async function deleteLab(labId: string): Promise<void> {
    const sessionsRef = collection(db, COLLECTIONS.sessions);
    const snap = await getDocs(query(sessionsRef, where('labId', '==', labId)));

    const hariIni = todayYmd();
    let adaDibuka = false;
    let jumlahMendatang = 0;

    snap.forEach((docSnap) => {
      const data = docSnap.data() as Record<string, unknown>;
      if (data.diarsipkan === true) return;
      if (data.status === 'dibuka') {
        adaDibuka = true;
      } else if (
        data.status === 'belum_dibuka' &&
        typeof data.tanggal === 'string' &&
        data.tanggal >= hariIni
      ) {
        jumlahMendatang += 1;
      }
    });

    if (adaDibuka) {
      throw new Error(
        'Laboratorium tidak dapat dihapus karena sedang ada sesi praktikum yang dibuka.',
      );
    }
    if (jumlahMendatang > 0) {
      throw new Error(
        `Laboratorium tidak dapat dihapus karena masih dipakai oleh ${jumlahMendatang} sesi mendatang.`,
      );
    }

    await deleteDoc(doc(db, COLLECTIONS.labs, labId));
  }

  /**
   * Menyimpan banyak laboratorium hasil Bulk Import CSV dalam writeBatch terukur
   * sekaligus mencatat log audit ke koleksi `bulkImports` (SRS4-01).
   */
  async function bulkSaveLabs(
    rows: BulkDraftRow<'lab'>[],
    aslabUid: string,
    updatedBy?: string,
  ): Promise<{ savedCount: number; importId: string }> {
    const selectedRows = rows.filter(
      (r) => r.valid && (r.decision === 'accepted' || r.decision === 'edited'),
    );
    if (selectedRows.length === 0) {
      throw new Error('Pilih minimal satu baris laboratorium yang valid untuk disimpan.');
    }

    // Pastikan tidak menimpa lab yang sedang memiliki sesi dibuka
    const activeSnap = await getDocs(
      query(collection(db, COLLECTIONS.sessions), where('status', '==', 'dibuka')),
    );
    const activeLabIds = new Set<string>();
    activeSnap.forEach((docSnap) => {
      const labId = docSnap.data()?.labId;
      if (typeof labId === 'string') activeLabIds.add(labId);
    });

    const blocked = selectedRows.find((r) => activeLabIds.has(r.payload.id));
    if (blocked) {
      throw new Error(
        `Lab "${blocked.payload.namaLab}" tidak dapat ditimpa karena sedang ada sesi dibuka.`,
      );
    }

    const CHUNK = 400;
    for (let start = 0; start < selectedRows.length; start += CHUNK) {
      const batch = writeBatch(db);
      selectedRows.slice(start, start + CHUNK).forEach((row) => {
        const p = row.payload;
        batch.set(
          doc(db, COLLECTIONS.labs, p.id),
          {
            id: p.id,
            namaLab: p.namaLab,
            deskripsi: p.deskripsi,
            latitude: p.latitude,
            longitude: p.longitude,
            radiusMeter: p.radiusMeter,
            gracePeriodMenit: p.gracePeriodMenit,
            dendaPerKelambatan: p.dendaNominal,
            dendaNominal: p.dendaNominal,
            subKelas: bersihkanSubKelas(p.subKelas),
            aslabId: aslabUid,
            updatedBy: updatedBy ?? aslabUid,
            updatedAt: serverTimestamp(),
          },
          { merge: true },
        );
      });
      await batch.commit();
    }

    const importId = `bulk-lab-${Date.now()}`;
    const auditBatch = writeBatch(db);
    auditBatch.set(doc(db, COLLECTIONS.bulkImports, importId), {
      id: importId,
      kind: 'lab',
      createdBy: aslabUid,
      createdAt: new Date().toISOString(),
      totalRow: rows.length,
      diterima: selectedRows.length,
      ditolak: rows.length - selectedRows.length,
      rows: toAuditRows(rows),
    });
    await auditBatch.commit();

    return { savedCount: selectedRows.length, importId };
  }

  return {
    labs,
    loading,
    error,
    createLab,
    updateLab,
    deleteLab,
    bulkSaveLabs,
  };
}
