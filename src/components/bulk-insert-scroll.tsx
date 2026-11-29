import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { LembarBawah } from '@/components/dashboard/lembar-bawah';
import { GarisMagenta, Isian, KartuKaca, PesanGalat, PilihSegmen, ProgresIsian } from '@/components/kelola/bagian-kelola';
import { GridKelas } from '@/components/matkul/lembar-matkul';
import { TombolTebal } from '@/components/matkul/popup-konfirmasi';
import { namaLabSingkat } from '@/components/peta/aktivitas-lab';
import { formatRupiah } from '@/components/ui';
import { Palette } from '@/constants/theme';
import type { BulkImportKind } from '@/types';
import {
  revalidateDraftRows,
  slugifyLabId,
  type BulkDraftRow,
  type ParsedAsprakPayload,
  type ParsedLabPayload,
  type ParsedPraktikanPayload,
} from '@/utils/csv';

interface BulkInsertScrollProps {
  kind: BulkImportKind;
  rows: BulkDraftRow[];
  knownLabs: { id: string; namaLab: string }[];
  onChangeRows: (next: BulkDraftRow[]) => void;
}

export function BulkInsertScroll({
  kind,
  rows,
  knownLabs,
  onChangeRows,
}: BulkInsertScrollProps) {
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  // Naik setiap simpan ditolak supaya pesan galat bergoyang lagi walau isinya sama.
  const [kunciGalat, setKunciGalat] = useState(0);

  // State form modal edit Lab
  const [editId, setEditId] = useState('');
  const [editNamaLab, setEditNamaLab] = useState('');
  const [editDeskripsi, setEditDeskripsi] = useState('');
  const [editLat, setEditLat] = useState('');
  const [editLng, setEditLng] = useState('');
  const [editRadius, setEditRadius] = useState('60');
  const [editGrace, setEditGrace] = useState('15');
  const [editDenda, setEditDenda] = useState('10000');
  const [editSubKelas, setEditSubKelas] = useState<string[]>([]);

  // State form modal edit Praktikan / Asprak
  const [editNamaUser, setEditNamaUser] = useState('');
  const [editNim, setEditNim] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editKelas, setEditKelas] = useState('');
  const [editLabId, setEditLabId] = useState('');

  const knownLabIds = knownLabs.map((l) => l.id);

  const countAccepted = rows.filter(
    (r) => r.valid && (r.decision === 'accepted' || r.decision === 'edited'),
  ).length;
  const countInvalid = rows.filter((r) => !r.valid && r.decision !== 'rejected').length;
  const countRejected = rows.filter((r) => r.decision === 'rejected').length;

  function openEditModal(row: BulkDraftRow) {
    setEditingIndex(row.rowIndex);
    setModalError(null);

    if (kind === 'lab') {
      const p = row.payload as ParsedLabPayload;
      setEditId(p.id);
      setEditNamaLab(p.namaLab);
      setEditDeskripsi(p.deskripsi);
      setEditLat(String(p.latitude));
      setEditLng(String(p.longitude));
      setEditRadius(String(p.radiusMeter));
      setEditGrace(String(p.gracePeriodMenit));
      setEditDenda(String(p.dendaNominal));
      setEditSubKelas(p.subKelas);
    } else if (kind === 'praktikan') {
      const p = row.payload as ParsedPraktikanPayload;
      setEditNamaUser(p.nama);
      setEditNim(p.nim);
      setEditEmail(p.email);
      setEditKelas(p.kelas);
    } else {
      const p = row.payload as ParsedAsprakPayload;
      setEditNamaUser(p.nama);
      setEditNim(p.nim);
      setEditEmail(p.email);
      setEditKelas(p.kelas);
      setEditLabId(p.labId || (knownLabs[0]?.id ?? ''));
    }
  }

  function handleAcceptRow(row: BulkDraftRow) {
    if (!row.valid) {
      // Jika baris masih punya error validasi, buka modal edit agar dilengkapi dulu
      openEditModal(row);
      return;
    }
    const updated = rows.map((r) =>
      r.rowIndex === row.rowIndex ? { ...r, decision: 'accepted' as const } : r,
    );
    onChangeRows(revalidateDraftRows(kind, updated, { knownLabIds }));
  }

  function handleRejectRow(rowIndex: number) {
    const updated = rows.map((r) =>
      r.rowIndex === rowIndex ? { ...r, decision: 'rejected' as const } : r,
    );
    onChangeRows(revalidateDraftRows(kind, updated, { knownLabIds }));
  }

  function handleAcceptAllValid() {
    const updated = rows.map((r) =>
      r.valid && r.decision !== 'edited' ? { ...r, decision: 'accepted' as const } : r,
    );
    onChangeRows(revalidateDraftRows(kind, updated, { knownLabIds }));
  }

  function handleRejectAllInvalid() {
    const updated = rows.map((r) => (!r.valid ? { ...r, decision: 'rejected' as const } : r));
    onChangeRows(revalidateDraftRows(kind, updated, { knownLabIds }));
  }

  function handleSaveEdit() {
    if (editingIndex === null) return;

    const updated = rows.map((r) => {
      if (r.rowIndex !== editingIndex) return r;

      if (kind === 'lab') {
        const nextPayload: ParsedLabPayload = {
          id: slugifyLabId(editId.trim() || editNamaLab),
          namaLab: editNamaLab.trim(),
          deskripsi: editDeskripsi.trim(),
          latitude: Number(editLat),
          longitude: Number(editLng),
          radiusMeter: Number(editRadius),
          gracePeriodMenit: Number(editGrace),
          dendaNominal: Number(editDenda.replace(/\D/g, '') || '0'),
          subKelas: editSubKelas,
        };
        return { ...r, payload: nextPayload, decision: 'edited' as const };
      }

      if (kind === 'praktikan') {
        const nextPayload: ParsedPraktikanPayload = {
          nama: editNamaUser.trim(),
          nim: editNim.trim(),
          email: editEmail.trim().toLowerCase(),
          kelas: editKelas.trim().toUpperCase(),
        };
        return { ...r, payload: nextPayload, decision: 'edited' as const };
      }

      const nextPayload: ParsedAsprakPayload = {
        nama: editNamaUser.trim(),
        nim: editNim.trim(),
        email: editEmail.trim().toLowerCase(),
        kelas: editKelas.trim().toUpperCase(),
        labId: slugifyLabId(editLabId),
      };
      return { ...r, payload: nextPayload, decision: 'edited' as const };
    });

    const revalidated = revalidateDraftRows(kind, updated, { knownLabIds });
    const target = revalidated.find((r) => r.rowIndex === editingIndex);

    if (target && !target.valid) {
      setModalError(target.errors.join(' · '));
      setKunciGalat((n) => n + 1);
      return;
    }

    onChangeRows(revalidated);
    setEditingIndex(null);
    setModalError(null);
  }

  function toggleSubKelas(kode: string) {
    if (editSubKelas.includes(kode)) {
      setEditSubKelas(editSubKelas.filter((k) => k !== kode));
    } else {
      setEditSubKelas([...editSubKelas, kode].sort());
    }
  }

  function renderRowText(row: BulkDraftRow): { title: string; subtitle: string } {
    if (kind === 'lab') {
      const p = row.payload as ParsedLabPayload;
      const kelasStr = p.subKelas.length > 0 ? ` · Kelas ${p.subKelas.join(', ')}` : '';
      return {
        title: `${p.namaLab || '(Tanpa Nama)'} (${p.id || '-'})`,
        subtitle: `Radius ${p.radiusMeter}m · Grace ${p.gracePeriodMenit}m · ${formatRupiah(p.dendaNominal)}${kelasStr}`,
      };
    }
    if (kind === 'praktikan') {
      const p = row.payload as ParsedPraktikanPayload;
      return {
        title: `${p.nama || '(Tanpa Nama)'} · ${p.nim || '-'}`,
        subtitle: `${p.email || '-'} · Kelas ${p.kelas || '-'}`,
      };
    }
    const p = row.payload as ParsedAsprakPayload;
    return {
      title: `${p.nama || '(Tanpa Nama)'} · ${p.nim || '-'}`,
      subtitle: `${p.email || '-'} · Kelas ${p.kelas || '-'} · Lab: ${p.labId || '-'}`,
    };
  }

  const total = rows.length;

  // Bilah kemajuan lembar edit: isian wajib yang sudah terisi.
  const wajib =
    kind === 'lab'
      ? [editNamaLab.trim().length >= 3, editLat.trim() !== '' && !Number.isNaN(Number(editLat)), editLng.trim() !== '' && !Number.isNaN(Number(editLng))]
      : [
          editNamaUser.trim() !== '',
          /^\d{6,20}$/.test(editNim.trim()),
          /^\S+@\S+\.\S+$/.test(editEmail.trim()),
          editKelas !== '',
          ...(kind === 'asprak' ? [editLabId.trim() !== ''] : []),
        ];
  const wajibTerisi = wajib.filter(Boolean).length;
  const wajibTotal = wajib.length;

  return (
    <View style={styles.wrapper}>
      {/* Ringkasan & Aksi Massal, bergaya kartu kaca Dashboard */}
      <KartuKaca>
        <View style={styles.angkaBaris}>
          <Angka nilai={countAccepted} label="Siap" magenta />
          <Angka nilai={countInvalid} label="Perlu edit" garis />
          <Angka nilai={countRejected} label="Ditolak" garis />
        </View>
        <GarisMagenta persen={total ? (countAccepted / total) * 100 : 0} />
        <View style={styles.massal}>
          <Pressable onPress={handleAcceptAllValid} hitSlop={6} accessibilityRole="button">
            <Text style={styles.tautan}>Terima semua valid</Text>
          </Pressable>
          {countInvalid > 0 ? (
            <Pressable onPress={handleRejectAllInvalid} hitSlop={6} accessibilityRole="button">
              <Text style={[styles.tautan, { color: Palette.textSecondary }]}>Tolak semua invalid</Text>
            </Pressable>
          ) : null}
        </View>
      </KartuKaca>

      {/* Daftar Baris CSV */}
      <View style={styles.list}>
        {rows.map((row) => {
          const { title, subtitle } = renderRowText(row);
          const diterima = row.decision === 'accepted' || row.decision === 'edited';
          const ditolak = row.decision === 'rejected';
          const perluEdit = !ditolak && row.errors.length > 0;
          const status = ditolak
            ? 'Ditolak'
            : perluEdit
              ? 'Perlu edit'
              : row.decision === 'edited'
                ? 'Diedit'
                : diterima
                  ? 'Diterima'
                  : 'Menunggu';
          return (
            <View key={`${kind}-${row.rowIndex}`} style={[styles.baris, diterima && !perluEdit && styles.barisSiap, ditolak && styles.barisTolak]}>
              <View style={styles.barisKepala}>
                <View style={{ flex: 1, gap: 1 }}>
                  <Text style={styles.barisJudul} numberOfLines={1}>
                    {title}
                  </Text>
                  <Text style={styles.barisSub} numberOfLines={2}>
                    {subtitle}
                  </Text>
                </View>
                <Text
                  style={[
                    styles.status,
                    diterima && !perluEdit && { color: Palette.primary },
                    perluEdit && { color: Palette.danger },
                  ]}>
                  {status}
                </Text>
              </View>
              {perluEdit ? <Text style={styles.galat}>{row.errors.join(' · ')}</Text> : null}
              <View style={styles.barisAksi}>
                <TombolBaris label="Terima" aktif={diterima && !perluEdit} onPress={() => handleAcceptRow(row)} />
                <TombolBaris label="Edit" onPress={() => openEditModal(row)} />
                <TombolBaris label="Tolak" aktif={ditolak} onPress={() => handleRejectRow(row.rowIndex)} />
              </View>
            </View>
          );
        })}
      </View>

      {/* Lembar edit baris (gaya sama dengan lembar Matkul & Kelas) */}
      <LembarBawah
        terbuka={editingIndex !== null}
        onTutup={() => setEditingIndex(null)}
        judul={`Edit baris ${editingIndex !== null ? editingIndex + 1 : ''}`}
        sub="Perbaiki isian lalu terima barisnya">
        <View style={styles.form}>
          <ProgresIsian terisi={wajibTerisi} total={wajibTotal} />
          {kind === 'lab' ? (
            <>
              <Isian label="Nama Laboratorium *" value={editNamaLab} onChangeText={setEditNamaLab} placeholder="Lab Multimedia" />
              <Isian label="ID Dokumen Lab" value={editId} onChangeText={setEditId} autoCapitalize="none" placeholder="lab-multimedia" />
              <Isian label="Deskripsi" value={editDeskripsi} onChangeText={setEditDeskripsi} placeholder="Gedung E FSM UNDIP" />
              <View style={styles.duaKolom}>
                <Isian label="Latitude *" value={editLat} onChangeText={setEditLat} keyboardType="numeric" />
                <Isian label="Longitude *" value={editLng} onChangeText={setEditLng} keyboardType="numeric" />
              </View>
              <View style={styles.duaKolom}>
                <Isian label="Radius (20–200 m)" value={editRadius} onChangeText={setEditRadius} keyboardType="number-pad" />
                <Isian label="Grace (Menit)" value={editGrace} onChangeText={setEditGrace} keyboardType="number-pad" />
              </View>
              <Isian
                label={`Nominal Denda (${formatRupiah(Number(editDenda) || 0)})`}
                value={editDenda}
                onChangeText={(v) => setEditDenda(v.replace(/\D/g, ''))}
                keyboardType="number-pad"
              />
              <Text style={styles.label}>Sub-Kelas</Text>
              <GridKelas pilihan={editSubKelas} onTekan={toggleSubKelas} />
            </>
          ) : (
            <>
              <Isian label="Nama Lengkap *" value={editNamaUser} onChangeText={setEditNamaUser} placeholder="Contoh: Raka Pratama" />
              <Isian
                label="NIM (6–20 digit angka) *"
                value={editNim}
                onChangeText={setEditNim}
                keyboardType="number-pad"
                placeholder="24060123120001"
              />
              <Isian
                label="Email Institusi *"
                value={editEmail}
                onChangeText={setEditEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                placeholder="nama@students.undip.ac.id"
              />
              <Text style={styles.label}>Kelas Praktikum (A1–F2) *</Text>
              <GridKelas pilihan={editKelas ? [editKelas] : []} onTekan={setEditKelas} />

              {kind === 'asprak' ? (
                <>
                  <Text style={styles.label}>Laboratorium Penugasan (labId) *</Text>
                  {knownLabs.length > 0 ? (
                    <PilihSegmen
                      gulir={knownLabs.length > 4}
                      opsi={knownLabs.map((l) => ({ value: l.id, label: namaLabSingkat(l.namaLab).replace(/^Dekanat FSM$/, 'Dekanat') }))}
                      nilai={editLabId}
                      onPilih={setEditLabId}
                    />
                  ) : null}
                  <Isian
                    label="labId"
                    value={editLabId}
                    onChangeText={setEditLabId}
                    autoCapitalize="none"
                    placeholder="lab-informatika-b"
                  />
                </>
              ) : null}
            </>
          )}

          <PesanGalat pesan={modalError} kunci={kunciGalat} />

          <View style={styles.aksiLembar}>
            <TombolTebal label="Simpan & Terima Baris" onPress={handleSaveEdit} />
            <TombolTebal label="Batal" varian="teks" onPress={() => setEditingIndex(null)} />
          </View>
        </View>
      </LembarBawah>
    </View>
  );
}

