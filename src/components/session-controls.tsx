// SRS003 (PIC B — Yustinus) & SRS3-01 / SRS3-02 (PIC A — Yoas) & SRS4-06 (PIC C — Yustinus):
// Buka/tutup sesi atomik dengan writeBatch (sessionCodes + status sessions), trigger push notifikasi,
// dan pemantauan status denda keterlambatan peserta secara real-time untuk Asprak/Aslab.
import { doc, serverTimestamp, writeBatch } from '@react-native-firebase/firestore';
import * as Location from 'expo-location';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { useToast } from '@/components/toast';
import { Badge, type BadgeTone, DigitBoxes, MoneyText } from '@/components/ui';
import { Palette, Spacing } from '@/constants/theme';
import { useCurrentUser } from '@/context/auth-context';
import { LembarBatalDenda } from '@/components/denda/lembar-batal-denda';
import { useFines } from '@/hooks/use-fines';
import { useLabs } from '@/hooks/use-labs';
import { useSessionCode } from '@/hooks/use-session-code';
import { useSessions } from '@/hooks/use-sessions';
import { usePraktikanList } from '@/hooks/use-users';
import { buatDendaAlpha } from '@/services/denda';
import { COLLECTIONS, db } from '@/services/firebase';
import { kirimNotifikasi, pesanSesiDibuka } from '@/services/notifications';
import { isStafLab, type Attendance, type Fine, type FineStatus, type User } from '@/types';
import { dendaBisaDibatalkan, keteranganDenda } from '@/utils/denda-alpha';
import { Logger } from '@/utils/logger';
import { getBatasTutupSesi, sesiSudahBerakhir } from '@/utils/sesi';
import { jendelaBukaSesi, MENIT_BUKA_LEBIH_AWAL } from '@/utils/waktu-sesi';

type Confirmation = 'open' | 'close' | null;

const FINE_STATUS_BADGE: Record<FineStatus, { label: string; tone: BadgeTone }> = {
  pending: { label: 'Belum Bayar', tone: 'warning' },
  processing: { label: 'Diproses', tone: 'info' },
  paid: { label: 'Lunas', tone: 'primary' },
  cancelled: { label: 'Dibatalkan', tone: 'muted' },
  failed: { label: 'Gagal', tone: 'danger' },
  expired: { label: 'Kedaluwarsa', tone: 'dark' },
};

interface ParticipantFineRow {
  userId: string;
  nama: string;
  nim: string;
  fine: Fine | null;
  attendance: Attendance | null;
}

