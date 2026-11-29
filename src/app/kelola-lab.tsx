import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { router, type Href } from 'expo-router';
import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { useToast } from '@/components/toast';
import {
  EmptyNote,
  formatRupiah,
  GlassCard,
  Screen,
  SectionTitle,
  TopBar,
} from '@/components/ui';
import { DAFTAR_KELAS } from '@/constants/kelas';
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

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={{ flex: 1 }}>
      <Screen
        withTabBar={false}
        header={<TopBar title="Kelola Laboratorium" back fallback="/dashboard" />}>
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
            {/* Baris Aksi Cepat Aslab: + Tambah Lab & Bulk CSV */}
            <View style={styles.topActionRow}>
              <Pressable
                onPress={() => {
                  resetCreateForm();
                  setShowCreateModal(true);
                }}
                accessibilityRole="button"
                style={({ pressed }) => [styles.addLabButton, pressed && styles.pressed]}>
                <Ionicons name="add-circle-outline" size={18} color="#FFFFFF" />
                <Text style={styles.addLabButtonText}>+ Tambah Lab</Text>
              </Pressable>

              <Pressable
                onPress={() => router.push('/bulk-import?tipe=lab' as Href)}
                accessibilityRole="button"
                style={({ pressed }) => [styles.bulkButton, pressed && styles.pressed]}>
                <Ionicons name="cloud-upload-outline" size={17} color={Palette.ink} />
                <Text style={styles.bulkButtonText}>Bulk CSV</Text>
              </Pressable>
            </View>

            {/* 1. Pilih Laboratorium */}
            <SectionTitle title={`Daftar Laboratorium (${labs.length})`} />

            {labs.length === 0 ? (
              <EmptyNote
                icon="flask-outline"
                message="Belum ada laboratorium terdaftar. Gunakan tombol + Tambah Lab atau Bulk CSV di atas."
              />
            ) : (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.labPillRow}>
                {labs.map((lab) => {
                  const isSelected = lab.id === activeLabId;
                  return (
                    <Pressable
                      key={lab.id}
                      onPress={() => handleSelectLab(lab.id)}
                      style={[styles.labPill, isSelected && styles.labPillSelected]}>
                      <Text style={[styles.labPillText, isSelected && styles.labPillTextSelected]}>
                        {lab.namaLab}
                      </Text>
                      {isSelected ? (
                        <View style={styles.kotakRadius}>
                          <Text style={styles.kotakRadiusTeks}>{lab.radiusMeter}m</Text>
                        </View>
                      ) : null}
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}

            {selectedLab ? (
              <>
                {/* 2. Kartu Identitas & Koordinat Lokasi */}
                <GlassCard style={styles.card}>
                  <View style={styles.radiusHeader}>
                    <View style={styles.cardHeaderText}>
                      <Text style={styles.cardTitle}>Identitas &amp; Titik Lokasi</Text>
                      <Text style={styles.cardSubtitle}>ID dokumen: {selectedLab.id}</Text>
                    </View>
                  </View>

                  <View style={styles.fieldStack}>
                    <Text style={styles.label}>Nama Laboratorium</Text>
                    <TextInput
                      style={styles.input}
                      value={namaInput}
                      onChangeText={setNamaInput}
                      placeholder="Contoh: Lab Informatika B"
                      placeholderTextColor={Palette.textMuted}
                    />
                  </View>

                  <View style={styles.fieldStack}>
                    <Text style={styles.label}>Deskripsi Gedung / Ruangan</Text>
                    <TextInput
                      style={styles.input}
                      value={deskripsiInput}
                      onChangeText={setDeskripsiInput}
                      placeholder="Contoh: Gedung E FSM UNDIP Lantai 2"
                      placeholderTextColor={Palette.textMuted}
                    />
                  </View>

                  <View style={styles.fieldRow}>
                    <View style={styles.fieldHalf}>
                      <Text style={styles.label}>Latitude</Text>
                      <TextInput
                        style={styles.input}
                        value={latInput}
                        onChangeText={setLatInput}
                        keyboardType="numeric"
                        placeholder="-7.0482"
                        placeholderTextColor={Palette.textMuted}
                      />
                    </View>
                    <View style={styles.fieldHalf}>
                      <Text style={styles.label}>Longitude</Text>
                      <TextInput
                        style={styles.input}
                        value={lngInput}
                        onChangeText={setLngInput}
                        keyboardType="numeric"
                        placeholder="110.4407"
                        placeholderTextColor={Palette.textMuted}
                      />
                    </View>
                  </View>

                  <View style={styles.actionRow}>
                    <Pressable
                      style={({ pressed }) => [styles.gpsButton, pressed && styles.pressed]}
                      onPress={() =>
                        ambilKoordinatPerangkat((lat, lng) => {
                          setLatInput(lat);
                          setLngInput(lng);
                        }, setFetchingGps)
                      }
                      disabled={fetchingGps}>
                      {fetchingGps ? (
                        <ActivityIndicator size="small" color={Palette.ink} />
                      ) : (
                        <Text style={styles.gpsButtonText}>Gunakan Lokasi Saya</Text>
                      )}
                    </Pressable>

                    <Pressable
                      style={({ pressed }) => [styles.presetButton, pressed && styles.pressed]}
                      onPress={() => {
                        setLatInput(UNDIP_LAB_COORDS.latitude.toString());
                        setLngInput(UNDIP_LAB_COORDS.longitude.toString());
                        setFeedback({
                          type: 'success',
                          message: `Koordinat ${UNDIP_LAB_COORDS.name} diterapkan.`,
                        });
                      }}>
                      <Text style={styles.presetButtonText}>Titik FSM Undip</Text>
                    </Pressable>
                  </View>
                </GlassCard>

                {/* 3. Kartu Radius Presensi */}
                <GlassCard style={styles.card}>
                  <View style={styles.radiusHeader}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cardTitle}>Radius Presensi</Text>
                      <Text style={styles.cardSubtitle}>Batas jarak validasi lokasi (20–200 m)</Text>
                    </View>
                    <View style={[styles.kotakRadius, styles.kotakRadiusMagenta]}>
                      <Text style={styles.kotakRadiusTeks}>{radiusInput || 0} meter</Text>
                    </View>
                  </View>

                  <View style={styles.radiusInputRow}>
                    <Pressable
                      style={styles.stepButton}
                      onPress={() => {
                        const cur = parseInt(radiusInput, 10) || 50;
                        setRadiusInput(Math.max(20, cur - 10).toString());
                      }}>
                      <Text style={styles.stepButtonText}>- 10m</Text>
                    </Pressable>

                    <TextInput
                      style={[styles.input, styles.radiusNumberInput]}
                      value={radiusInput}
                      onChangeText={setRadiusInput}
                      keyboardType="number-pad"
                      maxLength={3}
                    />

                    <Pressable
                      style={styles.stepButton}
                      onPress={() => {
                        const cur = parseInt(radiusInput, 10) || 50;
                        setRadiusInput(Math.min(200, cur + 10).toString());
                      }}>
                      <Text style={styles.stepButtonText}>+ 10m</Text>
                    </Pressable>
                  </View>

                  <View style={styles.radiusChips}>
                    {PRESET_RADIUS.map((r) => (
                      <Pressable
                        key={r}
                        style={[
                          styles.radiusChip,
                          radiusInput === r.toString() && styles.radiusChipActive,
                        ]}
                        onPress={() => setRadiusInput(r.toString())}>
                        <Text
                          style={[
                            styles.radiusChipText,
                            radiusInput === r.toString() && styles.radiusChipTextActive,
                          ]}>
                          {r}m
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </GlassCard>

                {/* 4. Kartu Toleransi Keterlambatan & Nominal Denda (SRS4-01) */}
                <GlassCard style={styles.card}>
                  <View style={styles.radiusHeader}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cardTitle}>Toleransi Telat &amp; Denda</Text>
                      <Text style={styles.cardSubtitle}>
                        Lewat batas menit dari jam mulai akan membuat tagihan denda
                      </Text>
                    </View>
                    <View style={[styles.kotakRadius, styles.kotakRadiusInk]}>
                      <Text style={styles.kotakRadiusTeks}>{graceInput || 0} mnt</Text>
                    </View>
                  </View>

                  <Text style={styles.label}>Grace Period / Toleransi Keterlambatan (Menit)</Text>
                  <View style={styles.radiusInputRow}>
                    <Pressable
                      style={styles.stepButton}
                      onPress={() => {
                        const cur = parseInt(graceInput, 10) || 0;
                        setGraceInput(Math.max(0, cur - 5).toString());
                      }}>
                      <Text style={styles.stepButtonText}>- 5 mnt</Text>
                    </Pressable>

                    <TextInput
                      style={[styles.input, styles.radiusNumberInput]}
                      value={graceInput}
                      onChangeText={setGraceInput}
                      keyboardType="number-pad"
                      maxLength={3}
                    />

                    <Pressable
                      style={styles.stepButton}
                      onPress={() => {
                        const cur = parseInt(graceInput, 10) || 0;
                        setGraceInput(Math.min(180, cur + 5).toString());
                      }}>
                      <Text style={styles.stepButtonText}>+ 5 mnt</Text>
                    </Pressable>
                  </View>

                  <View style={styles.radiusChips}>
                    {PRESET_GRACE.map((g) => (
                      <Pressable
                        key={g}
                        style={[
                          styles.radiusChip,
                          graceInput === g.toString() && styles.radiusChipActive,
                        ]}
                        onPress={() => setGraceInput(g.toString())}>
                        <Text
                          style={[
                            styles.radiusChipText,
                            graceInput === g.toString() && styles.radiusChipTextActive,
                          ]}>
                          {g} mnt
                        </Text>
                      </Pressable>
                    ))}
                  </View>

                  <View style={styles.divider} />

                  <View style={styles.radiusHeader}>
                    <Text style={styles.label}>Nominal Denda per Kejadian</Text>
                    <Text style={styles.nominalPreview}>{formatRupiah(dendaNumericPreview)}</Text>
                  </View>

                  <TextInput
                    style={styles.input}
                    value={dendaInput}
                    onChangeText={(v) => setDendaInput(v.replace(/\D/g, ''))}
                    keyboardType="number-pad"
                    placeholder="10000"
                    placeholderTextColor={Palette.textMuted}
                  />

                  <View style={styles.radiusChips}>
                    {PRESET_DENDA.map((nominal) => (
                      <Pressable
                        key={nominal}
                        style={[
                          styles.radiusChip,
                          dendaNumericPreview === nominal && styles.radiusChipActive,
                        ]}
                        onPress={() => setDendaInput(String(nominal))}>
                        <Text
                          style={[
                            styles.radiusChipText,
                            dendaNumericPreview === nominal && styles.radiusChipTextActive,
                          ]}>
                          {nominal / 1000}rb
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </GlassCard>

                {/* 5. Kartu Sub-Kelas Valid di Lab Ini */}
                <GlassCard style={styles.card}>
                  <View>
                    <Text style={styles.cardTitle}>Sub-Kelas Laboratorium</Text>
                    <Text style={styles.cardSubtitle}>
                      Pilih sub-kelas praktikum yang dijadwalkan di laboratorium ini (opsional)
                    </Text>
                  </View>

                  <View style={styles.subKelasWrap}>
                    {DAFTAR_KELAS.map((kode) => {
                      const aktif = subKelasInput.includes(kode);
                      return (
                        <Pressable
                          key={kode}
                          onPress={() => toggleKelas(subKelasInput, setSubKelasInput, kode)}
                          style={[styles.kelasChip, aktif && styles.radiusChipActive]}>
                          <Text
                            style={[styles.radiusChipText, aktif && styles.radiusChipTextActive]}>
                            {kode}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </GlassCard>

                {/* Tombol Simpan & Hapus */}
                <Pressable
                  onPress={handleSave}
                  disabled={saving}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.saveButton,
                    saving && { opacity: 0.6 },
                    pressed && styles.pressed,
                  ]}>
                  <Text style={styles.saveButtonText}>
                    {saving ? 'Menyimpan Pengaturan…' : 'Simpan Pengaturan Lab'}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => setShowDeleteConfirm(true)}
                  disabled={saving || deleting}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.deleteButton, pressed && styles.pressed]}>
                  <Ionicons name="trash-outline" size={17} color={Palette.ink} />
                  <Text style={styles.deleteButtonText}>Hapus Laboratorium Ini</Text>
                </Pressable>
              </>
            ) : null}
          </View>
        )}

      {/* Modal Bottom-Sheet: + Tambah Lab Baru */}
      <Modal
        visible={showCreateModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowCreateModal(false)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalSheetHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalSheetTitle}>Tambah Laboratorium Baru</Text>
                <Text style={styles.cardSubtitle}>
                  ID otomatis: {previewSlug || 'akan-dibuat-dari-nama'}
                </Text>
              </View>
              <Pressable
                onPress={() => setShowCreateModal(false)}
                hitSlop={10}
                accessibilityRole="button">
                <Ionicons name="close-circle" size={28} color={Palette.textSecondary} />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.modalFormContent}>
              <View style={styles.fieldStack}>
                <Text style={styles.label}>Nama Laboratorium *</Text>
                <TextInput
                  style={styles.input}
                  value={newNama}
                  onChangeText={setNewNama}
                  placeholder="Contoh: Lab Multimedia A"
                  placeholderTextColor={Palette.textMuted}
                />
              </View>

              <View style={styles.fieldStack}>
                <Text style={styles.label}>Deskripsi Lokasi</Text>
                <TextInput
                  style={styles.input}
                  value={newDeskripsi}
                  onChangeText={setNewDeskripsi}
                  placeholder="Contoh: Gedung E FSM UNDIP Lantai 3"
                  placeholderTextColor={Palette.textMuted}
                />
              </View>

              <View style={styles.fieldRow}>
                <View style={styles.fieldHalf}>
                  <Text style={styles.label}>Latitude *</Text>
                  <TextInput
                    style={styles.input}
                    value={newLat}
                    onChangeText={setNewLat}
                    keyboardType="numeric"
                    placeholder="-7.0482"
                    placeholderTextColor={Palette.textMuted}
                  />
                </View>
                <View style={styles.fieldHalf}>
                  <Text style={styles.label}>Longitude *</Text>
                  <TextInput
                    style={styles.input}
                    value={newLng}
                    onChangeText={setNewLng}
                    keyboardType="numeric"
                    placeholder="110.4407"
                    placeholderTextColor={Palette.textMuted}
                  />
                </View>
              </View>

              <View style={styles.actionRow}>
                <Pressable
                  style={({ pressed }) => [styles.gpsButton, pressed && styles.pressed]}
                  onPress={() =>
                    ambilKoordinatPerangkat((lat, lng) => {
                      setNewLat(lat);
                      setNewLng(lng);
                    }, setFetchingCreateGps)
                  }
                  disabled={fetchingCreateGps}>
                  {fetchingCreateGps ? (
                    <ActivityIndicator size="small" color={Palette.ink} />
                  ) : (
                    <Text style={styles.gpsButtonText}>Lokasi GPS Saya</Text>
                  )}
                </Pressable>

                <Pressable
                  style={({ pressed }) => [styles.presetButton, pressed && styles.pressed]}
                  onPress={() => {
                    setNewLat(UNDIP_LAB_COORDS.latitude.toString());
                    setNewLng(UNDIP_LAB_COORDS.longitude.toString());
                  }}>
                  <Text style={styles.presetButtonText}>Preset FSM Undip</Text>
                </Pressable>
              </View>

              <View style={styles.fieldRow}>
                <View style={styles.fieldHalf}>
                  <Text style={styles.label}>Radius (20–200 m)</Text>
                  <TextInput
                    style={styles.input}
                    value={newRadius}
                    onChangeText={setNewRadius}
                    keyboardType="number-pad"
                    maxLength={3}
                  />
                </View>
                <View style={styles.fieldHalf}>
                  <Text style={styles.label}>Toleransi Telat (Menit)</Text>
                  <TextInput
                    style={styles.input}
                    value={newGrace}
                    onChangeText={setNewGrace}
                    keyboardType="number-pad"
                    maxLength={3}
                  />
                </View>
              </View>

              <View style={styles.fieldStack}>
                <Text style={styles.label}>
                  Nominal Denda ({formatRupiah(parseInt(newDenda, 10) || 0)})
                </Text>
                <TextInput
                  style={styles.input}
                  value={newDenda}
                  onChangeText={(v) => setNewDenda(v.replace(/\D/g, ''))}
                  keyboardType="number-pad"
                  placeholder="10000"
                  placeholderTextColor={Palette.textMuted}
                />
              </View>

              <View style={styles.fieldStack}>
                <Text style={styles.label}>Sub-Kelas di Lab Ini</Text>
                <View style={styles.subKelasWrap}>
                  {DAFTAR_KELAS.map((kode) => {
                    const aktif = newSubKelas.includes(kode);
                    return (
                      <Pressable
                        key={kode}
                        onPress={() => toggleKelas(newSubKelas, setNewSubKelas, kode)}
                        style={[styles.kelasChip, aktif && styles.radiusChipActive]}>
                        <Text style={[styles.radiusChipText, aktif && styles.radiusChipTextActive]}>
                          {kode}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View style={styles.modalButtonRow}>
                <Pressable
                  onPress={() => setShowCreateModal(false)}
                  disabled={creating}
                  style={({ pressed }) => [styles.cancelModalButton, pressed && styles.pressed]}>
                  <Text style={styles.cancelModalText}>Batal</Text>
                </Pressable>

                <Pressable
                  onPress={handleCreateLab}
                  disabled={creating}
                  style={({ pressed }) => [
                    styles.confirmCreateButton,
                    creating && { opacity: 0.6 },
                    pressed && styles.pressed,
                  ]}>
                  <Text style={styles.saveButtonText}>
                    {creating ? 'Menyimpan…' : 'Tambah Lab'}
                  </Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Modal Konfirmasi Hapus Lab */}
      <Modal
        visible={showDeleteConfirm}
        transparent
        animationType="fade"
        onRequestClose={() => setShowDeleteConfirm(false)}>
        <View style={styles.confirmBackdrop}>
          <View style={styles.confirmCard}>
            <Text style={styles.modalSheetTitle}>Hapus {selectedLab?.namaLab}?</Text>
            <Text style={styles.confirmDesc}>
              Laboratorium hanya bisa dihapus jika tidak sedang dipakai sesi aktif maupun jadwal
              sesi mendatang.
            </Text>
            <View style={styles.modalButtonRow}>
              <Pressable
                onPress={() => setShowDeleteConfirm(false)}
                disabled={deleting}
                style={({ pressed }) => [styles.cancelModalButton, pressed && styles.pressed]}>
                <Text style={styles.cancelModalText}>Batal</Text>
              </Pressable>
              <Pressable
                onPress={handleConfirmDelete}
                disabled={deleting}
                style={({ pressed }) => [
                  styles.confirmDeleteButton,
                  deleting && { opacity: 0.6 },
                  pressed && styles.pressed,
                ]}>
                <Text style={styles.saveButtonText}>{deleting ? 'Menghapus…' : 'Hapus'}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 16,
    paddingBottom: 24,
  },
  loadingCard: {
    padding: 24,
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    color: Palette.textSecondary,
    fontSize: 14,
  },
  errorCard: {
    padding: 20,
    backgroundColor: Palette.dangerMuted,
  },
  errorText: {
    color: Palette.danger,
    fontSize: 14,
    fontWeight: '500',
  },
  topActionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  addLabButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Palette.primary,
    borderRadius: 999,
    height: 48,
    paddingHorizontal: 16,
  },
  addLabButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  bulkButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderWidth: 1,
    borderRadius: 999,
    height: 48,
    paddingHorizontal: 18,
  },
  bulkButtonText: {
    color: Palette.ink,
    fontSize: 13,
    fontWeight: '700',
  },
  labPillRow: {
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 4,
  },
  labPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: '#F7F6FB',
    borderWidth: 1,
    borderColor: Palette.border,
  },
  labPillSelected: {
    backgroundColor: Palette.ink,
    borderColor: Palette.ink,
  },
  labPillText: {
    fontSize: 14,
    fontWeight: '600',
    color: Palette.textSecondary,
  },
  labPillTextSelected: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  kotakRadius: {
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  kotakRadiusMagenta: {
    backgroundColor: Palette.primary,
  },
  kotakRadiusInk: {
    backgroundColor: Palette.ink,
  },
  kotakRadiusTeks: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  card: {
    backgroundColor: '#F7F6FB',
    borderColor: Palette.border,
    padding: 18,
    borderRadius: 24,
    gap: 14,
  },
  cardHeaderText: {
    flex: 1,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: Palette.text,
  },
  cardSubtitle: {
    fontSize: 12,
    color: Palette.textSecondary,
    marginTop: 2,
  },
  fieldStack: {
    gap: 6,
  },
  fieldRow: {
    flexDirection: 'row',
    gap: 12,
  },
  fieldHalf: {
    flex: 1,
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: Palette.textSecondary,
  },
  nominalPreview: {
    fontSize: 14,
    fontWeight: '700',
    color: Palette.primary,
  },
  input: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: Palette.border,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    color: Palette.text,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  gpsButton: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: Palette.lavender,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gpsButtonText: {
    color: Palette.ink,
    fontSize: 13,
    fontWeight: '700',
  },
  presetButton: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: Palette.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetButtonText: {
    color: Palette.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  radiusHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  radiusInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  stepButton: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: Palette.lavender,
    borderRadius: 14,
  },
  stepButtonText: {
    fontSize: 13,
    fontWeight: '700',
    color: Palette.ink,
  },
  radiusNumberInput: {
    flex: 1,
    textAlign: 'center',
    fontSize: 18,
    fontWeight: '700',
  },
  radiusChips: {
    flexDirection: 'row',
    gap: 8,
  },
  radiusChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Palette.border,
  },
  radiusChipActive: {
    backgroundColor: Palette.ink,
    borderColor: Palette.ink,
  },
  radiusChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: Palette.textSecondary,
  },
  radiusChipTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  divider: {
    height: 1,
    backgroundColor: Palette.border,
    marginVertical: 2,
  },
  subKelasWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  kelasChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: Palette.border,
  },
  saveButton: {
    alignItems: 'center',
    backgroundColor: Palette.ink,
    borderRadius: 999,
    height: 56,
    justifyContent: 'center',
    marginTop: 4,
  },
  saveButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  deleteButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderWidth: 1,
    borderRadius: 999,
    height: 50,
  },
  deleteButtonText: {
    color: Palette.ink,
    fontSize: 14,
    fontWeight: '600',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(20, 14, 36, 0.48)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: '#F7F6FB',
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    maxHeight: '88%',
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 28,
  },
  modalSheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 14,
  },
  modalSheetTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: Palette.text,
  },
  modalFormContent: {
    gap: 14,
    paddingBottom: 16,
  },
  modalButtonRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
  },
  cancelModalButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderWidth: 1,
    borderRadius: 999,
    height: 50,
  },
  cancelModalText: {
    color: Palette.text,
    fontSize: 14,
    fontWeight: '600',
  },
  confirmCreateButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.primary,
    borderRadius: 999,
    height: 50,
  },
  confirmBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(20, 14, 36, 0.48)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  confirmCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 28,
    gap: 12,
    maxWidth: 380,
    padding: 24,
    width: '100%',
  },
  confirmDesc: {
    color: Palette.textSecondary,
    fontSize: 13,
    lineHeight: 19,
  },
  confirmDeleteButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.ink,
    borderRadius: 999,
    height: 50,
  },
  pressed: {
    opacity: 0.75,
  },
});
