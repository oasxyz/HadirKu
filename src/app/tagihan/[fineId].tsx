// SRS4-08 (PIC C — Yustinus): halaman detail tagihan denda keterlambatan + pembayaran Midtrans Snap.
// Routing dinamis: /tagihan/[fineId]. Dibuka dari notifikasi tagihan_baru, presensi terlambat, atau /pembayaran.
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { ErrorBoundary } from '@/components/error-boundary';
import { useToast } from '@/components/toast';
import {
  Badge,
  type BadgeTone,
  DeviceStatusCard,
  EmptyNote,
  FormScreen,
  GlassCard,
  MoneyText,
  SectionTitle,
  TopBar,
} from '@/components/ui';
import { Palette, Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth-context';
import { useFines } from '@/hooks/use-fines';
import { useLabs } from '@/hooks/use-labs';
import { usePayments } from '@/hooks/use-payments';
import { useSessions } from '@/hooks/use-sessions';
import {
  createMidtransTransaction,
  getPaymentErrorMessage,
  refreshFineStatus,
} from '@/services/payment';
import { isStafLab, type FineStatus, type PaymentStatus } from '@/types';
import { formatRentangJam, formatTanggal } from '@/utils/format';
import { buildSessionSnapshot } from '@/utils/keterlambatan';
import { Logger } from '@/utils/logger';

const FINE_STATUS_META: Record<
  FineStatus,
  { label: string; tone: BadgeTone; description: string }
> = {
  pending: {
    label: 'Menunggu Pembayaran',
    tone: 'warning',
    description: 'Tagihan denda keterlambatan belum dibayar. Selesaikan pembayaran melalui Midtrans.',
  },
  processing: {
    label: 'Sedang Diproses',
    tone: 'info',
    description: 'Transaksi pembayaran telah dibuat. Lanjutkan pembayaran atau perbarui status.',
  },
  paid: {
    label: 'Lunas',
    tone: 'primary',
    description: 'Pembayaran denda keterlambatan telah terverifikasi lunas.',
  },
  cancelled: {
    label: 'Dibatalkan',
    tone: 'muted',
    description: 'Tagihan denda ini telah dibatalkan dan tidak perlu dibayar.',
  },
  failed: {
    label: 'Pembayaran Gagal',
    tone: 'danger',
    description: 'Percobaan pembayaran sebelumnya tidak berhasil. Anda dapat mencoba bayar ulang.',
  },
  expired: {
    label: 'Kedaluwarsa',
    tone: 'dark',
    description: 'Batas waktu pembayaran sebelumnya telah habis. Buat transaksi baru untuk membayar.',
  },
};

const PAYMENT_STATUS_META: Record<PaymentStatus, { label: string; tone: BadgeTone }> = {
  pending: { label: 'Menunggu', tone: 'warning' },
  settlement: { label: 'Berhasil', tone: 'primary' },
  expire: { label: 'Kedaluwarsa', tone: 'dark' },
  cancel: { label: 'Dibatalkan', tone: 'muted' },
  deny: { label: 'Ditolak', tone: 'danger' },
  failure: { label: 'Gagal', tone: 'danger' },
};

const LABEL_METODE: Record<string, string> = {
  gopay: 'GoPay',
  qris: 'QRIS',
  shopeepay: 'ShopeePay',
  bank_transfer: 'Virtual Account',
  echannel: 'Mandiri Bill',
  cstore: 'Gerai Retail',
  credit_card: 'Kartu Kredit / Debit',
};

function formatWaktuLengkap(iso: string | null | undefined): string {
  if (!iso) return '-';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '-';
  const tanggal = date.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const jam = date.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${tanggal}, ${jam}`;
}

function labelMetodePembayaran(paymentType: string | undefined): string {
  if (!paymentType) return '-';
  return LABEL_METODE[paymentType] ?? paymentType;
}

export default function DetailTagihanScreen() {
  const { fineId } = useLocalSearchParams<{ fineId: string }>();
  const normalizedFineId = typeof fineId === 'string' ? fineId.trim() : '';

  const { currentUser, loading: authLoading } = useAuth();
  const { tampilkanToast } = useToast();
  const { sessions } = useSessions();
  const { labs } = useLabs();

  const {
    fine,
    loading: fineLoading,
    error: fineError,
  } = useFines({
    fineId: normalizedFineId || null,
    enabled: Boolean(currentUser && normalizedFineId),
  });

  const { payments, latestPayment } = usePayments({
    userId: fine?.userId ?? currentUser?.id ?? null,
    fineId: fine?.id ?? null,
    enabled: Boolean(currentUser && fine),
  });

  const [paying, setPaying] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const isSubmittingRef = useRef<boolean>(false);
  const isRefreshingRef = useRef<boolean>(false);

  const matchedSession = useMemo(
    () => (fine ? sessions.find((s) => s.id === fine.sessionId) ?? null : null),
    [fine, sessions],
  );

  const matchedLab = useMemo(() => {
    const targetLabId = fine?.labId ?? matchedSession?.labId;
    if (!targetLabId) return null;
    return labs.find((l) => l.id === targetLabId) ?? null;
  }, [fine?.labId, labs, matchedSession?.labId]);

  const sessionSnapshot = useMemo(() => {
    if (!fine) return null;
    if (matchedSession) {
      return buildSessionSnapshot(matchedSession, matchedLab?.namaLab ?? fine.labId);
    }
    return {
      praktikum: fine.praktikum || 'Praktikum',
      kelasLab: fine.kelasLab || '-',
      tanggal: '',
      jamMulai: '',
      jamSelesai: '',
      labNama: matchedLab?.namaLab ?? fine.labId ?? '-',
    };
  }, [fine, matchedLab?.namaLab, matchedSession]);

  const settledPayment = useMemo(
    () => payments.find((p) => p.status === 'settlement') ?? null,
    [payments],
  );

  const handleRefreshStatus = useCallback(
    async (silent = false) => {
      if (!fine || isRefreshingRef.current) return;
      isRefreshingRef.current = true;
      setRefreshing(true);
      if (!silent) setActionError(null);

      try {
        const result = await refreshFineStatus(fine.id);
        if (result.status === 'paid') {
          tampilkanToast(
            'Pembayaran denda Anda sudah terverifikasi lunas.',
            'sukses',
            'Pembayaran lunas',
          );
        } else if (result.status === 'failed' || result.status === 'expired') {
          tampilkanToast(
            'Transaksi sebelumnya belum berhasil. Anda dapat mencoba bayar ulang.',
            'info',
            'Status diperbarui',
          );
        } else if (!silent) {
          tampilkanToast(
            'Status tagihan saat ini masih menunggu penyelesaian pembayaran.',
            'info',
            'Status terkini',
          );
        }
      } catch (err: unknown) {
        const message = getPaymentErrorMessage(err);
        Logger.error('FIRESTORE', 'DETAIL_TAGIHAN_REFRESH', err, { fineId: fine.id });
        if (!silent) {
          setActionError(message);
          tampilkanToast(message, 'error', 'Gagal memperbarui status');
        }
      } finally {
        isRefreshingRef.current = false;
        setRefreshing(false);
      }
    },
    [fine, tampilkanToast],
  );

  const handlePayNow = useCallback(async () => {
    if (!fine || isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    setPaying(true);
    setActionError(null);

    try {
      const trx = await createMidtransTransaction(fine.id);
      await WebBrowser.openBrowserAsync(trx.redirectUrl);
      // Sinkronkan status otomatis setelah pengguna menutup halaman Midtrans Snap.
      void handleRefreshStatus(true);
    } catch (err: unknown) {
      const message = getPaymentErrorMessage(err);
      Logger.error('FIRESTORE', 'DETAIL_TAGIHAN_BAYAR', err, { fineId: fine.id });
      setActionError(message);
      tampilkanToast(message, 'error', 'Pembayaran gagal');
    } finally {
      isSubmittingRef.current = false;
      setPaying(false);
    }
  }, [fine, handleRefreshStatus, tampilkanToast]);

  // 1. Guard loading auth
  if (authLoading) {
    return (
      <FormScreen header={<TopBar title="Detail Tagihan" back fallback="/pembayaran" />}>
        <GlassCard style={styles.loadingCard}>
          <ActivityIndicator size="large" color={Palette.primary} />
          <Text style={styles.loadingText}>Memuat akun...</Text>
        </GlassCard>
      </FormScreen>
    );
  }

  // 2. Guard belum login
  if (!currentUser) {
    return (
      <FormScreen header={<TopBar title="Detail Tagihan" back fallback="/login" />}>
        <DeviceStatusCard
          title="Akses Ditolak"
          message="Anda harus masuk terlebih dahulu untuk melihat detail tagihan denda."
          actionLabel="Masuk Sekarang"
          onAction={() => router.replace('/login' as Href)}
        />
      </FormScreen>
    );
  }

  // 3. Guard parameter tidak valid
  if (!normalizedFineId) {
    return (
      <FormScreen header={<TopBar title="Detail Tagihan" back fallback="/pembayaran" />}>
        <EmptyNote icon="receipt-outline" message="ID tagihan tidak ditemukan." />
      </FormScreen>
    );
  }

  // 4. Loading dokumen denda
  if (fineLoading) {
    return (
      <FormScreen header={<TopBar title="Detail Tagihan" back fallback="/pembayaran" />}>
        <GlassCard style={styles.loadingCard}>
          <ActivityIndicator size="large" color={Palette.primary} />
          <Text style={styles.loadingText}>Memuat detail tagihan...</Text>
        </GlassCard>
      </FormScreen>
    );
  }

  // 5. Error akses / Firestore
  if (fineError) {
    return (
      <FormScreen header={<TopBar title="Detail Tagihan" back fallback="/pembayaran" />}>
        <DeviceStatusCard
          title="Tidak Dapat Memuat Tagihan"
          message="Tagihan tidak ditemukan atau Anda tidak memiliki izin untuk mengaksesnya."
          actionLabel="Kembali ke Pembayaran"
          onAction={() => router.replace('/pembayaran' as Href)}
        />
      </FormScreen>
    );
  }

  // 6. Dokumen tidak ditemukan
  if (!fine || !sessionSnapshot) {
    return (
      <FormScreen header={<TopBar title="Detail Tagihan" back fallback="/pembayaran" />}>
        <EmptyNote
          icon="receipt-outline"
          message="Tagihan denda tidak ditemukan."
        />
      </FormScreen>
    );
  }

  // 7. Verifikasi ownership & peran (hanya pemilik atau staf lab yang boleh membaca).
  const isOwner = fine.userId === currentUser.id;
  const isStaff = isStafLab(currentUser.role);
  if (!isOwner && !isStaff) {
    return (
      <FormScreen header={<TopBar title="Detail Tagihan" back fallback="/pembayaran" />}>
        <DeviceStatusCard
          title="Akses Ditolak"
          message="Anda tidak memiliki izin untuk melihat detail tagihan milik praktikan lain."
          actionLabel="Kembali"
          onAction={() => router.replace('/pembayaran' as Href)}
        />
      </FormScreen>
    );
  }

  const statusMeta = FINE_STATUS_META[fine.status];
  const canPay =
    isOwner &&
    (fine.status === 'pending' ||
      fine.status === 'processing' ||
      fine.status === 'failed' ||
      fine.status === 'expired');
  const canRefresh = isOwner && fine.status !== 'paid' && fine.status !== 'cancelled';

  const payButtonLabel =
    fine.status === 'processing'
      ? 'Lanjutkan Pembayaran'
      : fine.status === 'failed' || fine.status === 'expired'
        ? 'Bayar Ulang'
        : 'Bayar Sekarang';

  const jadwalSesiText =
    sessionSnapshot.tanggal && sessionSnapshot.jamMulai && sessionSnapshot.jamSelesai
      ? `${formatTanggal(sessionSnapshot.tanggal)} · ${formatRentangJam(
          sessionSnapshot.jamMulai,
          sessionSnapshot.jamSelesai,
        )}`
      : '-';

  const waktuLunasText =
    fine.status === 'paid'
      ? formatWaktuLengkap(settledPayment?.settledAt ?? fine.updatedAt)
      : '-';

  const infoRows: { label: string; value: string }[] = [
    { label: 'Praktikum', value: sessionSnapshot.praktikum },
    { label: 'Kelas', value: sessionSnapshot.kelasLab },
    { label: 'Laboratorium', value: sessionSnapshot.labNama },
    ...(jadwalSesiText !== '-' ? [{ label: 'Jadwal Sesi', value: jadwalSesiText }] : []),
    { label: 'Keterlambatan', value: `${fine.jumlahMenitTerlambat} menit` },
    { label: 'Waktu Terbit', value: formatWaktuLengkap(fine.createdAt) },
    { label: 'Waktu Lunas', value: waktuLunasText },
    ...(latestPayment?.paymentType
      ? [{ label: 'Metode Pembayaran', value: labelMetodePembayaran(latestPayment.paymentType) }]
      : []),
    ...(fine.midtransOrderId
      ? [{ label: 'ID Pesanan', value: fine.midtransOrderId }]
      : []),
    ...(fine.status === 'cancelled' && fine.cancelledReason
      ? [{ label: 'Alasan Pembatalan', value: fine.cancelledReason }]
      : []),
  ];

  return (
    <FormScreen header={<TopBar title="Detail Tagihan" back fallback="/pembayaran" />}>
      <ErrorBoundary fallbackTitle="Halaman Detail Tagihan Bermasalah">
        {/* Ringkasan nominal & status tagihan */}
        <GlassCard style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <Text style={styles.heroEyebrow}>Tagihan Denda Keterlambatan</Text>
            <Badge label={statusMeta.label} tone={statusMeta.tone} />
          </View>

          <View style={styles.heroAmountRow}>
            <MoneyText
              value={fine.nominal}
              strikethrough={fine.status === 'cancelled'}
              style={styles.heroMoneyWrapper}
            />
          </View>

          <Text style={styles.heroPraktikum}>
            {sessionSnapshot.praktikum}
            {sessionSnapshot.kelasLab && sessionSnapshot.kelasLab !== '-'
              ? ` · Kelas ${sessionSnapshot.kelasLab}`
              : ''}
          </Text>
          <Text style={styles.heroDescription}>{statusMeta.description}</Text>
        </GlassCard>

        {/* Banner error jaringan / Midtrans tanpa crash */}
        {actionError ? (
          <DeviceStatusCard
            title="Gagal Memproses Permintaan"
            message={actionError}
            actionLabel={canPay ? 'Coba Lagi' : 'Perbarui Status'}
            onAction={canPay ? handlePayNow : () => void handleRefreshStatus(false)}
          />
        ) : null}

        {/* Aksi pembayaran (khusus pemilik tagihan) */}
        {canPay || canRefresh ? (
          <View style={styles.actionsBox}>
            {canPay ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={payButtonLabel}
                disabled={paying || refreshing}
                onPress={handlePayNow}
                style={({ pressed }) => [
                  styles.payButton,
                  (paying || refreshing) && styles.buttonDisabled,
                  pressed && styles.pressed,
                ]}>
                {paying ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Ionicons name="card-outline" size={20} color="#FFFFFF" />
                )}
                <Text style={styles.payButtonText}>
                  {paying ? 'Menyiapkan Pembayaran...' : payButtonLabel}
                </Text>
              </Pressable>
            ) : null}

            {canRefresh ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Perbarui Status"
                disabled={refreshing || paying}
                onPress={() => void handleRefreshStatus(false)}
                style={({ pressed }) => [
                  styles.refreshButton,
                  (refreshing || paying) && styles.buttonDisabled,
                  pressed && styles.pressed,
                ]}>
                {refreshing ? (
                  <ActivityIndicator size="small" color={Palette.text} />
                ) : (
                  <Ionicons name="refresh-outline" size={18} color={Palette.text} />
                )}
                <Text style={styles.refreshButtonText}>
                  {refreshing ? 'Memeriksa Status...' : 'Perbarui Status'}
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : !isOwner && isStaff ? (
          <View style={styles.staffNote}>
            <Ionicons name="information-circle-outline" size={18} color={Palette.textSecondary} />
            <Text style={styles.staffNoteText}>
              Mode pemantauan staf laboratorium. Pembayaran hanya dapat dilakukan oleh praktikan pemilik tagihan.
            </Text>
          </View>
        ) : null}

        {/* Rincian informasi sesi & tagihan */}
        <SectionTitle title="Rincian Tagihan" />
        <View style={styles.detailCard}>
          {infoRows.map((row, index) => (
            <View
              key={row.label}
              style={[styles.detailRow, index > 0 && styles.detailRowBorder]}>
              <Text style={styles.detailLabel}>{row.label}</Text>
              <Text style={styles.detailValue}>{row.value}</Text>
            </View>
          ))}
        </View>

        {/* Riwayat percobaan pembayaran untuk tagihan ini */}
        {payments.length > 0 ? (
          <>
            <SectionTitle title="Riwayat Percobaan Pembayaran" />
            <View style={styles.paymentList}>
              {payments.map((payment) => {
                const meta = PAYMENT_STATUS_META[payment.status];
                return (
                  <View key={payment.id} style={styles.paymentItem}>
                    <View style={styles.paymentItemHeader}>
                      <Text style={styles.paymentOrderId} numberOfLines={1}>
                        {payment.midtransOrderId}
                      </Text>
                      <Badge label={meta.label} tone={meta.tone} />
                    </View>
                    <View style={styles.paymentItemMetaRow}>
                      <Text style={styles.paymentMetaText}>
                        {labelMetodePembayaran(payment.paymentType)} ·{' '}
                        {formatWaktuLengkap(payment.settledAt ?? payment.createdAt)}
                      </Text>
                      <MoneyText value={payment.nominal} />
                    </View>
                  </View>
                );
              })}
            </View>
          </>
        ) : null}
      </ErrorBoundary>
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.78 },
  buttonDisabled: { opacity: 0.5 },
  loadingCard: {
    alignItems: 'center',
    gap: 12,
    paddingVertical: 32,
  },
  loadingText: {
    color: Palette.textSecondary,
    fontSize: 13,
  },
  heroCard: {
    backgroundColor: '#F7F6FB',
    borderColor: Palette.border,
    gap: 10,
  },
  heroTopRow: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'space-between',
  },
  heroEyebrow: {
    color: Palette.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  heroAmountRow: {
    marginTop: 2,
  },
  heroMoneyWrapper: {
    alignSelf: 'flex-start',
  },
  heroPraktikum: {
    color: Palette.text,
    fontSize: 16,
    fontWeight: '700',
  },
  heroDescription: {
    color: Palette.textSecondary,
    fontSize: 13,
    lineHeight: 19,
  },
  actionsBox: {
    gap: Spacing.two,
  },
  payButton: {
    alignItems: 'center',
    backgroundColor: Palette.primary,
    borderRadius: 999,
    boxShadow: '0 12px 24px rgba(226, 27, 208, 0.28)',
    flexDirection: 'row',
    gap: 8,
    height: 54,
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  payButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
  refreshButton: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    height: 48,
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  refreshButtonText: {
    color: Palette.text,
    fontSize: 14,
    fontWeight: '600',
  },
  staffNote: {
    alignItems: 'flex-start',
    backgroundColor: '#F7F6FB',
    borderColor: Palette.border,
    borderRadius: 18,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    padding: 14,
  },
  staffNoteText: {
    color: Palette.textSecondary,
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
  },
  detailCard: {
    backgroundColor: '#F7F6FB',
    borderColor: Palette.border,
    borderRadius: 24,
    borderWidth: 1,
    paddingHorizontal: 18,
    paddingVertical: 6,
  },
  detailRow: {
    gap: 4,
    paddingVertical: 12,
  },
  detailRowBorder: {
    borderTopColor: Palette.border,
    borderTopWidth: 1,
  },
  detailLabel: {
    color: Palette.textMuted,
    fontSize: 12,
    fontWeight: '500',
  },
  detailValue: {
    color: Palette.text,
    fontSize: 14,
    fontWeight: '600',
  },
  paymentList: {
    gap: Spacing.two,
  },
  paymentItem: {
    backgroundColor: '#F7F6FB',
    borderColor: Palette.border,
    borderRadius: 20,
    borderWidth: 1,
    gap: 8,
    padding: 14,
  },
  paymentItemHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'space-between',
  },
  paymentOrderId: {
    color: Palette.text,
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
  },
  paymentItemMetaRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'space-between',
  },
  paymentMetaText: {
    color: Palette.textSecondary,
    flex: 1,
    fontSize: 12,
  },
});
