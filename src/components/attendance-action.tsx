import { Ionicons } from '@expo/vector-icons';
import {
  doc,
  getFirestore,
  runTransaction,
  serverTimestamp,
} from '@react-native-firebase/firestore';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

import { ErrorBoundary } from '@/components/error-boundary';
import { useToast } from '@/components/toast';
import { IlustrasiDitutup } from '@/components/ilustrasi';
import { TombolTebal } from '@/components/matkul/popup-konfirmasi';
import { DeviceStatusCard, DigitBoxes, formatRupiah, Illustration } from '@/components/ui';
import { Palette, Spacing } from '@/constants/theme';
import { useCurrentUser } from '@/context/auth-context';
import { COLLECTIONS, fineDocId, getCompositeId } from '@/services/firebase';
import { kirimNotifikasi, pesanTagihanBaru } from '@/services/notifications';
import type { AttendanceMethod, Fine, Session } from '@/types';
import {
  bacaKonfigurasiDendaApp,
  bacaKonfigurasiLab,
  buildSessionSnapshot,
  hitungKeterlambatan,
  tentukanNominalDenda,
  type SessionSnapshot,
} from '@/utils/keterlambatan';
import { Logger, toUserErrorMessage } from '@/utils/logger';

/** Grace period sebelum scan QR diproses setelah kamera siap (ms). */
const SCANNER_GRACE_MS = 1500;

export interface AttendanceSubmitResult {
  attendanceId: string;
  waktuPresensi: string;
  terlambat: boolean;
  menitTerlambat: number;
  fineId: string | null;
  nominalDenda: number | null;
  /** true bila transaksi ini yang membuat dokumen denda (bukan denda lama). */
  dendaBaru?: boolean;
  sessionSnapshot: SessionSnapshot;
}

interface AttendanceActionProps {
  sessionId: string;
  session: Session;
  jarakMeter: number | null;
  radiusMeter: number | null;
  labName?: string | null;
  locked: boolean;
  /** Dari tombol Absen: buka kamera sekali secara otomatis begitu presensi tidak terkunci. */
  bukaKameraOtomatis?: boolean;
  onSuccess?: (result: AttendanceSubmitResult) => void;
}

function getErrorCode(err: unknown): string {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    const code = (err as { code?: unknown }).code;
    return typeof code === 'string' ? code : '';
  }
  return '';
}

function getErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'object' && err !== null && 'message' in err) {
    const message = (err as { message?: unknown }).message;
    return typeof message === 'string' ? message : '';
  }
  return '';
}

function isPermissionDeniedError(err: unknown): boolean {
  const code = getErrorCode(err);
  return code === 'firestore/permission-denied' || code === 'permission-denied';
}

