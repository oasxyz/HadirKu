import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  where,
  writeBatch,
} from '@react-native-firebase/firestore';
import { useEffect, useState } from 'react';

import { useCurrentUser } from '@/context/auth-context';
import { DAFTAR_KELAS } from '@/constants/kelas';
import { COLLECTIONS, db } from '@/services/firebase';
import { kirimNotifikasi } from '@/services/notifications';
import type { User } from '@/types';
import { isAsprakLike, isStafLab } from '@/types';
import {
  hitungPerubahanSesiPindahKelas,
  hitungSesiLepasPeserta,
  jamSekarangHm,
  toAuditRows,
  type BulkDraftRow,
  type ParsedAsprakPayload,
  type ParsedPraktikanPayload,
  type SesiRingkasDistribusi,
} from '@/utils/csv';
import { Logger } from '@/utils/logger';

type PraktikanState = {
  userId: string | null;
  praktikanList: User[];
  loading: boolean;
};

type AsprakState = {
  userId: string | null;
  asprakList: User[];
  loading: boolean;
};

function todayYmd(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function usePraktikanList() {
  const currentUser = useCurrentUser();
  const canRead = isStafLab(currentUser?.role);
  const [state, setState] = useState<PraktikanState>({
    userId: null,
    praktikanList: [],
    loading: true,
  });

  useEffect(() => {
    // Sesuai firestore.rules: Hanya staf lab yang berhak membaca daftar semua user praktikan.
    if (!currentUser || !isStafLab(currentUser.role)) return;

    const q = query(collection(db, COLLECTIONS.users), where('role', '==', 'praktikan'));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const users: User[] = [];
        snapshot?.forEach((docSnap) => {
          const data = (docSnap.data() ?? {}) as Record<string, unknown>;
          users.push({
            id: docSnap.id,
            nama: typeof data.nama === 'string' ? data.nama : '',
            nim: typeof data.nim === 'string' ? data.nim : '',
            role: 'praktikan',
            email: typeof data.email === 'string' ? data.email : '',
            kelas: typeof data.kelas === 'string' ? data.kelas : undefined,
            kelasKuliah: typeof data.kelasKuliah === 'string' ? data.kelasKuliah : undefined,
            kelasPraktikum:
              data.kelasPraktikum && typeof data.kelasPraktikum === 'object'
                ? (data.kelasPraktikum as Record<string, string>)
                : undefined,
          });
        });
        setState({ userId: currentUser.id, praktikanList: users, loading: false });
      },
      (error) => {
        Logger.error('FIRESTORE', 'USE_PRAKTIKAN_LIST', error);
        setState({ userId: currentUser.id, praktikanList: [], loading: false });
      },
    );

    return () => unsubscribe();
  }, [currentUser]);

  const isSynced = canRead && state.userId === currentUser?.id;

  return {
    praktikanList: isSynced ? state.praktikanList : [],
    loading: canRead ? (isSynced ? state.loading : true) : false,
  };
}

export function useAsprakList() {
  const currentUser = useCurrentUser();
  const canRead = isStafLab(currentUser?.role);
  const [state, setState] = useState<AsprakState>({
    userId: null,
    asprakList: [],
    loading: true,
  });

  useEffect(() => {
    if (!currentUser || !isStafLab(currentUser.role)) return;

    const unsubscribe = onSnapshot(
      collection(db, COLLECTIONS.users),
      (snapshot) => {
        const list: User[] = [];
        snapshot?.forEach((docSnap) => {
          const data = (docSnap.data() ?? {}) as Record<string, unknown>;
          const role = typeof data.role === 'string' ? data.role : 'praktikan';
          if (!isAsprakLike(role as User['role'])) return;
          list.push({
            id: docSnap.id,
            nama: typeof data.nama === 'string' ? data.nama : '',
            nim: typeof data.nim === 'string' ? data.nim : '',
            role: role === 'asisten' ? 'asisten' : 'asprak',
            email: typeof data.email === 'string' ? data.email : '',
            kelas: typeof data.kelas === 'string' ? data.kelas : undefined,
            labIds: Array.isArray(data.labIds)
              ? data.labIds.filter((x): x is string => typeof x === 'string')
              : undefined,
          });
        });
        list.sort((a, b) => a.nama.localeCompare(b.nama));
        setState({ userId: currentUser.id, asprakList: list, loading: false });
      },
      (error) => {
        Logger.error('FIRESTORE', 'USE_ASPRAK_LIST', error);
        setState({ userId: currentUser.id, asprakList: [], loading: false });
      },
    );

    return () => unsubscribe();
  }, [currentUser]);

  const isSynced = canRead && state.userId === currentUser?.id;

  return {
    asprakList: isSynced ? state.asprakList : [],
    loading: canRead ? (isSynced ? state.loading : true) : false,
  };
}

