import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import {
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

import { BulkRowCard, formatRupiah } from '@/components/ui';
import { DAFTAR_KELAS } from '@/constants/kelas';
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

  return (
    <View style={styles.wrapper}>
      {/* Ringkasan & Aksi Massal */}
      <View style={styles.summaryBar}>
        <View style={styles.summaryBadges}>
          <View style={[styles.statPill, styles.statPillPrimary]}>
            <Text style={styles.statPillTextLight}>Siap: {countAccepted}</Text>
          </View>
          {countInvalid > 0 ? (
            <View style={[styles.statPill, styles.statPillWarn]}>
              <Text style={styles.statPillTextWarn}>Perlu Edit: {countInvalid}</Text>
            </View>
          ) : null}
          {countRejected > 0 ? (
            <View style={styles.statPill}>
              <Text style={styles.statPillText}>Ditolak: {countRejected}</Text>
            </View>
          ) : null}
        </View>

        <View style={styles.quickActionRow}>
          <Pressable
            onPress={handleAcceptAllValid}
            style={({ pressed }) => [styles.quickBtn, pressed && styles.pressed]}>
            <Text style={styles.quickBtnText}>Terima Semua Valid</Text>
          </Pressable>
          {countInvalid > 0 ? (
            <Pressable
              onPress={handleRejectAllInvalid}
              style={({ pressed }) => [styles.quickBtn, pressed && styles.pressed]}>
              <Text style={styles.quickBtnText}>Tolak Semua Invalid</Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      {/* Daftar Baris CSV */}
      <View style={styles.list}>
        {rows.map((row) => {
          const { title, subtitle } = renderRowText(row);
          const msg =
            row.decision === 'rejected'
              ? 'Baris ditolak dan tidak akan disimpan.'
              : row.errors.length > 0
                ? `Perlu perbaikan: ${row.errors.join(' · ')}`
                : undefined;

          return (
            <BulkRowCard
              key={`${kind}-${row.rowIndex}`}
              index={row.rowIndex}
              title={title}
              subtitle={subtitle}
              status={row.decision}
              message={msg}
              onAccept={
                row.decision !== 'accepted' && row.decision !== 'edited'
                  ? () => handleAcceptRow(row)
                  : undefined
              }
              onEdit={() => openEditModal(row)}
              onReject={
                row.decision !== 'rejected' ? () => handleRejectRow(row.rowIndex) : undefined
              }
            />
          );
        })}
      </View>

      {/* Modal Edit Baris CSV */}
      <Modal
        visible={editingIndex !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setEditingIndex(null)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                Edit Baris #{editingIndex !== null ? editingIndex + 1 : ''}
              </Text>
              <Pressable onPress={() => setEditingIndex(null)} hitSlop={10}>
                <Ionicons name="close-circle" size={28} color={Palette.textSecondary} />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.modalForm}>
              {kind === 'lab' ? (
                <>
                  <View style={styles.fieldStack}>
                    <Text style={styles.label}>Nama Laboratorium *</Text>
                    <TextInput
                      style={styles.input}
                      value={editNamaLab}
                      onChangeText={setEditNamaLab}
                      placeholder="Lab Multimedia"
                      placeholderTextColor={Palette.textMuted}
                    />
                  </View>

                  <View style={styles.fieldStack}>
                    <Text style={styles.label}>ID Dokumen Lab</Text>
                    <TextInput
                      style={styles.input}
                      value={editId}
                      onChangeText={setEditId}
                      autoCapitalize="none"
                      placeholder="lab-multimedia"
                      placeholderTextColor={Palette.textMuted}
                    />
                  </View>

                  <View style={styles.fieldStack}>
                    <Text style={styles.label}>Deskripsi</Text>
                    <TextInput
                      style={styles.input}
                      value={editDeskripsi}
                      onChangeText={setEditDeskripsi}
                      placeholder="Gedung E FSM UNDIP"
                      placeholderTextColor={Palette.textMuted}
                    />
                  </View>

                  <View style={styles.fieldRow}>
                    <View style={styles.fieldHalf}>
                      <Text style={styles.label}>Latitude *</Text>
                      <TextInput
                        style={styles.input}
                        value={editLat}
                        onChangeText={setEditLat}
                        keyboardType="numeric"
                      />
                    </View>
                    <View style={styles.fieldHalf}>
                      <Text style={styles.label}>Longitude *</Text>
                      <TextInput
                        style={styles.input}
                        value={editLng}
                        onChangeText={setEditLng}
                        keyboardType="numeric"
                      />
                    </View>
                  </View>

                  <View style={styles.fieldRow}>
                    <View style={styles.fieldHalf}>
                      <Text style={styles.label}>Radius (20–200 m)</Text>
                      <TextInput
                        style={styles.input}
                        value={editRadius}
                        onChangeText={setEditRadius}
                        keyboardType="number-pad"
                      />
                    </View>
                    <View style={styles.fieldHalf}>
                      <Text style={styles.label}>Grace (Menit)</Text>
                      <TextInput
                        style={styles.input}
                        value={editGrace}
                        onChangeText={setEditGrace}
                        keyboardType="number-pad"
                      />
                    </View>
                  </View>

                  <View style={styles.fieldStack}>
                    <Text style={styles.label}>Nominal Denda (Rp)</Text>
                    <TextInput
                      style={styles.input}
                      value={editDenda}
                      onChangeText={(v) => setEditDenda(v.replace(/\D/g, ''))}
                      keyboardType="number-pad"
                    />
                  </View>

                  <View style={styles.fieldStack}>
                    <Text style={styles.label}>Sub-Kelas</Text>
                    <View style={styles.chipsWrap}>
                      {DAFTAR_KELAS.map((kode) => {
                        const aktif = editSubKelas.includes(kode);
                        return (
                          <Pressable
                            key={kode}
                            onPress={() => toggleSubKelas(kode)}
                            style={[styles.chipOption, aktif && styles.chipOptionActive]}>
                            <Text
                              style={[styles.chipOptionText, aktif && styles.chipOptionTextActive]}>
                              {kode}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                </>
              ) : (
                <>
                  <View style={styles.fieldStack}>
                    <Text style={styles.label}>Nama Lengkap *</Text>
                    <TextInput
                      style={styles.input}
                      value={editNamaUser}
                      onChangeText={setEditNamaUser}
                      placeholder="Contoh: Raka Pratama"
                      placeholderTextColor={Palette.textMuted}
                    />
                  </View>

                  <View style={styles.fieldStack}>
                    <Text style={styles.label}>NIM (6–20 digit angka) *</Text>
                    <TextInput
                      style={styles.input}
                      value={editNim}
                      onChangeText={setEditNim}
                      keyboardType="number-pad"
                      placeholder="24060123120001"
                      placeholderTextColor={Palette.textMuted}
                    />
                  </View>

                  <View style={styles.fieldStack}>
                    <Text style={styles.label}>Email Institusi *</Text>
                    <TextInput
                      style={styles.input}
                      value={editEmail}
                      onChangeText={setEditEmail}
                      keyboardType="email-address"
                      autoCapitalize="none"
                      placeholder="nama@students.undip.ac.id"
                      placeholderTextColor={Palette.textMuted}
                    />
                  </View>

                  <View style={styles.fieldStack}>
                    <Text style={styles.label}>Kelas Praktikum (A1–F2) *</Text>
                    <View style={styles.chipsWrap}>
                      {DAFTAR_KELAS.map((kode) => {
                        const aktif = editKelas === kode;
                        return (
                          <Pressable
                            key={kode}
                            onPress={() => setEditKelas(kode)}
                            style={[styles.chipOption, aktif && styles.chipOptionActive]}>
                            <Text
                              style={[styles.chipOptionText, aktif && styles.chipOptionTextActive]}>
                              {kode}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>

                  {kind === 'asprak' ? (
                    <View style={styles.fieldStack}>
                      <Text style={styles.label}>Laboratorium Penugasan (labId) *</Text>
                      {knownLabs.length > 0 ? (
                        <View style={styles.chipsWrap}>
                          {knownLabs.map((l) => {
                            const aktif = editLabId === l.id;
                            return (
                              <Pressable
                                key={l.id}
                                onPress={() => setEditLabId(l.id)}
                                style={[styles.chipOption, aktif && styles.chipOptionActive]}>
                                <Text
                                  style={[
                                    styles.chipOptionText,
                                    aktif && styles.chipOptionTextActive,
                                  ]}>
                                  {l.namaLab}
                                </Text>
                              </Pressable>
                            );
                          })}
                        </View>
                      ) : null}
                      <TextInput
                        style={styles.input}
                        value={editLabId}
                        onChangeText={setEditLabId}
                        autoCapitalize="none"
                        placeholder="lab-informatika-b"
                        placeholderTextColor={Palette.textMuted}
                      />
                    </View>
                  ) : null}
                </>
              )}

              {modalError ? (
                <View style={styles.errorBanner}>
                  <Text style={styles.errorBannerText}>{modalError}</Text>
                </View>
              ) : null}

              <View style={styles.modalActions}>
                <Pressable
                  onPress={() => setEditingIndex(null)}
                  style={({ pressed }) => [styles.cancelBtn, pressed && styles.pressed]}>
                  <Text style={styles.cancelBtnText}>Batal</Text>
                </Pressable>
                <Pressable
                  onPress={handleSaveEdit}
                  style={({ pressed }) => [styles.saveBtn, pressed && styles.pressed]}>
                  <Text style={styles.saveBtnText}>Simpan &amp; Terima Baris</Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: 12,
  },
  summaryBar: {
    backgroundColor: '#F7F6FB',
    borderColor: Palette.border,
    borderRadius: 20,
    borderWidth: 1,
    gap: 10,
    padding: 14,
  },
  summaryBadges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  statPill: {
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  statPillPrimary: {
    backgroundColor: Palette.primary,
    borderColor: Palette.primary,
  },
  statPillWarn: {
    backgroundColor: Palette.warningMuted,
    borderColor: Palette.warningMuted,
  },
  statPillText: {
    color: Palette.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  statPillTextLight: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  statPillTextWarn: {
    color: Palette.warning,
    fontSize: 12,
    fontWeight: '700',
  },
  quickActionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  quickBtn: {
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  quickBtnText: {
    color: Palette.ink,
    fontSize: 12,
    fontWeight: '700',
  },
  list: {
    gap: 10,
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
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  modalTitle: {
    color: Palette.text,
    fontSize: 18,
    fontWeight: '700',
  },
  modalForm: {
    gap: 12,
    paddingBottom: 16,
  },
  fieldStack: {
    gap: 6,
  },
  fieldRow: {
    flexDirection: 'row',
    gap: 10,
  },
  fieldHalf: {
    flex: 1,
    gap: 6,
  },
  label: {
    color: Palette.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  input: {
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderRadius: 16,
    borderWidth: 1,
    color: Palette.text,
    fontSize: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chipOption: {
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  chipOptionActive: {
    backgroundColor: Palette.ink,
    borderColor: Palette.ink,
  },
  chipOptionText: {
    color: Palette.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  chipOptionTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  errorBanner: {
    backgroundColor: Palette.dangerMuted,
    borderRadius: 14,
    padding: 12,
  },
  errorBannerText: {
    color: Palette.danger,
    fontSize: 12,
    fontWeight: '600',
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  cancelBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderRadius: 999,
    borderWidth: 1,
    height: 48,
  },
  cancelBtnText: {
    color: Palette.text,
    fontSize: 14,
    fontWeight: '600',
  },
  saveBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.primary,
    borderRadius: 999,
    height: 48,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.75,
  },
});