function Angka({ nilai, label, magenta = false, garis = false }: { nilai: number; label: string; magenta?: boolean; garis?: boolean }) {
  return (
    <View style={[styles.angka, garis && styles.angkaGaris]}>
      <Text style={[styles.angkaNilai, magenta && { color: Palette.primary }]}>{nilai}</Text>
      <Text style={styles.angkaLabel}>{label}</Text>
    </View>
  );
}

function TombolBaris({ label, onPress, aktif = false }: { label: string; onPress: () => void; aktif?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: aktif }}
      style={({ pressed }) => [styles.tombolBaris, aktif && styles.tombolBarisAktif, pressed && { transform: [{ scale: 0.96 }] }]}>
      <Text style={[styles.tombolBarisTeks, aktif && { color: '#FFFFFF' }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: 12 },
  angkaBaris: { flexDirection: 'row' },
  angka: { flex: 1, gap: 1 },
  angkaGaris: { borderLeftColor: Palette.border, borderLeftWidth: 1, paddingLeft: 12 },
  angkaNilai: { color: Palette.text, fontSize: 24, fontWeight: '800' },
  angkaLabel: { color: Palette.textSecondary, fontSize: 11.5, fontWeight: '600' },
  massal: { flexDirection: 'row', gap: 18 },
  tautan: { color: Palette.primary, fontSize: 12.5, fontWeight: '700' },
  list: { gap: 10 },
  baris: {
    backgroundColor: '#F7F6FB',
    borderColor: Palette.border,
    borderRadius: 18,
    borderWidth: 1,
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  barisSiap: { backgroundColor: '#FBEAF8', borderColor: Palette.primary, borderWidth: 1.5 },
  barisTolak: { backgroundColor: '#F3F1F6', opacity: 0.55 },
  barisKepala: { alignItems: 'flex-start', flexDirection: 'row', gap: 10 },
  barisJudul: { color: Palette.text, fontSize: 14, fontWeight: '700' },
  barisSub: { color: Palette.textSecondary, fontSize: 12 },
  status: { color: Palette.textSecondary, fontSize: 11.5, fontWeight: '700', paddingTop: 2 },
  galat: { color: Palette.danger, fontSize: 12, lineHeight: 17 },
  barisAksi: { flexDirection: 'row', gap: 8 },
  tombolBaris: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderRadius: 999,
    borderWidth: 1,
    flex: 1,
    justifyContent: 'center',
    minHeight: 34,
  },
  tombolBarisAktif: { backgroundColor: Palette.ink, borderColor: Palette.ink },
  tombolBarisTeks: { color: Palette.text, fontSize: 12.5, fontWeight: '700' },
  form: { gap: 12 },
  duaKolom: { flexDirection: 'row', gap: 10 },
  label: { color: Palette.textSecondary, fontSize: 12.5, fontWeight: '700' },
  aksiLembar: { gap: 4, marginTop: 4 },
});
