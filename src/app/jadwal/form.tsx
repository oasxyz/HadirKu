import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import React, { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { TextField } from '@/components/text-field';
import { useToast } from '@/components/toast';
import {
  DateTimeField,
  EmptyNote,
  GlassCard,
  Screen,
  SelectField,
  TopBar,
} from '@/components/ui';
import { kodeKelasDari, OPSI_KELAS } from '@/constants/kelas';
import { opsiPraktikum } from '@/constants/praktikum';
import { Palette } from '@/constants/theme';
import { useSesiSemuaAsisten } from '@/components/peta/use-sesi-semua-asisten';
import { useCurrentUser } from '@/context/auth-context';
import { isAslabLike } from '@/types';
import { useLabs } from '@/hooks/use-labs';
import { useKelasPraktikum } from '@/hooks/use-kelas';
import { useSessions } from '@/hooks/use-sessions';
import { useAsprakList, usePraktikanList } from '@/hooks/use-users';
import { kirimNotifikasi, pesanJadwalBerubah } from '@/services/notifications';
import type { Session } from '@/types';
import { getAuthErrorMessage } from '@/utils/auth-error';
import { cariBentrokAsisten, cariBentrokLab } from '@/utils/bentrok-lab';
import { cariBentrokKelas, opsiFormSesi } from '@/utils/kelas-praktikum';
import { formatTanggalSingkat } from '@/utils/format';
import { JAM_BUKA_LAB, JAM_TUTUP_LAB, validasiWaktuSesi } from '@/utils/waktu-sesi';
import { Logger } from '@/utils/logger';

// Jumlah baris praktikan per halaman pada tabel peserta.
const PESERTA_PER_HALAMAN = 5;

function dateToYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function ymdToDate(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return new Date();
  return new Date(y, m - 1, d);
}

function timeToHm(d: Date): string {
  const h = String(d.getHours()).padStart(2, '0');
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

function hmToDate(hm: string, baseDate?: Date): Date {
  const [h, m] = hm.split(':').map(Number);
  const d = baseDate ? new Date(baseDate) : new Date();
  d.setHours(isNaN(h) ? 8 : h, isNaN(m) ? 0 : m, 0, 0);
  return d;
}

export default function JadwalFormRoute() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { sessions, loading: sessionsLoading } = useSessions();

  if (id && sessionsLoading) {
    return (
      <Screen
        withTabBar={false}
        header={<TopBar title="Ubah Sesi Praktikum" back fallback="/jadwal" />}>
        <GlassCard style={styles.loadingCard}>
          <ActivityIndicator size="large" color={Palette.primary} />
          <Text style={styles.loadingText}>Memuat sesi…</Text>
        </GlassCard>
      </Screen>
    );
  }

  const existingSession = id ? sessions.find((s) => s.id === id) : undefined;

  if (id && !existingSession) {
    return (
      <Screen
        withTabBar={false}
        header={<TopBar title="Ubah Sesi Praktikum" back fallback="/jadwal" />}>
        <EmptyNote message="Sesi praktikum tidak ditemukan atau telah dihapus." />
      </Screen>
    );
  }

  return (
    <JadwalFormContent
      key={existingSession?.id ?? 'baru'}
      sessionId={id}
      initial={existingSession}
    />
  );
}

function JadwalFormContent({
  sessionId,
  initial,
}: {
  sessionId?: string;
  initial?: Session;
}) {
  const { createSession, updateSession } = useSessions();
  const { labs } = useLabs();
  const { praktikanList } = usePraktikanList();
  const currentUser = useCurrentUser();
  // Semua sesi (termasuk milik asisten lain) untuk mengecek bentrok pemakaian lab.
  const { sessions: semuaSesi } = useSesiSemuaAsisten();

  const isEdit = Boolean(initial);

  // Field states
  const [praktikum, setPraktikum] = useState(initial?.praktikum ?? '');
  const [labIdState, setLabIdState] = useState<string | null>(initial?.labId ?? null);
  // Kelas memakai kode baku (A1–F2). Sesi lama berteks bebas yang tidak cocok harus dipilih ulang.
  const [kelasLab, setKelasLab] = useState(kodeKelasDari(initial?.kelasLab) ?? '');

  // Date and Time states (Date objects for DateTimeField)
  const [tanggalDate, setTanggalDate] = useState<Date>(() =>
    initial?.tanggal ? ymdToDate(initial.tanggal) : new Date()
  );
  const [jamMulaiDate, setJamMulaiDate] = useState<Date>(() =>
    initial?.jamMulai ? hmToDate(initial.jamMulai) : hmToDate('08:00')
  );
  const [jamSelesaiDate, setJamSelesaiDate] = useState<Date>(() =>
    initial?.jamSelesai ? hmToDate(initial.jamSelesai) : hmToDate('10:00')
  );

  const [pesertaIds, setPesertaIds] = useState<string[]>(initial?.pesertaIds ?? []);
  const [searchPraktikan, setSearchPraktikan] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Form bertahap: 1 Info, 2 Waktu & lab, 3 Peserta.
  const [langkah, setLangkah] = useState<Langkah>(1);

  const isSubmittingRef = useRef<boolean>(false);
  const { tampilkanToast } = useToast();
  // Daftar peserta ditampilkan per halaman supaya kartu tidak memanjang.
  const [halamanPeserta, setHalamanPeserta] = useState(0);

  // Lab yang aktif: prioritaskan yang dipilih, atau fallback ke lab pertama
  const labId = labIdState || (labs.length > 0 ? labs[0].id : '');
  const currentLab = labs.find((l) => l.id === labId);

  // Tanggal yang sudah lewat tidak bisa dipilih di kalender (awal hari ini).
  const [hariIniAwal] = useState(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  });

  // Matkul & Kelas: asprak hanya bisa memilih matkul dan kelas yang dia ampu; aslab semua kelas.
  // Asprak selalu dibatasi; hanya aslab yang memakai daftar lengkap bila belum ada kelas sama sekali.
  const { kelas: daftarKelas, siap: kelasSiap } = useKelasPraktikum();
  // React Compiler sudah memoisasi nilai turunan ini, jadi tanpa useMemo manual.
  const opsiKelas = opsiFormSesi(daftarKelas, currentUser?.id ?? '', isAslabLike(currentUser?.role));
  const kelasTerpilih = opsiKelas.kelasDari(praktikum, kelasLab);

  // Aslab membuatkan sesi untuk asprak pengampu kelas (atau dirinya sendiri).
  const sayaAslab = isAslabLike(currentUser?.role);
  const { asprakList } = useAsprakList();
  const opsiPengajar = [
    ...(kelasTerpilih?.asprakIds ?? [])
      .map((id) => asprakList.find((a) => a.id === id))
      .filter((a): a is NonNullable<typeof a> => Boolean(a))
      .map((a) => ({ label: a.nama, value: a.id })),
    ...(currentUser ? [{ label: `${currentUser.nama} (saya)`, value: currentUser.id }] : []),
  ];
  const [pengajarDipilih, setPengajarDipilih] = useState<string | null>(null);
  // Bawaan: asprak pengampu pertama; pilihan lama tidak berlaku bila kelas berganti.
  const pengajarId =
    pengajarDipilih && opsiPengajar.some((o) => o.value === pengajarDipilih)
      ? pengajarDipilih
      : (opsiPengajar[0]?.value ?? currentUser?.id ?? '');
  const pengajarNama =
    pengajarId === currentUser?.id ? (currentUser?.nama ?? '') : (asprakList.find((a) => a.id === pengajarId)?.nama ?? '');
  const tanpaKelasDiampu = kelasSiap && opsiKelas.praktikum !== null && opsiKelas.praktikum.length === 0;

  // Opsi dropdown praktikum; nama lama di luar daftar tetap muncul saat sesi diubah.
  const opsiPraktikumForm = (() => {
    if (opsiKelas.praktikum === null) return opsiPraktikum(initial?.praktikum);
    const daftar = [...opsiKelas.praktikum];
    if (initial?.praktikum && !daftar.includes(initial.praktikum)) daftar.push(initial.praktikum);
    return daftar.map((nama) => ({ label: nama, value: nama }));
  })();

  // Saat dibatasi, kelas baru muncul setelah praktikum dipilih (dan hanya kelas yang diampu).
  const kelasBoleh = opsiKelas.praktikum === null ? null : praktikum ? (opsiKelas.kelasPer(praktikum) ?? []) : [];
  const opsiKelasForm =
    kelasBoleh === null
      ? OPSI_KELAS
      : OPSI_KELAS.filter((o) => kelasBoleh.includes(o.value) || o.value === initial?.kelasLab);

  // Opsi Dropdown Lab
  const labOptions = useMemo(
    () =>
      labs.map((l) => ({
        label: l.namaLab,
        value: l.id,
        subtitle: `Radius: ${l.radiusMeter}m`,
      })),
    [labs]
  );

  // Peserta yang terfilter pencarian
  const filteredPraktikan = useMemo(() => {
    const q = searchPraktikan.trim().toLowerCase();
    const hasil = !q
      ? praktikanList
      : praktikanList.filter(
          (p) => p.nama.toLowerCase().includes(q) || p.nim.toLowerCase().includes(q)
        );
    return [...hasil].sort((a, b) => a.nama.localeCompare(b.nama));
  }, [praktikanList, searchPraktikan]);

  const jumlahHalaman = Math.max(1, Math.ceil(filteredPraktikan.length / PESERTA_PER_HALAMAN));
  const halamanAktif = Math.min(halamanPeserta, jumlahHalaman - 1);
  const pesertaHalamanIni = filteredPraktikan.slice(
    halamanAktif * PESERTA_PER_HALAMAN,
    (halamanAktif + 1) * PESERTA_PER_HALAMAN
  );

  function togglePeserta(userId: string) {
    if (pesertaIds.includes(userId)) {
      setPesertaIds(pesertaIds.filter((p) => p !== userId));
    } else {
      setPesertaIds([...pesertaIds, userId]);
    }
    if (error) setError(null);
  }

  function handleSelectAllPeserta() {
    const allFilteredIds = filteredPraktikan.map((p) => p.id);
    const merged = Array.from(new Set([...pesertaIds, ...allFilteredIds]));
    setPesertaIds(merged);
  }

  function handleResetPeserta() {
    setPesertaIds([]);
  }

  // Memilih kelas langsung mengisi peserta dengan semua praktikan kelas itu.
  // Tabel di langkah 3 tetap bisa dipakai untuk menambah/mengurangi (mis. praktikan pindahan).
  function pilihKelas(kelas: string) {
    if (error) setError(null);
    if (kelas === kelasLab) return;
    setKelasLab(kelas);
    // Lab bawaan kelas (Matkul & Kelas) mengisi langkah 2; tetap bisa diganti bila lab penuh.
    const labKelas = opsiKelas.kelasDari(praktikum, kelas)?.labId;
    if (labKelas) setLabIdState(labKelas);
    const anggota = praktikanList.filter((p) => p.kelas === kelas).map((p) => p.id);
    setPesertaIds(anggota);
    setHalamanPeserta(0);
    if (anggota.length === 0) {
      tampilkanToast(
        `Belum ada praktikan yang memilih kelas ${kelas}. Peserta bisa dipilih manual di langkah 3.`,
        'info',
        'Kelas masih kosong'
      );
    }
  }

  const jumlahAnggotaKelas = kelasLab
    ? praktikanList.filter((p) => p.kelas === kelasLab).length
    : 0;

  // Validasi per langkah supaya kesalahan ketahuan sebelum pindah ke langkah berikutnya.
  function validasiLangkah(l: Langkah): string | null {
    if (l === 1) {
      if (tanpaKelasDiampu && !isEdit) return 'Kamu belum mengampu kelas mana pun. Minta aslab mengatur di Matkul & Kelas.';
      if (!praktikum.trim()) return 'Pilih nama praktikum';
      if (!kelasLab) return 'Pilih kelas praktikum';
    }
    if (l === 2) {
      if (!labId) return 'Laboratorium wajib dipilih';
      // Jam selesai > jam mulai, dalam jam operasional lab, dan tidak di waktu yang sudah lewat.
      const salahWaktu = validasiWaktuSesi(
        {
          tanggal: dateToYmd(tanggalDate),
          jamMulai: timeToHm(jamMulaiDate),
          jamSelesai: timeToHm(jamSelesaiDate),
        },
        new Date(),
        initial
          ? { tanggal: initial.tanggal, jamMulai: initial.jamMulai, jamSelesai: initial.jamSelesai }
          : undefined,
      );
      if (salahWaktu) return salahWaktu;
      const rencana = {
        labId,
        tanggal: dateToYmd(tanggalDate),
        jamMulai: timeToHm(jamMulaiDate),
        jamSelesai: timeToHm(jamSelesaiDate),
      };
      // Asisten hanya bisa mengajar satu sesi pada satu waktu, di lab mana pun.
      const idPengajar = sayaAslab && !isEdit ? pengajarId : currentUser?.id;
      const bentrokSendiri = idPengajar ? cariBentrokAsisten(semuaSesi, idPengajar, rencana, sessionId) : null;
      if (bentrokSendiri) {
        if (idPengajar !== currentUser?.id) {
          return `${pengajarNama || 'Asprak ini'} sudah mengajar ${bentrokSendiri.praktikum} ${bentrokSendiri.kelasLab} pukul ${bentrokSendiri.jamMulai}–${bentrokSendiri.jamSelesai} di hari yang sama. Pilih jam lain.`;
        }
        return `Kamu sudah mengajar ${bentrokSendiri.praktikum} ${bentrokSendiri.kelasLab} pukul ${bentrokSendiri.jamMulai}–${bentrokSendiri.jamSelesai} di hari yang sama. Pilih jam lain.`;
      }
      // Satu kelas hanya satu sesi di jam yang sama, termasuk sesi buatan rekan pengampu.
      const kelasId = kelasTerpilih?.id ?? initial?.kelasId;
      const bentrokKelas = kelasId ? cariBentrokKelas(semuaSesi, { ...rencana, kelasId }, sessionId) : null;
      if (bentrokKelas) {
        const pembuat = bentrokKelas.asistenNama ? `${bentrokKelas.asistenNama} sudah` : 'Sudah ada yang';
        return `${pembuat} membuat sesi ${bentrokKelas.praktikum} ${bentrokKelas.kelasLab} pukul ${bentrokKelas.jamMulai}–${bentrokKelas.jamSelesai}. Sesi itu juga tampil di Beranda-mu; pilih jam lain.`;
      }
      // Lab tidak boleh dipakai dua sesi di jam yang tumpang tindih (termasuk sesi asisten lain).
      const bentrok = cariBentrokLab(semuaSesi, rencana, sessionId);
      if (bentrok) {
        const pemilik = bentrok.asistenNama ? ` (${bentrok.asistenNama})` : '';
        return `${currentLab?.namaLab ?? 'Lab'} sudah dipakai ${bentrok.praktikum} ${bentrok.kelasLab} pukul ${bentrok.jamMulai}–${bentrok.jamSelesai}${pemilik}. Pilih jam atau lab lain.`;
      }
    }
    if (l === 3 && pesertaIds.length === 0) {
      return 'Pilih minimal satu praktikan sebagai peserta';
    }
    return null;
  }

  function handleLanjut() {
    const err = validasiLangkah(langkah);
    if (err) {
      setError(err);
      tampilkanToast(err, 'error', 'Periksa isian sesi');
      return;
    }
    setError(null);
    setLangkah((l) => Math.min(3, l + 1) as Langkah);
  }

  async function handleSave() {
    if (isSubmittingRef.current || loading) return;

    // Cek ulang semua langkah; bila ada yang salah, kembali ke langkah tersebut.
    for (const l of [1, 2, 3] as Langkah[]) {
      const err = validasiLangkah(l);
      if (err) {
        setError(err);
        setLangkah(l);
        tampilkanToast(err, 'error', 'Periksa isian sesi');
        return;
      }
    }

    isSubmittingRef.current = true;
    setLoading(true);
    setError(null);

    const tanggalStr = dateToYmd(tanggalDate);
    const jamMulaiStr = timeToHm(jamMulaiDate);
    const jamSelesaiStr = timeToHm(jamSelesaiDate);

    const payload = {
      praktikum: praktikum.trim(),
      labId,
      kelasLab: kelasLab.trim(),
      tanggal: tanggalStr,
      jamMulai: jamMulaiStr,
      jamSelesai: jamSelesaiStr,
      pesertaIds,
      // Matkul & Kelas: tautan ke kelas; hak kelola sesi dibaca dari pengampu kelas ini.
      ...((kelasTerpilih?.id ?? initial?.kelasId) ? { kelasId: kelasTerpilih?.id ?? initial?.kelasId } : {}),
    };

    try {
      if (isEdit && sessionId) {
        await updateSession(sessionId, payload);

        // SRS 5.4: Picu notifikasi jadwal_berubah jika tanggal, jam, atau lab diubah
        const isChanged =
          initial?.tanggal !== tanggalStr ||
          initial?.jamMulai !== jamMulaiStr ||
          initial?.jamSelesai !== jamSelesaiStr ||
          initial?.labId !== labId;

        if (isChanged) {
          const pesan = pesanJadwalBerubah(
            {
              id: sessionId,
              praktikum: payload.praktikum,
              kelasLab: payload.kelasLab,
              tanggal: payload.tanggal,
              jamMulai: payload.jamMulai,
              jamSelesai: payload.jamSelesai,
              pesertaIds: payload.pesertaIds,
            },
            currentLab?.namaLab
          );
          // Jangan await blocking agar navigasi tetap instan
          kirimNotifikasi(pesan).catch((err) =>
            Logger.error('FCM', 'NOTIF_JADWAL_BERUBAH', err)
          );
        }
        tampilkanToast(
          isChanged
            ? 'Peserta diberi tahu lewat notifikasi karena jadwal berubah.'
            : 'Data sesi praktikum sudah diperbarui.',
          'sukses',
          'Perubahan disimpan'
        );
      } else {
        await createSession(payload, sayaAslab ? { id: pengajarId, nama: pengajarNama } : undefined);
        tampilkanToast('Sesi siap dibuka sesuai jadwal.', 'sukses', 'Sesi praktikum dibuat');
      }

      router.back();
    } catch (e: unknown) {
      Logger.error('FIRESTORE', 'SAVE_SESSION', e);
      const pesan = getAuthErrorMessage(e);
      setError(pesan);
      tampilkanToast(pesan, 'error', 'Sesi gagal disimpan');
    } finally {
      setLoading(false);
      isSubmittingRef.current = false;
    }
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={{ flex: 1 }}>
      <Screen
        withTabBar={false}
        header={
          <TopBar
            title={isEdit ? 'Ubah Sesi Praktikum' : 'Tambah Sesi Praktikum'}
            back
            fallback="/jadwal"
          />
        }>
        <View style={styles.formContainer}>
          <ProgresLangkah langkah={langkah} />

          {/* Langkah 1: Informasi Sesi */}
          {langkah === 1 ? (
          <GlassCard style={styles.card}>
            <Text style={styles.cardSectionHeader}>Informasi Sesi</Text>

            {tanpaKelasDiampu && !isEdit ? (
              <Text style={styles.kelasInfo}>
                Kamu belum mengampu kelas mana pun. Minta aslab menambahkanmu di Matkul &amp; Kelas.
              </Text>
            ) : null}

            <SelectField
              label="Nama Praktikum"
              value={praktikum}
              options={opsiPraktikumForm}
              onSelect={(nama) => {
                setPraktikum(nama);
                // Kelas yang tidak diampu di matkul baru dikosongkan.
                const boleh = opsiKelas.kelasPer(nama);
                if (boleh !== null && kelasLab && !boleh.includes(kelasLab)) {
                  setKelasLab('');
                  setPesertaIds([]);
                }
                if (error) setError(null);
              }}
              error={Boolean(error && !praktikum.trim())}
            />

            <View>
              <SelectField
                label="Kelas"
                value={kelasLab}
                options={opsiKelasForm}
                onSelect={pilihKelas}
                error={Boolean(error && !kelasLab)}
              />
              {kelasLab ? (
                <Text style={styles.kelasInfo}>
                  {jumlahAnggotaKelas} praktikan kelas {kelasLab} otomatis jadi peserta
                  {kelasTerpilih && kelasTerpilih.asprakIds.length > 1
                    ? ` · diampu ${kelasTerpilih.asprakIds.length} asprak`
                    : ''}
                </Text>
              ) : null}
            </View>

            {/* Aslab: pilih asprak yang mengajar sesi ini (bawaan: pengampu pertama kelas). */}
            {sayaAslab && !isEdit && kelasLab ? (
              <View>
                <SelectField
                  label="Asprak Pengajar"
                  value={pengajarId}
                  options={opsiPengajar}
                  onSelect={(id) => {
                    setPengajarDipilih(id);
                    if (error) setError(null);
                  }}
                />
                <Text style={styles.kelasInfo}>
                  {kelasTerpilih && kelasTerpilih.asprakIds.length > 0
                    ? 'Sesi tampil di Beranda asprak ini dan semua pengampu kelasnya.'
                    : 'Kelas ini belum punya asprak; atur di Matkul & Kelas atau ajar sendiri.'}
                </Text>
              </View>
            ) : null}
          </GlassCard>
          ) : null}

          {/* Langkah 2: Waktu & Laboratorium */}
          {langkah === 2 ? (
          <GlassCard style={styles.card}>
            <Text style={styles.cardSectionHeader}>Waktu &amp; Laboratorium</Text>

            {/* SelectField Laboratorium dari Koleksi labs */}
            <View>
              <SelectField
                label="Laboratorium"
                value={labId}
                options={labOptions}
                onSelect={(val) => {
                  setLabIdState(val);
                  if (error) setError(null);
                }}
                error={Boolean(error && !labId)}
              />
              <View style={styles.labSubInfo}>
                <Text style={styles.labRadiusText}>
                  Radius presensi:{' '}
                  <Text style={{ fontWeight: '700', color: Palette.primary }}>
                    {currentLab ? `${currentLab.radiusMeter} m` : '50 m'}
                  </Text>
                </Text>
                {/* SRS 5.3: Kelola Lab hanya untuk aslab. */}
                {isAslabLike(currentUser?.role) ? (
                  <Pressable
                    onPress={() => router.push('/kelola-lab' as Href)}
                    style={styles.manageLabLink}
                  >
                    <Ionicons name="map-outline" size={13} color={Palette.primary} />
                    <Text style={styles.manageLabLinkText}>Kelola lokasi lab</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>

            {/* SRS4-02: Pemilih tanggal dengan navigasi bulan & tahun bebas mundur-maju */}
            <YearExpandDateField
              label="Tanggal Pelaksanaan"
              value={tanggalDate}
              minimumDate={hariIniAwal}
              onChange={(d) => {
                setTanggalDate(d);
                if (error) setError(null);
              }}
            />

            {/* DateTimeField Jam Mulai & Jam Selesai Berdampingan */}
            <View style={styles.timeRow}>
              <View style={{ flex: 1 }}>
                <DateTimeField
                  label="Jam Mulai"
                  mode="time"
                  value={jamMulaiDate}
                  onChange={(d) => {
                    setJamMulaiDate(d);
                    if (error) setError(null);
                  }}
                />
              </View>
              <View style={{ flex: 1 }}>
                <DateTimeField
                  label="Jam Selesai"
                  mode="time"
                  value={jamSelesaiDate}
                  onChange={(d) => {
                    setJamSelesaiDate(d);
                    if (error) setError(null);
                  }}
                />
              </View>
            </View>
            <Text style={styles.kelasInfo}>
              Jam operasional lab {JAM_BUKA_LAB}–{JAM_TUTUP_LAB}. Waktu yang sudah lewat tidak bisa dipilih.
            </Text>
          </GlassCard>
          ) : null}

          {/* Langkah 3: Pemilihan Peserta + ringkasan sebelum disimpan */}
          {langkah === 3 ? (
          <>
          <GlassCard style={styles.card}>
            <View style={styles.pesertaHeaderRow}>
              <View>
                <Text style={styles.cardSectionHeader}>Peserta Praktikum</Text>
                <Text style={styles.pesertaCounter}>
                  {pesertaIds.length} praktikan terpilih
                  {kelasLab ? ` · otomatis dari kelas ${kelasLab}` : ''}
                </Text>
              </View>
              <View style={styles.pesertaActionButtons}>
                <Pressable
                  onPress={handleSelectAllPeserta}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.tombolKecil, styles.tombolKecilIsi, pressed && { opacity: 0.7 }]}>
                  <Text style={styles.tombolKecilTeks}>Pilih Semua</Text>
                </Pressable>
                <Pressable
                  onPress={handleResetPeserta}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.tombolKecil, pressed && { opacity: 0.7 }]}>
                  <Text style={styles.tombolKecilTeks}>Reset</Text>
                </Pressable>
              </View>
            </View>

            <TextField
              label="Cari Praktikan"
              value={searchPraktikan}
              onChangeText={(teks) => {
                setSearchPraktikan(teks);
                setHalamanPeserta(0);
              }}
              placeholder="Cari nama atau NIM praktikan…"
            />

            {filteredPraktikan.length === 0 ? (
              <Text style={styles.emptyPraktikanText}>
                {praktikanList.length === 0
                  ? 'Belum ada data praktikan di sistem.'
                  : 'Tidak ada praktikan yang cocok dengan pencarian.'}
              </Text>
            ) : (
              <View style={styles.tabel}>
                <View style={styles.tabelHeader}>
                  <View style={styles.tabelKolomCek} />
                  <Text style={[styles.tabelJudul, styles.tabelKolomNama]}>Nama</Text>
                  <Text style={[styles.tabelJudul, styles.tabelKolomKelas]}>Kelas</Text>
                  <Text style={[styles.tabelJudul, styles.tabelKolomNim]}>NIM</Text>
                </View>
                {pesertaHalamanIni.map((p) => {
                  const selected = pesertaIds.includes(p.id);
                  return (
                    <Pressable
                      key={p.id}
                      onPress={() => togglePeserta(p.id)}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: selected }}
                      accessibilityLabel={`${p.nama}, NIM ${p.nim}`}
                      style={({ pressed }) => [
                        styles.tabelBaris,
                        selected && styles.tabelBarisTerpilih,
                        pressed && { opacity: 0.7 },
                      ]}>
                      <View style={styles.tabelKolomCek}>
                        <View style={[styles.kotakCek, selected && styles.kotakCekAktif]}>
                          {selected ? <Ionicons name="checkmark" size={14} color="#FFFFFF" /> : null}
                        </View>
                      </View>
                      <Text style={[styles.tabelTeks, styles.tabelKolomNama]} numberOfLines={1}>
                        {p.nama}
                      </Text>
                      <Text style={[styles.tabelTeksNim, styles.tabelKolomKelas]} numberOfLines={1}>
                        {p.kelas ?? '–'}
                      </Text>
                      <Text style={[styles.tabelTeksNim, styles.tabelKolomNim]} numberOfLines={1}>
                        {p.nim}
                      </Text>
                    </Pressable>
                  );
                })}
                {jumlahHalaman > 1 ? (
                  <View style={styles.paginasi}>
                    <Pressable
                      onPress={() => setHalamanPeserta(Math.max(0, halamanAktif - 1))}
                      disabled={halamanAktif === 0}
                      accessibilityRole="button"
                      style={[styles.tombolHalaman, halamanAktif === 0 && styles.tombolHalamanMati]}>
                      <Ionicons name="chevron-back" size={16} color={Palette.text} />
                    </Pressable>
                    <Text style={styles.teksHalaman}>
                      {halamanAktif * PESERTA_PER_HALAMAN + 1}–
                      {Math.min((halamanAktif + 1) * PESERTA_PER_HALAMAN, filteredPraktikan.length)} dari{' '}
                      {filteredPraktikan.length}
                    </Text>
                    <Pressable
                      onPress={() => setHalamanPeserta(Math.min(jumlahHalaman - 1, halamanAktif + 1))}
                      disabled={halamanAktif >= jumlahHalaman - 1}
                      accessibilityRole="button"
                      style={[
                        styles.tombolHalaman,
                        halamanAktif >= jumlahHalaman - 1 && styles.tombolHalamanMati,
                      ]}>
                      <Ionicons name="chevron-forward" size={16} color={Palette.text} />
                    </Pressable>
                  </View>
                ) : null}
              </View>
            )}
          </GlassCard>

          <View style={styles.ringkasan}>
            <Text style={styles.ringkasanJudul}>Ringkasan</Text>
            <Text style={styles.ringkasanTeks}>
              <Text style={styles.ringkasanTebal}>{praktikum.trim() || '—'}</Text> ·{' '}
              {kelasLab.trim() || '—'}
            </Text>
            <Text style={styles.ringkasanTeks}>
              {formatTanggalSingkat(dateToYmd(tanggalDate))}, {timeToHm(jamMulaiDate)}–
              {timeToHm(jamSelesaiDate)} · {currentLab?.namaLab ?? '—'}
            </Text>
            <Text style={styles.ringkasanTeks}>{pesertaIds.length} praktikan terpilih</Text>
          </View>
          </>
          ) : null}

          {/* Navigasi langkah: Kembali / Lanjut, lalu Simpan di langkah terakhir */}
          <View style={styles.navLangkah}>
            <Pressable
              onPress={() => setLangkah((l) => Math.max(1, l - 1) as Langkah)}
              disabled={langkah === 1 || loading}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.tombolKembali,
                langkah === 1 && styles.tombolMati,
                pressed && { opacity: 0.7 },
              ]}>
              <Text style={styles.tombolKembaliTeks}>Kembali</Text>
            </Pressable>
            <Pressable
              onPress={langkah < 3 ? handleLanjut : handleSave}
              disabled={loading}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.tombolLanjut,
                loading && styles.tombolMati,
                pressed && { opacity: 0.8 },
              ]}>
              <Text style={styles.tombolLanjutTeks}>
                {langkah < 3
                  ? 'Lanjut'
                  : loading
                    ? 'Menyimpan Sesi…'
                    : isEdit
                      ? 'Simpan Perubahan'
                      : 'Buat Sesi'}
              </Text>
            </Pressable>
          </View>
        </View>
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  loadingCard: {
    padding: 32,
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    color: Palette.textSecondary,
    fontSize: 14,
  },
  formContainer: {
    gap: 16,
    paddingBottom: 24,
  },
  card: {
    padding: 18,
    borderRadius: 24,
    gap: 14,
  },
  cardSectionHeader: {
    fontSize: 16,
    fontWeight: '700',
    color: Palette.text,
  },
  labSubInfo: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 4,
    marginTop: 6,
  },
  labRadiusText: {
    fontSize: 12,
    color: Palette.textSecondary,
  },
  manageLabLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  manageLabLinkText: {
    fontSize: 12,
    fontWeight: '600',
    color: Palette.primary,
  },
  timeRow: {
    flexDirection: 'row',
    gap: 12,
  },
  // Judul + jumlah di atas, tombol Pilih Semua/Reset di bawahnya supaya tidak terpotong di HP sempit.
  pesertaHeaderRow: {
    alignItems: 'flex-start',
    gap: 10,
  },
  pesertaCounter: {
    fontSize: 12,
    color: Palette.textSecondary,
    marginTop: 2,
  },
  pesertaActionButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  // Tombol kecil berlatar supaya jelas bisa diketuk.
  tombolKecil: {
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  tombolKecilIsi: {
    backgroundColor: Palette.lavender,
    borderColor: Palette.lavender,
  },
  tombolKecilTeks: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.text,
  },
  emptyPraktikanText: {
    color: Palette.textMuted,
    fontSize: 13,
    paddingVertical: 8,
  },
  tabel: {
    borderColor: Palette.border,
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
  },
  tabelHeader: {
    alignItems: 'center',
    backgroundColor: Palette.lavender,
    flexDirection: 'row',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  tabelJudul: {
    color: Palette.textSecondary,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  tabelBaris: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderTopColor: Palette.border,
    borderTopWidth: 1,
    flexDirection: 'row',
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  tabelBarisTerpilih: {
    backgroundColor: '#F7F6FB',
  },
  tabelKolomCek: {
    width: 32,
  },
  tabelKolomNama: {
    flex: 1,
    paddingRight: 8,
  },
  tabelKolomKelas: {
    textAlign: 'center',
    width: 38,
  },
  tabelKolomNim: {
    textAlign: 'right',
    width: 112,
  },
  kelasInfo: {
    color: Palette.textSecondary,
    fontSize: 12,
    marginTop: 6,
    paddingHorizontal: 4,
  },
  tabelTeks: {
    color: Palette.text,
    fontSize: 14,
    fontWeight: '500',
  },
  tabelTeksNim: {
    color: Palette.textSecondary,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  kotakCek: {
    alignItems: 'center',
    borderColor: 'rgba(110, 90, 150, 0.45)',
    borderRadius: 6,
    borderWidth: 1.5,
    height: 20,
    justifyContent: 'center',
    width: 20,
  },
  kotakCekAktif: {
    backgroundColor: Palette.ink,
    borderColor: Palette.ink,
  },
  paginasi: {
    alignItems: 'center',
    borderTopColor: Palette.border,
    borderTopWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  tombolHalaman: {
    alignItems: 'center',
    backgroundColor: Palette.lavender,
    borderRadius: 999,
    height: 32,
    justifyContent: 'center',
    width: 32,
  },
  tombolHalamanMati: {
    opacity: 0.35,
  },
  teksHalaman: {
    color: Palette.textSecondary,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  // Progres langkah (bulet-bulet), gaya sama dengan pelacak izin.
  progres: { gap: 6, paddingHorizontal: 4 },
  progresGaris: { flexDirection: 'row', alignItems: 'center' },
  progresSegmen: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  progresPenghubung: { flex: 1, height: 3, borderRadius: 999, backgroundColor: Palette.lavender },
  progresPenghubungAktif: { backgroundColor: Palette.primary },
  progresPenghubungKosong: { backgroundColor: 'transparent' },
  progresTitik: {
    alignItems: 'center',
    backgroundColor: Palette.lavender,
    borderRadius: 999,
    height: 24,
    justifyContent: 'center',
    width: 24,
  },
  progresTitikSelesai: { backgroundColor: Palette.primary },
  progresTitikAktif: { backgroundColor: '#FFFFFF', borderColor: Palette.primary, borderWidth: 2 },
  progresAngka: { fontSize: 11, fontWeight: '700', color: Palette.textMuted },
  progresAngkaAktif: { color: Palette.primary },
  progresLabelBaris: { flexDirection: 'row' },
  progresLabel: { flex: 1, fontSize: 11, fontWeight: '600', color: Palette.textMuted, textAlign: 'center' },
  progresLabelAktif: { color: Palette.text },

  ringkasan: {
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    borderRadius: 20,
    gap: 3,
    padding: 16,
  },
  ringkasanJudul: { fontSize: 13, fontWeight: '700', color: Palette.text, marginBottom: 2 },
  ringkasanTeks: { fontSize: 12, color: Palette.textSecondary, lineHeight: 18 },
  ringkasanTebal: { fontWeight: '700', color: Palette.text },

  navLangkah: { flexDirection: 'row', gap: 10, marginTop: 4 },
  tombolKembali: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderRadius: 999,
    borderWidth: 1,
    flex: 1,
    height: 56,
    justifyContent: 'center',
  },
  tombolKembaliTeks: { fontSize: 14, fontWeight: '700', color: Palette.text },
  tombolLanjut: {
    alignItems: 'center',
    backgroundColor: Palette.ink,
    borderRadius: 999,
    flex: 1.4,
    height: 56,
    justifyContent: 'center',
  },
  tombolLanjutTeks: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
  tombolMati: { opacity: 0.35 },
});

type Langkah = 1 | 2 | 3;
const LABEL_LANGKAH = ['Info', 'Waktu & lab', 'Peserta'];

/** Bulet progres form: langkah sebelumnya dicentang, langkah sekarang bertepi magenta. */
function ProgresLangkah({ langkah }: { langkah: Langkah }) {
  return (
    <View
      style={styles.progres}
      accessibilityLabel={`Langkah ${langkah} dari 3: ${LABEL_LANGKAH[langkah - 1]}`}>
      <View style={styles.progresGaris}>
        {LABEL_LANGKAH.map((label, i) => {
          const no = i + 1;
          const selesai = no < langkah;
          const aktif = no === langkah;
          return (
            <View key={label} style={styles.progresSegmen}>
              <View
                style={[
                  styles.progresPenghubung,
                  i === 0 && styles.progresPenghubungKosong,
                  i > 0 && no <= langkah ? styles.progresPenghubungAktif : null,
                ]}
              />
              <View
                style={[
                  styles.progresTitik,
                  selesai && styles.progresTitikSelesai,
                  aktif && styles.progresTitikAktif,
                ]}>
                {selesai ? (
                  <Ionicons name="checkmark" size={13} color="#FFFFFF" />
                ) : (
                  <Text style={[styles.progresAngka, aktif && styles.progresAngkaAktif]}>{no}</Text>
                )}
              </View>
              <View
                style={[
                  styles.progresPenghubung,
                  i === LABEL_LANGKAH.length - 1 && styles.progresPenghubungKosong,
                  i < LABEL_LANGKAH.length - 1 && no + 1 <= langkah
                    ? styles.progresPenghubungAktif
                    : null,
                ]}
              />
            </View>
          );
        })}
      </View>
      <View style={styles.progresLabelBaris}>
        {LABEL_LANGKAH.map((label, i) => (
          <Text key={label} style={[styles.progresLabel, i + 1 <= langkah && styles.progresLabelAktif]}>
            {label}
          </Text>
        ))}
      </View>
    </View>
  );
}

const HARI_SINGKAT = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'] as const;
const NAMA_BULAN = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
] as const;
const BULAN_PENDEK = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
] as const;
const BARIS_INDEKS_BULAN = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [9, 10, 11],
] as const;
const TINGGI_ISI_KALENDER_MODAL = 276;

