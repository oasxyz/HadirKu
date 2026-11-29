import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { AttendanceAction, type AttendanceSubmitResult } from '@/components/attendance-action';
import { ChipInfo } from '@/components/chip-info';
import { ErrorBoundary } from '@/components/error-boundary';
import {
  IlustrasiDitutup,
  IlustrasiHadir,
  IlustrasiIzinDiterima,
  IlustrasiKosong,
  IlustrasiLab,
  IlustrasiMenunggu,
} from '@/components/ilustrasi';
import { LocationCheckCard } from '@/components/location-check-card';
import { StatusBadge } from '@/components/status-badge';
import {
  Badge,
  type BadgeTone,
  DeviceStatusCard,
  EmptyNote,
  GlassCard,
  MoneyText,
  Screen,
  TopBar,
} from '@/components/ui';
import { Palette, Spacing } from '@/constants/theme';
import { useCurrentUser } from '@/context/auth-context';
import { useFines } from '@/hooks/use-fines';
import { useLeaveRequests } from '@/hooks/use-leave-requests';
import { useLocationValidation } from '@/hooks/useLocationValidation';
import { useSessions } from '@/hooks/use-sessions';
import type { FineStatus } from '@/types';
import { formatRentangJam, formatTanggalSingkat } from '@/utils/format';
import { sesiSudahBerakhir } from '@/utils/sesi';

const FINE_STATUS_META: Record<FineStatus, { label: string; tone: BadgeTone }> = {
  pending: { label: 'Menunggu Pembayaran', tone: 'warning' },
  processing: { label: 'Sedang Diproses', tone: 'info' },
  paid: { label: 'Lunas', tone: 'primary' },
  cancelled: { label: 'Dibatalkan', tone: 'muted' },
  failed: { label: 'Pembayaran Gagal', tone: 'danger' },
  expired: { label: 'Kedaluwarsa', tone: 'dark' },
};