/**
 * Bulk Insert Praktikan / Asprak dari CSV oleh Aslab (SRS4-01 Bab 5.1):
 * - Jika NIM sudah terdaftar di koleksi `users`, perbarui dokumen tersebut tanpa menduplikasi.
 * - Jika belum, buat dokumen deterministik `praktikan-{nim}` atau `asprak-{nim}`.
 * - Untuk praktikan baru/terupdate, sinkronkan ke `pesertaIds` sesi mendatang (`status == 'belum_dibuka'`).
 * - Catat dokumen audit ke koleksi `bulkImports`.
 */
export async function bulkSaveUsers<K extends 'praktikan' | 'asprak'>(
  kind: K,
  rows: BulkDraftRow<K>[],
  aslabUid: string,
  aslabNama?: string,
): Promise<{
  savedCount: number;
  syncedSessionCount: number;
  importId: string;
  /** Akun praktikan yang dinaikkan menjadi asprak. */
  dinaikkanCount: number;
  /** Jumlah sesi mendatang yang melepas akun-akun tersebut dari peserta. */
  dilepasDariSesi: number;
}> {
  const selectedRows = rows.filter(
    (r) => r.valid && (r.decision === 'accepted' || r.decision === 'edited'),
  );
  if (selectedRows.length === 0) {
    throw new Error(
      `Pilih minimal satu baris ${kind === 'praktikan' ? 'praktikan' : 'asprak'} yang valid untuk disimpan.`,
    );
  }

  // Petakan NIM + email yang sudah ada di koleksi users agar rekonsiliasi tidak membuat dokumen ganda.
  // Audit 30 Nov 2026: dicocokkan lewat NIM **dan** email, supaya akun orang lain yang memakai NIM
  // yang sama tidak ikut dinaikkan menjadi asprak. Kunci: `nim|email`.
  const existingUsersSnap = await getDocs(collection(db, COLLECTIONS.users));
  const kunciAkun = (nim: string, email: unknown) =>
    `${nim.trim()}|${typeof email === 'string' ? email.trim().toLowerCase() : ''}`;
  const docIdByNim = new Map<string, string>();
  const existingDataById = new Map<string, Record<string, unknown>>();
  existingUsersSnap.forEach((docSnap) => {
    const d = (docSnap.data() ?? {}) as Record<string, unknown>;
    existingDataById.set(docSnap.id, d);
    if (typeof d.nim === 'string' && d.nim.trim()) {
      docIdByNim.set(kunciAkun(d.nim, d.email), docSnap.id);
    }
  });

  type PendingOp = {
    ref: ReturnType<typeof doc>;
    data: Record<string, unknown>;
    merge: boolean;
  };
  const ops: PendingOp[] = [];
  const kelasToAddedUids = new Map<string, string[]>();
  const naikDariPraktikan: string[] = [];

  for (const row of selectedRows) {
    if (kind === 'praktikan') {
      const p = row.payload as ParsedPraktikanPayload;
      const targetId = docIdByNim.get(kunciAkun(p.nim, p.email)) ?? `praktikan-${p.nim}`;
      const existing = existingDataById.get(targetId);
      const kelasKuliah = p.kelas.slice(0, 1);

      ops.push({
        ref: doc(db, COLLECTIONS.users, targetId),
        data: {
          id: targetId,
          nama: p.nama,
          nim: p.nim,
          role: 'praktikan',
          email: p.email,
          kelas: p.kelas,
          kelasKuliah,
          ...(existing ? {} : { pushTokens: [] }),
        },
        merge: true,
      });

      const list = kelasToAddedUids.get(p.kelas) ?? [];
      list.push(targetId);
      kelasToAddedUids.set(p.kelas, list);
    } else {
      // Kelas yang diampu & lab diatur di Matkul & Kelas, jadi di sini hanya identitas dan peran.
      const p = row.payload as ParsedAsprakPayload;
      const targetId = docIdByNim.get(kunciAkun(p.nim, p.email)) ?? `asprak-${p.nim}`;
      const existing = existingDataById.get(targetId);
      if (existing?.role === 'praktikan') naikDariPraktikan.push(targetId);

      ops.push({
        ref: doc(db, COLLECTIONS.users, targetId),
        data: {
          id: targetId,
          nama: p.nama,
          nim: p.nim,
          role: 'asprak',
          email: p.email,
          aslabParentId: aslabUid,
          ...(existing ? {} : { pushTokens: [] }),
        },
        merge: true,
      });
    }
  }

  // Praktikan yang naik menjadi asprak: lepas dari peserta sesi mendatang (supaya tidak kena alpha
  // & denda di kelas lamanya) dan tutup pengajuan pindah kelas yang masih menunggu.
  let dilepasDariSesi = 0;
  if (naikDariPraktikan.length > 0) {
    const sessionsSnap = await getDocs(
      query(collection(db, COLLECTIONS.sessions), where('status', '==', 'belum_dibuka')),
    );
    const kandidat: SesiRingkasDistribusi[] = [];
    sessionsSnap.forEach((docSnap) => {
      const d = (docSnap.data() ?? {}) as Record<string, unknown>;
      kandidat.push({
        id: docSnap.id,
        kelasLab: typeof d.kelasLab === 'string' ? d.kelasLab : '',
        tanggal: typeof d.tanggal === 'string' ? d.tanggal : '',
        status: 'belum_dibuka',
        pesertaIds: Array.isArray(d.pesertaIds)
          ? d.pesertaIds.filter((x): x is string => typeof x === 'string')
          : [],
        diarsipkan: d.diarsipkan === true,
        jamSelesai: typeof d.jamSelesai === 'string' ? d.jamSelesai : undefined,
      });
    });
    const sekarangIso = new Date().toISOString();
    const lepas = hitungSesiLepasPeserta({
      sessions: kandidat,
      userIds: naikDariPraktikan,
      hariIniYmd: todayYmd(),
      jamSekarang: jamSekarangHm(),
    });
    lepas.forEach((item) => {
      ops.push({
        ref: doc(db, COLLECTIONS.sessions, item.sessionId),
        data: { pesertaIds: item.pesertaIdsBaru, updatedAt: sekarangIso },
        merge: true,
      });
    });
    dilepasDariSesi = lepas.length;

    const pengajuan = await Promise.all(
      naikDariPraktikan.map((uid) => getDoc(doc(db, COLLECTIONS.pengajuanKelas, uid))),
    );
    pengajuan.forEach((snap) => {
      if (!snap.exists() || snap.data()?.status !== 'menunggu') return;
      ops.push({
        ref: snap.ref,
        data: { status: 'ditolak', diputuskanOleh: aslabNama ?? 'Asisten Lab', diputuskanAt: sekarangIso },
        merge: true,
      });
    });
  }

  // Sinkronkan praktikan ke pesertaIds sesi masa depan ('belum_dibuka') kelas terkait
  let syncedSessionCount = 0;
  if (kind === 'praktikan' && kelasToAddedUids.size > 0) {
    const hariIni = todayYmd();
    const sessionsSnap = await getDocs(
      query(collection(db, COLLECTIONS.sessions), where('status', '==', 'belum_dibuka')),
    );

    sessionsSnap.forEach((docSnap) => {
      const d = (docSnap.data() ?? {}) as Record<string, unknown>;
      if (d.diarsipkan === true) return;
      const tanggal = typeof d.tanggal === 'string' ? d.tanggal : '';
      const kelasLab = typeof d.kelasLab === 'string' ? d.kelasLab.trim().toUpperCase() : '';
      if (!tanggal || tanggal < hariIni) return;

      const addedUids = kelasToAddedUids.get(kelasLab);
      if (!addedUids || addedUids.length === 0) return;

      const currentPeserta = Array.isArray(d.pesertaIds)
        ? d.pesertaIds.filter((x): x is string => typeof x === 'string')
        : [];
      const merged = Array.from(new Set([...currentPeserta, ...addedUids]));
      if (merged.length !== currentPeserta.length) {
        ops.push({
          ref: doc(db, COLLECTIONS.sessions, docSnap.id),
          data: { pesertaIds: merged, updatedAt: new Date().toISOString() },
          merge: true,
        });
        syncedSessionCount += 1;
      }
    });
  }

  const CHUNK = 400;
  for (let start = 0; start < ops.length; start += CHUNK) {
    const batch = writeBatch(db);
    ops.slice(start, start + CHUNK).forEach((op) => {
      batch.set(op.ref, op.data, { merge: op.merge });
    });
    await batch.commit();
  }

  const importId = `bulk-${kind}-${Date.now()}`;
  const auditBatch = writeBatch(db);
  auditBatch.set(doc(db, COLLECTIONS.bulkImports, importId), {
    id: importId,
    kind,
    createdBy: aslabUid,
    createdAt: new Date().toISOString(),
    totalRow: rows.length,
    diterima: selectedRows.length,
    ditolak: rows.length - selectedRows.length,
    rows: toAuditRows(rows),
  });
  await auditBatch.commit();

  return {
    savedCount: selectedRows.length,
    syncedSessionCount,
    importId,
    dinaikkanCount: naikDariPraktikan.length,
    dilepasDariSesi,
  };
}