type PickerViewMode = 'days' | 'months' | 'years';

interface ModalCalendarCell {
  date: Date;
  ymd: string;
  day: number;
  inMonth: boolean;
  disabled: boolean;
}

function getSeninAwal(date: Date): Date {
  const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = copy.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  copy.setDate(copy.getDate() + diff);
  return copy;
}

function potongBaris<T>(items: readonly T[], ukuran: number): T[][] {
  const hasil: T[][] = [];
  for (let i = 0; i < items.length; i += ukuran) {
    hasil.push(items.slice(i, i + ukuran));
  }
  return hasil;
}

/**
 * SRS4-02: Pemilih tanggal sesi bergaya Google Calendar dengan ukuran terkunci:
 * - Klik pil Bulan -> muncul Grid 12 Bulan (Jan-Des) tanpa ubah tinggi modal
 * - Klik pil Tahun -> muncul Grid 12 Tahun tanpa ubah tinggi modal
 */
function YearExpandDateField({
  label,
  value,
  minimumDate,
  onChange,
}: {
  label: string;
  value: Date;
  minimumDate?: Date;
  onChange: (date: Date) => void;
}) {
  const [visible, setVisible] = useState(false);
  const [mode, setMode] = useState<PickerViewMode>('days');
  const [cursor, setCursor] = useState<Date>(() => new Date(value));
  const [yearPageStart, setYearPageStart] = useState<number>(() => value.getFullYear() - 2);

  const minYmd = minimumDate ? dateToYmd(minimumDate) : undefined;
  const minYear = minimumDate ? minimumDate.getFullYear() : undefined;
  const minMonth = minimumDate ? minimumDate.getMonth() : undefined;
  const selectedYmd = dateToYmd(value);
  const todayYmdStr = dateToYmd(new Date());

  const currentYear = cursor.getFullYear();
  const currentMonth = cursor.getMonth();

  const yearRows = useMemo<number[][]>(() => {
    const list = Array.from({ length: 12 }, (_, idx) => yearPageStart + idx);
    return potongBaris(list, 3);
  }, [yearPageStart]);

  // Selalu 42 sel (6 baris x 7 kolom) supaya tinggi modal tidak loncat antar-bulan
  const calendarWeekRows = useMemo<ModalCalendarCell[][]>(() => {
    const first = new Date(currentYear, currentMonth, 1);
    const startMonday = getSeninAwal(first);
    const cells = Array.from({ length: 42 }, (_, idx) => {
      const d = new Date(startMonday);
      d.setDate(startMonday.getDate() + idx);
      const ymd = dateToYmd(d);
      return {
        date: d,
        ymd,
        day: d.getDate(),
        inMonth: d.getMonth() === currentMonth,
        disabled: Boolean(minYmd && ymd < minYmd),
      };
    });
    return potongBaris(cells, 7);
  }, [currentYear, currentMonth, minYmd]);

  const displayLabel = value.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  function openModal() {
    setCursor(new Date(value));
    setYearPageStart(value.getFullYear() - 2);
    setMode('days');
    setVisible(true);
  }

  function handleStepArrow(delta: -1 | 1) {
    if (mode === 'years') {
      setYearPageStart((prev) => prev + delta * 12);
      return;
    }
    if (mode === 'months') {
      const next = new Date(cursor);
      next.setFullYear(currentYear + delta, currentMonth, 1);
      setCursor(next);
      return;
    }
    const next = new Date(cursor);
    next.setMonth(currentMonth + delta, 1);
    setCursor(next);
  }

  function handleChooseMonth(monthIdx: number) {
    const next = new Date(cursor);
    next.setFullYear(currentYear, monthIdx, 1);
    setCursor(next);
    setMode('days');
  }

  function handleChooseYear(yr: number) {
    const next = new Date(cursor);
    const adjustedMonth =
      minYear !== undefined && minMonth !== undefined && yr === minYear && currentMonth < minMonth
        ? minMonth
        : currentMonth;
    next.setFullYear(yr, adjustedMonth, 1);
    setCursor(next);
    setMode('days');
  }

  return (
    <View style={pickerStyles.fieldWrap}>
      <Text style={pickerStyles.fieldLabel}>{label}</Text>
      <Pressable
        onPress={openModal}
        accessibilityRole="button"
        accessibilityLabel={`Pilih ${label}`}
        style={({ pressed }) => [pickerStyles.pillButton, pressed && { opacity: 0.75 }]}>
        <Text style={pickerStyles.pillText}>{displayLabel}</Text>
        <Ionicons name="calendar-outline" size={20} color={Palette.textSecondary} />
      </Pressable>

      <Modal visible={visible} transparent animationType="fade" onRequestClose={() => setVisible(false)}>
        <View style={pickerStyles.backdrop}>
          <View style={pickerStyles.sheet}>
            <View style={pickerStyles.headerRow}>
              <Text style={pickerStyles.sheetTitle}>Pilih Tanggal Sesi</Text>
              <Pressable onPress={() => setVisible(false)} hitSlop={8}>
                <Ionicons name="close-circle" size={26} color={Palette.textSecondary} />
              </Pressable>
            </View>

            {/* Baris Pemilih Bulan & Tahun dengan lebar pil tetap */}
            <View style={pickerStyles.selectorBar}>
              <View style={pickerStyles.selectorLeft}>
                <Pressable
                  onPress={() => setMode((prev) => (prev === 'months' ? 'days' : 'months'))}
                  accessibilityRole="button"
                  accessibilityLabel="Pilih bulan"
                  style={[
                    pickerStyles.selectorPill,
                    pickerStyles.monthSelectorPill,
                    mode === 'months' && pickerStyles.selectorPillActive,
                  ]}>
                  <Text
                    numberOfLines={1}
                    style={[
                      pickerStyles.selectorPillText,
                      mode === 'months' && pickerStyles.selectorPillTextActive,
                    ]}>
                    {NAMA_BULAN[currentMonth]}
                  </Text>
                  <Ionicons
                    name={mode === 'months' ? 'chevron-up' : 'chevron-down'}
                    size={15}
                    color={mode === 'months' ? '#FFFFFF' : Palette.ink}
                  />
                </Pressable>

                <Pressable
                  onPress={() => {
                    if (mode === 'years') {
                      setMode('days');
                    } else {
                      setYearPageStart(currentYear - 2);
                      setMode('years');
                    }
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Pilih tahun"
                  style={[
                    pickerStyles.selectorPill,
                    pickerStyles.yearSelectorPill,
                    mode === 'years' && pickerStyles.selectorPillActive,
                  ]}>
                  <Text
                    numberOfLines={1}
                    style={[
                      pickerStyles.selectorPillText,
                      pickerStyles.tabularText,
                      mode === 'years' && pickerStyles.selectorPillTextActive,
                    ]}>
                    {currentYear}
                  </Text>
                  <Ionicons
                    name={mode === 'years' ? 'chevron-up' : 'chevron-down'}
                    size={15}
                    color={mode === 'years' ? '#FFFFFF' : Palette.ink}
                  />
                </Pressable>
              </View>

              <View style={pickerStyles.arrowGroup}>
                <Pressable
                  onPress={() => handleStepArrow(-1)}
                  accessibilityLabel="Sebelumnya"
                  style={pickerStyles.iconStep}>
                  <Ionicons name="chevron-back" size={18} color={Palette.ink} />
                </Pressable>
                <Pressable
                  onPress={() => handleStepArrow(1)}
                  accessibilityLabel="Berikutnya"
                  style={pickerStyles.iconStep}>
                  <Ionicons name="chevron-forward" size={18} color={Palette.ink} />
                </Pressable>
              </View>
            </View>

            {/* Kontainer isi kalender dengan tinggi tetap untuk semua mode */}
            <View style={pickerStyles.calendarBody}>
              {mode === 'months' ? (
                <View style={pickerStyles.choiceGrid}>
                  {BARIS_INDEKS_BULAN.map((row, rIdx) => (
                    <View key={`m-row-${rIdx}`} style={pickerStyles.choiceRow}>
                      {row.map((idx) => {
                        const active = idx === currentMonth;
                        const monthDisabled = Boolean(
                          minYear !== undefined &&
                            minMonth !== undefined &&
                            currentYear === minYear &&
                            idx < minMonth,
                        );
                        return (
                          <Pressable
                            key={BULAN_PENDEK[idx]}
                            disabled={monthDisabled}
                            onPress={() => handleChooseMonth(idx)}
                            style={[
                              pickerStyles.choiceCell,
                              active && pickerStyles.choiceCellActive,
                              monthDisabled && pickerStyles.cellDisabled,
                            ]}>
                            <Text
                              style={[
                                pickerStyles.choiceCellText,
                                active && pickerStyles.choiceCellTextActive,
                              ]}>
                              {BULAN_PENDEK[idx]}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  ))}
                </View>
              ) : mode === 'years' ? (
                <View style={pickerStyles.choiceGrid}>
                  {yearRows.map((row, rIdx) => (
                    <View key={`y-row-${rIdx}`} style={pickerStyles.choiceRow}>
                      {row.map((yr) => {
                        const active = yr === currentYear;
                        const yearDisabled = Boolean(minYear !== undefined && yr < minYear);
                        return (
                          <Pressable
                            key={yr}
                            disabled={yearDisabled}
                            onPress={() => handleChooseYear(yr)}
                            style={[
                              pickerStyles.choiceCell,
                              active && pickerStyles.choiceCellActive,
                              yearDisabled && pickerStyles.cellDisabled,
                            ]}>
                            <Text
                              style={[
                                pickerStyles.choiceCellText,
                                pickerStyles.tabularText,
                                active && pickerStyles.choiceCellTextActive,
                              ]}>
                              {yr}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  ))}
                </View>
              ) : (
                <View style={pickerStyles.daysWrap}>
                  <View style={pickerStyles.dayLabels}>
                    {HARI_SINGKAT.map((h) => (
                      <View key={h} style={pickerStyles.dayLabelCol}>
                        <Text style={pickerStyles.dayLabelText}>{h}</Text>
                      </View>
                    ))}
                  </View>

                  <View style={pickerStyles.weeksWrap}>
                    {calendarWeekRows.map((week, wIdx) => (
                      <View key={`wk-${wIdx}`} style={pickerStyles.weekRow}>
                        {week.map((cell) => {
                          const isSelected = cell.ymd === selectedYmd;
                          const isToday = cell.ymd === todayYmdStr;
                          return (
                            <Pressable
                              key={cell.ymd}
                              disabled={cell.disabled}
                              onPress={() => {
                                onChange(cell.date);
                                setVisible(false);
                              }}
                              style={[
                                pickerStyles.dayCol,
                                cell.disabled && pickerStyles.cellDisabled,
                              ]}>
                              <View
                                style={[
                                  pickerStyles.dayCircle,
                                  isSelected && pickerStyles.cellSelected,
                                  !isSelected && isToday && pickerStyles.cellToday,
                                ]}>
                                <Text
                                  style={[
                                    pickerStyles.cellText,
                                    pickerStyles.tabularText,
                                    !cell.inMonth && pickerStyles.cellTextOutside,
                                    isSelected && pickerStyles.cellTextSelected,
                                  ]}>
                                  {cell.day}
                                </Text>
                              </View>
                            </Pressable>
                          );
                        })}
                      </View>
                    ))}
                  </View>
                </View>
              )}
            </View>

            <View style={pickerStyles.footerRow}>
              <Pressable
                onPress={() => {
                  const now = new Date();
                  now.setHours(0, 0, 0, 0);
                  setCursor(now);
                  setMode('days');
                  onChange(now);
                  setVisible(false);
                }}
                style={pickerStyles.todayBtn}>
                <Text style={pickerStyles.todayBtnText}>Hari Ini</Text>
              </Pressable>
              <Pressable onPress={() => setVisible(false)} style={pickerStyles.closeBtn}>
                <Text style={pickerStyles.closeBtnText}>Tutup</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const pickerStyles = StyleSheet.create({
  fieldWrap: { gap: 6, marginBottom: 12 },
  fieldLabel: { color: Palette.textSecondary, fontSize: 12, marginLeft: 16 },
  pillButton: {
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.85)',
    borderColor: Palette.border,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    height: 52,
    justifyContent: 'space-between',
    paddingHorizontal: 20,
  },
  pillText: { color: Palette.text, fontSize: 15, fontWeight: '500' },
  backdrop: {
    backgroundColor: 'rgba(20, 14, 36, 0.48)',
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#F7F6FB',
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    gap: 14,
    paddingBottom: 32,
    paddingHorizontal: 20,
    paddingTop: 20,
  },
  headerRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  sheetTitle: { color: Palette.text, fontSize: 18, fontWeight: '700' },
  selectorBar: {
    alignItems: 'center',
    flexDirection: 'row',
    height: 38,
    justifyContent: 'space-between',
  },
  selectorLeft: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  selectorPill: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    height: 36,
    justifyContent: 'space-between',
    paddingHorizontal: 13,
  },
  monthSelectorPill: {
    width: 124,
  },
  yearSelectorPill: {
    width: 80,
  },
  selectorPillActive: {
    backgroundColor: Palette.ink,
    borderColor: Palette.ink,
  },
  selectorPillText: {
    color: Palette.ink,
    fontSize: 14,
    fontWeight: '700',
  },
  selectorPillTextActive: {
    color: '#FFFFFF',
  },
  tabularText: {
    fontVariant: ['tabular-nums'],
  },
  arrowGroup: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  iconStep: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderRadius: 999,
    borderWidth: 1,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  calendarBody: {
    height: TINGGI_ISI_KALENDER_MODAL,
  },
  choiceGrid: {
    flex: 1,
    gap: 10,
    justifyContent: 'space-between',
  },
  choiceRow: {
    flex: 1,
    flexDirection: 'row',
    gap: 10,
  },
  choiceCell: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderRadius: 14,
    borderWidth: 1,
    flex: 1,
    justifyContent: 'center',
  },
  choiceCellActive: {
    backgroundColor: Palette.ink,
    borderColor: Palette.ink,
  },
  choiceCellText: {
    color: Palette.text,
    fontSize: 14,
    fontWeight: '600',
  },
  choiceCellTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  daysWrap: {
    flex: 1,
  },
  dayLabels: {
    alignItems: 'center',
    flexDirection: 'row',
    height: 20,
    marginBottom: 4,
  },
  dayLabelCol: {
    alignItems: 'center',
    flex: 1,
  },
  dayLabelText: {
    color: Palette.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  weeksWrap: {
    flex: 1,
    justifyContent: 'space-between',
  },
  weekRow: {
    alignItems: 'center',
    flexDirection: 'row',
    height: 40,
  },
  dayCol: {
    alignItems: 'center',
    flex: 1,
    height: 40,
    justifyContent: 'center',
  },
  dayCircle: {
    alignItems: 'center',
    borderColor: 'transparent',
    borderRadius: 18,
    borderWidth: 1.5,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  cellSelected: {
    backgroundColor: Palette.primary,
    borderColor: Palette.primary,
  },
  cellToday: {
    borderColor: Palette.primary,
  },
  cellDisabled: { opacity: 0.25 },
  cellText: { color: Palette.text, fontSize: 14, fontWeight: '600' },
  cellTextOutside: { color: Palette.textMuted, opacity: 0.45 },
  cellTextSelected: { color: '#FFFFFF', fontWeight: '700' },
  footerRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  todayBtn: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderRadius: 999,
    borderWidth: 1,
    flex: 1,
    height: 48,
    justifyContent: 'center',
  },
  todayBtnText: { color: Palette.text, fontSize: 14, fontWeight: '700' },
  closeBtn: {
    alignItems: 'center',
    backgroundColor: Palette.ink,
    borderRadius: 999,
    flex: 1.3,
    height: 48,
    justifyContent: 'center',
  },
  closeBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
});