export function AttendanceAction({
  sessionId,
  session,
  jarakMeter,
  radiusMeter,
  labName,
  locked,
  bukaKameraOtomatis = false,
  onSuccess,
}: AttendanceActionProps) {
  const currentUser = useCurrentUser();

  const [kode, setKode] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [scannerError, setScannerError] = useState<string | null>(null);
  // Presensi ditolak rules (kode, sesi lewat batas, atau jam HP tidak cocok dengan jam server).
  const [ditolak, setDitolak] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showManual, setShowManual] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [requestingCamera, setRequestingCamera] = useState(false);

  const [permission, requestPermission] = useCameraPermissions();

  // Lock sinkron (ref) untuk cegah double-submit dan auto-scan sebelum grace period.
  // Dipakai di dalam handler scan, bukan di state, supaya tidak memicu re-render
  // yang bisa bikin onBarcodeScanned sempat undefined.
  const isSubmittingRef = useRef<boolean>(false);
  const { tampilkanToast } = useToast();
  const scanLockRef = useRef<boolean>(false);
  const scanReadyAtRef = useRef<number>(Number.POSITIVE_INFINITY);

  const currentUserId = currentUser?.id ?? '';

  const openCameraScanner = useCallback(async () => {
    setShowManual(false);
    setKode('');
    setErrorMsg(null);
    setScannerError(null);
    setPermissionDenied(false);
    scanReadyAtRef.current = Number.POSITIVE_INFINITY;
    scanLockRef.current = false;
    setCameraReady(false);

    if (permission?.granted) {
      setCameraActive(true);
      return;
    }

    setRequestingCamera(true);
    try {
      const result = await requestPermission();
      setCameraActive(true);
      if (!result.granted) {
        setPermissionDenied(true);
      }
    } finally {
      setRequestingCamera(false);
    }
  }, [permission, requestPermission]);

  const closeCameraScanner = useCallback(() => {
    scanLockRef.current = true;
    scanReadyAtRef.current = Number.POSITIVE_INFINITY;
    setCameraActive(false);
    setCameraReady(false);
    setScannerError(null);
  }, []);

  const submitPresensi = useCallback(
    async (inputKode: string, metode: AttendanceMethod) => {
      const setError = metode === 'qr' ? setScannerError : setErrorMsg;
      setError(null);

      const trimmed = inputKode.trim();
      if (!currentUser) {
        setError('Pengguna belum masuk');
        scanLockRef.current = false;
        return;
      }
      if (trimmed.length !== 6 || !/^\d{6}$/.test(trimmed)) {
        setError('Kode sesi harus 6 digit angka');
        scanLockRef.current = false;
        return;
      }
      if (!session.pesertaIds.includes(currentUserId)) {
        setError('Anda bukan peserta sesi ini');
        scanLockRef.current = false;
        return;
      }
      if (locked) {
        setError('Presensi terkunci. Pastikan Anda di dalam radius lab.');
        scanLockRef.current = false;
        return;
      }

      if (isSubmittingRef.current) return;
      isSubmittingRef.current = true;
      setSubmitting(true);

      try {
        const firestore = getFirestore();
        const compositeId = getCompositeId(sessionId, currentUserId);
        const fId = fineDocId(sessionId, currentUserId);

        const attRef = doc(firestore, COLLECTIONS.attendances, compositeId);
        const leaveRef = doc(firestore, COLLECTIONS.leaveRequests, compositeId);
        const fineRef = doc(firestore, COLLECTIONS.fines, fId);
        const labRef = session.labId ? doc(firestore, COLLECTIONS.labs, session.labId) : null;
        const configRef = doc(firestore, COLLECTIONS.appConfig, 'runtime');

        const result = await runTransaction(firestore, async (tx): Promise<AttendanceSubmitResult> => {
          // 1. Semua pembacaan transaksi dijalankan sebelum operasi tulis.
          const leaveSnap = await tx.get(leaveRef);
          const leaveData = leaveSnap.exists()
            ? (leaveSnap.data() as Record<string, unknown> | undefined)
            : undefined;
          if (leaveData?.status === 'diterima') {
            throw new Error('ALREADY_EXCUSED');
          }
          const shouldDeletePendingLeave = leaveSnap.exists() && leaveData?.status === 'menunggu';

          const existingAttendance = await tx.get(attRef);
          if (existingAttendance.exists()) {
            throw new Error('ALREADY_ATTENDED');
          }

          let labRaw: Record<string, unknown> | undefined;
          if (labRef) {
            const labSnap = await tx.get(labRef);
            if (labSnap.exists()) {
              labRaw = labSnap.data() as Record<string, unknown> | undefined;
            }
          }

          let configRaw: Record<string, unknown> | undefined;
          try {
            const configSnap = await tx.get(configRef);
            if (configSnap.exists()) {
              configRaw = configSnap.data() as Record<string, unknown> | undefined;
            }
          } catch (configErr: unknown) {
            if (!isPermissionDeniedError(configErr)) {
              throw configErr;
            }
          }

          const labConfig = bacaKonfigurasiLab(labRaw);
          const appConfigDenda = bacaKonfigurasiDendaApp(configRaw);

          const sekarang = new Date();
          const waktuPresensi = sekarang.toISOString();
          const keterlambatan = hitungKeterlambatan({
            waktuPresensi: sekarang,
            session,
            gracePeriodMenit: labConfig.gracePeriodMenit,
            appConfig: appConfigDenda,
          });

          const nominalDenda = keterlambatan.terlambat
            ? tentukanNominalDenda(
                { dendaPerKelambatan: labConfig.dendaPerKelambatan },
                appConfigDenda,
              )
            : null;
          const sessionSnapshot = buildSessionSnapshot(session, labConfig.namaLab ?? labName);

          let fineAlreadyExists = false;
          if (keterlambatan.terlambat) {
            try {
              const existingFine = await tx.get(fineRef);
              fineAlreadyExists = existingFine.exists();
            } catch (fineReadErr: unknown) {
              // Bila rules draft memblokir baca dokumen fines yang belum ada (resource != null),
              // lanjutkan pembuatan dokumen baru; aturan allow create tetap memvalidasi di server.
              if (!isPermissionDeniedError(fineReadErr)) {
                throw fineReadErr;
              }
            }
          }

          // 2. Operasi tulis atomik: hapus izin menunggu (bila ada), simpan presensi, dan buat denda bila terlambat.
          if (shouldDeletePendingLeave) {
            tx.delete(leaveRef);
          }

          const attendancePayload: Record<string, unknown> = {
            sessionId,
            userId: currentUserId,
            // Audit 30 Nov 2026: jam presensi memakai jam server; rules menghitung ulang telat/tidaknya
            // dan menolak bila hasil HP (denda ada/tidak) tidak cocok dengan jam server.
            waktuPresensi: serverTimestamp(),
            kode: trimmed,
            metode,
            menitTerlambat: keterlambatan.menitTerlambat,
            fineId: keterlambatan.terlambat ? fId : null,
            // SRS Sprint 4 Bab 2 poin 10: salinan info sesi untuk riwayat.
            sessionSnapshot,
          };
          if (jarakMeter !== null) attendancePayload.jarakMeter = jarakMeter;
          if (radiusMeter !== null) attendancePayload.radiusSaatPresensi = radiusMeter;

          tx.set(attRef, attendancePayload);

          if (keterlambatan.terlambat && !fineAlreadyExists && nominalDenda !== null) {
            const finePayload: Omit<Fine, 'id'> = {
              sessionId,
              userId: currentUserId,
              ...(session.labId ? { labId: session.labId } : {}),
              praktikum: session.praktikum,
              kelasLab: session.kelasLab,
              jumlahMenitTerlambat: keterlambatan.menitTerlambat,
              nominal: nominalDenda,
              status: 'pending',
              createdAt: waktuPresensi,
              updatedAt: waktuPresensi,
              midtransOrderId: null,
              snapToken: null,
              snapRedirectUrl: null,
              sessionSnapshot,
            };
            tx.set(fineRef, finePayload);
          }

          return {
            attendanceId: compositeId,
            waktuPresensi,
            terlambat: keterlambatan.terlambat,
            menitTerlambat: keterlambatan.menitTerlambat,
            fineId: keterlambatan.terlambat ? fId : null,
            nominalDenda,
            // SRS4-04 (PIC B): notifikasi tagihan_baru hanya untuk denda yang baru dibuat.
            dendaBaru: keterlambatan.terlambat && !fineAlreadyExists && nominalDenda !== null,
            sessionSnapshot,
          };
        });

        Logger.info('FIRESTORE', 'AttendanceWrite', 'Presensi tersimpan', {
          sessionId,
          metode,
          jarakMeter,
          terlambat: result.terlambat,
          menitTerlambat: result.menitTerlambat,
          fineId: result.fineId,
        });

        setKode('');
        setShowManual(false);
        setCameraActive(false);

        // SRS4-04 (PIC B): kabari praktikan lewat notifikasi tagihan_baru (in-app + push) yang
        // membuka /tagihan/[fineId]. Di latar belakang; gagal kirim tidak membatalkan presensi.
        if (result.dendaBaru && result.fineId && result.nominalDenda !== null) {
          void kirimNotifikasi(
            pesanTagihanBaru(
              { id: result.fineId, userId: currentUserId, sessionId, nominal: result.nominalDenda, menitTerlambat: result.menitTerlambat },
              session,
            ),
          );
        }

        if (result.terlambat && result.nominalDenda !== null) {
          tampilkanToast(
            `Tercatat terlambat ${result.menitTerlambat} menit. Tagihan denda ${formatRupiah(result.nominalDenda)} telah dibuat.`,
            'info',
            'Presensi tercatat terlambat',
          );
        } else {
          tampilkanToast(
            'Kehadiranmu sudah tersimpan dan terlihat oleh asisten.',
            'sukses',
            'Presensi tercatat',
          );
        }
        onSuccess?.(result);
      } catch (err: unknown) {
        const code = getErrorCode(err);
        const msg = getErrorMessage(err);

        const ditolakRules = code === 'firestore/permission-denied' || code === 'permission-denied';
        const pesan =
          msg === 'ALREADY_ATTENDED'
            ? 'Anda sudah presensi di sesi ini'
            : msg === 'ALREADY_EXCUSED'
              ? 'Pengajuan izin Anda sudah diterima untuk sesi ini'
              : ditolakRules
                ? 'Presensi ditolak. Cek petunjuk di atas lalu coba lagi.'
                : toUserErrorMessage(err);
        setError(pesan);
        if (ditolakRules) {
          // Kartu petunjuk di atas menggantikan toast supaya penyebabnya bisa dibaca dengan tenang.
          setDitolak(true);
        } else {
          tampilkanToast(pesan, 'error', 'Presensi gagal');
        }
        Logger.error('FIRESTORE', 'AttendanceWrite', err, { sessionId });
        // Reset lock supaya user bisa coba lagi via tombol "Coba Lagi" / scan ulang.
        scanLockRef.current = false;
      } finally {
        isSubmittingRef.current = false;
        setSubmitting(false);
      }
    },
    [
      currentUser,
      currentUserId,
      sessionId,
      session,
      jarakMeter,
      radiusMeter,
      labName,
      locked,
      onSuccess,
      tampilkanToast,
    ],
  );

  // Tombol Absen di tab bar: langsung buka kamera begitu lokasi memenuhi syarat (sekali saja).
  // Kode yang dipindai tetap divalidasi: harus kode sesi ini, sesi sedang dibuka, praktikan
  // peserta sesi, dan berada di radius lab (dicek lagi oleh Firestore rules).
  const sudahBukaOtomatisRef = useRef(false);
  useEffect(() => {
    if (!bukaKameraOtomatis || locked || sudahBukaOtomatisRef.current) return;
    sudahBukaOtomatisRef.current = true;
    void openCameraScanner();
  }, [bukaKameraOtomatis, locked, openCameraScanner]);

  const retryPermission = useCallback(async () => {
    setPermissionDenied(false);
    setRequestingCamera(true);
    try {
      const result = await requestPermission();
      if (!result.granted) setPermissionDenied(true);
    } finally {
      setRequestingCamera(false);
    }
  }, [requestPermission]);

  const handleCameraReady = useCallback(() => {
    scanReadyAtRef.current = Date.now() + SCANNER_GRACE_MS;
    scanLockRef.current = false;
    setCameraReady(true);
  }, []);

  // Handler selalu terpasang (onBarcodeScanned tidak pernah undefined), supaya
  // expo-camera 57 benar-benar mengaktifkan barcode scanner native di mount pertama.
  // Semua gate (grace period, dedupe) dicek di dalam handler lewat ref.
  const handleBarCodeScanned = useCallback(
    ({ data }: { data: string }) => {
      if (scanLockRef.current || isSubmittingRef.current) return;
      if (Date.now() < scanReadyAtRef.current) return;
      scanLockRef.current = true;
      void submitPresensi(data, 'qr');
    },
    [submitPresensi],
  );

  const scanAgain = useCallback(() => {
    setScannerError(null);
    setDitolak(false);
    scanLockRef.current = false;
  }, []);

  // Android: langsung ke pengaturan Tanggal & waktu; selain itu ke pengaturan aplikasi.
  const bukaPengaturanWaktu = useCallback(() => {
    const buka =
      Platform.OS === 'android' ? Linking.sendIntent('android.settings.DATE_SETTINGS') : Linking.openSettings();
    buka.catch(() => Linking.openSettings().catch(() => undefined));
  }, []);

  const switchToManual = useCallback(() => {
    scanLockRef.current = true;
    setCameraActive(false);
    setCameraReady(false);
    setShowManual(true);
  }, []);

  if (locked) {
    // Gaya sama dengan kartu "Sesi Belum Dibuka" di Detail Sesi: ilustrasi dan teks di tengah.
    return (
      <DeviceStatusCard
        title="Presensi Terkunci"
        message="Masuk ke radius lab dulu. Presensi terbuka sendiri begitu lokasimu memenuhi syarat."
        ilustrasi={<IlustrasiDitutup lebar={120} />}
      />
    );
  }

  return (
    <ErrorBoundary fallbackTitle="Komponen Presensi Bermasalah">
      <View style={styles.container}>
        {/* Presensi ditolak server (audit 30 Nov 2026): jelaskan tiga penyebab yang mungkin. */}
        {ditolak ? (
          <View style={styles.kartuDitolak}>
            <Text style={styles.kartuDitolakJudul}>Presensi ditolak</Text>
            <Text style={styles.kartuDitolakIsi}>Periksa tiga hal ini, lalu coba lagi:</Text>
            {[
              'Kode QR atau 6 digit yang kamu pakai milik sesi ini.',
              'Sesi masih dibuka, belum lewat jam selesai + 15 menit.',
              'Jam HP memakai waktu otomatis. Jam yang maju atau mundur membuat hitungan telat tidak cocok dengan server.',
            ].map((teks, i) => (
              <View key={teks} style={styles.kartuDitolakBaris}>
                <Text style={styles.kartuDitolakNomor}>{i + 1}</Text>
                <Text style={styles.kartuDitolakTeks}>{teks}</Text>
              </View>
            ))}
            <View style={styles.kartuDitolakTombol}>
              <TombolTebal label="Coba lagi" onPress={scanAgain} />
              <TombolTebal label="Atur jam HP" varian="teks" onPress={bukaPengaturanWaktu} />
            </View>
          </View>
        ) : null}
        {!showManual ? (
          <>
            {!cameraActive ? (
              <View style={styles.cameraPromptCard}>
                <Illustration icon="qr-code-outline" />
                <Text style={styles.cameraPromptTitle}>Pindai QR Presensi</Text>
                <Text style={styles.cameraPromptSubtitle}>
                  Tekan tombol kamera di bawah untuk memindai kode QR yang ditampilkan asisten di laboratorium.
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Buka Kamera Presensi"
                  disabled={requestingCamera || submitting}
                  onPress={openCameraScanner}
                  style={({ pressed }) => [
                    styles.cameraActionButton,
                    (requestingCamera || submitting) && styles.buttonDisabled,
                    pressed && styles.pressed,
                  ]}>
                  {requestingCamera ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Ionicons name="camera-outline" size={20} color="#FFFFFF" />
                  )}
                  <Text style={styles.cameraActionButtonText}>
                    {requestingCamera ? 'Menyiapkan Kamera...' : 'Buka Kamera Presensi'}
                  </Text>
                </Pressable>
              </View>
            ) : permission?.granted ? (
              <>
                <View style={styles.scannerFrame}>
                  <CameraView
                    style={StyleSheet.absoluteFill}
                    barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                    onCameraReady={handleCameraReady}
                    onBarcodeScanned={handleBarCodeScanned}
                  />
                  <View style={styles.scannerCornerTL} />
                  <View style={styles.scannerCornerTR} />
                  <View style={styles.scannerCornerBL} />
                  <View style={styles.scannerCornerBR} />

                  {!cameraReady && !submitting && (
                    <View style={styles.scannerLoading}>
                      <ActivityIndicator size="large" color="#FFFFFF" />
                      <Text style={styles.scannerLoadingText}>Menyiapkan kamera...</Text>
                    </View>
                  )}

                  {submitting && (
                    <View style={styles.scannerLoading}>
                      <ActivityIndicator size="large" color="#FFFFFF" />
                      <Text style={styles.scannerLoadingText}>Menyimpan presensi...</Text>
                    </View>
                  )}

                  {scannerError && (
                    <View style={styles.scannerErrorCard}>
                      <Text style={styles.scannerErrorText}>{scannerError}</Text>
                      <Pressable onPress={scanAgain} style={styles.scanAgainBtn}>
                        <Text style={styles.scanAgainText}>Coba Lagi</Text>
                      </Pressable>
                    </View>
                  )}
                </View>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Tutup Kamera Presensi"
                  onPress={closeCameraScanner}
                  disabled={submitting}
                  style={({ pressed }) => [
                    styles.closeCameraButton,
                    submitting && styles.buttonDisabled,
                    pressed && styles.pressed,
                  ]}>
                  <Ionicons name="close-circle-outline" size={18} color={Palette.text} />
                  <Text style={styles.closeCameraButtonText}>Tutup Kamera</Text>
                </Pressable>
              </>
            ) : permissionDenied ? (
              <View style={styles.scannerPermFrame}>
                <Illustration icon="camera-outline" />
                <Text style={styles.scannerPermTitle}>Izin Kamera Diperlukan</Text>
                <Text style={styles.scannerPermSubtitle}>
                  Berikan izin kamera untuk memindai QR presensi, atau gunakan kode manual.
                </Text>
                <TouchableOpacity style={styles.permButton} onPress={retryPermission}>
                  <Text style={styles.permButtonText}>Izinkan Kamera</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.scannerPermFrame}>
                <ActivityIndicator size="large" color={Palette.primary} />
                <Text style={styles.scannerPermSubtitle}>Menyiapkan kamera...</Text>
              </View>
            )}

            <Pressable onPress={switchToManual} style={styles.fallbackButton}>
              <Text style={styles.fallbackButtonText}>
                Kamera bermasalah? Ketik kode 6 digit
              </Text>
            </Pressable>
          </>
        ) : (
          <View style={styles.manualContainer}>
            <Text style={styles.manualLabel}>Masukkan Kode Sesi</Text>

            <View style={styles.codeField}>
              <DigitBoxes value={kode} error={errorMsg !== null} />
              <TextInput
                style={styles.hiddenInput}
                value={kode}
                onChangeText={(text) => {
                  setKode(text.replace(/\D/g, ''));
                  if (errorMsg) setErrorMsg(null);
                }}
                keyboardType="number-pad"
                maxLength={6}
                caretHidden
                accessibilityLabel="Kode sesi 6 digit"
                editable={!submitting}
                autoFocus
              />
            </View>

            {errorMsg && <Text style={styles.errorText}>{errorMsg}</Text>}

            <TouchableOpacity
              style={[styles.submitButton, submitting && styles.buttonDisabled]}
              onPress={() => submitPresensi(kode, 'kode')}
              disabled={submitting}>
              {submitting ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <Text style={styles.submitButtonText}>Kirim Presensi</Text>
              )}
            </TouchableOpacity>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Buka Kamera Presensi"
              onPress={openCameraScanner}
              disabled={submitting || requestingCamera}
              style={({ pressed }) => [
                styles.cameraActionButton,
                (submitting || requestingCamera) && styles.buttonDisabled,
                pressed && styles.pressed,
              ]}>
              <Ionicons name="camera-outline" size={20} color="#FFFFFF" />
              <Text style={styles.cameraActionButtonText}>Buka Kamera Presensi</Text>
            </Pressable>
          </View>
        )}
      </View>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  container: { gap: Spacing.three },
  pressed: { opacity: 0.78 },
  buttonDisabled: { opacity: 0.5 },
  banner: {
    backgroundColor: '#F7F6FB',
    borderWidth: 1,
    borderColor: 'rgba(23, 21, 28, 0.3)',
    padding: Spacing.three,
    borderRadius: 24,
    alignItems: 'center',
    gap: Spacing.two,
  },
  lockedBorder: { borderColor: 'rgba(23, 21, 28, 0.3)' },
  bannerText: { fontSize: 14, textAlign: 'center' },
  cameraPromptCard: {
    borderRadius: 24,
    backgroundColor: '#F7F6FB',
    borderWidth: 1,
    borderColor: Palette.border,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    padding: Spacing.four,
  },
  cameraPromptTitle: {
    color: Palette.text,
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  cameraPromptSubtitle: {
    color: Palette.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  cameraActionButton: {
    alignItems: 'center',
    backgroundColor: Palette.primary,
    borderRadius: 999,
    boxShadow: '0 10px 22px rgba(226, 27, 208, 0.24)',
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    minHeight: 50,
    paddingHorizontal: 24,
    paddingVertical: 13,
    width: '100%',
  },
  cameraActionButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
  closeCameraButton: {
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    borderColor: Palette.border,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
    paddingVertical: 11,
  },
  closeCameraButtonText: {
    color: Palette.text,
    fontSize: 14,
    fontWeight: '600',
  },
  scannerFrame: {
    height: 260,
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: '#000',
    position: 'relative',
  },
  scannerCornerTL: {
    position: 'absolute', top: 12, left: 12, width: 28, height: 28,
    borderTopWidth: 3, borderLeftWidth: 3, borderColor: Palette.primary,
    borderTopLeftRadius: 8,
  },
  scannerCornerTR: {
    position: 'absolute', top: 12, right: 12, width: 28, height: 28,
    borderTopWidth: 3, borderRightWidth: 3, borderColor: Palette.primary,
    borderTopRightRadius: 8,
  },
  scannerCornerBL: {
    position: 'absolute', bottom: 12, left: 12, width: 28, height: 28,
    borderBottomWidth: 3, borderLeftWidth: 3, borderColor: Palette.primary,
    borderBottomLeftRadius: 8,
  },
  scannerCornerBR: {
    position: 'absolute', bottom: 12, right: 12, width: 28, height: 28,
    borderBottomWidth: 3, borderRightWidth: 3, borderColor: Palette.primary,
    borderBottomRightRadius: 8,
  },
  scannerLoading: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  scannerLoadingText: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
  kartuDitolak: {
    backgroundColor: Palette.lavender,
    borderRadius: 20,
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  kartuDitolakJudul: { color: Palette.text, fontSize: 15, fontWeight: '700' },
  kartuDitolakIsi: { color: Palette.text, fontSize: 12.5, lineHeight: 18 },
  kartuDitolakBaris: { alignItems: 'flex-start', flexDirection: 'row', gap: 10 },
  kartuDitolakNomor: {
    backgroundColor: '#FFFFFF',
    borderRadius: 999,
    color: Palette.text,
    fontSize: 11,
    fontWeight: '700',
    height: 20,
    lineHeight: 20,
    overflow: 'hidden',
    textAlign: 'center',
    width: 20,
  },
  kartuDitolakTeks: { color: Palette.text, flex: 1, fontSize: 12.5, lineHeight: 18 },
  kartuDitolakTombol: { gap: 2, marginTop: 4 },
  scannerErrorCard: {
    position: 'absolute', bottom: 16, left: 16, right: 16,
    backgroundColor: '#FFFFFF', borderRadius: 16, padding: 16,
    alignItems: 'center', gap: 10,
  },
  scannerErrorText: {
    color: Palette.danger, fontSize: 14, fontWeight: '600', textAlign: 'center',
  },
  scanAgainBtn: {
    backgroundColor: Palette.ink,
    paddingVertical: 10, paddingHorizontal: 24, borderRadius: 999,
  },
  scanAgainText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  scannerPermFrame: {
    height: 260, borderRadius: 24, backgroundColor: '#F7F6FB',
    borderWidth: 1, borderColor: Palette.border,
    alignItems: 'center', justifyContent: 'center', gap: 10, padding: Spacing.three,
  },
  scannerPermTitle: {
    color: Palette.text, fontSize: 16, fontWeight: '700', textAlign: 'center',
  },
  scannerPermSubtitle: {
    color: Palette.textSecondary, fontSize: 13, textAlign: 'center',
  },
  permButton: {
    backgroundColor: Palette.ink,
    paddingVertical: 12, paddingHorizontal: 24, borderRadius: 999, marginTop: 6,
  },
  permButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  // Tombol sekunder: putih solid bergaris, teks hitam (seragam dengan tombol Kembali).
  fallbackButton: {
    alignItems: 'center', paddingVertical: 12, borderRadius: 999,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: Palette.border,
  },
  fallbackButtonText: {
    color: Palette.text, fontSize: 14, fontWeight: '600',
  },
  manualContainer: { gap: Spacing.two },
  manualLabel: {
    fontSize: 14, fontWeight: '600', color: Palette.text, textAlign: 'center',
  },
  codeField: { marginVertical: Spacing.two },
  hiddenInput: {
    bottom: 0, left: 0, opacity: 0, position: 'absolute', right: 0, top: 0,
  },
  errorText: {
    color: Palette.danger, fontSize: 13, textAlign: 'center',
  },
  submitButton: {
    backgroundColor: Palette.ink,
    padding: 14, borderRadius: 999, alignItems: 'center',
  },
  submitButtonText: {
    color: '#FFFFFF', fontSize: 16, fontWeight: '600',
  },
});