/**
 * Memindahkan kelas praktikan secara top-down oleh Aslab tanpa perlu pengajuan (SRS4-01 Bab 5.1):
 * 1. Update `users/{userId}.kelas` (dan `kelasKuliah`) ke `kelasBaru`.
 * 2. Hapus `userId` dari `pesertaIds` sesi masa depan (`belum_dibuka`) kelas lama.
 * 3. Tambahkan `userId` ke `pesertaIds` sesi masa depan (`belum_dibuka`) kelas baru.
 * 4. Kirim notifikasi `kelas_dipindah_aslab` ke praktikan terkait.
 */
export async function pindahkanKelasPraktikan(params: {
  userId: string;
  kelasLama?: string | null;
  kelasBaru: string;
  /** false bila pemanggil mengirim notifikasinya sendiri (mis. keputusan pengajuan pindah kelas). */
  kirimNotif?: boolean;
}): Promise<{ dilepasDariSesi: number; ditambahKeSesi: number }> {
  const tujuan = params.kelasBaru.trim().toUpperCase();
  const asal = (params.kelasLama ?? '').trim().toUpperCase();
  const validSet = new Set<string>(DAFTAR_KELAS);

  if (!validSet.has(tujuan)) {
    throw new Error('Kelas tujuan harus salah satu dari A1 sampai F2.');
  }
  if (asal === tujuan) {
    throw new Error('Praktikan sudah berada di kelas tersebut.');
  }

  const hariIni = todayYmd();
  const sessionsSnap = await getDocs(
    query(collection(db, COLLECTIONS.sessions), where('status', '==', 'belum_dibuka')),
  );

  const kandidatSesi: SesiRingkasDistribusi[] = [];
  sessionsSnap.forEach((docSnap) => {
    const d = (docSnap.data() ?? {}) as Record<string, unknown>;
    kandidatSesi.push({
      id: docSnap.id,
      kelasLab: typeof d.kelasLab === 'string' ? d.kelasLab : '',
      tanggal: typeof d.tanggal === 'string' ? d.tanggal : '',
      status: 'belum_dibuka',
      pesertaIds: Array.isArray(d.pesertaIds)
        ? d.pesertaIds.filter((x): x is string => typeof x === 'string')
        : [],
      diarsipkan: d.diarsipkan === true,
      jamSelesai: typeof d.jamSelesai === 'string' ? d.jamSelesai : undefined,
    });
  });

  const perubahan = hitungPerubahanSesiPindahKelas({
    sessions: kandidatSesi,
    userId: params.userId,
    kelasLama: asal || null,
    kelasBaru: tujuan,
    hariIniYmd: hariIni,
    jamSekarang: jamSekarangHm(),
  });

  const sekarangIso = new Date().toISOString();
  type BatchWriteItem = { ref: ReturnType<typeof doc>; data: Record<string, unknown> };
  const writes: BatchWriteItem[] = [
    {
      ref: doc(db, COLLECTIONS.users, params.userId),
      data: {
        kelas: tujuan,
        kelasKuliah: tujuan.slice(0, 1),
      },
    },
    ...perubahan.map((item) => ({
      ref: doc(db, COLLECTIONS.sessions, item.sessionId),
      data: {
        pesertaIds: item.pesertaIdsBaru,
        updatedAt: sekarangIso,
      },
    })),
  ];

  const CHUNK = 400;
  for (let start = 0; start < writes.length; start += CHUNK) {
    const batch = writeBatch(db);
    writes.slice(start, start + CHUNK).forEach((w) => {
      batch.set(w.ref, w.data, { merge: true });
    });
    await batch.commit();
  }

  const ketAsal = asal ? ` dari kelas ${asal}` : '';
  if (params.kirimNotif !== false) void kirimNotifikasi({
    type: 'kelas_dipindah_aslab',
    targetUserIds: [params.userId],
    title: 'Kelas praktikum dipindahkan',
    body: `Asisten Lab memindahkan kelas praktikummu${ketAsal} ke kelas ${tujuan}. Jadwal sesi mendatang otomatis menyesuaikan.`,
  }).catch((err: unknown) => Logger.error('FCM', 'NOTIF_PINDAH_KELAS_ASLAB', err));

  return {
    dilepasDariSesi: perubahan.filter((p) => p.aksi === 'hapus').length,
    ditambahKeSesi: perubahan.filter((p) => p.aksi === 'tambah').length,
  };
}
