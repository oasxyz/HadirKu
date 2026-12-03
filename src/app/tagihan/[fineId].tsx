// SRS4-08 (PIC C — Yustinus): halaman detail tagihan denda keterlambatan + pembayaran Midtrans Snap.
// Routing dinamis: /tagihan/[fineId]. Dibuka dari notifikasi tagihan_baru, presensi terlambat, atau /pembayaran.
// Tampilan (PIC B — Annis, disetujui tim): bergaya Dashboard Aslab; status sebagai teks, tombol tebal,
// kabar gagal/kedaluwarsa muncul sebagai notifikasi dari atas.
import { router, useLocalSearchParams, type Href } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Platform, StyleSheet, Text, View } from 'react-native';

import { IlustrasiTagihan } from '@/components/dashboard/ilustrasi-dashboard';
import { ErrorBoundary } from '@/components/error-boundary';
import { TombolTebal } from '@/components/matkul/popup-konfirmasi';
import { LembarBatalDenda } from '@/components/denda/lembar-batal-denda';
import { IlustrasiStrukBeres } from '@/components/tagihan/ilustrasi-tagihan-kosong';
import { useToast } from '@/components/toast';
import {
  type BadgeTone,
  DeviceStatusCard,
  EmptyNote,
  formatRupiah,
  FormScreen,
  GlassCard,
  SectionTitle,
  shadow,
  TopBar,
} from '@/components/ui';
import { Palette } from '@/constants/theme';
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
import { dendaBisaDibatalkan, isDendaAlpha } from '@/utils/denda-alpha';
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
  // Pesan galat aksi kini tampil sebagai toast dari atas; nilainya tidak lagi dirender di halaman.
  const [, setActionError] = useState<string | null>(null);
  const [bukaBatal, setBukaBatal] = useState(false);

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
        Logger.error('PAY', 'DETAIL_TAGIHAN_REFRESH', err, { fineId: fine.id });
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
      // iOS: janji di atas baru selesai saat Midtrans Snap ditutup, jadi status bisa langsung disinkronkan.
      // Android: janji selesai begitu browser terbuka (sebelum membayar); sinkronisasinya lewat efek
      // AppState di bawah, saat pengguna kembali ke aplikasi.
      if (Platform.OS === 'ios') void handleRefreshStatus(true);
    } catch (err: unknown) {
      const message = getPaymentErrorMessage(err);
      Logger.error('PAY', 'DETAIL_TAGIHAN_BAYAR', err, { fineId: fine.id });
      setActionError(message);
      tampilkanToast(message, 'error', 'Pembayaran gagal');
    } finally {
      isSubmittingRef.current = false;
      setPaying(false);
    }
  }, [fine, handleRefreshStatus, tampilkanToast]);

  // Kembali ke aplikasi (dari Midtrans Snap, aplikasi e-wallet, atau mobile banking) selagi tagihan
  // masih diproses: periksa status ke server diam-diam supaya lunas langsung terlihat tanpa
  // menekan "Perbarui Status".
  const refreshRef = useRef(handleRefreshStatus);
  const statusRef = useRef<FineStatus | null>(null);
  useEffect(() => {
    refreshRef.current = handleRefreshStatus;
    statusRef.current = fine && currentUser && fine.userId === currentUser.id ? fine.status : null;
  });
  useEffect(() => {
    const langganan = AppState.addEventListener('change', (keadaan) => {
      if (keadaan === 'active' && statusRef.current === 'processing') void refreshRef.current(true);
    });
    return () => langganan.remove();
  }, []);

  // Buka tagihan yang gagal/kedaluwarsa: kabari pemilik lewat notifikasi dari atas (sekali per tagihan).
  const sudahDikabari = useRef<string | null>(null);
  useEffect(() => {
    if (!fine || !currentUser || fine.userId !== currentUser.id) return;
    if ((fine.status === 'failed' || fine.status === 'expired') && sudahDikabari.current !== fine.id) {
      sudahDikabari.current = fine.id;
      const meta = FINE_STATUS_META[fine.status];
      tampilkanToast(meta.description, 'error', meta.label);
    }
  }, [fine, currentUser, tampilkanToast]);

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
    isDendaAlpha(fine)
      ? { label: 'Penyebab', value: 'Tidak hadir tanpa izin' }
      : { label: 'Keterlambatan', value: `${fine.jumlahMenitTerlambat} menit` },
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
        {/* Kartu atas bergaya Dashboard: status teks kecil, nominal besar, ilustrasi tagihan */}
        <View style={[styles.hero, styles.heroGradien]}>
          <View style={styles.heroTeks}>
            <Text style={styles.heroStatus}>{statusMeta.label}</Text>
            <Text style={[styles.heroNominal, fine.status === 'cancelled' && styles.coret]}>{formatRupiah(fine.nominal)}</Text>
            <Text style={styles.heroPraktikum}>
              {sessionSnapshot.praktikum}
              {sessionSnapshot.kelasLab && sessionSnapshot.kelasLab !== '-' ? ` · Kelas ${sessionSnapshot.kelasLab}` : ''}
            </Text>
            <Text style={styles.heroDescription}>
              {fine.status === 'cancelled' && fine.cancelledReason
                ? `Dibatalkan: ${fine.cancelledReason}`
                : isDendaAlpha(fine) && fine.status === 'pending'
                  ? 'Kamu tidak hadir sampai sesi ditutup dan tidak punya izin yang diterima.'
                  : statusMeta.description}
            </Text>
          </View>
          <View style={{ marginRight: -6 }}>
            {fine.status === 'paid' ? <IlustrasiStrukBeres lebar={96} /> : <IlustrasiTagihan lebar={92} />}
          </View>
        </View>

        {/* Keterangan untuk praktikan: denda bisa dibatalkan asprak bila ada alasan (keputusan PM). */}
        {isOwner && dendaBisaDibatalkan(fine.status) ? (
          <View style={styles.infoBatal}>
            <Text style={styles.infoBatalJudul}>Ada alasan mendesak?</Text>
            <Text style={styles.infoBatalTeks}>
              {isDendaAlpha(fine)
                ? 'Kalau kamu tidak bisa hadir karena hal mendesak, sampaikan ke asprak'
                : 'Kalau kamu telat karena hal mendesak, sampaikan izin telat ke asprak'}
              {matchedSession?.asistenNama ? ` (${matchedSession.asistenNama})` : ''} sebelum membayar. Asprak bisa
              membatalkan denda ini, dan alasannya akan muncul di halaman ini.
            </Text>
          </View>
        ) : null}

        {/* Aksi pembayaran (khusus pemilik tagihan). Kabar gagal muncul sebagai notifikasi dari atas. */}
        {canPay || canRefresh ? (
          <View style={styles.actionsBox}>
            {canPay ? (
              <TombolTebal
                label={paying ? 'Menyiapkan Pembayaran...' : payButtonLabel}
                onPress={handlePayNow}
                disabled={refreshing}
                sibuk={paying}
              />
            ) : null}
            {canRefresh ? (
              <TombolTebal
                label={refreshing ? 'Memeriksa Status...' : 'Perbarui Status'}
                varian="teks"
                disabled={refreshing || paying}
                onPress={() => void handleRefreshStatus(false)}
              />
            ) : null}
          </View>
        ) : !isOwner && isStaff ? (
          <View style={{ gap: 8 }}>
            {fine.status === 'processing' ? (
              // Keputusan PM 30 Nov 2026: denda yang sedang dibayar tidak bisa dibatalkan.
              <View style={styles.infoBatal}>
                <Text style={styles.infoBatalJudul}>Praktikan sedang membayar</Text>
                <Text style={styles.infoBatalTeks}>
                  Halaman pembayaran Midtrans sedang terbuka untuk denda ini, jadi denda belum bisa dibatalkan.
                  Kalau pembayarannya gagal atau kedaluwarsa, tombol batalkan muncul lagi di sini.
                </Text>
              </View>
            ) : (
              <View style={styles.staffNote}>
                <Text style={styles.staffNoteText}>
                  Mode pemantauan staf laboratorium. Pembayaran hanya dapat dilakukan oleh praktikan pemilik tagihan.
                </Text>
              </View>
            )}
            {dendaBisaDibatalkan(fine.status) ? (
              <TombolTebal label="Batalkan denda" varian="teks" onPress={() => setBukaBatal(true)} />
            ) : null}
          </View>
        ) : null}
        <LembarBatalDenda fine={bukaBatal ? fine : null} onTutup={() => setBukaBatal(false)} />

        {/* Rincian informasi sesi & tagihan, satu kartu kaca dengan garis pemisah */}
        <SectionTitle title="Rincian Tagihan" />
        <View style={styles.kartuKaca}>
          {infoRows.map((row, index) => (
            <View key={row.label} style={[styles.detailRow, index > 0 && styles.garisAtas]}>
              <Text style={styles.detailLabel}>{row.label}</Text>
              <Text style={styles.detailValue}>{row.value}</Text>
            </View>
          ))}
        </View>

        {/* Riwayat percobaan pembayaran untuk tagihan ini */}
        {payments.length > 0 ? (
          <>
            <SectionTitle title="Riwayat Percobaan Pembayaran" />
            <View style={styles.kartuKaca}>
              {payments.map((payment, index) => {
                const meta = PAYMENT_STATUS_META[payment.status];
                const warna = warnaStatus(meta.tone);
                return (
                  <View key={payment.id} style={[styles.paymentItem, index > 0 && styles.garisAtas]}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={styles.paymentJudul} numberOfLines={1}>
                        {labelMetodePembayaran(payment.paymentType)}
                      </Text>
                      <Text style={styles.paymentMetaText} numberOfLines={1}>
                        {payment.midtransOrderId} · {formatWaktuLengkap(payment.settledAt ?? payment.createdAt)}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end', gap: 2 }}>
                      <Text style={[styles.paymentNominal, { color: warna }]}>{formatRupiah(payment.nominal)}</Text>
                      <Text style={[styles.paymentStatus, { color: warna }]}>{meta.label}</Text>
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

/** Warna teks status (tanpa badge): magenta lunas/berhasil, merah gagal/kedaluwarsa, abu batal. */
function warnaStatus(tone: BadgeTone): string {
  if (tone === 'primary') return Palette.primary;
  if (tone === 'danger' || tone === 'dark') return Palette.danger;
  if (tone === 'muted') return Palette.textMuted;
  return Palette.text;
}

const styles = StyleSheet.create({
  loadingCard: { alignItems: 'center', gap: 12, paddingVertical: 32 },
  loadingText: { color: Palette.textSecondary, fontSize: 13 },
  hero: {
    alignItems: 'flex-end',
    borderColor: 'rgba(255, 255, 255, 0.95)',
    borderRadius: 28,
    borderWidth: 1,
    boxShadow: shadow,
    flexDirection: 'row',
    gap: 4,
    paddingBottom: 16,
    paddingLeft: 18,
    paddingRight: 8,
    paddingTop: 16,
  },
  heroGradien: {
    experimental_backgroundImage:
      'linear-gradient(135deg, rgba(255, 255, 255, 0.88) 0%, rgba(244, 207, 239, 0.8) 100%)',
  } as object,
  heroTeks: { alignItems: 'flex-start', flex: 1, gap: 6 },
  heroStatus: { color: Palette.textSecondary, fontSize: 12, fontWeight: '600' },
  heroNominal: { color: Palette.text, fontSize: 30, fontWeight: '800', letterSpacing: -0.5 },
  coret: { color: Palette.textMuted, textDecorationLine: 'line-through' },
  heroPraktikum: { color: Palette.text, fontSize: 14, fontWeight: '700' },
  heroDescription: { color: Palette.textSecondary, fontSize: 12, lineHeight: 17 },
  actionsBox: { gap: 4 },
  infoBatal: { backgroundColor: Palette.lavender, borderRadius: 18, gap: 4, paddingHorizontal: 14, paddingVertical: 12 },
  infoBatalJudul: { color: Palette.text, fontSize: 13.5, fontWeight: '700' },
  infoBatalTeks: { color: Palette.text, fontSize: 12.5, lineHeight: 18 },
  staffNote: { backgroundColor: Palette.lavender, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 11 },
  staffNoteText: { color: Palette.text, fontSize: 12.5, lineHeight: 18 },
  kartuKaca: {
    backgroundColor: 'rgba(255, 255, 255, 0.75)',
    borderColor: 'rgba(255, 255, 255, 0.95)',
    borderRadius: 24,
    borderWidth: 1,
    boxShadow: shadow,
    paddingHorizontal: 16,
    paddingVertical: 4,
  },
  garisAtas: { borderTopColor: Palette.border, borderTopWidth: 1 },
  detailRow: { flexDirection: 'row', gap: 12, justifyContent: 'space-between', paddingVertical: 11 },
  detailLabel: { color: Palette.textSecondary, fontSize: 12.5 },
  detailValue: { color: Palette.text, flexShrink: 1, fontSize: 12.5, fontWeight: '700', textAlign: 'right' },
  paymentItem: { alignItems: 'center', flexDirection: 'row', gap: 10, paddingVertical: 12 },
  paymentJudul: { color: Palette.text, fontSize: 13.5, fontWeight: '700' },
  paymentMetaText: { color: Palette.textMuted, fontSize: 11 },
  paymentNominal: { fontSize: 13.5, fontWeight: '700' },
  paymentStatus: { fontSize: 11, fontWeight: '600' },
});
