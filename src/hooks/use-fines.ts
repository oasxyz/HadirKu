// SRS4-06 (PIC C): hook real-time untuk membaca koleksi `fines` dari Firestore.
// Mendukung filter berdasarkan `userId`, `sessionId`, atau `fineId` tunggal.
import {
  collection,
  doc,
  onSnapshot,
  query,
  where,
} from '@react-native-firebase/firestore';
import { useEffect, useState } from 'react';

import { useCurrentUser } from '@/context/auth-context';
import { COLLECTIONS, db } from '@/services/firebase';
import { isStafLab, type Fine, type FineStatus } from '@/types';
import { Logger } from '@/utils/logger';
import { waktuIso, waktuIsoAtauSekarang } from '@/utils/waktu';

const VALID_FINE_STATUSES: readonly FineStatus[] = [
  'pending',
  'processing',
  'paid',
  'cancelled',
  'failed',
  'expired',
];

function isFineStatus(value: unknown): value is FineStatus {
  return (
    typeof value === 'string' &&
    (VALID_FINE_STATUSES as readonly string[]).includes(value)
  );
}

function parseOptionalString(value: unknown): string | null | undefined {
  if (value === null) return null;
  if (typeof value === 'string') return value;
  return undefined;
}

export function parseFineDoc(
  id: string,
  data: Record<string, unknown> | undefined,
): Fine | null {
  if (!data) return null;

  const sessionId = typeof data.sessionId === 'string' ? data.sessionId : '';
  const userId = typeof data.userId === 'string' ? data.userId : '';
  if (!sessionId || !userId) return null;

  const status: FineStatus = isFineStatus(data.status) ? data.status : 'pending';
  const nominal =
    typeof data.nominal === 'number' && Number.isFinite(data.nominal) ? data.nominal : 0;
  const jumlahMenitTerlambat =
    typeof data.jumlahMenitTerlambat === 'number' && Number.isFinite(data.jumlahMenitTerlambat)
      ? data.jumlahMenitTerlambat
      : 0;

  return {
    id,
    sessionId,
    userId,
    labId: typeof data.labId === 'string' ? data.labId : undefined,
    praktikum: typeof data.praktikum === 'string' ? data.praktikum : '',
    kelasLab: typeof data.kelasLab === 'string' ? data.kelasLab : '',
    jumlahMenitTerlambat,
    nominal,
    status,
    createdAt: waktuIsoAtauSekarang(data.createdAt),
    updatedAt: waktuIso(data.updatedAt) ?? undefined,
    midtransOrderId: parseOptionalString(data.midtransOrderId),
    snapToken: parseOptionalString(data.snapToken),
    snapRedirectUrl: parseOptionalString(data.snapRedirectUrl),
    cancelledReason: parseOptionalString(data.cancelledReason),
    cancelledBy: parseOptionalString(data.cancelledBy),
  };
}

export interface UseFinesOptions {
  userId?: string | null;
  sessionId?: string | null;
  fineId?: string | null;
  enabled?: boolean;
}

export interface UseFinesResult {
  fines: Fine[];
  fine: Fine | null;
  loading: boolean;
  error: string | null;
}

interface FinesState {
  key: string | null;
  fines: Fine[];
  loading: boolean;
  error: string | null;
}

export function useFines(options: UseFinesOptions = {}): UseFinesResult {
  const { userId, sessionId, fineId, enabled = true } = options;
  const currentUser = useCurrentUser();
  const currentUserId = currentUser?.id ?? null;
  const isStaff = isStafLab(currentUser?.role);

  const normalizedFineId = fineId?.trim() || null;
  const normalizedUserId = userId?.trim() || null;
  const normalizedSessionId = sessionId?.trim() || null;

  const activeKey =
    enabled && currentUserId
      ? [
          currentUserId,
          isStaff ? 'staff' : 'praktikan',
          normalizedFineId ?? '-',
          normalizedUserId ?? '-',
          normalizedSessionId ?? '-',
        ].join('|')
      : null;

  const [state, setState] = useState<FinesState>({
    key: null,
    fines: [],
    loading: true,
    error: null,
  });

  useEffect(() => {
    if (!activeKey || !currentUserId) return;

    // Mode 1: membaca satu dokumen denda berdasarkan fineId.
    if (normalizedFineId) {
      const fineRef = doc(db, COLLECTIONS.fines, normalizedFineId);
      const unsubscribe = onSnapshot(
        fineRef,
        (docSnap) => {
          const parsed = docSnap.exists()
            ? parseFineDoc(docSnap.id, docSnap.data() as Record<string, unknown> | undefined)
            : null;
          setState({
            key: activeKey,
            fines: parsed ? [parsed] : [],
            loading: false,
            error: null,
          });
        },
        (err) => {
          Logger.error('FIRESTORE', 'USE_FINES_DOC', err, { fineId: normalizedFineId });
          setState({
            key: activeKey,
            fines: [],
            loading: false,
            error: 'Gagal memuat detail tagihan denda.',
          });
        },
      );
      return () => unsubscribe();
    }

    // Mode 2: membaca koleksi denda sesuai filter & izin peran (tanpa orderBy agar tidak butuh indeks tambahan).
    const finesCol = collection(db, COLLECTIONS.fines);
    let q;
    if (normalizedUserId) {
      q = query(finesCol, where('userId', '==', normalizedUserId));
    } else if (normalizedSessionId && isStaff) {
      q = query(finesCol, where('sessionId', '==', normalizedSessionId));
    } else if (!isStaff) {
      // Praktikan hanya diizinkan membaca dokumen denda miliknya sendiri.
      q = query(finesCol, where('userId', '==', currentUserId));
    } else {
      q = query(finesCol);
    }

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: Fine[] = [];
        snapshot?.forEach((docSnap) => {
          const parsed = parseFineDoc(
            docSnap.id,
            docSnap.data() as Record<string, unknown> | undefined,
          );
          if (!parsed) return;
          if (normalizedSessionId && parsed.sessionId !== normalizedSessionId) return;
          if (normalizedUserId && parsed.userId !== normalizedUserId) return;
          list.push(parsed);
        });

        list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

        setState({
          key: activeKey,
          fines: list,
          loading: false,
          error: null,
        });
      },
      (err) => {
        Logger.error('FIRESTORE', 'USE_FINES_QUERY', err, {
          userId: normalizedUserId,
          sessionId: normalizedSessionId,
        });
        setState({
          key: activeKey,
          fines: [],
          loading: false,
          error: 'Gagal memuat data denda keterlambatan.',
        });
      },
    );

    return () => unsubscribe();
  }, [activeKey, currentUserId, isStaff, normalizedFineId, normalizedSessionId, normalizedUserId]);

  const isSynced = activeKey !== null && state.key === activeKey;
  const fines = isSynced ? state.fines : [];

  return {
    fines,
    fine: fines.length > 0 ? fines[0] : null,
    loading: activeKey === null ? false : isSynced ? state.loading : true,
    error: isSynced ? state.error : null,
  };
}
