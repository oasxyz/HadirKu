// SRS4-08 (PIC C): hook real-time untuk membaca koleksi `payments` milik pengguna dari Firestore.
import {
  collection,
  onSnapshot,
  query,
  where,
} from '@react-native-firebase/firestore';
import { useEffect, useState } from 'react';

import { useCurrentUser } from '@/context/auth-context';
import { COLLECTIONS, db } from '@/services/firebase';
import { isStafLab, type Payment, type PaymentStatus } from '@/types';
import { Logger } from '@/utils/logger';
import { waktuIso, waktuIsoAtauSekarang } from '@/utils/waktu';

const VALID_PAYMENT_STATUSES: readonly PaymentStatus[] = [
  'pending',
  'settlement',
  'expire',
  'cancel',
  'deny',
  'failure',
];

function isPaymentStatus(value: unknown): value is PaymentStatus {
  return (
    typeof value === 'string' &&
    (VALID_PAYMENT_STATUSES as readonly string[]).includes(value)
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parsePaymentDoc(
  id: string,
  data: Record<string, unknown> | undefined,
): Payment | null {
  if (!data) return null;

  const fineId = typeof data.fineId === 'string' ? data.fineId : '';
  const userId = typeof data.userId === 'string' ? data.userId : '';
  if (!fineId || !userId) return null;

  const midtransOrderId =
    typeof data.midtransOrderId === 'string' && data.midtransOrderId.trim()
      ? data.midtransOrderId
      : id;

  const nominal =
    typeof data.nominal === 'number' && Number.isFinite(data.nominal) ? data.nominal : 0;
  const status: PaymentStatus = isPaymentStatus(data.status) ? data.status : 'pending';

  return {
    id,
    fineId,
    userId,
    nominal,
    midtransOrderId,
    midtransTransactionId:
      typeof data.midtransTransactionId === 'string'
        ? data.midtransTransactionId
        : undefined,
    paymentType: typeof data.paymentType === 'string' ? data.paymentType : undefined,
    status,
    rawPayload: isRecord(data.rawPayload) ? data.rawPayload : undefined,
    createdAt: waktuIsoAtauSekarang(data.createdAt),
    settledAt: waktuIso(data.settledAt),
  };
}

export interface UsePaymentsOptions {
  userId?: string | null;
  fineId?: string | null;
  enabled?: boolean;
}

export interface UsePaymentsResult {
  payments: Payment[];
  latestPayment: Payment | null;
  loading: boolean;
  error: string | null;
}

interface PaymentsState {
  key: string | null;
  payments: Payment[];
  loading: boolean;
  error: string | null;
}

export function usePayments(options: UsePaymentsOptions = {}): UsePaymentsResult {
  const { userId, fineId, enabled = true } = options;
  const currentUser = useCurrentUser();
  const currentUserId = currentUser?.id ?? null;
  const isStaff = isStafLab(currentUser?.role);

  const normalizedUserId = userId?.trim() || null;
  const normalizedFineId = fineId?.trim() || null;
  const effectiveUserId = normalizedUserId ?? (!isStaff ? currentUserId : null);

  const activeKey =
    enabled && currentUserId
      ? [
          currentUserId,
          isStaff ? 'staff' : 'praktikan',
          effectiveUserId ?? '-',
          normalizedFineId ?? '-',
        ].join('|')
      : null;

  const [state, setState] = useState<PaymentsState>({
    key: null,
    payments: [],
    loading: true,
    error: null,
  });

  useEffect(() => {
    if (!activeKey || !currentUserId) return;

    const paymentsCol = collection(db, COLLECTIONS.payments);
    // Tanpa orderBy di query agar tidak membutuhkan indeks gabungan tambahan; diurutkan di klien.
    const q = effectiveUserId
      ? query(paymentsCol, where('userId', '==', effectiveUserId))
      : normalizedFineId
        ? query(paymentsCol, where('fineId', '==', normalizedFineId))
        : query(paymentsCol);

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: Payment[] = [];
        snapshot?.forEach((docSnap) => {
          const parsed = parsePaymentDoc(
            docSnap.id,
            docSnap.data() as Record<string, unknown> | undefined,
          );
          if (!parsed) return;
          if (normalizedFineId && parsed.fineId !== normalizedFineId) return;
          if (effectiveUserId && parsed.userId !== effectiveUserId) return;
          list.push(parsed);
        });

        list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

        setState({
          key: activeKey,
          payments: list,
          loading: false,
          error: null,
        });
      },
      (err) => {
        Logger.error('FIRESTORE', 'USE_PAYMENTS_SNAPSHOT', err, {
          userId: effectiveUserId,
          fineId: normalizedFineId,
        });
        setState({
          key: activeKey,
          payments: [],
          loading: false,
          error: 'Gagal memuat riwayat transaksi pembayaran.',
        });
      },
    );

    return () => unsubscribe();
  }, [activeKey, currentUserId, effectiveUserId, normalizedFineId]);

  const isSynced = activeKey !== null && state.key === activeKey;
  const payments = isSynced ? state.payments : [];

  return {
    payments,
    latestPayment: payments.length > 0 ? payments[0] : null,
    loading: activeKey === null ? false : isSynced ? state.loading : true,
    error: isSynced ? state.error : null,
  };
}