export default function SessionControls({ sessionId }: { sessionId: string }) {
  const currentUser = useCurrentUser();
  const isStaff = isStafLab(currentUser?.role);
  const { sessions, attendances, updateSession } = useSessions();
  const { praktikanList } = usePraktikanList();
  const { labs } = useLabs();
  const [dendaDibatalkan, setDendaDibatalkan] = useState<{ fine: Fine; nama: string } | null>(null);
  const kodeSesi = useSessionCode(sessionId);
  const { fines, loading: finesLoading, error: finesError } = useFines({
    sessionId,
    enabled: isStaff,
  });

  const [confirmation, setConfirmation] = useState<Confirmation>(null);
  const [processing, setProcessing] = useState(false);
  const isSubmittingRef = useRef<boolean>(false);
  const { tampilkanToast } = useToast();

  const session = sessions.find((item) => item.id === sessionId);

  // Jam perangkat diperbarui tiap 30 detik supaya tombol Buka Sesi aktif tepat waktu.
  const [sekarang, setSekarang] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setSekarang(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const labSesi = labs.find((l) => l.id === session?.labId);
  const tutupSesi = useCallback(async () => {
    await updateSession(sessionId, {
      status: 'ditutup',
      asistenCoords: null,
    });
    // Keputusan PM (30 Nov 2026): peserta yang tidak presensi dan tidak punya izin diterima kena
    // denda alpha dengan nominal sama seperti denda telat lab ini. Berjalan di latar belakang.
    if (session) {
      buatDendaAlpha({ ...session, status: 'ditutup' }, labSesi?.dendaPerKelambatan).catch((err) =>
        Logger.error('FIRESTORE', 'DENDA_ALPHA_TUTUP_SESI', err),
      );
    }
  }, [sessionId, updateSession, session, labSesi?.dendaPerKelambatan]);

  useEffect(() => {
    if (!session || session.status !== 'dibuka') return;

    if (sesiSudahBerakhir(session)) {
      tutupSesi()
        .then(() => tampilkanToast('Jam praktikum sudah lewat, presensi tidak lagi diterima.', 'info', 'Sesi ditutup otomatis'))
        .catch((error) => {
          Logger.error('FIRESTORE', 'AUTO_TUTUP_SESI', error);
        });
      return;
    }

    const batasTutup = getBatasTutupSesi(session);
    const sisaWaktu = Math.max(0, batasTutup.getTime() - Date.now());
    const timer = setTimeout(() => {
      tutupSesi()
        .then(() => tampilkanToast('Jam praktikum sudah lewat, presensi tidak lagi diterima.', 'info', 'Sesi ditutup otomatis'))
        .catch((error) => {
          Logger.error('FIRESTORE', 'AUTO_TUTUP_SESI_TIMER', error);
        });
    }, sisaWaktu);

    return () => clearTimeout(timer);
  }, [session, tutupSesi, tampilkanToast]);

  const sessionAttendances = useMemo(
    () => attendances.filter((attendance) => attendance.sessionId === sessionId),
    [attendances, sessionId],
  );

  const participantFineRows = useMemo((): ParticipantFineRow[] => {
    const userMap = new Map<string, User>(praktikanList.map((p) => [p.id, p]));
    const fineMap = new Map<string, Fine>(fines.map((f) => [f.userId, f]));
    const attendanceMap = new Map<string, Attendance>(
      sessionAttendances.map((a) => [a.userId, a]),
    );

    const participantIds = new Set<string>([
      ...fineMap.keys(),
      ...attendanceMap.keys(),
    ]);

    return Array.from(participantIds)
      .map((userId) => {
        const user = userMap.get(userId);
        return {
          userId,
          nama: user?.nama || 'Praktikan',
          nim: user?.nim || '',
          fine: fineMap.get(userId) ?? null,
          attendance: attendanceMap.get(userId) ?? null,
        };
      })
      .sort((a, b) => {
        const aHasFine = a.fine ? 1 : 0;
        const bHasFine = b.fine ? 1 : 0;
        if (aHasFine !== bHasFine) return bHasFine - aHasFine;
        return a.nama.localeCompare(b.nama);
      });
  }, [fines, praktikanList, sessionAttendances]);

  if (!session) return null;

  const attendanceCount = sessionAttendances.length;

  async function confirmAction() {
    if (processing || isSubmittingRef.current) return;
    try {
      isSubmittingRef.current = true;
      setProcessing(true);
      if (confirmation === 'open') {
        // Cek ulang saat dikonfirmasi: dialog bisa terbuka lama sampai lewat jamnya.
        if (!jendelaBukaSesi(session!, new Date()).boleh) {
          throw new Error('DI_LUAR_JAM_BUKA');
        }
        let asistenCoords: { lat: number; lng: number } | null = null;
        try {
          const { status } = await Location.requestForegroundPermissionsAsync();
          if (status === 'granted') {
            const location = await Location.getCurrentPositionAsync({
              accuracy: Location.Accuracy.High,
            });
            asistenCoords = {
              lat: location.coords.latitude,
              lng: location.coords.longitude,
            };
          }
        } catch (locErr) {
          Logger.warn('GEO', 'ASISTEN_LOC', 'Gagal mendapatkan lokasi asisten', { error: String(locErr) });
        }

        const generatedCode = Math.floor(100000 + Math.random() * 900000).toString();

        if (!currentUser || !isStafLab(currentUser.role)) {
          throw new Error('Hanya asisten yang dapat membuka sesi');
        }

        // SRS 3.1: Atomic Batch writeBatch untuk sessions/{sessionId} dan sessionCodes/{sessionId}
        const batch = writeBatch(db);
        const codeDocRef = doc(db, COLLECTIONS.sessionCodes, sessionId);
        const sessionDocRef = doc(db, COLLECTIONS.sessions, sessionId);

        batch.set(codeDocRef, {
          kode: generatedCode,
          asistenId: currentUser.id,
          updatedAt: serverTimestamp(),
        });

        batch.update(sessionDocRef, {
          status: 'dibuka',
          asistenCoords,
          updatedAt: serverTimestamp(),
        });

        await batch.commit();

        // SRS 5.4: Picu notifikasi sesi_dibuka ke seluruh peserta praktikum
        if (session) {
          const notifMsg = pesanSesiDibuka({
            id: sessionId,
            praktikum: session.praktikum,
            kelasLab: session.kelasLab,
            tanggal: session.tanggal,
            jamMulai: session.jamMulai,
            jamSelesai: session.jamSelesai,
            pesertaIds: session.pesertaIds,
          });
          kirimNotifikasi(notifMsg).catch((err) =>
            Logger.error('FCM', 'NOTIF_SESI_DIBUKA', err)
          );
        }
        tampilkanToast('Praktikan sudah bisa presensi dan diberi tahu lewat notifikasi.', 'sukses', 'Sesi dibuka');
      } else if (confirmation === 'close') {
        await tutupSesi();
        tampilkanToast('Presensi untuk sesi ini sudah tidak diterima.', 'sukses', 'Sesi ditutup');
      }
    } catch (error) {
      if (error instanceof Error && error.message === 'DI_LUAR_JAM_BUKA') {
        tampilkanToast('Sesi hanya bisa dibuka di jam praktikumnya.', 'error', 'Belum bisa dibuka');
      } else {
        Logger.error('FIRESTORE', 'CONFIRM_SESSION_ACTION', error);
        tampilkanToast('Periksa koneksi internet lalu coba lagi.', 'error', 'Sesi gagal diperbarui');
      }
    } finally {
      setProcessing(false);
      isSubmittingRef.current = false;
      setConfirmation(null);
    }
  }

  if (session.status === 'ditutup') {
    return (
      <View style={styles.stack}>
        <View style={[styles.card, styles.closedCard]}>
          <View style={styles.statusCopy}>
            <Text style={styles.cardTitle}>Sesi telah berakhir</Text>
            <Text style={styles.cardDescription}>
              Sesi ini sudah ditutup dan tidak dapat dibuka kembali.
            </Text>
          </View>
        </View>

        {isStaff ? (
          <>
            <SessionFinesCard
              rows={participantFineRows}
              fines={fines}
              loading={finesLoading}
              error={finesError}
              onBatal={(fine, nama) => setDendaDibatalkan({ fine, nama })}
            />
            <LembarBatalDenda
              fine={dendaDibatalkan?.fine ?? null}
              namaPraktikan={dendaDibatalkan?.nama}
              onTutup={() => setDendaDibatalkan(null)}
            />
          </>
        ) : null}
      </View>
    );
  }

  if (session.status === 'dibuka') {
    return (
      <View style={styles.stack}>
        <View style={[styles.card, styles.openCard]}>
          <View style={styles.statusCopy}>
            <Text style={styles.cardTitle}>Sesi sedang dibuka</Text>
            <Text style={styles.cardDescription}>
              Minta praktikan memindai QR ini. Kalau kameranya bermasalah, bacakan kode di bawahnya.
            </Text>
          </View>

          {kodeSesi ? (
            <View style={styles.qrContainer}>
              <QRCode
                value={kodeSesi}
                size={160}
                color={Palette.ink}
                backgroundColor="#FFFFFF"
                quietZone={16}
              />
            </View>
          ) : null}

          <View style={styles.codeBox}>
            <Text style={styles.codeLabel}>ATAU KETIK KODE</Text>
            <DigitBoxes value={kodeSesi ?? ''} color={Palette.ink} />
          </View>

          <View style={styles.attendanceSummary}>
            <Text style={styles.attendanceText}>
              <Text style={styles.attendanceCount}>{attendanceCount}</Text> praktikan sudah hadir
            </Text>
          </View>

          <Pressable
            onPress={() => setConfirmation('close')}
            style={({ pressed }) => [styles.dangerButton, pressed && styles.pressed]}>
            <Text style={styles.buttonText}>Tutup Sesi</Text>
          </Pressable>
        </View>

        {isStaff ? (
          <>
            <SessionFinesCard
              rows={participantFineRows}
              fines={fines}
              loading={finesLoading}
              error={finesError}
              onBatal={(fine, nama) => setDendaDibatalkan({ fine, nama })}
            />
            <LembarBatalDenda
              fine={dendaDibatalkan?.fine ?? null}
              namaPraktikan={dendaDibatalkan?.nama}
              onTutup={() => setDendaDibatalkan(null)}
            />
          </>
        ) : null}

        <ConfirmationModal
          visible={confirmation === 'close'}
          title="Tutup sesi praktikum?"
          message={`Sebanyak ${attendanceCount} praktikan sudah tercatat hadir. Setelah ditutup, sesi tidak dapat dibuka kembali.`}
          confirmLabel="Tutup Sesi"
          onCancel={() => setConfirmation(null)}
          onConfirm={confirmAction}
          destructive
          processing={processing}
        />
      </View>
    );
  }

  // Sesi hanya bisa dibuka di tanggalnya, mulai 15 menit sebelum jam mulai sampai jam selesai.
  const jendela = jendelaBukaSesi(session, sekarang);
  const keteranganBuka = jendela.boleh
    ? 'Buka sesi untuk membuat kode presensi dan menerima kehadiran praktikan.'
    : jendela.alasan === 'belum_waktunya'
      ? `Sesi bisa dibuka mulai ${jendela.bukaMulai.toLocaleDateString('id-ID', {
          weekday: 'long',
          day: 'numeric',
          month: 'short',
        })} pukul ${jendela.bukaMulai.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}, ${MENIT_BUKA_LEBIH_AWAL} menit sebelum jam mulai.`
      : 'Jam praktikum sesi ini sudah lewat, jadi sesi tidak bisa dibuka lagi.';

  return (
    <>
      <View style={styles.card}>
        <View style={styles.statusCopy}>
          <Text style={styles.cardTitle}>Sesi belum dibuka</Text>
          <Text style={styles.cardDescription}>{keteranganBuka}</Text>
        </View>

        <Pressable
          onPress={() => setConfirmation('open')}
          disabled={!jendela.boleh}
          accessibilityState={{ disabled: !jendela.boleh }}
          style={({ pressed }) => [
            styles.primaryButton,
            !jendela.boleh && styles.buttonMati,
            pressed && styles.pressed,
          ]}>
          <Text style={styles.buttonText}>Buka Sesi</Text>
        </Pressable>
      </View>

      <ConfirmationModal
        visible={confirmation === 'open'}
        title="Buka sesi praktikum?"
        message="Kode sesi 6 digit akan dibuat dan praktikan dapat mulai melakukan presensi."
        confirmLabel="Buka Sesi"
        onCancel={() => setConfirmation(null)}
        onConfirm={confirmAction}
        processing={processing}
      />
    </>
  );
}

function SessionFinesCard({
  rows,
  fines,
  loading,
  error,
  onBatal,
}: {
  rows: ParticipantFineRow[];
  fines: Fine[];
  loading: boolean;
  error: string | null;
  /** Staf: buka lembar Batalkan denda (alasan wajib). */
  onBatal?: (fine: Fine, nama: string) => void;
}) {
  const activeTotalNominal = fines.reduce(
    (sum, item) => (item.status === 'cancelled' ? sum : sum + item.nominal),
    0,
  );
  const pendingCount = fines.filter(
    (item) => item.status === 'pending' || item.status === 'processing',
  ).length;
  const paidCount = fines.filter((item) => item.status === 'paid').length;

  return (
    <View style={styles.card}>
      <View style={styles.finesHeader}>
        <View style={styles.finesHeaderText}>
          <Text style={styles.cardTitle}>Status Denda Peserta</Text>
          <Text style={styles.cardDescription}>
            {fines.length > 0
              ? `${fines.length} denda (telat/alpha) · ${pendingCount} belum lunas · ${paidCount} lunas`
              : 'Pantauan keterlambatan dan tagihan denda pada sesi ini.'}
          </Text>
        </View>
        {fines.length > 0 ? <Badge label={`${fines.length} Denda`} tone="warning" /> : null}
      </View>

      {fines.length > 0 ? (
        <View style={styles.finesTotalRow}>
          <Text style={styles.finesTotalLabel}>Total Denda Aktif</Text>
          <MoneyText value={activeTotalNominal} />
        </View>
      ) : null}

      {loading ? (
        <View style={styles.finesStateRow}>
          <ActivityIndicator size="small" color={Palette.primary} />
          <Text style={styles.finesStateText}>Memuat status denda...</Text>
        </View>
      ) : error ? (
        <Text style={styles.finesErrorText}>{error}</Text>
      ) : rows.length === 0 ? (
        <Text style={styles.finesEmptyText}>
          Belum ada catatan kehadiran atau denda keterlambatan pada sesi ini.
        </Text>
      ) : (
        <View style={styles.finesList}>
          {rows.map((row) => {
            const fine = row.fine;
            const statusMeta = fine ? FINE_STATUS_BADGE[fine.status] : null;
            return (
              <View key={row.userId} style={styles.fineRow}>
                <View style={styles.fineRowLeft}>
                  <Text style={styles.fineRowName} numberOfLines={1}>
                    {row.nama}
                  </Text>
                  <Text style={styles.fineRowMeta} numberOfLines={1}>
                    {row.nim ? `${row.nim} · ` : ''}
                    {fine ? keteranganDenda(fine) : 'Hadir tepat waktu'}
                  </Text>
                </View>

                <View style={styles.fineRowRight}>
                  {fine && statusMeta ? (
                    <>
                      <MoneyText
                        value={fine.nominal}
                        strikethrough={fine.status === 'cancelled'}
                        style={styles.fineRowMoney}
                      />
                      <Badge label={statusMeta.label} tone={statusMeta.tone} />
                      {onBatal && dendaBisaDibatalkan(fine.status) ? (
                        <Pressable
                          onPress={() => onBatal(fine, row.nama)}
                          hitSlop={8}
                          accessibilityRole="button"
                          accessibilityLabel={`Batalkan denda ${row.nama}`}>
                          <Text style={styles.batalTeks}>Batalkan</Text>
                        </Pressable>
                      ) : null}
                    </>
                  ) : (
                    <Badge label="Tanpa Denda" tone="outline" />
                  )}
                </View>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

function ConfirmationModal({
  visible,
  title,
  message,
  confirmLabel,
  onCancel,
  onConfirm,
  destructive = false,
  processing = false,
}: {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
  destructive?: boolean;
  processing?: boolean;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.modalOverlay}>
        <View style={styles.modalCard}>
          <Text style={styles.modalTitle}>{title}</Text>
          <Text style={styles.modalMessage}>{message}</Text>
          <View style={styles.modalActions}>
            <Pressable onPress={onCancel} disabled={processing} style={styles.cancelButton}>
              <Text style={styles.cancelText}>Batal</Text>
            </Pressable>
            <Pressable
              onPress={onConfirm}
              disabled={processing}
              style={[styles.confirmButton, destructive && styles.confirmDanger]}>
              {processing ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.buttonText}>{confirmLabel}</Text>
              )}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  stack: {
    gap: Spacing.three,
  },
  // Kartu solid, latar sama dengan kartu lain di aplikasi.
  card: {
    backgroundColor: '#F7F6FB',
    borderColor: Palette.border,
    borderRadius: 24,
    borderWidth: 1,
    padding: Spacing.three,
    gap: Spacing.three,
    boxShadow: '0 8px 24px rgba(110, 70, 160, 0.10)',
  },
  openCard: {
    borderColor: Palette.primary,
    borderWidth: 1.5,
  },
  closedCard: {
    borderColor: 'rgba(23, 21, 28, 0.3)',
  },
  statusCopy: {
    gap: Spacing.one,
  },
  cardTitle: {
    color: Palette.text,
    fontSize: 16,
    fontWeight: '700',
  },
  cardDescription: {
    color: Palette.textSecondary,
    fontSize: 13,
    lineHeight: 19,
  },
  qrContainer: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    justifyContent: 'center',
    alignSelf: 'center',
    overflow: 'hidden',
  },
  codeBox: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.three,
  },
  codeLabel: {
    color: Palette.textMuted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginBottom: Spacing.two,
  },
  attendanceSummary: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: Spacing.two,
  },
  attendanceText: {
    color: Palette.textSecondary,
    fontSize: 13,
  },
  attendanceCount: {
    color: Palette.text,
    fontWeight: '700',
  },
  finesHeader: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: Spacing.two,
    justifyContent: 'space-between',
  },
  finesHeaderText: {
    flex: 1,
    gap: Spacing.one,
  },
  finesTotalRow: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  finesTotalLabel: {
    color: Palette.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  finesStateRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: Spacing.two,
    paddingVertical: Spacing.one,
  },
  finesStateText: {
    color: Palette.textSecondary,
    fontSize: 13,
  },
  finesErrorText: {
    color: Palette.danger,
    fontSize: 13,
  },
  finesEmptyText: {
    color: Palette.textMuted,
    fontSize: 13,
    lineHeight: 19,
  },
  finesList: {
    gap: Spacing.two,
  },
  fineRow: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    gap: Spacing.two,
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  fineRowLeft: {
    flex: 1,
    gap: 2,
  },
  fineRowName: {
    color: Palette.text,
    fontSize: 14,
    fontWeight: '600',
  },
  fineRowMeta: {
    color: Palette.textMuted,
    fontSize: 12,
  },
  fineRowRight: {
    alignItems: 'flex-end',
    gap: 4,
  },
  batalTeks: { color: Palette.textSecondary, fontSize: 12, fontWeight: '700', textDecorationLine: 'underline' },
  fineRowMoney: {
    alignSelf: 'flex-end',
  },
  primaryButton: {
    alignItems: 'center',
    backgroundColor: Palette.ink,
    borderRadius: 999,
    flexDirection: 'row',
    gap: Spacing.two,
    justifyContent: 'center',
    paddingVertical: 13,
  },
  dangerButton: {
    alignItems: 'center',
    backgroundColor: Palette.ink,
    borderRadius: 999,
    flexDirection: 'row',
    gap: Spacing.two,
    justifyContent: 'center',
    paddingVertical: 13,
  },
  buttonMati: {
    opacity: 0.35,
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.75,
  },
  modalOverlay: {
    alignItems: 'center',
    backgroundColor: 'rgba(30, 20, 50, 0.4)',
    flex: 1,
    justifyContent: 'center',
    padding: Spacing.four,
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderColor: 'rgba(255, 255, 255, 0.9)',
    borderRadius: 24,
    borderWidth: 1,
    padding: Spacing.four,
    width: '100%',
    boxShadow: '0 8px 24px rgba(110, 70, 160, 0.10)',
  },
  modalTitle: {
    color: Palette.text,
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
  },
  modalMessage: {
    color: Palette.textSecondary,
    fontSize: 14,
    lineHeight: 21,
    marginTop: Spacing.two,
    textAlign: 'center',
  },
  modalActions: {
    flexDirection: 'row',
    gap: Spacing.two,
    marginTop: Spacing.four,
  },
  cancelButton: {
    alignItems: 'center',
    borderColor: Palette.border,
    borderRadius: 999,
    borderWidth: 1,
    flex: 1,
    justifyContent: 'center',
    paddingVertical: 12,
  },
  cancelText: {
    color: Palette.textSecondary,
    fontSize: 14,
    fontWeight: '700',
  },
  confirmButton: {
    alignItems: 'center',
    backgroundColor: Palette.ink,
    borderRadius: 999,
    flex: 1,
    justifyContent: 'center',
    paddingVertical: 12,
  },
  confirmDanger: {
    backgroundColor: Palette.ink,
  },
});
