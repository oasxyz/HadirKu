// SRS003 (PIC B — Yustinus) & SRS3-01 / SRS3-02 (PIC A — Yoas) & SRS4-06 (PIC C — Yustinus):
// Buka/tutup sesi atomik dengan writeBatch (sessionCodes + status sessions), trigger push notifikasi,
// dan pemantauan status denda keterlambatan peserta secara real-time untuk Asprak/Aslab.
import { doc, serverTimestamp, writeBatch } from '@react-native-firebase/firestore';
import { router } from 'expo-router';
import * as Location from 'expo-location';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { KOTAK_FILTER_TEBAL } from '@/components/kotak-tebal';
import { useToast } from '@/components/toast';
import { IlustrasiDitutup } from '@/components/ilustrasi';
import { DeviceStatusCard, DigitBoxes, formatRupiah, shadow } from '@/components/ui';
import { Palette, Spacing } from '@/constants/theme';
import { useCurrentUser } from '@/context/auth-context';
import { LembarBatalDenda } from '@/components/denda/lembar-batal-denda';
import { PopupKonfirmasi } from '@/components/matkul/popup-konfirmasi';
import { useFines } from '@/hooks/use-fines';
import { useLabs } from '@/hooks/use-labs';
import { useSessionCode } from '@/hooks/use-session-code';
import { useSessions } from '@/hooks/use-sessions';
import { usePraktikanList } from '@/hooks/use-users';
import { buatDendaAlpha } from '@/services/denda';
import { COLLECTIONS, db } from '@/services/firebase';
import { kirimNotifikasi, pesanSesiDibuka } from '@/services/notifications';
import { isAsprakLike, isStafLab, type Attendance, type Fine, type FineStatus, type User } from '@/types';
import { dendaBisaDibatalkan, keteranganDenda } from '@/utils/denda-alpha';
import { Logger } from '@/utils/logger';
import { getBatasTutupSesi, sesiSudahBerakhir } from '@/utils/sesi';
import { jendelaBukaSesi, MENIT_BUKA_LEBIH_AWAL } from '@/utils/waktu-sesi';

