// SRS4-08 (PIC C — Yustinus): halaman riwayat pembayaran dan daftar tagihan denda praktikan.
// Dibuka dari tab Profil praktikan atau deep link notifikasi pembayaran.
// Tampilan (PIC B — Annis, disetujui tim): bergaya Dashboard Aslab — kartu denda lilac, kotak filter
// seperti Rekap, baris tagihan seperti Matkul & Kelas, keadaan kosong berilustrasi bergerak.
import { router, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { IlustrasiTagihan } from '@/components/dashboard/ilustrasi-dashboard';
import { BarProgres } from '@/components/dashboard/kartu-dashboard';
import { ErrorBoundary } from '@/components/error-boundary';
import { Pil } from '@/components/kelola/bagian-kelola';
import { IlustrasiKartuBayar, IlustrasiStrukBeres } from '@/components/tagihan/ilustrasi-tagihan-kosong';
import {
  DeviceStatusCard,
  formatRupiah,
  GlassCard,
  Screen,
  SectionTitle,
  shadow,
  TopBar,
} from '@/components/ui';
import { Palette, Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth-context';
import { useFines } from '@/hooks/use-fines';
import { usePayments } from '@/hooks/use-payments';
import { isStafLab, type Fine, type FineStatus, type PaymentStatus } from '@/types';
import { keteranganDenda } from '@/utils/denda-alpha';

type FilterStatus = 'semua' | 'menunggu' | 'berhasil' | 'gagal' | 'dibatalkan';

// Kotak filter (ketuk lagi = semua). Warna angka: hitam menunggu, magenta berhasil, merah gagal, abu batal.
const KOTAK_FILTER: { key: Exclude<FilterStatus, 'semua'>; label: string; warna: string }[] = [
  { key: 'menunggu', label: 'Menunggu', warna: Palette.text },
  { key: 'berhasil', label: 'Berhasil', warna: Palette.primary },
  { key: 'gagal', label: 'Gagal', warna: Palette.danger },
  { key: 'dibatalkan', label: 'Batal', warna: Palette.textMuted },
];

// Status ditampilkan sebagai teks berwarna (tanpa badge). Merah hanya untuk gagal/ditolak.
const FINE_STATUS_META: Record<FineStatus, { label: string; warna: string }> = {
  pending: { label: 'Menunggu', warna: Palette.text },
  processing: { label: 'Diproses', warna: Palette.text },
  paid: { label: 'Lunas', warna: Palette.primary },
  cancelled: { label: 'Dibatalkan', warna: Palette.textMuted },
  failed: { label: 'Gagal', warna: Palette.danger },
  expired: { label: 'Kedaluwarsa', warna: Palette.danger },
};

const PAYMENT_STATUS_META: Record<PaymentStatus, { label: string; warna: string }> = {
  pending: { label: 'Menunggu', warna: Palette.text },
  settlement: { label: 'Berhasil', warna: Palette.primary },
  expire: { label: 'Kedaluwarsa', warna: Palette.danger },
  cancel: { label: 'Dibatalkan', warna: Palette.textMuted },
  deny: { label: 'Ditolak', warna: Palette.danger },
  failure: { label: 'Gagal', warna: Palette.danger },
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
  const perluDibayar = summary.jumlahBelumDibayar + summary.jumlahGagal;
  const terselesaikan = perluDibayar + summary.jumlahLunas;
  const persenLunas = terselesaikan ? Math.round((summary.jumlahLunas / terselesaikan) * 100) : 0;

  return (
    <Screen withTabBar={false} header={<TopBar title="Pembayaran" back fallback="/profil" />}>
      <ErrorBoundary fallbackTitle="Halaman Pembayaran Bermasalah">
        {/* Ringkasan: kartu lilac seperti kartu "Denda belum dibayar" di Dashboard Aslab */}
        <View style={styles.denda}>
          <View style={styles.dendaTeks}>
            <Text style={styles.dendaLabel}>Denda belum dibayar</Text>
            <Text style={styles.dendaAngka}>{formatRupiah(summary.totalBelumDibayar)}</Text>
            <View style={styles.pilBaris}>
              {perluDibayar > 0 ? (
                <>
                  <Pil tebal>{perluDibayar} perlu dibayar</Pil>
                  <Pil>{summary.jumlahLunas} lunas</Pil>
                </>
              ) : (
                <Pil tebal>{summary.totalTagihan > 0 ? 'Semua sudah lunas' : 'Tidak ada tagihan'}</Pil>
              )}
            </View>
            {terselesaikan > 0 ? (
              <>
                <BarProgres persen={persenLunas} />
                <Text style={styles.dendaKet}>{persenLunas}% denda sudah lunas</Text>
              </>
            ) : (
              <Text style={styles.dendaKet}>Datang tepat waktu terus, ya.</Text>
            )}
          </View>
          <View style={styles.dendaArt}>
            {perluDibayar > 0 ? <IlustrasiTagihan lebar={92} /> : <IlustrasiStrukBeres lebar={96} />}
          </View>
        </View>

        {/* Filter status: kotak seperti Hadir/Sakit/Izin/Belum Hadir di Rekap; ketuk lagi untuk semua */}
        <View style={styles.kotakBaris}>
          {KOTAK_FILTER.map((k) => {
            const terpilih = filter === k.key;
            const jumlah = fines.filter((f) => matchesFilter(f.status, k.key)).length;
            return (
              <Pressable
                key={k.key}
                onPress={() => setFilter(terpilih ? 'semua' : k.key)}
                accessibilityRole="button"
                accessibilityState={{ selected: terpilih }}
                accessibilityLabel={`${k.label} ${jumlah} tagihan, ketuk untuk menyaring daftar`}
                style={({ pressed }) => [styles.kotak, terpilih && styles.kotakTerpilih, pressed && styles.pressed]}>
                <Text style={[styles.kotakAngka, { color: terpilih ? '#FFFFFF' : k.warna }]}>{jumlah}</Text>
                <Text style={[styles.kotakLabel, terpilih && { color: '#FFFFFF' }]} numberOfLines={1}>
                  {k.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Daftar Tagihan Denda */}
        <SectionTitle
          title="Daftar Tagihan"
          right={<Text style={styles.countLabel}>{filteredFines.length} tagihan</Text>}
        />

        {finesError ? (
          <DeviceStatusCard title="Gagal Memuat Tagihan" message={finesError} />
        ) : loading ? (
          <GlassCard style={styles.loadingCard}>
            <ActivityIndicator size="small" color={Palette.primary} />
            <Text style={styles.loadingText}>Memuat data tagihan dan pembayaran...</Text>
          </GlassCard>
        ) : filteredFines.length === 0 ? (
          <DeviceStatusCard
            title={filter === 'semua' ? 'Belum Ada Tagihan' : 'Tidak Ada Tagihan'}
            message={
              filter === 'semua'
                ? 'Tagihan muncul di sini kalau kamu presensi lewat batas toleransi telat.'
                : 'Belum ada tagihan dengan status ini. Ketuk kotaknya lagi untuk melihat semua.'
            }
            ilustrasi={filter === 'semua' ? <IlustrasiStrukBeres lebar={116} /> : <IlustrasiKartuBayar lebar={104} />}
          />
        ) : (
          <View style={styles.cardList}>
            {filteredFines.map((fine) => (
              <FineCard key={fine.id} fine={fine} onPress={() => openFineDetail(fine.id)} />
            ))}
          </View>
        )}

        {/* Riwayat Transaksi Pembayaran Midtrans, satu kartu dengan garis pemisah */}
        <SectionTitle
          title="Riwayat Transaksi"
          right={<Text style={styles.countLabel}>{payments.length} transaksi</Text>}
        />

        {paymentsError ? (
          <DeviceStatusCard title="Gagal Memuat Transaksi" message={paymentsError} />
        ) : payments.length === 0 ? (
          <DeviceStatusCard
            title="Belum Ada Transaksi"
            message="Pembayaran lewat Midtrans tercatat otomatis di sini."
            ilustrasi={<IlustrasiKartuBayar lebar={108} />}
          />
        ) : (
          <View style={styles.trx}>
            {payments.map((payment, i) => {
              const meta = PAYMENT_STATUS_META[payment.status];
              return (
                <Pressable
                  key={payment.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${labelMetode(payment.paymentType)}, ${meta.label}, ${formatRupiah(payment.nominal)}`}
                  onPress={() => openFineDetail(payment.fineId)}
                  style={({ pressed }) => [styles.trxBaris, i > 0 && styles.trxGaris, pressed && styles.pressed]}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.trxJudul} numberOfLines={1}>
                      {labelMetode(payment.paymentType)}
                    </Text>
                    <Text style={styles.trxSub} numberOfLines={1}>
                      {payment.midtransOrderId} · {formatWaktuSingkat(payment.settledAt ?? payment.createdAt)}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 2 }}>
                    <Text style={[styles.trxNominal, { color: meta.warna }]}>{formatRupiah(payment.nominal)}</Text>
                    <Text style={[styles.trxStatus, { color: meta.warna }]}>{meta.label}</Text>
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

/** Satu tagihan: gaya baris seperti daftar kelas di Matkul & Kelas (kode kelas di kiri). */
function FineCard({ fine, onPress }: { fine: Fine; onPress: () => void }) {
  const meta = FINE_STATUS_META[fine.status];
  const perlu = ['pending', 'processing', 'failed', 'expired'].includes(fine.status);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${fine.praktikum}, ${formatRupiah(fine.nominal)}, ${meta.label}`}
      onPress={onPress}
      style={({ pressed }) => [styles.fineCard, perlu && styles.fineCardPerlu, pressed && styles.ditekan]}>
      <Text style={styles.fineKode}>{fine.kelasLab || '–'}</Text>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.fineJudul} numberOfLines={1}>
          {fine.praktikum || 'Praktikum'}
        </Text>
        <Text style={styles.fineSub} numberOfLines={1}>
          {formatWaktuSingkat(fine.createdAt)} · {keteranganDenda(fine).toLowerCase()}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 2 }}>
        <Text style={[styles.fineNominal, fine.status === 'cancelled' && styles.coret]}>{formatRupiah(fine.nominal)}</Text>
        <Text style={[styles.fineStatus, { color: meta.warna }]}>{meta.label}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.76 },
  ditekan: { transform: [{ scale: 0.98 }] },
  loadingCard: { alignItems: 'center', gap: 10, paddingVertical: 28 },
  loadingText: { color: Palette.textSecondary, fontSize: 13 },
  denda: {
    alignItems: 'flex-end',
    backgroundColor: Palette.lilac,
    borderColor: 'rgba(255, 255, 255, 0.95)',
    borderRadius: 28,
    borderWidth: 1,
    boxShadow: shadow,
    flexDirection: 'row',
    gap: 2,
    paddingBottom: 16,
    paddingLeft: 18,
    paddingRight: 8,
    paddingTop: 16,
  },
  dendaTeks: { alignItems: 'flex-start', flex: 1, gap: 7 },
  dendaLabel: { color: Palette.textSecondary, fontSize: 12, fontWeight: '600' },
  dendaAngka: { color: Palette.text, fontSize: 28, fontWeight: '800', letterSpacing: -0.5 },
  dendaKet: { color: Palette.textSecondary, fontSize: 11 },
  dendaArt: { marginRight: -4 },
  pilBaris: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  kotakBaris: { flexDirection: 'row', gap: 8 },
  kotak: {
    alignItems: 'center',
    backgroundColor: '#F7F6FB',
    borderColor: Palette.border,
    borderRadius: 18,
    borderWidth: 1,
    flex: 1,
    gap: 2,
    paddingHorizontal: 4,
    paddingVertical: 14,
  },
  kotakTerpilih: { backgroundColor: Palette.ink, borderColor: Palette.ink },
  kotakAngka: { fontSize: 24, fontWeight: '700' },
  kotakLabel: { color: Palette.textSecondary, fontSize: 11, fontWeight: '600' },
  countLabel: { color: Palette.textMuted, fontSize: 12 },
  cardList: { gap: Spacing.two },
  fineCard: {
    alignItems: 'center',
    backgroundColor: '#F7F6FB',
    borderColor: Palette.border,
    borderRadius: 18,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  fineCardPerlu: { backgroundColor: '#FFFFFF', borderColor: Palette.ink, borderWidth: 1.5 },
  fineKode: { color: Palette.text, fontSize: 14, fontWeight: '800', textAlign: 'center', width: 30 },
  fineJudul: { color: Palette.text, fontSize: 14, fontWeight: '700' },
  fineSub: { color: Palette.textSecondary, fontSize: 11.5 },
  fineNominal: { color: Palette.text, fontSize: 14, fontWeight: '700' },
  coret: { color: Palette.textMuted, textDecorationLine: 'line-through' },
  fineStatus: { fontSize: 11.5, fontWeight: '700' },
  trx: {
    backgroundColor: 'rgba(255, 255, 255, 0.75)',
    borderColor: 'rgba(255, 255, 255, 0.95)',
    borderRadius: 24,
    borderWidth: 1,
    boxShadow: shadow,
    paddingHorizontal: 16,
    paddingVertical: 4,
  },
  trxBaris: { alignItems: 'center', flexDirection: 'row', gap: 10, paddingVertical: 12 },
  trxGaris: { borderTopColor: Palette.border, borderTopWidth: 1 },
  trxJudul: { color: Palette.text, fontSize: 14, fontWeight: '700' },
  trxSub: { color: Palette.textMuted, fontSize: 11 },
  trxNominal: { fontSize: 13.5, fontWeight: '700' },
  trxStatus: { fontSize: 11, fontWeight: '600' },
});
