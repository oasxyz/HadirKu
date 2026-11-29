import * as Location from 'expo-location';
import { router, type Href } from 'expo-router';
import React, { useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, StyleSheet, Text, View } from 'react-native';

import { LembarBawah } from '@/components/dashboard/lembar-bawah';
import { MiniLab } from '@/components/dashboard/ilustrasi-dashboard';
import { IlustrasiLab, IlustrasiPapanKlip } from '@/components/ilustrasi';
import { KartuKosong } from '@/components/kartu-kosong';
import {
  GarisMagenta,
  Isian,
  JudulBagian,
  KartuFitur,
  KartuKaca,
  KeteranganKecil,
  PetaRadius,
  Pil,
  PilihSegmen,
  Preset,
  Stepper,
  TombolKecil,
  UbinAksi,
} from '@/components/kelola/bagian-kelola';
import { GridKelas } from '@/components/matkul/lembar-matkul';
import { TombolTebal } from '@/components/matkul/popup-konfirmasi';
import { namaLabSingkat } from '@/components/peta/aktivitas-lab';
import { useToast } from '@/components/toast';
import { EmptyNote, formatRupiah, GlassCard, Screen, TopBar } from '@/components/ui';
import { Palette } from '@/constants/theme';
import { useCurrentUser } from '@/context/auth-context';
import {
  DEFAULT_DENDA_NOMINAL,
  DEFAULT_GRACE_PERIOD_MENIT,
  slugLabId,
  useLabs,
  type LabDetail,
} from '@/hooks/use-labs';
import { isAslabLike } from '@/types';
import { Logger } from '@/utils/logger';

// Koordinat referensi Lab FSM UNDIP (Lantai 2 Gedung E)
const UNDIP_LAB_COORDS = {
  latitude: -7.0482375,
  longitude: 110.440765625,
  name: 'Lab FSM Undip (Gedung E Lt 2)',
};

const PRESET_RADIUS = [30, 50, 75, 100] as const;
const PRESET_GRACE = [10, 15, 20, 30] as const;
const PRESET_DENDA = [5000, 10000, 15000, 25000] as const;

