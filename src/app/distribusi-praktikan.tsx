import { Ionicons } from '@expo/vector-icons';
import { router, type Href } from 'expo-router';
import React, { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { useSesiSemuaAsisten } from '@/components/peta/use-sesi-semua-asisten';
import { TextField } from '@/components/text-field';
import { useToast } from '@/components/toast';
import {
  Avatar,
  Badge,
  Chip,
  EmptyNote,
  GlassCard,
  Screen,
  SectionTitle,
  TopBar,
} from '@/components/ui';
import { DAFTAR_KELAS } from '@/constants/kelas';
import { Palette } from '@/constants/theme';
import { useCurrentUser } from '@/context/auth-context';
import { pindahkanKelasPraktikan, usePraktikanList } from '@/hooks/use-users';
import type { User } from '@/types';
import { isAslabLike } from '@/types';
import { hitungPerubahanSesiPindahKelas } from '@/utils/csv';
import { Logger } from '@/utils/logger';

const ITEM_PER_HALAMAN = 12;

function todayYmd(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export default function DistribusiPraktikanScreen() {
  const currentUser = useCurrentUser();
  const { praktikanList, loading } = usePraktikanList();
  const { sessions: semuaSesi } = useSesiSemuaAsisten();
  const { tampilkanToast } = useToast();

  const [filterKelas, setFilterKelas] = useState<string>('SEMUA');
  const [cari, setCari] = useState<string>('');
  const [halaman, setHalaman] = useState<number>(0);

  // State modal pindah kelas top-down
  const [targetUser, setTargetUser] = useState<User | null>(null);
  const [kelasTujuan, setKelasTujuan] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const isSubmittingRef = useRef<boolean>(false);

  const jumlahPerKelas = useMemo(() => {
    const map = new Map<string, number>();
    let belumDiatur = 0;
    for (const p of praktikanList) {
      if (p.kelas && p.kelas.trim()) {
        const k = p.kelas.trim().toUpperCase();
        map.set(k, (map.get(k) ?? 0) + 1);
      } else {
        belumDiatur += 1;
      }
    }
    return { map, belumDiatur };
  }, [praktikanList]);

  const daftarTerfilter = useMemo(() => {
    const kata = cari.trim().toLowerCase();
    return praktikanList
      .filter((p) => {
        if (filterKelas === 'BELUM') {
          if (p.kelas && p.kelas.trim()) return false;
        } else if (filterKelas !== 'SEMUA') {
          if ((p.kelas ?? '').trim().toUpperCase() !== filterKelas) return false;
        }
        if (!kata) return true;
        return (
          p.nama.toLowerCase().includes(kata) ||
          p.nim.toLowerCase().includes(kata) ||
          (p.email ?? '').toLowerCase().includes(kata)
        );
      })
      .sort((a, b) => a.nama.localeCompare(b.nama));
  }, [praktikanList, filterKelas, cari]);

  const jumlahHalaman = Math.max(1, Math.ceil(daftarTerfilter.length / ITEM_PER_HALAMAN));
  const halamanAktif = Math.min(halaman, jumlahHalaman - 1);
  const itemHalamanIni = daftarTerfilter.slice(
    halamanAktif * ITEM_PER_HALAMAN,
    (halamanAktif + 1) * ITEM_PER_HALAMAN,
  );

  const pratinjauSesi = useMemo(() => {
    if (!targetUser || !kelasTujuan) return { hapus: 0, tambah: 0 };
    const perubahan = hitungPerubahanSesiPindahKelas({
      sessions: semuaSesi.map((s) => ({
        id: s.id,
        kelasLab: s.kelasLab,
        tanggal: s.tanggal,
        status: s.status,
        pesertaIds: s.pesertaIds,
        diarsipkan: s.diarsipkan,
      })),
      userId: targetUser.id,
      kelasLama: targetUser.kelas ?? null,
      kelasBaru: kelasTujuan,
      hariIniYmd: todayYmd(),
    });
    return {
      hapus: perubahan.filter((x) => x.aksi === 'hapus').length,
      tambah: perubahan.filter((x) => x.aksi === 'tambah').length,
    };
  }, [targetUser, kelasTujuan, semuaSesi]);

  // Aturan Tim #5: Hanya Aslab yang boleh mengakses Distribusi Praktikan
  if (!isAslabLike(currentUser?.role)) {
    return (
      <Screen
        withTabBar={false}
        header={<TopBar title="Distribusi Praktikan" back fallback="/jadwal" />}>
        <EmptyNote
          icon="lock-closed-outline"
          message="Halaman Distribusi Praktikan hanya dapat diakses oleh akun Asisten Lab (Aslab)."
        />
      </Screen>
    );
  }

  function bukaModalPindah(praktikan: User) {
    setTargetUser(praktikan);
    const kelasSekarang = (praktikan.kelas ?? '').trim().toUpperCase();
    const saranPertama = DAFTAR_KELAS.find((k) => k !== kelasSekarang) ?? DAFTAR_KELAS[0];
    setKelasTujuan(saranPertama);
  }

  async function handleKonfirmasiPindah() {
    if (!targetUser || !kelasTujuan || isSubmittingRef.current || submitting) return;

    const kelasAsal = (targetUser.kelas ?? '').trim().toUpperCase();
    if (kelasAsal === kelasTujuan) {
      tampilkanToast('Pilih kelas tujuan yang berbeda dari kelas saat ini.', 'error', 'Kelas sama');
      return;
    }

    isSubmittingRef.current = true;
    setSubmitting(true);

    try {
      const hasil = await pindahkanKelasPraktikan({
        userId: targetUser.id,
        kelasLama: kelasAsal || null,
        kelasBaru: kelasTujuan,
      });

      const infoSesi =
        hasil.dilepasDariSesi > 0 || hasil.ditambahKeSesi > 0
          ? ` (${hasil.ditambahKeSesi} sesi baru diikuti, ${hasil.dilepasDariSesi} sesi lama dilepas)`
          : '';
      tampilkanToast(
        `${targetUser.nama} dipindahkan ke kelas ${kelasTujuan}${infoSesi}.`,
        'sukses',
        'Kelas dipindahkan',
      );
      setTargetUser(null);
    } catch (err: unknown) {
      Logger.error('FIRESTORE', 'PINDAH_KELAS_ASLAB', err);
      const msg = err instanceof Error ? err.message : 'Gagal memindahkan kelas praktikan.';
      tampilkanToast(msg, 'error', 'Pemindahan gagal');
    } finally {
      setSubmitting(false);
      isSubmittingRef.current = false;
    }
  }

  const kelasAktifCount = jumlahPerKelas.map.size;

  return (
    <Screen
      withTabBar={false}
      header={<TopBar title="Distribusi Praktikan" back fallback="/dashboard" />}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}>
        <View style={styles.container}>
          {/* Pintasan ke Bulk Import Praktikan & Asprak */}
          <View style={styles.shortcutRow}>
            <Pressable
              onPress={() => router.push('/bulk-import?tipe=praktikan' as Href)}
              accessibilityRole="button"
              style={({ pressed }) => [styles.primaryShortcut, pressed && styles.pressed]}>
              <Ionicons name="person-add-outline" size={16} color="#FFFFFF" />
              <Text style={styles.primaryShortcutText}>Bulk Praktikan</Text>
            </Pressable>

            <Pressable
              onPress={() => router.push('/bulk-import?tipe=asprak' as Href)}
              accessibilityRole="button"
              style={({ pressed }) => [styles.secondaryShortcut, pressed && styles.pressed]}>
              <Ionicons name="school-outline" size={16} color={Palette.ink} />
              <Text style={styles.secondaryShortcutText}>Bulk Asprak</Text>
            </Pressable>
          </View>

          {/* Kartu Ringkasan Distribusi */}
          <GlassCard style={styles.summaryCard}>
            <View style={styles.summaryItem}>
              <Text style={styles.summaryNumber}>{praktikanList.length}</Text>
              <Text style={styles.summaryLabel}>Total Praktikan</Text>
            </View>
            <View style={styles.summaryDivider} />
            <View style={styles.summaryItem}>
              <Text style={styles.summaryNumber}>{kelasAktifCount}</Text>
              <Text style={styles.summaryLabel}>Kelas Terisi</Text>
            </View>
            <View style={styles.summaryDivider} />
            <View style={styles.summaryItem}>
              <Text style={styles.summaryNumber}>{jumlahPerKelas.belumDiatur}</Text>
              <Text style={styles.summaryLabel}>Belum Kelas</Text>
            </View>
          </GlassCard>

          {/* Filter Kelas A1–F2 */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterRow}>
            <Chip
              label={`Semua (${praktikanList.length})`}
              selected={filterKelas === 'SEMUA'}
              onPress={() => {
                setFilterKelas('SEMUA');
                setHalaman(0);
              }}
            />
            {jumlahPerKelas.belumDiatur > 0 ? (
              <Chip
                label={`Belum (${jumlahPerKelas.belumDiatur})`}
                selected={filterKelas === 'BELUM'}
                onPress={() => {
                  setFilterKelas('BELUM');
                  setHalaman(0);
                }}
              />
            ) : null}
            {DAFTAR_KELAS.map((kode) => {
              const count = jumlahPerKelas.map.get(kode) ?? 0;
              return (
                <Chip
                  key={kode}
                  label={`${kode} (${count})`}
                  selected={filterKelas === kode}
                  onPress={() => {
                    setFilterKelas(kode);
                    setHalaman(0);
                  }}
                />
              );
            })}
          </ScrollView>

          {/* Pencarian Praktikan */}
          <TextField
            label="Cari Praktikan"
            value={cari}
            onChangeText={(v) => {
              setCari(v);
              setHalaman(0);
            }}
            placeholder="Ketik nama, NIM, atau email…"
          />

          <SectionTitle title={`Daftar Praktikan (${daftarTerfilter.length})`} />

          {loading ? (
            <GlassCard style={styles.loadingCard}>
              <ActivityIndicator size="small" color={Palette.primary} />
              <Text style={styles.loadingText}>Memuat daftar praktikan…</Text>
            </GlassCard>
          ) : daftarTerfilter.length === 0 ? (
            <EmptyNote
              icon="people-outline"
              message={
                praktikanList.length === 0
                  ? 'Belum ada praktikan terdaftar. Gunakan tombol Bulk Praktikan di atas untuk mengimpor CSV.'
                  : 'Tidak ada praktikan yang sesuai dengan filter atau kata kunci pencarian.'
              }
            />
          ) : (
            <View style={styles.list}>
              {itemHalamanIni.map((item) => {
                const kelasTeks = item.kelas?.trim() ? `Kelas ${item.kelas}` : 'Belum diatur';
                return (
                  <View key={item.id} style={styles.rowCard}>
                    <Avatar nama={item.nama || '?'} size={42} />
                    <View style={styles.rowInfo}>
                      <Text style={styles.rowName} numberOfLines={1}>
                        {item.nama || '(Tanpa Nama)'}
                      </Text>
                      <Text style={styles.rowSub} numberOfLines={1}>
                        {item.nim || '-'}
                      </Text>
                    </View>
                    <Badge
                      label={kelasTeks}
                      tone={item.kelas?.trim() ? 'outline' : 'muted'}
                    />
                    <Pressable
                      onPress={() => bukaModalPindah(item)}
                      accessibilityRole="button"
                      accessibilityLabel={`Pindahkan kelas ${item.nama}`}
                      style={({ pressed }) => [styles.moveButton, pressed && styles.pressed]}>
                      <Ionicons name="swap-horizontal" size={14} color="#FFFFFF" />
                      <Text style={styles.moveButtonText}>Pindah</Text>
                    </Pressable>
                  </View>
                );
              })}

              {jumlahHalaman > 1 ? (
                <View style={styles.paginationRow}>
                  <Pressable
                    onPress={() => setHalaman(Math.max(0, halamanAktif - 1))}
                    disabled={halamanAktif === 0}
                    style={[styles.pageBtn, halamanAktif === 0 && styles.pageBtnDisabled]}>
                    <Ionicons name="chevron-back" size={16} color={Palette.text} />
                  </Pressable>
                  <Text style={styles.pageText}>
                    Halaman {halamanAktif + 1} dari {jumlahHalaman}
                  </Text>
                  <Pressable
                    onPress={() => setHalaman(Math.min(jumlahHalaman - 1, halamanAktif + 1))}
                    disabled={halamanAktif >= jumlahHalaman - 1}
                    style={[
                      styles.pageBtn,
                      halamanAktif >= jumlahHalaman - 1 && styles.pageBtnDisabled,
                    ]}>
                    <Ionicons name="chevron-forward" size={16} color={Palette.text} />
                  </Pressable>
                </View>
              ) : null}
            </View>
          )}
        </View>
      </KeyboardAvoidingView>

      {/* Modal Bottom-Sheet Pindah Kelas Top-Down */}
      <Modal
        visible={targetUser !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setTargetUser(null)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>Pindahkan Kelas Praktikan</Text>
                <Text style={styles.modalSubtitle} numberOfLines={1}>
                  {targetUser?.nama} · {targetUser?.nim}
                </Text>
              </View>
              <Pressable onPress={() => setTargetUser(null)} hitSlop={10}>
                <Ionicons name="close-circle" size={28} color={Palette.textSecondary} />
              </Pressable>
            </View>

            <View style={styles.transferRouteBox}>
              <View style={styles.routeSide}>
                <Text style={styles.routeLabel}>Kelas Saat Ini</Text>
                <Text style={styles.routeValue}>{targetUser?.kelas || 'Belum diatur'}</Text>
              </View>
              <Ionicons name="arrow-forward-circle" size={24} color={Palette.primary} />
              <View style={styles.routeSide}>
                <Text style={styles.routeLabel}>Kelas Tujuan</Text>
                <Text style={[styles.routeValue, { color: Palette.primary }]}>
                  {kelasTujuan || '-'}
                </Text>
              </View>
            </View>

            <Text style={styles.sectionSmallLabel}>Pilih Kelas Tujuan (A1–F2):</Text>
            <View style={styles.kelasGrid}>
              {DAFTAR_KELAS.map((kode) => {
                const isAsal = (targetUser?.kelas ?? '').trim().toUpperCase() === kode;
                const isDipilih = kelasTujuan === kode;
                return (
                  <Pressable
                    key={kode}
                    disabled={isAsal}
                    onPress={() => setKelasTujuan(kode)}
                    style={[
                      styles.kelasOption,
                      isDipilih && styles.kelasOptionSelected,
                      isAsal && styles.kelasOptionDisabled,
                    ]}>
                    <Text
                      style={[
                        styles.kelasOptionText,
                        isDipilih && styles.kelasOptionTextSelected,
                        isAsal && styles.kelasOptionTextDisabled,
                      ]}>
                      {kode}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Info Sinkronisasi Sesi Masa Depan */}
            <View style={styles.syncInfoBox}>
              <Ionicons name="information-circle-outline" size={18} color={Palette.ink} />
              <Text style={styles.syncInfoText}>
                Sinkronisasi jadwal mendatang: melepas {pratinjauSesi.hapus} sesi lama &amp;
                menambahkan ke {pratinjauSesi.tambah} sesi kelas {kelasTujuan}. Sesi yang sudah
                berlangsung/ditutup tidak ikut berubah.
              </Text>
            </View>

            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setTargetUser(null)}
                disabled={submitting}
                style={({ pressed }) => [styles.cancelBtn, pressed && styles.pressed]}>
                <Text style={styles.cancelBtnText}>Batal</Text>
              </Pressable>
              <Pressable
                onPress={handleKonfirmasiPindah}
                disabled={submitting || !kelasTujuan}
                style={({ pressed }) => [
                  styles.confirmBtn,
                  submitting && { opacity: 0.6 },
                  pressed && styles.pressed,
                ]}>
                <Text style={styles.confirmBtnText}>
                  {submitting ? 'Memindahkan…' : `Pindahkan ke ${kelasTujuan}`}
                </Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 14,
    paddingBottom: 24,
  },
  shortcutRow: {
    flexDirection: 'row',
    gap: 10,
  },
  primaryShortcut: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Palette.primary,
    borderRadius: 999,
    height: 46,
    paddingHorizontal: 14,
  },
  primaryShortcutText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  secondaryShortcut: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderWidth: 1,
    borderRadius: 999,
    height: 46,
    paddingHorizontal: 14,
  },
  secondaryShortcutText: {
    color: Palette.ink,
    fontSize: 13,
    fontWeight: '700',
  },
  summaryCard: {
    backgroundColor: '#F7F6FB',
    borderColor: Palette.border,
    borderRadius: 24,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 16,
    paddingHorizontal: 12,
  },
  summaryItem: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  summaryDivider: {
    width: 1,
    height: 32,
    backgroundColor: Palette.border,
  },
  summaryNumber: {
    color: Palette.text,
    fontSize: 22,
    fontWeight: '700',
  },
  summaryLabel: {
    color: Palette.textSecondary,
    fontSize: 11,
    fontWeight: '600',
  },
  filterRow: {
    gap: 8,
    paddingVertical: 2,
  },
  loadingCard: {
    alignItems: 'center',
    gap: 10,
    padding: 24,
  },
  loadingText: {
    color: Palette.textSecondary,
    fontSize: 14,
  },
  list: {
    gap: 10,
  },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F7F6FB',
    borderColor: Palette.border,
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  rowInfo: {
    flex: 1,
    gap: 2,
  },
  rowName: {
    color: Palette.text,
    fontSize: 14,
    fontWeight: '700',
  },
  rowSub: {
    color: Palette.textSecondary,
    fontSize: 12,
  },
  moveButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Palette.ink,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  moveButtonText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  paginationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    marginTop: 6,
  },
  pageBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderWidth: 1,
    borderRadius: 999,
    width: 38,
    height: 38,
  },
  pageBtnDisabled: {
    opacity: 0.4,
  },
  pageText: {
    color: Palette.textSecondary,
    fontSize: 13,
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
    gap: 14,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 28,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  modalTitle: {
    color: Palette.text,
    fontSize: 18,
    fontWeight: '700',
  },
  modalSubtitle: {
    color: Palette.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  transferRouteBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  routeSide: {
    alignItems: 'center',
    gap: 2,
  },
  routeLabel: {
    color: Palette.textMuted,
    fontSize: 11,
    fontWeight: '600',
  },
  routeValue: {
    color: Palette.text,
    fontSize: 18,
    fontWeight: '800',
  },
  sectionSmallLabel: {
    color: Palette.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  kelasGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  kelasOption: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderWidth: 1,
    borderRadius: 12,
    minWidth: 50,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  kelasOptionSelected: {
    backgroundColor: Palette.ink,
    borderColor: Palette.ink,
  },
  kelasOptionDisabled: {
    backgroundColor: Palette.lavender,
    borderColor: Palette.lavender,
    opacity: 0.45,
  },
  kelasOptionText: {
    color: Palette.text,
    fontSize: 13,
    fontWeight: '700',
  },
  kelasOptionTextSelected: {
    color: '#FFFFFF',
  },
  kelasOptionTextDisabled: {
    color: Palette.textMuted,
  },
  syncInfoBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: Palette.lavender,
    borderRadius: 16,
    padding: 12,
  },
  syncInfoText: {
    flex: 1,
    color: Palette.text,
    fontSize: 12,
    lineHeight: 18,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  cancelBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderWidth: 1,
    borderRadius: 999,
    height: 50,
  },
  cancelBtnText: {
    color: Palette.text,
    fontSize: 14,
    fontWeight: '600',
  },
  confirmBtn: {
    flex: 1.3,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.primary,
    borderRadius: 999,
    height: 50,
  },
  confirmBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.75,
  },
});
