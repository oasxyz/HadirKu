import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import React, { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { BulkInsertScroll } from '@/components/bulk-insert-scroll';
import { useToast } from '@/components/toast';
import { EmptyNote, GlassCard, Screen, SectionTitle, TopBar } from '@/components/ui';
import { Palette } from '@/constants/theme';
import { useCurrentUser } from '@/context/auth-context';
import { useLabs } from '@/hooks/use-labs';
import { bulkSaveUsers } from '@/hooks/use-users';
import type { BulkImportKind } from '@/types';
import { isAslabLike } from '@/types';
import {
  parseBulkCsv,
  pilihDanBacaCsv,
  SAMPLE_DEMO_CSV,
  simpanAtauBagikanTemplate,
  TEMPLATE_FILENAME,
  type BulkDraftRow,
} from '@/utils/csv';
import { Logger } from '@/utils/logger';

const TAB_JENIS: { value: BulkImportKind; label: string }[] = [
  { value: 'lab', label: 'Lab' },
  { value: 'praktikan', label: 'Praktikan' },
  { value: 'asprak', label: 'Asprak' },
];

const PANDUAN_KOLOM: Record<BulkImportKind, { judul: string; kolom: string; keterangan: string }> = {
  lab: {
    judul: 'Impor Massal Laboratorium',
    kolom: 'id, namaLab, deskripsi, latitude, longitude, radiusMeter, gracePeriodMenit, dendaNominal, subKelas',
    keterangan: 'Sub-kelas dipisahkan titik-koma (contoh: B1;B2). Radius 20–200 meter.',
  },
  praktikan: {
    judul: 'Impor Massal Praktikan',
    kolom: 'nama, nim, email, kelas',
    keterangan: 'Kelas wajib A1–F2. Praktikan otomatis masuk ke sesi mendatang pada kelasnya.',
  },
  asprak: {
    judul: 'Impor Massal Asisten Praktikum',
    kolom: 'nama, nim, email, kelas, labId',
    keterangan: 'labId merujuk ID laboratorium terdaftar (contoh: lab-informatika-b).',
  },
};

function parseKindParam(raw?: string): BulkImportKind {
  if (raw === 'praktikan' || raw === 'asprak' || raw === 'lab') return raw;
  return 'praktikan';
}

export default function BulkImportScreen() {
  const { tipe } = useLocalSearchParams<{ tipe?: string }>();
  const currentUser = useCurrentUser();
  const { labs, bulkSaveLabs } = useLabs();
  const { tampilkanToast } = useToast();

  const [kind, setKind] = useState<BulkImportKind>(() => parseKindParam(tipe));
  const [draftByKind, setDraftByKind] = useState<Record<BulkImportKind, BulkDraftRow[]>>({
    lab: [],
    praktikan: [],
    asprak: [],
  });
  const [fileNameByKind, setFileNameByKind] = useState<Record<BulkImportKind, string | null>>({
    lab: null,
    praktikan: null,
    asprak: null,
  });
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);
  const isSubmittingRef = useRef(false);

  const knownLabs = useMemo(
    () => labs.map((l) => ({ id: l.id, namaLab: l.namaLab })),
    [labs],
  );
  const knownLabIds = useMemo(() => knownLabs.map((l) => l.id), [knownLabs]);

  // Aturan Tim #5: Hanya Aslab yang boleh mengakses Bulk Import
  if (!isAslabLike(currentUser?.role)) {
    return (
      <Screen
        withTabBar={false}
        header={<TopBar title="Bulk Import CSV" back fallback="/jadwal" />}>
        <EmptyNote
          icon="lock-closed-outline"
          message="Halaman Bulk Import CSV hanya dapat diakses oleh akun Asisten Lab (Aslab)."
        />
      </Screen>
    );
  }

  const activeRows = draftByKind[kind];
  const activeFileName = fileNameByKind[kind];
  const readyCount = activeRows.filter(
    (r) => r.valid && (r.decision === 'accepted' || r.decision === 'edited'),
  ).length;
  const info = PANDUAN_KOLOM[kind];

  function updateActiveRows(next: BulkDraftRow[]) {
    setDraftByKind((prev) => ({ ...prev, [kind]: next }));
  }

  async function handleDownloadTemplate() {
    try {
      const hasil = await simpanAtauBagikanTemplate(kind);
      tampilkanToast(
        hasil.metode === 'folder'
          ? `${hasil.fileName} berhasil disimpan ke folder pilihan.`
          : `Template ${hasil.fileName} siap dibagikan/disimpan.`,
        'sukses',
        'Template CSV',
      );
    } catch (err: unknown) {
      Logger.error('FIRESTORE', 'DOWNLOAD_CSV_TEMPLATE', err);
      tampilkanToast('Gagal menyiapkan berkas template CSV.', 'error', 'Template gagal');
    }
  }

  async function handlePickCsv() {
    if (picking) return;
    setPicking(true);
    try {
      const picked = await pilihDanBacaCsv();
      if (!picked) return;

      const parsed = parseBulkCsv(kind, picked.content, { knownLabIds }) as BulkDraftRow[];
      if (parsed.length === 0) {
        tampilkanToast(
          'Berkas CSV kosong atau tidak memiliki baris data di bawah header.',
          'error',
          'CSV tidak terbaca',
        );
        return;
      }

      setDraftByKind((prev) => ({ ...prev, [kind]: parsed }));
      setFileNameByKind((prev) => ({ ...prev, [kind]: picked.fileName }));
      tampilkanToast(
        `${parsed.length} baris berhasil dibaca dari ${picked.fileName}. Periksa sebelum menyimpan.`,
        'sukses',
        'CSV dimuat',
      );
    } catch (err: unknown) {
      Logger.error('FIRESTORE', 'PICK_CSV_FILE', err);
      tampilkanToast(
        'Gagal membaca berkas CSV. Pastikan berkas berformat teks UTF-8.',
        'error',
        'Gagal membaca file',
      );
    } finally {
      setPicking(false);
    }
  }

  function handleLoadSample() {
    const parsed = parseBulkCsv(kind, SAMPLE_DEMO_CSV[kind], { knownLabIds }) as BulkDraftRow[];
    setDraftByKind((prev) => ({ ...prev, [kind]: parsed }));
    setFileNameByKind((prev) => ({ ...prev, [kind]: `contoh_${TEMPLATE_FILENAME[kind]}` }));
    tampilkanToast(
      `Contoh ${parsed.length} baris (valid & perlu edit) dimuat untuk pengujian review.`,
      'info',
      'Contoh CSV dimuat',
    );
  }

  async function handleCommitBatch() {
    if (isSubmittingRef.current || saving || !currentUser) return;
    if (readyCount === 0) {
      tampilkanToast(
        'Tidak ada baris berstatus Diterima/Diedit yang siap disimpan.',
        'error',
        'Belum ada baris siap',
      );
      return;
    }

    isSubmittingRef.current = true;
    setSaving(true);

    try {
      if (kind === 'lab') {
        const res = await bulkSaveLabs(
          activeRows as BulkDraftRow<'lab'>[],
          currentUser.id,
          currentUser.nama,
        );
        tampilkanToast(
          `${res.savedCount} laboratorium disimpan & tercatat di log audit.`,
          'sukses',
          'Bulk import berhasil',
        );
      } else {
        const res = await bulkSaveUsers(
          kind,
          activeRows as BulkDraftRow<'praktikan' | 'asprak'>[],
          currentUser.id,
        );
        const extraSync =
          kind === 'praktikan' && res.syncedSessionCount > 0
            ? ` (${res.syncedSessionCount} sesi mendatang ikut disinkronkan)`
            : '';
        tampilkanToast(
          `${res.savedCount} ${kind} berhasil disimpan${extraSync}.`,
          'sukses',
          'Bulk import berhasil',
        );
      }

      setDraftByKind((prev) => ({ ...prev, [kind]: [] }));
      setFileNameByKind((prev) => ({ ...prev, [kind]: null }));
    } catch (err: unknown) {
      Logger.error('FIRESTORE', 'BULK_IMPORT_COMMIT', err);
      const msg = err instanceof Error ? err.message : 'Gagal menyimpan data bulk import.';
      tampilkanToast(msg, 'error', 'Bulk import gagal');
    } finally {
      setSaving(false);
      isSubmittingRef.current = false;
    }
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={{ flex: 1 }}>
      <Screen
        withTabBar={false}
        header={<TopBar title="Bulk Import CSV" back fallback="/dashboard" />}>
        <View style={styles.container}>
          {/* Pengalih 3 Jenis Bulk Import */}
          <View style={styles.segmented} accessibilityRole="tablist">
            {TAB_JENIS.map((item) => {
              const aktif = kind === item.value;
              return (
                <Pressable
                  key={item.value}
                  onPress={() => setKind(item.value)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: aktif }}
                  style={[styles.segmentItem, aktif && styles.segmentItemActive]}>
                  <Text style={[styles.segmentText, aktif && styles.segmentTextActive]}>
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Kartu Panduan Kolom & Unggah CSV */}
          <GlassCard style={styles.guideCard}>
            <View style={{ gap: 4 }}>
              <Text style={styles.guideTitle}>{info.judul}</Text>
              <Text style={styles.guideDesc}>{info.keterangan}</Text>
            </View>

            <View style={styles.columnsBox}>
              <Text style={styles.columnsLabel}>Kolom Header CSV:</Text>
              <Text style={styles.columnsMono}>{info.kolom}</Text>
            </View>

            <View style={styles.buttonRow}>
              <Pressable
                onPress={handleDownloadTemplate}
                accessibilityRole="button"
                style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}>
                <Ionicons name="download-outline" size={16} color={Palette.ink} />
                <Text style={styles.secondaryButtonText}>Template</Text>
              </Pressable>

              <Pressable
                onPress={handleLoadSample}
                accessibilityRole="button"
                style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}>
                <Ionicons name="sparkles-outline" size={16} color={Palette.ink} />
                <Text style={styles.secondaryButtonText}>Contoh Uji</Text>
              </Pressable>

              <Pressable
                onPress={handlePickCsv}
                disabled={picking}
                accessibilityRole="button"
                style={({ pressed }) => [styles.uploadButton, pressed && styles.pressed]}>
                {picking ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Ionicons name="document-text-outline" size={16} color="#FFFFFF" />
                    <Text style={styles.uploadButtonText}>Pilih CSV</Text>
                  </>
                )}
              </Pressable>
            </View>
          </GlassCard>

          {/* Daftar Hasil Parse CSV */}
          {activeRows.length === 0 ? (
            <EmptyNote
              icon="cloud-upload-outline"
              message={`Unduh ${TEMPLATE_FILENAME[kind]}, isi data, lalu ketuk Pilih CSV (atau ketuk Contoh Uji untuk mencoba alur Terima / Edit / Tolak).`}
            />
          ) : (
            <>
              <SectionTitle
                title={`Hasil Parse (${activeRows.length} baris)`}
                right={
                  <Pressable
                    onPress={() => {
                      updateActiveRows([]);
                      setFileNameByKind((prev) => ({ ...prev, [kind]: null }));
                    }}
                    hitSlop={8}>
                    <Text style={styles.resetLink}>Bersihkan</Text>
                  </Pressable>
                }
              />
              {activeFileName ? (
                <Text style={styles.fileCaption}>Sumber berkas: {activeFileName}</Text>
              ) : null}

              <BulkInsertScroll
                kind={kind}
                rows={activeRows}
                knownLabs={knownLabs}
                onChangeRows={updateActiveRows}
              />

              <Pressable
                onPress={handleCommitBatch}
                disabled={saving || readyCount === 0}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.commitButton,
                  (saving || readyCount === 0) && styles.commitButtonDisabled,
                  pressed && styles.pressed,
                ]}>
                <Ionicons name="checkmark-done-outline" size={19} color="#FFFFFF" />
                <Text style={styles.commitButtonText}>
                  {saving
                    ? 'Menyimpan ke Firestore…'
                    : `Simpan ${readyCount} ${TAB_JENIS.find((t) => t.value === kind)?.label ?? 'Data'} Terpilih`}
                </Text>
              </Pressable>
            </>
          )}
        </View>
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 16,
    paddingBottom: 24,
  },
  segmented: {
    backgroundColor: '#F7F6FB',
    borderColor: Palette.border,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 4,
    padding: 4,
  },
  segmentItem: {
    alignItems: 'center',
    borderRadius: 999,
    flex: 1,
    paddingVertical: 10,
  },
  segmentItemActive: {
    backgroundColor: Palette.ink,
  },
  segmentText: {
    color: Palette.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  segmentTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  guideCard: {
    backgroundColor: '#F7F6FB',
    borderColor: Palette.border,
    borderRadius: 24,
    gap: 14,
    padding: 18,
  },
  guideTitle: {
    color: Palette.text,
    fontSize: 16,
    fontWeight: '700',
  },
  guideDesc: {
    color: Palette.textSecondary,
    fontSize: 12,
    lineHeight: 18,
  },
  columnsBox: {
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderRadius: 14,
    borderWidth: 1,
    gap: 4,
    padding: 12,
  },
  columnsLabel: {
    color: Palette.textMuted,
    fontSize: 11,
    fontWeight: '700',
  },
  columnsMono: {
    color: Palette.ink,
    fontSize: 12,
    lineHeight: 18,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 8,
  },
  secondaryButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderRadius: 999,
    borderWidth: 1,
    height: 44,
    paddingHorizontal: 10,
  },
  secondaryButtonText: {
    color: Palette.ink,
    fontSize: 12,
    fontWeight: '700',
  },
  uploadButton: {
    flex: 1.15,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: Palette.primary,
    borderRadius: 999,
    height: 44,
    paddingHorizontal: 12,
  },
  uploadButtonText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  resetLink: {
    color: Palette.primary,
    fontSize: 13,
    fontWeight: '700',
  },
  fileCaption: {
    color: Palette.textMuted,
    fontSize: 12,
    marginTop: -10,
  },
  commitButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Palette.ink,
    borderRadius: 999,
    height: 56,
    marginTop: 4,
  },
  commitButtonDisabled: {
    opacity: 0.45,
  },
  commitButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.75,
  },
});