export default function KelolaLabScreen() {
  const user = useCurrentUser();
  const { labs, loading, error: labsError, createLab, updateLab, deleteLab } = useLabs();
  const { tampilkanToast } = useToast();

  // State pemilihan & form edit lab aktif
  const [selectedLabId, setSelectedLabId] = useState<string>('');
  const [namaInput, setNamaInput] = useState<string>('');
  const [deskripsiInput, setDeskripsiInput] = useState<string>('');
  const [latInput, setLatInput] = useState<string>('');
  const [lngInput, setLngInput] = useState<string>('');
  const [radiusInput, setRadiusInput] = useState<string>('60');
  const [graceInput, setGraceInput] = useState<string>(String(DEFAULT_GRACE_PERIOD_MENIT));
  const [dendaInput, setDendaInput] = useState<string>(String(DEFAULT_DENDA_NOMINAL));
  const [subKelasInput, setSubKelasInput] = useState<string[]>([]);

  const [fetchingGps, setFetchingGps] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [deleting, setDeleting] = useState<boolean>(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<boolean>(false);

  // State modal + Tambah Lab
  const [showCreateModal, setShowCreateModal] = useState<boolean>(false);
  const [newNama, setNewNama] = useState<string>('');
  const [newDeskripsi, setNewDeskripsi] = useState<string>('');
  const [newLat, setNewLat] = useState<string>(String(UNDIP_LAB_COORDS.latitude));
  const [newLng, setNewLng] = useState<string>(String(UNDIP_LAB_COORDS.longitude));
  const [newRadius, setNewRadius] = useState<string>('60');
  const [newGrace, setNewGrace] = useState<string>(String(DEFAULT_GRACE_PERIOD_MENIT));
  const [newDenda, setNewDenda] = useState<string>(String(DEFAULT_DENDA_NOMINAL));
  const [newSubKelas, setNewSubKelas] = useState<string[]>([]);
  const [creating, setCreating] = useState<boolean>(false);
  const [fetchingCreateGps, setFetchingCreateGps] = useState<boolean>(false);

  const isSubmittingRef = useRef<boolean>(false);
  const isCreatingRef = useRef<boolean>(false);

  const setFeedback = (feedback: { type: 'success' | 'error'; message: string; title?: string } | null) => {
    if (feedback) {
      tampilkanToast(
        feedback.message,
        feedback.type === 'error' ? 'error' : 'sukses',
        feedback.title ?? (feedback.type === 'error' ? 'Kelola lab gagal' : 'Pengaturan lab'),
      );
    }
  };

  const activeLabId =
    selectedLabId && labs.some((l) => l.id === selectedLabId)
      ? selectedLabId
      : labs.length > 0
        ? labs[0].id
        : '';
  const selectedLab: LabDetail | undefined = labs.find((l) => l.id === activeLabId);

  // Sinkronkan form saat lab terpilih berubah atau dokumen Firestore diperbarui
  const [syncedKey, setSyncedKey] = useState<string>('');
  const currentKey = selectedLab
    ? [
        selectedLab.id,
        selectedLab.namaLab,
        selectedLab.deskripsi ?? '',
        selectedLab.latitude,
        selectedLab.longitude,
        selectedLab.radiusMeter,
        selectedLab.gracePeriodMenit ?? DEFAULT_GRACE_PERIOD_MENIT,
        selectedLab.dendaPerKelambatan ?? DEFAULT_DENDA_NOMINAL,
        (selectedLab.subKelas ?? []).join(','),
      ].join('_')
    : '';

  if (selectedLab && syncedKey !== currentKey) {
    setSyncedKey(currentKey);
    setNamaInput(selectedLab.namaLab);
    setDeskripsiInput(selectedLab.deskripsi ?? '');
    setLatInput(selectedLab.latitude.toString());
    setLngInput(selectedLab.longitude.toString());
    setRadiusInput(selectedLab.radiusMeter.toString());
    setGraceInput(String(selectedLab.gracePeriodMenit ?? DEFAULT_GRACE_PERIOD_MENIT));
    setDendaInput(String(selectedLab.dendaPerKelambatan ?? DEFAULT_DENDA_NOMINAL));
    setSubKelasInput(selectedLab.subKelas ?? []);
  }

  // SRS 5.3 & Aturan Tim #5: Hanya Aslab yang boleh mengakses Kelola Lab
  if (!isAslabLike(user?.role)) {
    return (
      <Screen
        withTabBar={false}
        header={<TopBar title="Kelola Laboratorium" back fallback="/jadwal" />}>
        <EmptyNote
          icon="lock-closed-outline"
          message="Halaman Kelola Laboratorium hanya dapat diakses oleh akun Asisten Lab (Aslab)."
        />
      </Screen>
    );
  }

  function handleSelectLab(labId: string) {
    setSelectedLabId(labId);
    const lab = labs.find((l) => l.id === labId);
    if (lab) {
      setNamaInput(lab.namaLab);
      setDeskripsiInput(lab.deskripsi ?? '');
      setLatInput(lab.latitude.toString());
      setLngInput(lab.longitude.toString());
      setRadiusInput(lab.radiusMeter.toString());
      setGraceInput(String(lab.gracePeriodMenit ?? DEFAULT_GRACE_PERIOD_MENIT));
      setDendaInput(String(lab.dendaPerKelambatan ?? DEFAULT_DENDA_NOMINAL));
      setSubKelasInput(lab.subKelas ?? []);
    }
  }

  function toggleKelas(daftar: string[], setDaftar: (next: string[]) => void, kode: string) {
    if (daftar.includes(kode)) {
      setDaftar(daftar.filter((k) => k !== kode));
    } else {
      setDaftar([...daftar, kode].sort());
    }
  }

  async function ambilKoordinatPerangkat(
    onSuccess: (lat: string, lng: string) => void,
    setBusy: (v: boolean) => void,
  ) {
    setBusy(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert(
          'Izin Lokasi Ditolak',
          'Aplikasi membutuhkan izin lokasi untuk membaca koordinat GPS perangkat.',
        );
        return;
      }

      const loc = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Highest,
      });

      onSuccess(loc.coords.latitude.toFixed(7), loc.coords.longitude.toFixed(7));
      setFeedback({
        type: 'success',
        message: 'Koordinat GPS saat ini berhasil diambil.',
      });
    } catch (err: unknown) {
      Logger.error('GEO', 'KELOLA_LAB_GPS', err);
      Alert.alert(
        'Gagal Mendeteksi Lokasi',
        'Pastikan GPS perangkat Anda aktif dan coba kembali.',
      );
    } finally {
      setBusy(false);
    }
  }

  function resetCreateForm() {
    setNewNama('');
    setNewDeskripsi('');
    setNewLat(String(UNDIP_LAB_COORDS.latitude));
    setNewLng(String(UNDIP_LAB_COORDS.longitude));
    setNewRadius('60');
    setNewGrace(String(DEFAULT_GRACE_PERIOD_MENIT));
    setNewDenda(String(DEFAULT_DENDA_NOMINAL));
    setNewSubKelas([]);
  }

  async function handleSave() {
    if (isSubmittingRef.current || saving) return;

    const lat = parseFloat(latInput);
    const lng = parseFloat(lngInput);
    const radius = parseInt(radiusInput, 10);
    const grace = parseInt(graceInput, 10);
    const denda = parseInt(dendaInput.replace(/\D/g, ''), 10);

    if (!namaInput.trim() || namaInput.trim().length < 3) {
      setFeedback({ type: 'error', message: 'Nama laboratorium minimal 3 karakter.' });
      return;
    }
    if (Number.isNaN(lat) || Number.isNaN(lng)) {
      setFeedback({
        type: 'error',
        message: 'Koordinat latitude dan longitude wajib berupa angka desimal yang valid.',
      });
      return;
    }
    if (Number.isNaN(radius) || radius < 20 || radius > 200) {
      setFeedback({
        type: 'error',
        message: 'Batas radius presensi harus di antara 20 sampai 200 meter.',
      });
      return;
    }
    if (Number.isNaN(grace) || grace < 0 || grace > 180) {
      setFeedback({
        type: 'error',
        message: 'Toleransi keterlambatan harus di antara 0 sampai 180 menit.',
      });
      return;
    }
    if (Number.isNaN(denda) || denda < 0) {
      setFeedback({
        type: 'error',
        message: 'Nominal denda harus berupa angka rupiah valid.',
      });
      return;
    }
    if (!activeLabId) {
      setFeedback({ type: 'error', message: 'Silakan pilih laboratorium terlebih dahulu.' });
      return;
    }

    isSubmittingRef.current = true;
    setSaving(true);

    try {
      await updateLab(
        activeLabId,
        {
          namaLab: namaInput.trim(),
          deskripsi: deskripsiInput.trim(),
          latitude: lat,
          longitude: lng,
          radiusMeter: radius,
          gracePeriodMenit: grace,
          dendaPerKelambatan: denda,
          subKelas: subKelasInput,
        },
        user?.nama ?? user?.id ?? 'Aslab',
      );

      setFeedback({
        type: 'success',
        title: 'Perubahan disimpan',
        message: `Pengaturan ${namaInput.trim()} berhasil diperbarui.`,
      });
    } catch (err: unknown) {
      Logger.error('FIRESTORE', 'UPDATE_LAB', err);
      const errMsg = err instanceof Error ? err.message : 'Gagal menyimpan pengaturan lab.';
      setFeedback({ type: 'error', message: errMsg });
    } finally {
      setSaving(false);
      isSubmittingRef.current = false;
    }
  }

  async function handleCreateLab() {
    if (isCreatingRef.current || creating || !user) return;

    const lat = parseFloat(newLat);
    const lng = parseFloat(newLng);
    const radius = parseInt(newRadius, 10);
    const grace = parseInt(newGrace, 10);
    const denda = parseInt(newDenda.replace(/\D/g, ''), 10);

    if (!newNama.trim() || newNama.trim().length < 3) {
      setFeedback({ type: 'error', message: 'Nama laboratorium baru minimal 3 karakter.' });
      return;
    }
    if (Number.isNaN(lat) || Number.isNaN(lng)) {
      setFeedback({ type: 'error', message: 'Koordinat latitude & longitude tidak valid.' });
      return;
    }
    if (Number.isNaN(radius) || radius < 20 || radius > 200) {
      setFeedback({ type: 'error', message: 'Radius presensi harus antara 20–200 meter.' });
      return;
    }
    if (Number.isNaN(grace) || grace < 0 || grace > 180) {
      setFeedback({ type: 'error', message: 'Toleransi telat harus antara 0–180 menit.' });
      return;
    }
    if (Number.isNaN(denda) || denda < 0) {
      setFeedback({ type: 'error', message: 'Nominal denda harus berupa angka rupiah valid.' });
      return;
    }

    isCreatingRef.current = true;
    setCreating(true);

    try {
      const createdId = await createLab(
        {
          namaLab: newNama.trim(),
          deskripsi: newDeskripsi.trim(),
          latitude: lat,
          longitude: lng,
          radiusMeter: radius,
          gracePeriodMenit: grace,
          dendaPerKelambatan: denda,
          subKelas: newSubKelas,
        },
        user.id,
        user.nama,
      );

      setShowCreateModal(false);
      resetCreateForm();
      setSelectedLabId(createdId);
      setFeedback({
        type: 'success',
        title: 'Lab ditambahkan',
        message: `${newNama.trim()} berhasil didaftarkan ke koleksi laboratorium.`,
      });
    } catch (err: unknown) {
      Logger.error('FIRESTORE', 'CREATE_LAB', err);
      const errMsg = err instanceof Error ? err.message : 'Gagal membuat laboratorium baru.';
      setFeedback({ type: 'error', message: errMsg });
    } finally {
      setCreating(false);
      isCreatingRef.current = false;
    }
  }

  async function handleConfirmDelete() {
    if (!selectedLab || isSubmittingRef.current || deleting) return;

    isSubmittingRef.current = true;
    setDeleting(true);
    try {
      const namaTerhapus = selectedLab.namaLab;
      await deleteLab(selectedLab.id);
      setShowDeleteConfirm(false);
      setSelectedLabId('');
      setFeedback({
        type: 'success',
        title: 'Lab dihapus',
        message: `${namaTerhapus} berhasil dihapus.`,
      });
    } catch (err: unknown) {
      Logger.error('FIRESTORE', 'DELETE_LAB', err);
      setShowDeleteConfirm(false);
      const errMsg = err instanceof Error ? err.message : 'Gagal menghapus laboratorium.';
      setFeedback({ type: 'error', message: errMsg });
    } finally {
      setDeleting(false);
      isSubmittingRef.current = false;
    }
  }

  const previewSlug = slugLabId(newNama);
  const dendaNumericPreview = parseInt(dendaInput.replace(/\D/g, ''), 10) || 0;
  const radiusAngka = parseInt(radiusInput, 10);
  const urutanLab = labs.findIndex((l) => l.id === activeLabId) + 1;

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
    <Screen withTabBar={false} header={<TopBar title="Kelola Laboratorium" back fallback="/dashboard" />}>
      {loading ? (
        <GlassCard style={styles.loadingCard}>
          <ActivityIndicator size="small" color={Palette.primary} />
          <Text style={styles.loadingText}>Memuat data laboratorium…</Text>
        </GlassCard>
      ) : labsError ? (
        <GlassCard style={styles.errorCard}>
          <Text style={styles.errorText}>{labsError}</Text>
        </GlassCard>
      ) : (
        <View style={styles.container}>
          {/* Kartu lab terpilih, bergaya "Sedang Berlangsung" di Dashboard */}
          {selectedLab ? (
            <KartuFitur
              label={`Lab ${urutanLab}/${labs.length}`}
              judul={selectedLab.namaLab}
              ilustrasi={<IlustrasiLab lebar={96} />}>
              <View style={styles.pilBaris}>
                <Pil tebal>{selectedLab.radiusMeter} meter</Pil>
                <Pil>Telat {selectedLab.gracePeriodMenit ?? DEFAULT_GRACE_PERIOD_MENIT} mnt</Pil>
                <Pil>{formatRupiah(selectedLab.dendaPerKelambatan ?? DEFAULT_DENDA_NOMINAL)}</Pil>
              </View>
              <Text style={styles.idDokumen}>ID dokumen: {selectedLab.id}</Text>
            </KartuFitur>
          ) : null}

          {labs.length > 0 ? (
            <PilihSegmen
              gulir={labs.length > 4}
              opsi={labs.map((l) => ({ value: l.id, label: namaLabSingkat(l.namaLab).replace(/^Dekanat FSM$/, 'Dekanat') }))}
              nilai={activeLabId}
              onPilih={handleSelectLab}
            />
          ) : null}

          {/* Tambah Lab & Bulk CSV sebagai ubin seperti Ringkasan Lab */}
          <View style={styles.ubinBaris}>
            <UbinAksi
              judul="Tambah Lab"
              keterangan="Isi nama dan titik lokasi"
              ilustrasi={<MiniLab />}
              latar={Palette.lilac}
              onPress={() => {
                resetCreateForm();
                setShowCreateModal(true);
              }}
            />
            <UbinAksi
              judul="Bulk CSV"
              keterangan="Impor banyak lab sekaligus"
              ilustrasi={<IlustrasiPapanKlip lebar={44} />}
              latar={Palette.lavender}
              onPress={() => router.push('/bulk-import?tipe=lab' as Href)}
            />
          </View>

          {labs.length === 0 ? (
            <KartuKosong
              judul="Belum ada laboratorium"
              pesan="Tambahkan lab lewat ubin Tambah Lab atau impor dari CSV."
              ilustrasi={<IlustrasiLab lebar={100} />}
            />
          ) : null}

          {selectedLab ? (
            <>
              <JudulBagian judul="Identitas & Titik Lokasi" />
              <KartuKaca>
                <Isian
                  label="Nama Laboratorium"
                  value={namaInput}
                  onChangeText={setNamaInput}
                  placeholder="Contoh: Lab Informatika B"
                />
                <Isian
                  label="Deskripsi Gedung / Ruangan"
                  value={deskripsiInput}
                  onChangeText={setDeskripsiInput}
                  placeholder="Contoh: Gedung E FSM UNDIP Lantai 2"
                />
                <View style={styles.duaKolom}>
                  <Isian label="Latitude" value={latInput} onChangeText={setLatInput} keyboardType="numeric" placeholder="-7.0482" />
                  <Isian label="Longitude" value={lngInput} onChangeText={setLngInput} keyboardType="numeric" placeholder="110.4407" />
                </View>
                <View style={styles.duaKolom}>
                  <TombolKecil
                    label="Lokasi Saya"
                    lavender
                    disabled={fetchingGps}
                    onPress={() =>
                      ambilKoordinatPerangkat((lat, lng) => {
                        setLatInput(lat);
                        setLngInput(lng);
                      }, setFetchingGps)
                    }>
                    {fetchingGps ? <ActivityIndicator size="small" color={Palette.ink} /> : undefined}
                  </TombolKecil>
                  <TombolKecil
                    label="Titik FSM Undip"
                    onPress={() => {
                      setLatInput(UNDIP_LAB_COORDS.latitude.toString());
                      setLngInput(UNDIP_LAB_COORDS.longitude.toString());
                      setFeedback({ type: 'success', message: `Koordinat ${UNDIP_LAB_COORDS.name} diterapkan.` });
                    }}
                  />
                </View>
              </KartuKaca>

              <JudulBagian judul="Radius Presensi" kanan={<Text style={styles.rentang}>20–200 m</Text>} />
              <KartuKaca>
                <PetaRadius radius={radiusAngka} />
                <Stepper nilai={radiusInput} onUbah={setRadiusInput} langkah={10} min={20} max={200} satuan="m" />
                <GarisMagenta persen={((Math.min(200, Math.max(20, radiusAngka || 20)) - 20) / 180) * 100} />
                <Preset
                  opsi={PRESET_RADIUS}
                  terpilih={(r) => radiusInput === r.toString()}
                  label={(r) => `${r}m`}
                  onPilih={(r) => setRadiusInput(r.toString())}
                />
              </KartuKaca>

              <JudulBagian judul="Toleransi Telat & Denda" />
              <KartuKaca>
                <View style={styles.kepalaKartu}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.judulKecil}>Grace period</Text>
                    <KeteranganKecil>Lewat batas menit dari jam mulai akan membuat tagihan denda</KeteranganKecil>
                  </View>
                  <View style={styles.kotakHitam}>
                    <Text style={styles.kotakHitamTeks}>{graceInput || 0} mnt</Text>
                  </View>
                </View>
                <Stepper nilai={graceInput} onUbah={setGraceInput} langkah={5} min={0} max={180} satuan="mnt" />
                <Preset
                  opsi={PRESET_GRACE}
                  terpilih={(g) => graceInput === g.toString()}
                  label={(g) => `${g} mnt`}
                  onPilih={(g) => setGraceInput(g.toString())}
                />
                <View style={styles.garis} />
                <View style={styles.kepalaKartu}>
                  <Text style={[styles.judulKecil, { flex: 1 }]}>Nominal denda per kejadian</Text>
                  <Text style={styles.nominal}>{formatRupiah(dendaNumericPreview)}</Text>
                </View>
                <Isian
                  label="Nominal (Rp)"
                  value={dendaInput}
                  onChangeText={(v) => setDendaInput(v.replace(/\D/g, ''))}
                  keyboardType="number-pad"
                  placeholder="10000"
                />
                <Preset
                  opsi={PRESET_DENDA}
                  terpilih={(n) => dendaNumericPreview === n}
                  label={(n) => `${n / 1000}rb`}
                  onPilih={(n) => setDendaInput(String(n))}
                />
              </KartuKaca>

              <JudulBagian judul="Sub-Kelas Laboratorium" kanan={<Text style={styles.rentang}>opsional</Text>} />
              <KartuKaca>
                <KeteranganKecil>Pilih sub-kelas praktikum yang dijadwalkan di laboratorium ini.</KeteranganKecil>
                <GridKelas pilihan={subKelasInput} onTekan={(kode) => toggleKelas(subKelasInput, setSubKelasInput, kode)} />
              </KartuKaca>

              <View style={styles.aksiBawah}>
                <TombolTebal label={saving ? 'Menyimpan Pengaturan…' : 'Simpan Pengaturan Lab'} onPress={handleSave} sibuk={saving} />
                <TombolTebal
                  label="Hapus Laboratorium Ini"
                  varian="teks"
                  disabled={saving || deleting}
                  onPress={() => setShowDeleteConfirm(true)}
                />
              </View>
            </>
          ) : null}
        </View>
      )}

      {/* Lembar dari bawah: Tambah Lab Baru (gaya sama dengan lembar Matkul & Kelas) */}
      <LembarBawah
        terbuka={showCreateModal}
        onTutup={() => setShowCreateModal(false)}
        judul="Tambah Laboratorium Baru"
        sub={`ID otomatis: ${previewSlug || 'akan-dibuat-dari-nama'}`}>
        <View style={styles.lembarIsi}>
          <Isian label="Nama Laboratorium *" value={newNama} onChangeText={setNewNama} placeholder="Contoh: Lab Multimedia A" />
          <Isian
            label="Deskripsi Lokasi"
            value={newDeskripsi}
            onChangeText={setNewDeskripsi}
            placeholder="Contoh: Gedung E FSM UNDIP Lantai 3"
          />
          <View style={styles.duaKolom}>
            <Isian label="Latitude *" value={newLat} onChangeText={setNewLat} keyboardType="numeric" placeholder="-7.0482" />
            <Isian label="Longitude *" value={newLng} onChangeText={setNewLng} keyboardType="numeric" placeholder="110.4407" />
          </View>
          <View style={styles.duaKolom}>
            <TombolKecil
              label="Lokasi GPS Saya"
              lavender
              disabled={fetchingCreateGps}
              onPress={() =>
                ambilKoordinatPerangkat((lat, lng) => {
                  setNewLat(lat);
                  setNewLng(lng);
                }, setFetchingCreateGps)
              }>
              {fetchingCreateGps ? <ActivityIndicator size="small" color={Palette.ink} /> : undefined}
            </TombolKecil>
            <TombolKecil
              label="Preset FSM Undip"
              onPress={() => {
                setNewLat(UNDIP_LAB_COORDS.latitude.toString());
                setNewLng(UNDIP_LAB_COORDS.longitude.toString());
              }}
            />
          </View>
          <View style={styles.duaKolom}>
            <Isian label="Radius (20–200 m)" value={newRadius} onChangeText={setNewRadius} keyboardType="number-pad" maxLength={3} />
            <Isian label="Toleransi Telat (Menit)" value={newGrace} onChangeText={setNewGrace} keyboardType="number-pad" maxLength={3} />
          </View>
          <Isian
            label={`Nominal Denda (${formatRupiah(parseInt(newDenda, 10) || 0)})`}
            value={newDenda}
            onChangeText={(v) => setNewDenda(v.replace(/\D/g, ''))}
            keyboardType="number-pad"
            placeholder="10000"
          />
          <Text style={styles.labelLembar}>Sub-Kelas di Lab Ini</Text>
          <GridKelas pilihan={newSubKelas} onTekan={(kode) => toggleKelas(newSubKelas, setNewSubKelas, kode)} />
          <View style={styles.aksiBawah}>
            <TombolTebal label={creating ? 'Menyimpan…' : 'Tambah Lab'} onPress={handleCreateLab} sibuk={creating} />
            <TombolTebal label="Batal" varian="teks" disabled={creating} onPress={() => setShowCreateModal(false)} />
          </View>
        </View>
      </LembarBawah>

      {/* Pop up konfirmasi hapus lab di tengah layar */}
      <Modal
        visible={showDeleteConfirm}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setShowDeleteConfirm(false)}>
        <View style={styles.confirmBackdrop}>
          <View style={styles.confirmCard}>
            <IlustrasiLab lebar={110} />
            <Text style={styles.confirmTitle}>Hapus {selectedLab?.namaLab}?</Text>
            <Text style={styles.confirmDesc}>
              Laboratorium hanya bisa dihapus jika tidak sedang dipakai sesi aktif maupun jadwal sesi mendatang.
            </Text>
            <View style={styles.confirmAksi}>
              <TombolTebal label={deleting ? 'Menghapus…' : 'Hapus'} onPress={handleConfirmDelete} sibuk={deleting} />
              <TombolTebal label="Batal" varian="teks" disabled={deleting} onPress={() => setShowDeleteConfirm(false)} />
            </View>
          </View>
        </View>
      </Modal>
    </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { gap: 14, paddingBottom: 24 },
  loadingCard: { alignItems: 'center', gap: 12, padding: 24 },
  loadingText: { color: Palette.textSecondary, fontSize: 14 },
  errorCard: { backgroundColor: Palette.dangerMuted, padding: 20 },
  errorText: { color: Palette.danger, fontSize: 14, fontWeight: '500' },
  pilBaris: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  idDokumen: { color: Palette.textMuted, fontSize: 10.5 },
  ubinBaris: { flexDirection: 'row', gap: 10 },
  duaKolom: { flexDirection: 'row', gap: 10 },
  rentang: { color: Palette.textMuted, fontSize: 12 },
  kepalaKartu: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  judulKecil: { color: Palette.text, fontSize: 14, fontWeight: '700' },
  kotakHitam: { backgroundColor: Palette.ink, borderRadius: 8, paddingHorizontal: 9, paddingVertical: 4 },
  kotakHitamTeks: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  garis: { backgroundColor: Palette.border, height: 1 },
  nominal: { color: Palette.primary, fontSize: 16, fontWeight: '800' },
  aksiBawah: { gap: 4, marginTop: 6 },
  lembarIsi: { gap: 12 },
  labelLembar: { color: Palette.textSecondary, fontSize: 12.5, fontWeight: '700' },
  confirmBackdrop: {
    alignItems: 'center',
    backgroundColor: 'rgba(23, 21, 28, 0.45)',
    flex: 1,
    justifyContent: 'center',
    padding: 22,
  },
  confirmCard: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 28,
    gap: 6,
    maxWidth: 380,
    paddingBottom: 14,
    paddingHorizontal: 20,
    paddingTop: 22,
    width: '100%',
  },
  confirmTitle: { color: Palette.text, fontSize: 20, fontWeight: '800', textAlign: 'center' },
  confirmDesc: { color: Palette.textSecondary, fontSize: 13, lineHeight: 19, textAlign: 'center' },
  confirmAksi: { alignSelf: 'stretch', gap: 4, marginTop: 10 },
});
