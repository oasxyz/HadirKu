import { useLocalSearchParams } from 'expo-router';
import React, { useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { BulkInsertScroll } from '@/components/bulk-insert-scroll';
import { IlustrasiPapanKlip } from '@/components/ilustrasi';
import { JudulBagian, KartuFitur, KartuKaca, PilihSegmen, TombolKecil } from '@/components/kelola/bagian-kelola';
import { TombolTebal } from '@/components/matkul/popup-konfirmasi';
import { useToast } from '@/components/toast';
import { EmptyNote, Screen, TopBar } from '@/components/ui';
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
    kolom: 'nama, nim, email',
    keterangan:
      'Kelas yang diampu dan lab diatur di Matkul & Kelas. Praktikan dengan NIM & email sama dinaikkan menjadi asprak dan dilepas dari sesi mendatangnya.',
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
          currentUser.nama,
        );
        const extraSync =
          kind === 'praktikan' && res.syncedSessionCount > 0
            ? ` (${res.syncedSessionCount} sesi mendatang ikut disinkronkan)`
            : kind === 'asprak' && res.dinaikkanCount > 0
              ? ` (${res.dinaikkanCount} praktikan dinaikkan, dilepas dari ${res.dilepasDariSesi} sesi mendatang)`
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

  const labelJenis = TAB_JENIS.find((t) => t.value === kind)?.label ?? 'Data';

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
      <Screen withTabBar={false} header={<TopBar title="Bulk Import CSV" back fallback="/dashboard" />}>
        <View style={styles.container}>
          {/* Pengalih 3 Jenis Bulk Import */}
          <PilihSegmen opsi={TAB_JENIS} nilai={kind} onPilih={setKind} />

          {/* Kartu atas: apa yang diimpor (judul, aturan singkat, ilustrasi) */}
          <KartuFitur
            judul={info.judul}
            ilustrasi={<IlustrasiPapanKlip lebar={84} />}>
            <Text style={styles.guideDesc}>{info.keterangan}</Text>
          </KartuFitur>

          {/* Format kolom + Template / Contoh Uji dalam satu kartu kaca */}
          <KartuKaca>
            <Text style={styles.columnsLabel}>Kolom header CSV</Text>
            <Text style={styles.columnsMono}>{info.kolom}</Text>
            <View style={styles.garis} />
            <View style={styles.buttonRow}>
              <TombolKecil label="Unduh template" onPress={handleDownloadTemplate} />
              <TombolKecil label="Contoh Uji" onPress={handleLoadSample} />
            </View>
          </KartuKaca>

          <TombolTebal label="Pilih CSV" onPress={handlePickCsv} sibuk={picking} />

          {/* Daftar Hasil Parse CSV */}
          {activeRows.length === 0 ? (
            <Text style={styles.petunjuk}>
              Isi {TEMPLATE_FILENAME[kind]} lalu ketuk Pilih CSV. Contoh Uji memuat data percobaan untuk mencoba Terima, Edit, dan Tolak.
            </Text>
          ) : (
            <>
              <JudulBagian
                judul={`Hasil Parse (${activeRows.length} baris)`}
                kanan={
                  <Pressable
                    onPress={() => {
                      updateActiveRows([]);
                      setFileNameByKind((prev) => ({ ...prev, [kind]: null }));
                    }}
                    hitSlop={8}
                    accessibilityRole="button">
                    <Text style={styles.resetLink}>Bersihkan</Text>
                  </Pressable>
                }
              />
              {activeFileName ? <Text style={styles.fileCaption}>Sumber berkas: {activeFileName}</Text> : null}

              <BulkInsertScroll
                kind={kind}
                rows={activeRows}
                knownLabs={knownLabs}
                onChangeRows={updateActiveRows}
                onSimpan={handleCommitBatch}
                menyimpan={saving}
              />

              <TombolTebal
                label={saving ? 'Menyimpan ke Firestore…' : `Simpan ${readyCount} ${labelJenis} Terpilih`}
                onPress={handleCommitBatch}
                disabled={readyCount === 0}
                sibuk={saving}
              />
            </>
          )}
        </View>
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { gap: 14, paddingBottom: 24 },
  guideDesc: { color: Palette.textSecondary, fontSize: 12.5, lineHeight: 18 },
  columnsLabel: { color: Palette.textMuted, fontSize: 11, fontWeight: '700' },
  columnsMono: { color: Palette.ink, fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }), fontSize: 11.5, lineHeight: 17 },
  buttonRow: { flexDirection: 'row', gap: 8 },
  garis: { backgroundColor: Palette.border, height: 1 },
  petunjuk: { color: Palette.textMuted, fontSize: 12.5, lineHeight: 18, paddingHorizontal: 4, textAlign: 'center' },
  resetLink: { color: Palette.primary, fontSize: 13, fontWeight: '700' },
  fileCaption: { color: Palette.textMuted, fontSize: 12, marginTop: -8 },
});