type Confirmation = 'open' | 'close' | null;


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
  // Revisi presentasi 2 Des 2026: hanya asprak yang membuka & menutup sesi. Aslab membuat sesi
  // dan memantau (QR, kehadiran, denda) tanpa tombol Buka/Tutup.
  const bolehBukaTutup = isAsprakLike(currentUser?.role);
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
      buatDendaAlpha({ ...session, status: 'ditutup' }, labSesi?.dendaPerKelambatan, labSesi?.namaLab).catch((err) =>
        Logger.error('FIRESTORE', 'DENDA_ALPHA_TUTUP_SESI', err),
      );
    }
  }, [sessionId, updateSession, session, labSesi?.dendaPerKelambatan, labSesi?.namaLab]);

  useEffect(() => {
    if (!bolehBukaTutup || !session || session.status !== 'dibuka') return;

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
  }, [bolehBukaTutup, session, tutupSesi, tampilkanToast]);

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

        if (!currentUser || !isAsprakLike(currentUser.role)) {
          throw new Error('Hanya asprak yang dapat membuka sesi');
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
        <DeviceStatusCard
          title="Sesi Sudah Ditutup"
          message={
            isStaff
              ? 'Presensi sudah tidak diterima. Peserta yang tidak hadir tanpa izin otomatis kena denda alpha.'
              : 'Sesi ini sudah ditutup dan tidak dapat dibuka kembali.'
          }
          ilustrasi={<IlustrasiDitutup lebar={120} />}
        />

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

          {bolehBukaTutup ? (
            <Pressable
              onPress={() => setConfirmation('close')}
              style={({ pressed }) => [styles.dangerButton, pressed && styles.pressed]}>
              <Text style={styles.buttonText}>Tutup Sesi</Text>
            </Pressable>
          ) : (
            <Text style={styles.cardDescription}>
              Sesi ditutup oleh asprak pengajar ({session.asistenNama || 'asprak'}).
            </Text>
          )}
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

        {/* Pop up beranimasi gembok terkunci, sama dengan Tutup kelas di Matkul & Kelas. */}
        <PopupKonfirmasi
          terbuka={confirmation === 'close'}
          jenis="kunci"
          judul="Tutup sesi praktikum?"
          pesan={`${attendanceCount} praktikan sudah hadir. Setelah ditutup, sesi tidak bisa dibuka lagi dan yang tidak hadir tanpa izin kena denda alpha.`}
          labelYa="Tutup sesi"
          onYa={() => {
            // Tutup pop up dulu; confirmAction memakai `confirmation` dari render ini.
            setConfirmation(null);
            void confirmAction();
          }}
          onBatal={() => setConfirmation(null)}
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
          <Text style={styles.cardDescription}>
            {bolehBukaTutup
              ? keteranganBuka
              : `Sesi dibuka oleh asprak pengajar (${session.asistenNama || 'asprak'}) saat praktikum dimulai.`}
          </Text>
        </View>

        {bolehBukaTutup ? (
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
        ) : null}
      </View>

      {/* Pop up beranimasi gembok terbuka. */}
      <PopupKonfirmasi
        terbuka={confirmation === 'open'}
        jenis="buka"
        judul="Buka sesi praktikum?"
        pesan="Kode sesi 6 digit dibuat dan praktikan bisa mulai presensi. Peserta diberi tahu lewat notifikasi."
        labelYa="Buka sesi"
        onYa={() => {
          setConfirmation(null);
          void confirmAction();
        }}
        onBatal={() => setConfirmation(null)}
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
  // Kotak ringkasan sekaligus filter, seperti kotak Hadir/Sakit/Izin di Rekap.
  const [filter, setFilter] = useState<KelompokDenda | null>(null);
  const jumlah: Record<KelompokDenda, number> = { belum: 0, lunas: 0, batal: 0 };
  fines.forEach((f) => {
    jumlah[kelompokDenda(f.status)] += 1;
  });
  const totalAktif = fines.reduce((sum, f) => (f.status === 'cancelled' ? sum : sum + f.nominal), 0);
  const tampil = filter ? rows.filter((r) => r.fine && kelompokDenda(r.fine.status) === filter) : rows;

  return (
    <View style={styles.dendaKartu}>
      <View style={styles.dendaKepala}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.dendaJudul}>Status Denda Peserta</Text>
          <Text style={styles.dendaSub}>
            {fines.length > 0
              ? `${fines.length} denda telat/alpha · total ${formatRupiah(totalAktif)}`
              : 'Denda telat dan alpha peserta sesi ini muncul di sini.'}
          </Text>
        </View>
      </View>

      {fines.length > 0 ? (
        <View style={styles.dendaKotakBaris}>
          {KOTAK_DENDA.map((k) => {
            const terpilih = filter === k.key;
            return (
              <Pressable
                key={k.key}
                onPress={() => setFilter(terpilih ? null : k.key)}
                accessibilityRole="button"
                accessibilityState={{ selected: terpilih }}
                accessibilityLabel={`${k.label} ${jumlah[k.key]} denda, ketuk untuk menyaring`}
                style={({ pressed }) => [styles.dendaKotak, terpilih && styles.dendaKotakPilih, pressed && styles.dendaKotakDitekan]}>
                <Text style={[styles.dendaKotakAngka, { color: terpilih ? '#FFFFFF' : k.warna }]}>{jumlah[k.key]}</Text>
                <Text style={[styles.dendaKotakLabel, terpilih && { color: '#FFFFFF' }]}>{k.label}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {loading ? (
        <View style={styles.finesStateRow}>
          <ActivityIndicator size="small" color={Palette.primary} />
          <Text style={styles.finesStateText}>Memuat status denda...</Text>
        </View>
      ) : error ? (
        <Text style={styles.finesErrorText}>{error}</Text>
      ) : tampil.length === 0 ? (
        <Text style={styles.finesEmptyText}>
          {filter ? 'Tidak ada denda dengan status ini.' : 'Belum ada presensi atau denda pada sesi ini.'}
        </Text>
      ) : (
        // Daftar ringkas: satu kartu, baris dipisah garis tipis. Ketuk baris → Detail Tagihan;
        // "Batalkan" berupa tautan kecil di samping status (audit 30 Nov 2026: hemat tempat).
        <View style={styles.dendaDaftar}>
          {tampil.map((row, i) => {
            const fine = row.fine;
            const meta = fine ? STATUS_DENDA[fine.status] : null;
            const bisaBatal = Boolean(fine && onBatal && dendaBisaDibatalkan(fine.status));
            // Tiga baris memakai lebar penuh: nama & nominal, keterangan, lalu status & Batalkan.
            const isi = (
              <View style={{ flex: 1, gap: 3 }}>
                <View style={styles.dendaAtas}>
                  <Text style={styles.dendaNama} numberOfLines={1}>
                    {row.nama}
                  </Text>
                  {fine ? (
                    <Text style={[styles.dendaNominal, fine.status === 'cancelled' && styles.coret]}>
                      {formatRupiah(fine.nominal)}
                    </Text>
                  ) : (
                    <Text style={styles.dendaTanpa}>Tanpa denda</Text>
                  )}
                </View>
                <Text style={styles.dendaKet} numberOfLines={1}>
                  {row.nim ? `${row.nim} · ` : ''}
                  {fine ? keteranganDenda(fine) : 'Hadir tepat waktu'}
                </Text>
                {fine && meta ? (
                  <View style={styles.dendaAtas}>
                    <Text style={[styles.dendaStatus, { color: meta.warna }]}>
                      {fine.status === 'processing' ? 'Sedang dibayar' : meta.label}
                    </Text>
                    {bisaBatal ? (
                      <Pressable
                        onPress={() => onBatal?.(fine, row.nama)}
                        hitSlop={8}
                        accessibilityRole="button"
                        accessibilityLabel={`Batalkan denda ${row.nama}`}
                        style={({ pressed }) => [styles.batalTombol, pressed && styles.batalTombolDitekan]}>
                        <Text style={styles.batalTombolTeks}>Batalkan denda</Text>
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}
              </View>
            );
            const gayaBaris = [styles.dendaBarisRingkas, i > 0 && styles.dendaGaris];
            return fine ? (
              <Pressable
                key={row.userId}
                onPress={() => router.push({ pathname: '/tagihan/[fineId]', params: { fineId: fine.id } })}
                accessibilityRole="button"
                accessibilityLabel={`Detail tagihan ${row.nama}`}
                style={({ pressed }) => [...gayaBaris, pressed && styles.barisDitekan]}>
                {isi}
              </Pressable>
            ) : (
              <View key={row.userId} style={gayaBaris}>
                {isi}
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

type KelompokDenda = 'belum' | 'lunas' | 'batal';

function kelompokDenda(status: FineStatus): KelompokDenda {
  if (status === 'paid') return 'lunas';
  if (status === 'cancelled') return 'batal';
  return 'belum';
}

const KOTAK_DENDA: { key: KelompokDenda; label: string; warna: string }[] = [
  { key: 'belum', label: 'Belum lunas', warna: Palette.text },
  { key: 'lunas', label: 'Lunas', warna: Palette.primary },
  { key: 'batal', label: 'Dibatalkan', warna: Palette.textMuted },
];

// Status sebagai teks berwarna (tanpa badge). Merah hanya untuk gagal/kedaluwarsa.
const STATUS_DENDA: Record<FineStatus, { label: string; warna: string }> = {
  pending: { label: 'Belum bayar', warna: Palette.text },
  processing: { label: 'Diproses', warna: Palette.text },
  paid: { label: 'Lunas', warna: Palette.primary },
  cancelled: { label: 'Dibatalkan', warna: Palette.textMuted },
  failed: { label: 'Gagal', warna: Palette.danger },
  expired: { label: 'Kedaluwarsa', warna: Palette.danger },
};

const GARIS_TEBAL = '#E2DCEB';

const styles = StyleSheet.create({
  dendaKartu: {
    backgroundColor: 'rgba(255, 255, 255, 0.75)',
    borderColor: 'rgba(255, 255, 255, 0.95)',
    borderRadius: 24,
    borderWidth: 1,
    boxShadow: shadow,
    gap: 12,
    padding: 16,
  },
  dendaKepala: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  dendaJudul: { color: Palette.text, fontSize: 16, fontWeight: '700' },
  dendaSub: { color: Palette.textSecondary, fontSize: 12, lineHeight: 17 },
  dendaKotakBaris: { flexDirection: 'row', gap: 8 },
  dendaKotak: KOTAK_FILTER_TEBAL.kotak,
  dendaKotakPilih: KOTAK_FILTER_TEBAL.terpilih,
  dendaKotakDitekan: KOTAK_FILTER_TEBAL.ditekan,
  dendaKotakAngka: { ...KOTAK_FILTER_TEBAL.angka, fontSize: 22 },
  dendaKotakLabel: KOTAK_FILTER_TEBAL.label,
  dendaBaris: {
    alignItems: 'center',
    backgroundColor: '#F7F6FB',
    borderColor: Palette.border,
    borderRadius: 18,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  dendaBarisAda: { backgroundColor: '#FFFFFF' },
  dendaDaftar: {
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
  },
  dendaBarisRingkas: { flexDirection: 'row', paddingHorizontal: 14, paddingVertical: 12 },
  dendaGaris: { borderTopColor: Palette.border, borderTopWidth: 1 },
  barisDitekan: { backgroundColor: '#F7F6FB' },
  dendaAtas: { alignItems: 'center', flexDirection: 'row', gap: 10, justifyContent: 'space-between' },
  // Tombol putih tebal seperti semula, versi kecil supaya baris tetap ringkas.
  batalTombol: {
    backgroundColor: '#FFFFFF',
    borderColor: GARIS_TEBAL,
    borderRadius: 999,
    borderWidth: 1.5,
    boxShadow: `0 2px 0 ${GARIS_TEBAL}`,
    marginBottom: 2,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  batalTombolDitekan: { boxShadow: 'none', transform: [{ translateY: 2 }] },
  batalTombolTeks: { color: Palette.text, fontSize: 11.5, fontWeight: '700' },
  ditekan: { transform: [{ scale: 0.98 }] },
  dendaNama: { color: Palette.text, flexShrink: 1, fontSize: 14, fontWeight: '700' },
  dendaKet: { color: Palette.textSecondary, fontSize: 11.5 },
  dendaNominal: { color: Palette.text, fontSize: 13.5, fontWeight: '700' },
  coret: { color: Palette.textMuted, textDecorationLine: 'line-through' },
  dendaStatus: { fontSize: 11, fontWeight: '700' },
  dendaTanpa: { color: Palette.textMuted, fontSize: 11.5 },
  batalBaris: {
    alignSelf: 'flex-end',
    backgroundColor: '#FFFFFF',
    borderColor: GARIS_TEBAL,
    borderRadius: 999,
    borderWidth: 2,
    boxShadow: `0 3px 0 ${GARIS_TEBAL}`,
    marginBottom: 3,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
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
  batalTeks: { color: Palette.text, fontSize: 12, fontWeight: '700' },
  batalTeksMati: { color: Palette.textMuted, fontSize: 12, fontWeight: '600' },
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