export default function PresensiScreen() {
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  const currentUser = useCurrentUser();
  const { sessions, attendances } = useSessions();
  const { leaveRequests } = useLeaveRequests();

  const [showSuccess, setShowSuccess] = useState(false);
  const [lastResult, setLastResult] = useState<AttendanceSubmitResult | null>(null);

  const session = sessions.find((s) => s.id === sessionId);
  const currentUserId = currentUser?.id ?? '';

  // Hook lokasi & denda — selalu dipanggil sebelum early return (Rules of Hooks).
  const locationState = useLocationValidation(session?.labId);
  const { fine: sessionFine } = useFines({
    userId: currentUserId || null,
    sessionId: session?.id ?? null,
    enabled: Boolean(currentUserId && session),
  });

  // Guard: sesi tidak ditemukan
  if (!session) {
    return (
      <Screen
        withTabBar={false}
        header={<TopBar title="Presensi Praktikum" back fallback="/jadwal" />}>
        <EmptyNote
          icon="alert-circle-outline"
          message="Sesi praktikum tidak ditemukan atau Anda tidak terdaftar sebagai peserta."
        />
      </Screen>
    );
  }

  // Status sesi
  const sesiBerakhir = sesiSudahBerakhir(session);
  const isDibuka = session.status === 'dibuka' && !sesiBerakhir;
  const isTutup = session.status === 'ditutup' || sesiBerakhir;

  // Status kehadiran praktikan di sesi ini
  const existingAttendance = attendances.find(
    (a) => a.sessionId === session.id && a.userId === currentUserId,
  );
  const sudahHadir = existingAttendance !== undefined;

  // Izin aktif (menunggu atau diterima)
  const izinAktif = leaveRequests.find(
    (lr) =>
      lr.sessionId === session.id &&
      lr.userId === currentUserId &&
      (lr.status === 'menunggu' || lr.status === 'diterima'),
  );

  // Peserta?
  const isPeserta = session.pesertaIds.includes(currentUserId);

  // Status global: boleh presensi?
  const sessionBlocked = isTutup || sudahHadir || izinAktif !== undefined || !isPeserta;

  const locked = sessionBlocked || !locationState.canAttend;

  const asistenName = session.asistenNama || 'Asisten Lab';

  const menitTerlambatTercatat =
    sessionFine?.jumlahMenitTerlambat ??
    (existingAttendance?.menitTerlambat && existingAttendance.menitTerlambat > 0
      ? existingAttendance.menitTerlambat
      : lastResult?.terlambat
        ? lastResult.menitTerlambat
        : 0);

  const fineIdTercatat =
    sessionFine?.id ?? existingAttendance?.fineId ?? lastResult?.fineId ?? null;
  const nominalDendaTercatat = sessionFine?.nominal ?? lastResult?.nominalDenda ?? null;
  const statusDendaMeta = sessionFine
    ? FINE_STATUS_META[sessionFine.status]
    : FINE_STATUS_META.pending;
  const isTerlambatTercatat = menitTerlambatTercatat > 0 || sessionFine !== null;

  const openAppSettings = () => Linking.openSettings();

  const bukaDetailTagihan = (targetFineId: string) => {
    setShowSuccess(false);
    router.push({
      pathname: '/tagihan/[fineId]',
      params: { fineId: targetFineId },
    });
  };

  return (
    <Screen
      withTabBar={false}
      header={<TopBar title="Presensi Praktikum" back fallback="/jadwal" />}>
      <ErrorBoundary fallbackTitle="Halaman Presensi Bermasalah">
        {/* ========== 1. KARTU INFORMASI SESI ========== */}
        {/* Kartu sesi bergaya sama dengan Detail Sesi: status, judul, chip bertumpuk, ilustrasi. */}
        <View style={styles.sessionCard}>
          <View style={styles.sessionText}>
            <StatusBadge status={session.status} />
            <Text style={styles.sessionTitle} numberOfLines={2}>
              {session.praktikum}
            </Text>
            <Text style={styles.sessionMeta}>Asisten: {asistenName}</Text>
            <View style={styles.sessionChips}>
              <ChipInfo
                label="Waktu"
                nilai={formatRentangJam(session.jamMulai, session.jamSelesai)}
              />
              <ChipInfo label="Tanggal" nilai={formatTanggalSingkat(session.tanggal)} />
              <ChipInfo label="Kelas" nilai={session.kelasLab} />
              {locationState.labName ? (
                <ChipInfo label="Tempat" nilai={locationState.labName} />
              ) : null}
            </View>
          </View>
          <View style={styles.sessionArt}>
            <IlustrasiLab lebar={110} />
          </View>
        </View>

        {/* ========== 2. KARTU GUARD SESI (status sesi / sudah hadir / sudah izin) ========== */}
        {!isPeserta && (
          <DeviceStatusCard
            title="Bukan Peserta Sesi"
            message="Anda tidak terdaftar sebagai peserta di sesi praktikum ini."
            tone="danger"
            icon="person-remove-outline"
            ilustrasi={<IlustrasiKosong lebar={110} />}
          />
        )}

        {isPeserta && isTutup && (
          <DeviceStatusCard
            title="Sesi Sudah Ditutup"
            message="Presensi sesi ini sudah ditutup. Hubungi asisten jika Anda perlu mengajukan izin."
            tone="danger"
            icon="lock-closed-outline"
            ilustrasi={<IlustrasiDitutup lebar={120} />}
          />
        )}

        {isPeserta && !isTutup && session.status === 'belum_dibuka' && (
          <DeviceStatusCard
            title="Sesi Belum Dibuka"
            message="Asisten belum membuka sesi presensi. Silakan tunggu sampai sesi dibuka."
            tone="warning"
            icon="hourglass-outline"
            ilustrasi={<IlustrasiMenunggu lebar={120} />}
          />
        )}

        {isPeserta && sudahHadir && (
          <GlassCard style={styles.successCard}>
            <IlustrasiHadir lebar={130} />
            <Text style={styles.successTitle}>Sudah Hadir</Text>
            <Text style={styles.successSubtitle}>
              Tercatat pada{' '}
              {existingAttendance?.waktuPresensi
                ? new Date(existingAttendance.waktuPresensi).toLocaleTimeString('id-ID', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : '-'}
            </Text>

            <View style={styles.attendanceStatusRow}>
              {isTerlambatTercatat ? (
                <Badge
                  label={`Terlambat ${menitTerlambatTercatat} menit`}
                  tone="warning"
                />
              ) : (
                <Badge label="Tepat Waktu" tone="primary" />
              )}
            </View>

            {isTerlambatTercatat && fineIdTercatat ? (
              <View style={styles.fineNoticeBox}>
                <View style={styles.fineNoticeHeader}>
                  <Text style={styles.fineNoticeTitle}>Tagihan Denda Keterlambatan</Text>
                  <Badge label={statusDendaMeta.label} tone={statusDendaMeta.tone} />
                </View>
                {nominalDendaTercatat !== null ? (
                  <MoneyText
                    value={nominalDendaTercatat}
                    strikethrough={sessionFine?.status === 'cancelled'}
                  />
                ) : null}
                <Text style={styles.fineNoticeCopy}>
                  Presensi melewati batas toleransi waktu. Periksa rincian dan selesaikan tagihan Anda.
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Lihat Detail Tagihan"
                  onPress={() => bukaDetailTagihan(fineIdTercatat)}
                  style={({ pressed }) => [styles.fineLinkButton, pressed && styles.pressed]}>
                  <Text style={styles.fineLinkButtonText}>Lihat Detail Tagihan</Text>
                  <Ionicons name="arrow-forward" size={16} color="#FFFFFF" />
                </Pressable>
              </View>
            ) : null}
          </GlassCard>
        )}

        {isPeserta && !sudahHadir && izinAktif && (
          <DeviceStatusCard
            title={izinAktif.status === 'diterima' ? 'Izin Diterima' : 'Pengajuan Izin Sedang Diproses'}
            message={
              izinAktif.status === 'diterima'
                ? 'Anda sudah memiliki pengajuan izin yang diterima untuk sesi ini. Presensi tidak diperlukan.'
                : 'Pengajuan izin Anda sedang menunggu konfirmasi asisten. Fitur presensi untuk sesi ini terkunci.'
            }
            tone="warning"
            icon="document-text-outline"
            ilustrasi={izinAktif.status === 'diterima' ? <IlustrasiIzinDiterima lebar={120} /> : <IlustrasiMenunggu lebar={120} />}
          />
        )}

        {/* ========== 3. KARTU PEMERIKSAAN LOKASI ========== */}
        {isPeserta && isDibuka && !sudahHadir && !izinAktif && (
          <LocationCheckCard state={locationState} onOpenSettings={openAppSettings} />
        )}

        {/* ========== 4. KARTU AKSI PRESENSI ========== */}
        {isPeserta && isDibuka && !sudahHadir && !izinAktif && (
          <AttendanceAction
            sessionId={session.id}
            session={session}
            jarakMeter={locationState.jarakMeter}
            radiusMeter={locationState.labRadiusMeter}
            labName={locationState.labName}
            locked={locked}
            onSuccess={(result) => {
              setLastResult(result);
              setShowSuccess(true);
            }}
          />
        )}
      </ErrorBoundary>

      {/* ========== MODAL SUKSES ========== */}
      <Modal
        visible={showSuccess}
        transparent
        animationType="fade"
        onRequestClose={() => setShowSuccess(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <IlustrasiHadir lebar={130} />
            <Text style={styles.modalTitle}>
              {lastResult?.terlambat ? 'Presensi Tercatat Terlambat' : 'Presensi Berhasil'}
            </Text>

            {lastResult?.terlambat ? (
              <>
                <Badge
                  label={`Terlambat ${lastResult.menitTerlambat} menit`}
                  tone="warning"
                />
                <Text style={styles.modalSubtitle}>
                  Kehadiran Anda tetap tercatat, namun tagihan denda keterlambatan telah dibuat secara otomatis.
                </Text>
                {lastResult.nominalDenda !== null ? (
                  <View style={styles.modalFineSummary}>
                    <Text style={styles.modalFineLabel}>Nominal Denda</Text>
                    <MoneyText value={lastResult.nominalDenda} />
                  </View>
                ) : null}
                <View style={styles.modalActionsColumn}>
                  {lastResult.fineId ? (
                    <Pressable
                      style={({ pressed }) => [styles.modalPrimaryButton, pressed && styles.pressed]}
                      onPress={() => bukaDetailTagihan(lastResult.fineId!)}>
                      <Text style={styles.modalButtonText}>Lihat Detail Tagihan</Text>
                      <Ionicons name="arrow-forward" size={16} color="#FFFFFF" />
                    </Pressable>
                  ) : null}
                  <Pressable
                    style={({ pressed }) => [styles.modalSecondaryButton, pressed && styles.pressed]}
                    onPress={() => {
                      setShowSuccess(false);
                      router.back();
                    }}>
                    <Text style={styles.modalSecondaryButtonText}>Tutup</Text>
                  </Pressable>
                </View>
              </>
            ) : (
              <>
                <Text style={styles.modalSubtitle}>
                  Kehadiran Anda telah tercatat tepat waktu.
                </Text>
                <Pressable
                  style={({ pressed }) => [styles.modalButton, pressed && styles.pressed]}
                  onPress={() => {
                    setShowSuccess(false);
                    router.back();
                  }}>
                  <Text style={styles.modalButtonText}>OK</Text>
                </Pressable>
              </>
            )}
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.78 },
  sessionCard: {
    alignItems: 'flex-end',
    borderColor: 'rgba(255, 255, 255, 0.95)',
    borderRadius: 28,
    borderWidth: 1,
    experimental_backgroundImage:
      'linear-gradient(135deg, rgba(255, 255, 255, 0.88) 0%, rgba(244, 207, 239, 0.8) 100%)',
    flexDirection: 'row',
    gap: 4,
    padding: 18,
  } as object,
  sessionText: {
    alignItems: 'flex-start',
    flex: 1,
    gap: 8,
  },
  sessionArt: {
    alignSelf: 'center',
  },
  sessionTitle: {
    color: Palette.text,
    fontSize: 20,
    fontWeight: '600',
  },
  sessionMeta: {
    color: Palette.textSecondary,
    fontSize: 13,
  },
  sessionChips: {
    alignItems: 'flex-start',
    gap: 6,
  },

  successCard: {
    alignItems: 'center',
    backgroundColor: '#F7F6FB',
    borderColor: Palette.border,
    gap: 8,
    paddingVertical: Spacing.four,
  },
  successTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: Palette.text,
  },
  successSubtitle: {
    fontSize: 13,
    color: Palette.textSecondary,
  },
  attendanceStatusRow: {
    marginTop: 2,
  },
  fineNoticeBox: {
    alignSelf: 'stretch',
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderRadius: 18,
    borderWidth: 1,
    gap: 8,
    marginTop: 10,
    padding: 14,
  },
  fineNoticeHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'space-between',
    flexWrap: 'wrap',
  },
  fineNoticeTitle: {
    color: Palette.text,
    fontSize: 14,
    fontWeight: '700',
  },
  fineNoticeCopy: {
    color: Palette.textSecondary,
    fontSize: 12,
    lineHeight: 18,
  },
  fineLinkButton: {
    alignItems: 'center',
    backgroundColor: Palette.primary,
    borderRadius: 999,
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
    marginTop: 4,
    paddingHorizontal: 18,
    paddingVertical: 11,
  },
  fineLinkButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },

  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(30, 20, 50, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.four,
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: Spacing.four,
    width: '100%',
    maxWidth: 360,
    alignItems: 'center',
    gap: 10,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: Palette.text,
    textAlign: 'center',
  },
  modalSubtitle: {
    fontSize: 14,
    color: Palette.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
  },
  modalFineSummary: {
    alignItems: 'center',
    backgroundColor: '#F7F6FB',
    borderColor: Palette.border,
    borderRadius: 16,
    borderWidth: 1,
    gap: 4,
    paddingHorizontal: 16,
    paddingVertical: 12,
    width: '100%',
  },
  modalFineLabel: {
    color: Palette.textSecondary,
    fontSize: 12,
    fontWeight: '500',
  },
  modalActionsColumn: {
    gap: 8,
    marginTop: 6,
    width: '100%',
  },
  modalPrimaryButton: {
    alignItems: 'center',
    backgroundColor: Palette.primary,
    borderRadius: 999,
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 20,
    width: '100%',
  },
  modalSecondaryButton: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderRadius: 999,
    borderWidth: 1,
    justifyContent: 'center',
    paddingVertical: 11,
    paddingHorizontal: 20,
    width: '100%',
  },
  modalSecondaryButtonText: {
    color: Palette.text,
    fontSize: 14,
    fontWeight: '600',
  },
  modalButton: {
    backgroundColor: Palette.ink,
    paddingVertical: 10,
    paddingHorizontal: 32,
    borderRadius: 999,
    marginTop: 6,
  },
  modalButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
});
