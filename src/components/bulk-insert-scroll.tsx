import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { KOTAK_FILTER_TEBAL } from '@/components/kotak-tebal';
import { LembarBawah } from '@/components/dashboard/lembar-bawah';
import { Isian, PesanGalat, PilihSegmen, ProgresIsian } from '@/components/kelola/bagian-kelola';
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
  /** Simpan baris siap ke Firestore (tombol yang sama dengan tombol Simpan di bawah daftar). */
  onSimpan: () => void;
  menyimpan: boolean;
}

export function BulkInsertScroll({
  kind,
  rows,
  knownLabs,
  onChangeRows,
  onSimpan,
  menyimpan,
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

  const countInvalid = rows.filter((r) => !r.valid && r.decision !== 'rejected').length;
  // Baris valid yang belum berstatus siap (mis. sempat ditolak). Baris valid hasil baca CSV sudah
  // otomatis Diterima, jadi bila jumlahnya 0 tombol massal langsung menjadi tombol Simpan.
  const countBisaDiterima = rows.filter(
    (r) => r.valid && r.decision !== 'accepted' && r.decision !== 'edited',
  ).length;
  const countSiap = rows.filter((r) => r.valid && (r.decision === 'accepted' || r.decision === 'edited')).length;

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

  /** Teks satu baris: judul (nama saja), sub (data utama), detail (email/ID, lebih redup). */
  function renderRowText(row: BulkDraftRow): { title: string; subtitle: string; detail: string } {
    if (kind === 'lab') {
      const p = row.payload as ParsedLabPayload;
      return {
        title: p.namaLab || '(Tanpa Nama)',
        subtitle: `${p.radiusMeter} m · telat ${p.gracePeriodMenit} mnt · ${formatRupiah(p.dendaNominal)}`,
        detail: `ID ${p.id || '-'}${p.subKelas.length > 0 ? ` · Kelas ${p.subKelas.join(', ')}` : ''}`,
      };
    }
    if (kind === 'praktikan') {
      const p = row.payload as ParsedPraktikanPayload;
      return {
        title: p.nama || '(Tanpa Nama)',
        subtitle: `${p.nim || '-'} · Kelas ${p.kelas || '-'}`,
        detail: p.email || '-',
      };
    }
    const p = row.payload as ParsedAsprakPayload;
    return {
      title: p.nama || '(Tanpa Nama)',
      subtitle: `${p.nim || '-'} · Kelas ${p.kelas || '-'} · ${p.labId || '-'}`,
      detail: p.email || '-',
    };
  }

  // Status tampilan tiap baris, dipakai kotak filter dan daftar.
  const [filterBaris, setFilterBaris] = useState<StatusBaris | null>(null);
  const hitungStatus: Record<StatusBaris, number> = { siap: 0, perlu: 0, belum: 0, tolak: 0 };
  rows.forEach((r) => {
    hitungStatus[statusBaris(r)] += 1;
  });
  const barisTampil = filterBaris ? rows.filter((r) => statusBaris(r) === filterBaris) : rows;

  // Bilah kemajuan lembar edit: isian wajib yang sudah terisi dengan nilai sah
  // (koordinat di luar rentang tidak dihitung, supaya bilah tidak menulis "Siap disimpan").
  const dalamRentang = (teks: string, batas: number) => teks.trim() !== '' && Math.abs(Number(teks)) <= batas;
  const wajib =
    kind === 'lab'
      ? [editNamaLab.trim().length >= 3, dalamRentang(editLat, 90), dalamRentang(editLng, 180)]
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
      {/* Ringkasan & Aksi Massal: kotak filter seperti kotak Hadir/Sakit/Izin/Belum Hadir di Rekap.
          Ketuk kotak untuk menyaring daftar, ketuk lagi untuk menampilkan semua. */}
      <View style={styles.ringkas}>
        <View style={styles.kotakBaris}>
          {KOTAK_FILTER.map((k) => (
            <KotakFilter
              key={k.nilai}
              label={k.label}
              nilai={hitungStatus[k.nilai]}
              warna={k.warna}
              terpilih={filterBaris === k.nilai}
              onPress={() => setFilterBaris(filterBaris === k.nilai ? null : k.nilai)}
            />
          ))}
        </View>
        <View style={styles.massal}>
          {countBisaDiterima > 0 ? (
            <Pressable
              onPress={handleAcceptAllValid}
              accessibilityRole="button"
              style={({ pressed }) => [styles.massalTombol, styles.tombolBarisHitam, pressed && styles.tombolDitekan]}>
              <Text style={[styles.tombolBarisTeks, { color: '#FFFFFF' }]}>Terima {countBisaDiterima} baris valid</Text>
            </Pressable>
          ) : (
            <Pressable
              onPress={onSimpan}
              disabled={countSiap === 0 || menyimpan}
              accessibilityRole="button"
              accessibilityState={{ disabled: countSiap === 0 || menyimpan, busy: menyimpan }}
              style={({ pressed }) => [
                styles.massalTombol,
                styles.tombolBarisHitam,
                (countSiap === 0 || menyimpan) && { opacity: 0.5 },
                pressed && styles.tombolDitekan,
              ]}>
              <Text style={[styles.tombolBarisTeks, { color: '#FFFFFF' }]}>
                {menyimpan ? 'Menyimpan…' : `Simpan ${countSiap} baris siap`}
              </Text>
            </Pressable>
          )}
          {countInvalid > 0 ? (
            <Pressable
              onPress={handleRejectAllInvalid}
              accessibilityRole="button"
              style={({ pressed }) => [styles.massalTombol, pressed && styles.tombolDitekan]}>
              <Text style={styles.tombolBarisTeks}>Tolak yang salah</Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      {/* Daftar Baris CSV: satu kartu per baris. Kode kiri = nomor baris CSV, status teks di kanan,
          aksi kecil rata kanan (Tolak teks, Edit putih, Terima hitam). */}
      <View style={styles.list}>
        {barisTampil.length === 0 ? (
          <Text style={styles.kosong}>Tidak ada baris dengan status ini. Ketuk kotaknya lagi untuk menampilkan semua.</Text>
        ) : null}
        {barisTampil.map((row) => {
          const { title, subtitle, detail } = renderRowText(row);
          const diterima = row.decision === 'accepted' || row.decision === 'edited';
          const ditolak = row.decision === 'rejected';
          const perluEdit = !ditolak && row.errors.length > 0;
          const siap = diterima && !perluEdit;
          const status = ditolak ? 'Ditolak' : perluEdit ? 'Perlu edit' : row.decision === 'edited' ? 'Diedit' : siap ? 'Diterima' : 'Belum diperiksa';
          return (
            <View key={`${kind}-${row.rowIndex}`} style={[styles.baris, siap && styles.barisSiap, perluEdit && styles.barisGalat, ditolak && styles.barisTolak]}>
              <View style={styles.barisKepala}>
                <Text style={[styles.barisNama, ditolak && styles.coret]} numberOfLines={1}>
                  {title}
                </Text>
                <Text
                  style={[
                    styles.status,
                    siap && { color: Palette.primary },
                    perluEdit && { color: Palette.danger },
                  ]}>
                  {status}
                </Text>
              </View>
              <Text style={styles.barisSub} numberOfLines={1}>
                {subtitle}
              </Text>
              <Text style={styles.barisDetail} numberOfLines={1}>
                {detail}
              </Text>
              {perluEdit ? <Text style={styles.galat}>{row.errors.join(' · ')}</Text> : null}
              <View style={styles.barisAksi}>
                {ditolak ? null : <TombolBaris label="Tolak" onPress={() => handleRejectRow(row.rowIndex)} />}
                <TombolBaris label="Edit" onPress={() => openEditModal(row)} />
                {siap ? null : <TombolBaris label={ditolak ? 'Terima lagi' : 'Terima'} hitam onPress={() => handleAcceptRow(row)} />}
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

type StatusBaris = 'siap' | 'perlu' | 'belum' | 'tolak';

function statusBaris(r: BulkDraftRow): StatusBaris {
  if (r.decision === 'rejected') return 'tolak';
  if (r.errors.length > 0) return 'perlu';
  if (r.decision === 'accepted' || r.decision === 'edited') return 'siap';
  return 'belum';
}

const KOTAK_FILTER: { nilai: StatusBaris; label: string; warna: string }[] = [
  { nilai: 'siap', label: 'Siap', warna: Palette.primary },
  { nilai: 'perlu', label: 'Perlu edit', warna: Palette.danger },
  { nilai: 'belum', label: 'Belum', warna: Palette.text },
  { nilai: 'tolak', label: 'Ditolak', warna: Palette.textMuted },
];

/** Kotak angka yang juga filter, sama dengan SummaryBox di Rekap. */
function KotakFilter({
  label,
  nilai,
  warna,
  terpilih,
  onPress,
}: {
  label: string;
  nilai: number;
  warna: string;
  terpilih: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: terpilih }}
      accessibilityLabel={`${label} ${nilai} baris, ketuk untuk menyaring daftar`}
      style={({ pressed }) => [styles.kotak, terpilih && styles.kotakTerpilih, pressed && styles.kotakDitekan]}>
      <Text style={[styles.kotakAngka, { color: terpilih ? '#FFFFFF' : warna }]}>{nilai}</Text>
      <Text style={[styles.kotakLabel, terpilih && { color: '#FFFFFF' }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

function TombolBaris({ label, onPress, hitam = false }: { label: string; onPress: () => void; hitam?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.tombolBaris, { flex: 1 }, hitam && styles.tombolBarisHitam, pressed && styles.tombolDitekan]}>
      <Text style={[styles.tombolBarisTeks, hitam && { color: '#FFFFFF' }]}>{label}</Text>
    </Pressable>
  );
}

const GARIS = '#E2DCEB';

const styles = StyleSheet.create({
  wrapper: { gap: 12 },
  ringkas: { gap: 12 },
  kotakBaris: { flexDirection: 'row', gap: 8 },
  kotak: KOTAK_FILTER_TEBAL.kotak,
  kotakTerpilih: KOTAK_FILTER_TEBAL.terpilih,
  kotakDitekan: KOTAK_FILTER_TEBAL.ditekan,
  kotakAngka: KOTAK_FILTER_TEBAL.angka,
  kotakLabel: KOTAK_FILTER_TEBAL.label,
  kosong: { color: Palette.textMuted, fontSize: 12.5, paddingVertical: 8, textAlign: 'center' },
  massal: { flexDirection: 'row', gap: 10 },
  massalTombol: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: '#E2DCEB',
    borderRadius: 999,
    borderWidth: 2,
    boxShadow: '0 3px 0 #E2DCEB',
    flex: 1,
    justifyContent: 'center',
    marginBottom: 3,
    minHeight: 42,
  },
  list: { gap: 10 },
  baris: {
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderRadius: 18,
    borderWidth: 1,
    gap: 3,
    paddingBottom: 10,
    paddingHorizontal: 14,
    paddingTop: 12,
  },
  barisSiap: { borderColor: Palette.primary, borderWidth: 1.5 },
  barisGalat: { borderColor: 'rgba(225, 29, 72, 0.45)', borderWidth: 1.5 },
  barisTolak: { backgroundColor: '#F3F1F6', opacity: 0.6 },
  barisKepala: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  barisNama: { color: Palette.text, flex: 1, fontSize: 15, fontWeight: '700' },
  coret: { textDecorationLine: 'line-through' },
  barisSub: { color: Palette.textSecondary, fontSize: 12.5 },
  barisDetail: { color: Palette.textMuted, fontSize: 12 },
  status: { color: Palette.textMuted, fontSize: 11.5, fontWeight: '700' },
  galat: { color: Palette.danger, fontSize: 12, lineHeight: 17, marginTop: 4 },
  barisAksi: { flexDirection: 'row', gap: 8, marginTop: 10 },
  tombolBaris: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: GARIS,
    borderRadius: 999,
    borderWidth: 2,
    boxShadow: `0 3px 0 ${GARIS}`,
    justifyContent: 'center',
    marginBottom: 3,
    minHeight: 36,
    paddingHorizontal: 16,
  },
  tombolBarisHitam: { backgroundColor: Palette.ink, borderColor: Palette.ink, boxShadow: '0 3px 0 #000000' },
  tombolDitekan: { boxShadow: '0 0 0 transparent', transform: [{ translateY: 3 }] },
  tombolBarisTeks: { color: Palette.text, fontSize: 13, fontWeight: '700' },
  form: { gap: 12 },
  duaKolom: { flexDirection: 'row', gap: 10 },
  label: { color: Palette.textSecondary, fontSize: 12.5, fontWeight: '700' },
  aksiLembar: { gap: 4, marginTop: 4 },
});
