// SRS4-08 (PIC C — Yustinus): halaman riwayat pembayaran dan daftar tagihan denda praktikan.
// Dibuka dari tab Profil praktikan atau deep link notifikasi pembayaran.
import { Ionicons } from '@expo/vector-icons';
import { router, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { ErrorBoundary } from '@/components/error-boundary';
import {
  Badge,
  type BadgeTone,
  Chip,
  DeviceStatusCard,
  EmptyNote,
  GlassCard,
  MoneyText,
  Screen,
  SectionTitle,
  TopBar,
} from '@/components/ui';
import { Palette, Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth-context';
import { useFines } from '@/hooks/use-fines';
import { usePayments } from '@/hooks/use-payments';
import { isStafLab, type Fine, type FineStatus, type Payment, type PaymentStatus } from '@/types';

type FilterStatus = 'semua' | 'menunggu' | 'berhasil' | 'gagal' | 'dibatalkan';

const FILTER_OPTIONS: { key: FilterStatus; label: string }[] = [
  { key: 'semua', label: 'Semua' },
  { key: 'menunggu', label: 'Menunggu' },
  { key: 'berhasil', label: 'Berhasil' },
  { key: 'gagal', label: 'Gagal / Kedaluwarsa' },
  { key: 'dibatalkan', label: 'Dibatalkan' },
];

const FINE_STATUS_META: Record<FineStatus, { label: string; tone: BadgeTone }> = {
  pending: { label: 'Menunggu', tone: 'warning' },
  processing: { label: 'Diproses', tone: 'info' },
  paid: { label: 'Lunas', tone: 'primary' },
  cancelled: { label: 'Dibatalkan', tone: 'muted' },
  failed: { label: 'Gagal', tone: 'danger' },
  expired: { label: 'Kedaluwarsa', tone: 'dark' },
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

function matchesFilter(status: FineStatus, filter: FilterStatus): boolean {
  switch (filter) {
    case 'semua':
      return true;
    case 'menunggu':
      return status === 'pending' || status === 'processing';
    case 'berhasil':
      return status === 'paid';
    case 'gagal':
      return status === 'failed' || status === 'expired';
    case 'dibatalkan':
      return status === 'cancelled';
  }
}

function formatWaktuSingkat(iso: string | null | undefined): string {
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

function labelMetode(paymentType: string | undefined): string {
  if (!paymentType) return 'Midtrans';
  return LABEL_METODE[paymentType] ?? paymentType;
}

export default function PembayaranScreen() {
  const { currentUser, loading: authLoading } = useAuth();
  const [filter, setFilter] = useState<FilterStatus>('semua');

  const isPraktikan = currentUser !== null && !isStafLab(currentUser.role);
  const currentUserId = currentUser?.id ?? null;

  const {
    fines,
    loading: finesLoading,
    error: finesError,
  } = useFines({
    userId: currentUserId,
    enabled: isPraktikan,
  });

  const {
    payments,
    loading: paymentsLoading,
    error: paymentsError,
  } = usePayments({
    userId: currentUserId,
    enabled: isPraktikan,
  });

  const latestPaymentByFineId = useMemo(() => {
    const map = new Map<string, Payment>();
    payments.forEach((payment) => {
      if (!map.has(payment.fineId)) {
        map.set(payment.fineId, payment);
      }
    });
    return map;
  }, [payments]);

  const summary = useMemo(() => {
    let totalBelumDibayar = 0;
    let jumlahBelumDibayar = 0;
    let jumlahLunas = 0;
    let jumlahGagal = 0;

    fines.forEach((fine) => {
      if (fine.status === 'pending' || fine.status === 'processing') {
        totalBelumDibayar += fine.nominal;
        jumlahBelumDibayar += 1;
      } else if (fine.status === 'paid') {
        jumlahLunas += 1;
      } else if (fine.status === 'failed' || fine.status === 'expired') {
        totalBelumDibayar += fine.nominal;
        jumlahGagal += 1;
      }
    });

    return {
      totalBelumDibayar,
      jumlahBelumDibayar,
      jumlahLunas,
      jumlahGagal,
      totalTagihan: fines.length,
    };
  }, [fines]);

  const filteredFines = useMemo(
    () => fines.filter((fine) => matchesFilter(fine.status, filter)),
    [fines, filter],
  );

  const openFineDetail = (targetFineId: string) => {
    router.push({
      pathname: '/tagihan/[fineId]',
      params: { fineId: targetFineId },
    });
  };

  if (authLoading) {
    return (
      <Screen withTabBar={false} header={<TopBar title="Pembayaran" back fallback="/profil" />}>
        <GlassCard style={styles.loadingCard}>
          <ActivityIndicator size="large" color={Palette.primary} />
          <Text style={styles.loadingText}>Memuat akun...</Text>
        </GlassCard>
      </Screen>
    );
  }

  if (!currentUser) {
    return (
      <Screen withTabBar={false} header={<TopBar title="Pembayaran" back fallback="/login" />}>
        <DeviceStatusCard
          title="Akses Ditolak"
          message="Anda harus masuk terlebih dahulu untuk melihat riwayat pembayaran dan tagihan denda."
          actionLabel="Masuk Sekarang"
          onAction={() => router.replace('/login' as Href)}
        />
      </Screen>
    );
  }

  if (!isPraktikan) {
    return (
      <Screen withTabBar={false} header={<TopBar title="Pembayaran" back fallback="/profil" />}>
        <DeviceStatusCard
          title="Khusus Praktikan"
          message="Halaman riwayat pembayaran denda pribadi hanya tersedia untuk akun praktikan. Staf laboratorium dapat memantau denda melalui Dashboard atau Detail Sesi."
          actionLabel="Kembali"
          onAction={() => {
            if (router.canGoBack()) router.back();
            else router.replace('/profil' as Href);
          }}
        />
      </Screen>
    );
  }

  const loading = finesLoading || paymentsLoading;

  return (
    <Screen withTabBar={false} header={<TopBar title="Pembayaran" back fallback="/profil" />}>
      <ErrorBoundary fallbackTitle="Halaman Pembayaran Bermasalah">
        {/* Ringkasan total tagihan belum dibayar */}
        <GlassCard style={styles.summaryCard}>
          <Text style={styles.summaryEyebrow}>Ringkasan Tagihan</Text>
          <Text style={styles.summaryLabel}>Total Belum Dibayar</Text>
          <MoneyText value={summary.totalBelumDibayar} />
          <View style={styles.summaryStatsRow}>
            <View style={styles.summaryStatBox}>
              <Text style={styles.summaryStatValue}>
                {summary.jumlahBelumDibayar + summary.jumlahGagal}
              </Text>
              <Text style={styles.summaryStatLabel}>Perlu Dibayar</Text>
            </View>
            <View style={styles.summaryDivider} />
            <View style={styles.summaryStatBox}>
              <Text style={styles.summaryStatValue}>{summary.jumlahLunas}</Text>
              <Text style={styles.summaryStatLabel}>Lunas</Text>
            </View>
            <View style={styles.summaryDivider} />
            <View style={styles.summaryStatBox}>
              <Text style={styles.summaryStatValue}>{summary.totalTagihan}</Text>
              <Text style={styles.summaryStatLabel}>Total Tagihan</Text>
            </View>
          </View>
        </GlassCard>

        {/* Filter status tagihan */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}>
          {FILTER_OPTIONS.map((option) => (
            <Chip
              key={option.key}
              label={option.label}
              selected={filter === option.key}
              onPress={() => setFilter(option.key)}
            />
          ))}
        </ScrollView>

        {/* Daftar Tagihan Denda */}
        <SectionTitle
          title="Daftar Tagihan"
          right={<Text style={styles.countLabel}>{filteredFines.length} item</Text>}
        />

        {finesError ? (
          <DeviceStatusCard
            title="Gagal Memuat Tagihan"
            message={finesError}
          />
        ) : loading ? (
          <GlassCard style={styles.loadingCard}>
            <ActivityIndicator size="small" color={Palette.primary} />
            <Text style={styles.loadingText}>Memuat data tagihan dan pembayaran...</Text>
          </GlassCard>
        ) : filteredFines.length === 0 ? (
          <EmptyNote
            icon="receipt-outline"
            message={
              filter === 'semua'
                ? 'Belum ada tagihan denda keterlambatan pada akun Anda.'
                : 'Tidak ada tagihan denda dengan status yang dipilih.'
            }
          />
        ) : (
          <View style={styles.cardList}>
            {filteredFines.map((fine) => (
              <FineCard
                key={fine.id}
                fine={fine}
                payment={latestPaymentByFineId.get(fine.id) ?? null}
                onPress={() => openFineDetail(fine.id)}
              />
            ))}
          </View>
        )}

        {/* Riwayat Transaksi Pembayaran Midtrans */}
        <SectionTitle
          title="Riwayat Transaksi"
          right={<Text style={styles.countLabel}>{payments.length} transaksi</Text>}
        />

        {paymentsError ? (
          <DeviceStatusCard
            title="Gagal Memuat Transaksi"
            message={paymentsError}
          />
        ) : payments.length === 0 ? (
          <EmptyNote
            icon="card-outline"
            message="Belum ada riwayat transaksi pembayaran Midtrans."
          />
        ) : (
          <View style={styles.cardList}>
            {payments.map((payment) => {
              const meta = PAYMENT_STATUS_META[payment.status];
              return (
                <Pressable
                  key={payment.id}
                  accessibilityRole="button"
                  onPress={() => openFineDetail(payment.fineId)}
                  style={({ pressed }) => [styles.paymentCard, pressed && styles.pressed]}>
                  <View style={styles.paymentHeader}>
                    <Text style={styles.paymentTitle} numberOfLines={1}>
                      {labelMetode(payment.paymentType)}
                    </Text>
                    <Badge label={meta.label} tone={meta.tone} />
                  </View>
                  <Text style={styles.paymentOrderId} numberOfLines={1}>
                    {payment.midtransOrderId}
                  </Text>
                  <View style={styles.paymentFooter}>
                    <Text style={styles.paymentTime}>
                      {formatWaktuSingkat(payment.settledAt ?? payment.createdAt)}
                    </Text>
                    <MoneyText value={payment.nominal} />
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}
      </ErrorBoundary>
    </Screen>
  );
}

function FineCard({
  fine,
  payment,
  onPress,
}: {
  fine: Fine;
  payment: Payment | null;
  onPress: () => void;
}) {
  const statusMeta = FINE_STATUS_META[fine.status];
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.fineCard, pressed && styles.pressed]}>
      <View style={styles.fineCardTop}>
        <View style={styles.fineCardTitleBox}>
          <Text style={styles.fineCardTitle} numberOfLines={1}>
            {fine.praktikum || 'Praktikum'}
          </Text>
          <Text style={styles.fineCardSubtitle} numberOfLines={1}>
            Kelas {fine.kelasLab || '-'} · Terlambat {fine.jumlahMenitTerlambat} menit
          </Text>
        </View>
        <Badge label={statusMeta.label} tone={statusMeta.tone} />
      </View>

      <View style={styles.fineCardMiddle}>
        <MoneyText
          value={fine.nominal}
          strikethrough={fine.status === 'cancelled'}
        />
        <View style={styles.fineCardActionHint}>
          <Text style={styles.fineCardActionText}>Detail</Text>
          <Ionicons name="chevron-forward" size={16} color={Palette.textSecondary} />
        </View>
      </View>

      <View style={styles.fineCardFooter}>
        <Text style={styles.fineCardMeta} numberOfLines={1}>
          Terbit: {formatWaktuSingkat(fine.createdAt)}
        </Text>
        {payment ? (
          <Text style={styles.fineCardMeta} numberOfLines={1}>
            {labelMetode(payment.paymentType)}
            {payment.settledAt ? ` · Lunas ${formatWaktuSingkat(payment.settledAt)}` : ''}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.76 },
  loadingCard: {
    alignItems: 'center',
    gap: 10,
    paddingVertical: 28,
  },
  loadingText: {
    color: Palette.textSecondary,
    fontSize: 13,
  },
  summaryCard: {
    backgroundColor: '#F7F6FB',
    borderColor: Palette.border,
    gap: 6,
  },
  summaryEyebrow: {
    color: Palette.textMuted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  summaryLabel: {
    color: Palette.textSecondary,
    fontSize: 13,
  },
  summaryStatsRow: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderRadius: 18,
    borderWidth: 1,
    flexDirection: 'row',
    marginTop: 10,
    paddingVertical: 12,
  },
  summaryStatBox: {
    alignItems: 'center',
    flex: 1,
    gap: 2,
  },
  summaryStatValue: {
    color: Palette.text,
    fontSize: 17,
    fontWeight: '700',
  },
  summaryStatLabel: {
    color: Palette.textMuted,
    fontSize: 11,
    fontWeight: '500',
  },
  summaryDivider: {
    backgroundColor: Palette.border,
    height: 26,
    width: 1,
  },
  filterRow: {
    gap: 8,
    paddingVertical: 2,
  },
  countLabel: {
    color: Palette.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  cardList: {
    gap: Spacing.two,
  },
  fineCard: {
    backgroundColor: '#F7F6FB',
    borderColor: Palette.border,
    borderRadius: 22,
    borderWidth: 1,
    gap: 10,
    padding: 16,
  },
  fineCardTop: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: 10,
    justifyContent: 'space-between',
  },
  fineCardTitleBox: {
    flex: 1,
    gap: 2,
  },
  fineCardTitle: {
    color: Palette.text,
    fontSize: 15,
    fontWeight: '700',
  },
  fineCardSubtitle: {
    color: Palette.textSecondary,
    fontSize: 12,
  },
  fineCardMiddle: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  fineCardActionHint: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 2,
  },
  fineCardActionText: {
    color: Palette.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  fineCardFooter: {
    borderTopColor: Palette.border,
    borderTopWidth: 1,
    gap: 2,
    paddingTop: 8,
  },
  fineCardMeta: {
    color: Palette.textMuted,
    fontSize: 11,
  },
  paymentCard: {
    backgroundColor: '#F7F6FB',
    borderColor: Palette.border,
    borderRadius: 20,
    borderWidth: 1,
    gap: 6,
    padding: 14,
  },
  paymentHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'space-between',
  },
  paymentTitle: {
    color: Palette.text,
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
  },
  paymentOrderId: {
    color: Palette.textMuted,
    fontSize: 11,
  },
  paymentFooter: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'space-between',
    marginTop: 2,
  },
  paymentTime: {
    color: Palette.textSecondary,
    flex: 1,
    fontSize: 12,
  },
});
