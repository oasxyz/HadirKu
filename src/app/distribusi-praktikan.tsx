import { router, type Href } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';

import { MiniPraktikan } from '@/components/dashboard/ilustrasi-dashboard';
import { KartuMini } from '@/components/dashboard/kartu-dashboard';
import { LembarBawah } from '@/components/dashboard/lembar-bawah';
import { IlustrasiKosong, IlustrasiPapanKlip } from '@/components/ilustrasi';
import { KartuKosong } from '@/components/kartu-kosong';
import { PemeriksaanKelas } from '@/components/izin/pemeriksaan-kelas';
import { GarisMagenta, Isian, JudulBagian, KartuKaca } from '@/components/kelola/bagian-kelola';
import { GridKelas } from '@/components/matkul/lembar-matkul';
import { PopupKonfirmasi, TombolTebal } from '@/components/matkul/popup-konfirmasi';
import { useSesiSemuaAsisten } from '@/components/peta/use-sesi-semua-asisten';
import { useToast } from '@/components/toast';
import { EmptyNote, Screen, shadow, TopBar } from '@/components/ui';
import { DAFTAR_KELAS } from '@/constants/kelas';
import { Palette } from '@/constants/theme';
import { useCurrentUser } from '@/context/auth-context';
import { usePengajuanKelasMasuk } from '@/hooks/use-pengajuan-kelas';
import { pindahkanKelasPraktikan, usePraktikanList } from '@/hooks/use-users';
import type { User } from '@/types';
import { isAslabLike } from '@/types';
import { hitungPerubahanSesiPindahKelas, jamSekarangHm } from '@/utils/csv';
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
  // Dua tab: daftar praktikan (cari, filter, pindahkan) dan pengajuan pindah kelas dari praktikan.
  const [tab, setTab] = useState<'daftar' | 'pengajuan'>('daftar');
  const pengajuanKelas = usePengajuanKelasMasuk();
  const jumlahMenunggu = pengajuanKelas.daftar.filter((p) => p.status === 'menunggu').length;

  // State modal pindah kelas top-down
  const [targetUser, setTargetUser] = useState<User | null>(null);
  const [kelasTujuan, setKelasTujuan] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [konfirmPindah, setKonfirmPindah] = useState(false);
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
        jamSelesai: s.jamSelesai,
      })),
      userId: targetUser.id,
      kelasLama: targetUser.kelas ?? null,
      kelasBaru: kelasTujuan,
      hariIniYmd: todayYmd(),
      jamSekarang: jamSekarangHm(),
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
    // Kelas tujuan sengaja kosong: aslab memilih sendiri supaya tidak salah pindah karena pilihan otomatis.
    setKelasTujuan('');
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
  const kelasAsalTarget = (targetUser?.kelas ?? '').trim().toUpperCase();

  // Opsi filter: Semua, Belum (bila ada), lalu A1–F2 beserta jumlahnya.
  const opsiFilter = [
    { value: 'SEMUA', label: 'Semua', jumlah: praktikanList.length },
    ...(jumlahPerKelas.belumDiatur > 0 ? [{ value: 'BELUM', label: 'Belum', jumlah: jumlahPerKelas.belumDiatur }] : []),
    ...DAFTAR_KELAS.map((kode) => ({ value: kode, label: kode, jumlah: jumlahPerKelas.map.get(kode) ?? 0 })),
  ];

  function pilihFilter(v: string) {
    setFilterKelas(v);
    setHalaman(0);
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
      <Screen withTabBar={false} header={<TopBar title="Distribusi Praktikan" back fallback="/dashboard" />}>
        <View style={styles.container}>
          {/* Kartu Ringkasan Distribusi: kartu mini berilustrasi seperti Ringkasan Lab di Dashboard.
              Ketuk Total / Belum Kelas untuk langsung memfilter daftar. */}
          <View style={styles.ringkasBaris}>
            <KartuMini
              angka={praktikanList.length}
              label="Total Praktikan"
              keterangan="Ketuk untuk lihat semua"
              ilustrasi={<MiniPraktikan />}
              latar={Palette.lilac}
              onTekan={() => pilihFilter('SEMUA')}
            />
            <KartuMini
              angka={kelasAktifCount}
              label="Kelas Terisi"
              keterangan={`dari ${DAFTAR_KELAS.length} kelas A1–F2`}
              ilustrasi={<IlustrasiPapanKlip lebar={42} />}
              latar={Palette.lavender}
              onTekan={() => pilihFilter('SEMUA')}
            />
            <KartuMini
              angka={jumlahPerKelas.belumDiatur}
              label="Belum Kelas"
              keterangan={jumlahPerKelas.belumDiatur ? 'Ketuk untuk mengatur' : 'Semua sudah berkelas'}
              ilustrasi={<IlustrasiKosong lebar={46} />}
              latar={Palette.lilac}
              onTekan={() => pilihFilter('BELUM')}
            />
          </View>

          {/* Pintasan ke Bulk Import: dua pil terpisah (bukan segmen); pil jadi hitam saat ditekan */}
          <View style={styles.pintasan}>
            {[
              { label: 'Bulk Praktikan', ke: '/bulk-import?tipe=praktikan' },
              { label: 'Bulk Asprak', ke: '/bulk-import?tipe=asprak' },
            ].map((b) => (
              <Pressable
                key={b.ke}
                onPress={() => router.push(b.ke as Href)}
                accessibilityRole="button"
                style={({ pressed }) => [styles.pintasanItem, pressed && styles.pintasanDitekan]}>
                {({ pressed }) => <Text style={[styles.pintasanTeks, pressed && { color: '#FFFFFF' }]}>{b.label}</Text>}
              </Pressable>
            ))}
          </View>

          {/* Revisi presentasi 2 Des 2026: pengajuan pindah kelas dari praktikan diputuskan aslab di
              sini (tab Pengajuan); diterima = pindah kelas + sinkron peserta sesi mendatang. */}
          <View style={styles.tabBar} accessibilityRole="tablist">
            {([
              ['daftar', 'Daftar Praktikan'],
              ['pengajuan', jumlahMenunggu > 0 ? `Pengajuan (${jumlahMenunggu})` : 'Pengajuan'],
            ] as const).map(([nilai, label]) => {
              const aktif = tab === nilai;
              return (
                <Pressable
                  key={nilai}
                  onPress={() => setTab(nilai)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: aktif }}
                  style={[styles.tabItem, aktif && styles.tabItemAktif]}>
                  <Text style={[styles.tabTeks, aktif && styles.tabTeksAktif]}>{label}</Text>
                </Pressable>
              );
            })}
          </View>

          {tab === 'pengajuan' ? (
            <>
              <JudulBagian judul="Pengajuan Pindah Kelas" />
              <PemeriksaanKelas sumber={pengajuanKelas} />
            </>
          ) : (
          <>
          <JudulBagian judul="Cari & Filter" />
          <KartuKaca>
            <Isian
              label="Cari Praktikan"
              value={cari}
              onChangeText={(v) => {
                setCari(v);
                setHalaman(0);
              }}
              placeholder="Ketik nama, NIM, atau email…"
              autoCapitalize="none"
            />
            {/* Filter kelas: pil tebal yang bisa digeser */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
              {opsiFilter.map((o) => {
                const aktif = filterKelas === o.value;
                return (
                  <Pressable
                    key={o.value}
                    onPress={() => pilihFilter(o.value)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: aktif }}
                    accessibilityLabel={`${o.label}, ${o.jumlah} praktikan`}
                    style={({ pressed }) => [styles.filter, aktif && styles.filterAktif, pressed && styles.tebalDitekan]}>
                    <Text style={[styles.filterTeks, aktif && { color: '#FFFFFF' }]}>{o.label}</Text>
                    <Text style={[styles.filterJumlah, aktif && { color: 'rgba(255, 255, 255, 0.7)' }]}>{o.jumlah}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </KartuKaca>

          <JudulBagian
            judul={`Daftar Praktikan (${daftarTerfilter.length})`}
            kanan={
              jumlahHalaman > 1 ? (
                <Text style={styles.halamanKecil}>
                  {halamanAktif + 1}/{jumlahHalaman}
                </Text>
              ) : undefined
            }
          />

          {loading ? (
            <KartuKaca>
              <View style={styles.memuat}>
                <ActivityIndicator size="small" color={Palette.primary} />
                <Text style={styles.memuatTeks}>Memuat daftar praktikan…</Text>
              </View>
            </KartuKaca>
          ) : daftarTerfilter.length === 0 ? (
            <KartuKosong
              ringkas
              judul={praktikanList.length === 0 ? 'Belum ada praktikan' : 'Tidak ada yang cocok'}
              pesan={
                praktikanList.length === 0
                  ? 'Impor praktikan lewat tombol Bulk Praktikan di atas.'
                  : 'Coba kata kunci lain atau pilih filter Semua.'
              }
              ilustrasi={<IlustrasiKosong lebar={72} />}
            />
          ) : (
            <View style={styles.list}>
              {itemHalamanIni.map((item) => {
                const berkelas = Boolean(item.kelas?.trim());
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => bukaModalPindah(item)}
                    accessibilityRole="button"
                    accessibilityLabel={`${item.nama}, ${berkelas ? `kelas ${item.kelas}` : 'belum berkelas'}. Ketuk untuk pindah kelas.`}
                    style={({ pressed }) => [styles.rowCard, !berkelas && styles.rowBelum, pressed && styles.ditekan]}>
                    <Text style={[styles.rowKode, !berkelas && styles.rowKodeRedup]}>{berkelas ? item.kelas?.trim().toUpperCase() : '–'}</Text>
                    <View style={styles.rowInfo}>
                      <Text style={styles.rowName} numberOfLines={1}>
                        {item.nama || '(Tanpa Nama)'}
                      </Text>
                      <Text style={styles.rowSub} numberOfLines={1}>
                        {item.nim || '-'}
                        {berkelas ? '' : ' · belum berkelas'}
                      </Text>
                    </View>
                    <View style={styles.pindah}>
                      <Text style={styles.pindahTeks}>Pindah</Text>
                    </View>
                  </Pressable>
                );
              })}

              {jumlahHalaman > 1 ? (
                <View style={styles.paginationRow}>
                  <Pressable
                    onPress={() => setHalaman(Math.max(0, halamanAktif - 1))}
                    disabled={halamanAktif === 0}
                    accessibilityRole="button"
                    accessibilityLabel="Halaman sebelumnya"
                    style={({ pressed }) => [styles.pageBtn, halamanAktif === 0 && styles.pageBtnDisabled, pressed && styles.tebalDitekan]}>
                    <Text style={styles.pageBtnTeks}>‹</Text>
                  </Pressable>
                  <View style={{ flex: 1, gap: 6 }}>
                    <Text style={styles.pageText}>
                      Halaman {halamanAktif + 1} dari {jumlahHalaman}
                    </Text>
                    <GarisMagenta persen={((halamanAktif + 1) / jumlahHalaman) * 100} />
                  </View>
                  <Pressable
                    onPress={() => setHalaman(Math.min(jumlahHalaman - 1, halamanAktif + 1))}
                    disabled={halamanAktif >= jumlahHalaman - 1}
                    accessibilityRole="button"
                    accessibilityLabel="Halaman berikutnya"
                    style={({ pressed }) => [
                      styles.pageBtn,
                      halamanAktif >= jumlahHalaman - 1 && styles.pageBtnDisabled,
                      pressed && styles.tebalDitekan,
                    ]}>
                    <Text style={styles.pageBtnTeks}>›</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          )}
          </>
          )}
        </View>

        {/* Lembar dari bawah: Pindah Kelas (gaya sama dengan lembar Matkul & Kelas) */}
        <LembarBawah
          terbuka={targetUser !== null}
          onTutup={() => setTargetUser(null)}
          judul={targetUser?.nama ?? 'Pindahkan kelas'}
          sub={`${targetUser?.nim ?? ''} · pindahkan kelas praktikum`}
          lencana={kelasAsalTarget || '–'}>
          <View style={styles.lembarIsi}>
            <RuteKelas asal={kelasAsalTarget} tujuan={kelasTujuan} />

            <Text style={styles.label}>Pilih kelas tujuan</Text>
            <GridKelas
              pilihan={kelasTujuan ? [kelasTujuan] : []}
              nonaktif={kelasAsalTarget ? [kelasAsalTarget] : []}
              onTekan={setKelasTujuan}
            />

            <View style={styles.syncInfoBox}>
              <Text style={styles.syncInfoText}>
                {kelasTujuan
                  ? `Jadwal mendatang ikut disesuaikan: lepas dari ${pratinjauSesi.hapus} sesi lama dan masuk ke ${pratinjauSesi.tambah} sesi kelas ${kelasTujuan}. Sesi yang sudah berlangsung atau ditutup tidak berubah.`
                  : 'Pilih kelas tujuan untuk melihat jadwal yang ikut disesuaikan.'}
              </Text>
            </View>

            <View style={styles.aksiLembar}>
              <TombolTebal
                label={submitting ? 'Memindahkan…' : kelasTujuan ? `Pindahkan ke ${kelasTujuan}` : 'Pilih kelas tujuan'}
                onPress={() => setKonfirmPindah(true)}
                disabled={!kelasTujuan}
                sibuk={submitting}
              />
              <TombolTebal label="Batal" varian="teks" disabled={submitting} onPress={() => setTargetUser(null)} />
            </View>
          </View>

          {/* Konfirmasi dulu supaya salah pencet tidak langsung memindahkan */}
          <PopupKonfirmasi
            terbuka={konfirmPindah}
            jenis="pindah"
            asal={kelasAsalTarget || '–'}
            tujuan={kelasTujuan}
            judul={`Pindahkan ke ${kelasTujuan}?`}
            pesan={`${targetUser?.nama ?? 'Praktikan'} ikut ${pratinjauSesi.tambah} sesi kelas ${kelasTujuan} dan dilepas dari ${pratinjauSesi.hapus} sesi lama.`}
            labelYa={`Pindahkan ke ${kelasTujuan}`}
            onYa={() => {
              setKonfirmPindah(false);
              void handleKonfirmasiPindah();
            }}
            onBatal={() => setKonfirmPindah(false)}
          />
        </LembarBawah>
      </Screen>
    </KeyboardAvoidingView>
  );
}

/** Rute kelas ala Duolingo: ubin asal → ubin tujuan; ubin tujuan memantul setiap kelas diganti. */
function RuteKelas({ asal, tujuan }: { asal: string; tujuan: string }) {
  const skala = useSharedValue(1);
  useEffect(() => {
    if (tujuan) skala.set(withSequence(withTiming(0.85, { duration: 70 }), withSpring(1, { damping: 7, stiffness: 300 })));
  }, [tujuan, skala]);
  const gaya = useAnimatedStyle(() => ({ transform: [{ scale: skala.get() }] }));
  return (
    <View style={styles.rute} accessible accessibilityLabel={`Dari kelas ${asal || 'belum diatur'} ke kelas ${tujuan || 'belum dipilih'}`}>
      <View style={styles.ruteSisi}>
        <Text style={styles.ruteLabel}>Sekarang</Text>
        <View style={styles.ruteUbin}>
          <Text style={styles.ruteKode}>{asal || '–'}</Text>
        </View>
      </View>
      <Text style={styles.rutePanah}>→</Text>
      <View style={styles.ruteSisi}>
        <Text style={styles.ruteLabel}>Tujuan</Text>
        <Animated.View style={[styles.ruteUbin, styles.ruteUbinTujuan, gaya]}>
          <Text style={[styles.ruteKode, { color: '#FFFFFF' }]}>{tujuan || '?'}</Text>
        </Animated.View>
      </View>
    </View>
  );
}

const GARIS = '#E2DCEB';

const styles = StyleSheet.create({
  tabBar: {
    backgroundColor: '#F7F6FB',
    borderColor: Palette.border,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 4,
    padding: 4,
  },
  tabItem: { alignItems: 'center', borderRadius: 999, flex: 1, paddingVertical: 10 },
  tabItemAktif: { backgroundColor: Palette.ink },
  tabTeks: { color: Palette.textSecondary, fontSize: 13, fontWeight: '600' },
  tabTeksAktif: { color: '#FFFFFF', fontWeight: '700' },
  container: { gap: 14, paddingBottom: 24 },
  ringkasBaris: { flexDirection: 'row', gap: 8 },
  pintasan: { flexDirection: 'row', gap: 8 },
  pintasanItem: {
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.75)',
    borderColor: 'rgba(255, 255, 255, 0.95)',
    borderRadius: 999,
    borderWidth: 1,
    boxShadow: shadow,
    flex: 1,
    justifyContent: 'center',
    minHeight: 46,
  },
  pintasanDitekan: { backgroundColor: Palette.ink, borderColor: Palette.ink },
  pintasanTeks: { color: Palette.textSecondary, fontSize: 13, fontWeight: '700' },
  // Pil melebar rata bila semua muat, jadi tidak ada ruang kosong di kanan; bila tidak muat, tetap digeser.
  filterRow: { flexGrow: 1, gap: 8, paddingBottom: 3, paddingTop: 2 },
  filter: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: GARIS,
    borderRadius: 999,
    borderWidth: 2,
    boxShadow: `0 3px 0 ${GARIS}`,
    flexBasis: 'auto',
    flexDirection: 'row',
    flexGrow: 1,
    flexShrink: 0,
    gap: 6,
    justifyContent: 'center',
    minHeight: 38,
    paddingHorizontal: 14,
  },
  filterAktif: { backgroundColor: Palette.ink, borderColor: Palette.ink, boxShadow: '0 3px 0 #000000' },
  filterTeks: { color: Palette.text, fontSize: 13, fontWeight: '700' },
  filterJumlah: { color: Palette.textMuted, fontSize: 12, fontWeight: '600' },
  tebalDitekan: { boxShadow: '0 0 0 transparent', transform: [{ translateY: 3 }] },
  ditekan: { transform: [{ scale: 0.98 }] },
  halamanKecil: { color: Palette.textMuted, fontSize: 12, fontWeight: '600' },
  memuat: { alignItems: 'center', gap: 10, paddingVertical: 10 },
  memuatTeks: { color: Palette.textSecondary, fontSize: 14 },
  list: { gap: 10 },
  rowCard: {
    alignItems: 'center',
    backgroundColor: '#F7F6FB',
    borderColor: Palette.border,
    borderRadius: 18,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  rowBelum: { backgroundColor: '#FFFFFF', borderStyle: 'dashed' },
  rowKode: { color: Palette.text, fontSize: 15, fontWeight: '800', textAlign: 'center', width: 30 },
  rowKodeRedup: { color: Palette.textMuted, fontWeight: '500' },
  rowInfo: { flex: 1, gap: 2 },
  rowName: { color: Palette.text, fontSize: 14, fontWeight: '700' },
  rowSub: { color: Palette.textSecondary, fontSize: 12 },
  pindah: {
    backgroundColor: '#FFFFFF',
    borderColor: GARIS,
    borderRadius: 999,
    borderWidth: 2,
    boxShadow: `0 3px 0 ${GARIS}`,
    marginBottom: 3,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  pindahTeks: { color: Palette.text, fontSize: 12.5, fontWeight: '700' },
  paginationRow: { alignItems: 'center', flexDirection: 'row', gap: 12, marginTop: 4 },
  pageBtn: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: GARIS,
    borderRadius: 999,
    borderWidth: 2,
    boxShadow: `0 3px 0 ${GARIS}`,
    height: 44,
    justifyContent: 'center',
    marginBottom: 3,
    width: 44,
  },
  pageBtnDisabled: { opacity: 0.35 },
  pageBtnTeks: { color: Palette.text, fontSize: 22, fontWeight: '700', marginTop: -2 },
  pageText: { color: Palette.textSecondary, fontSize: 12.5, fontWeight: '600', textAlign: 'center' },
  lembarIsi: { gap: 12 },
  label: { color: Palette.textSecondary, fontSize: 13, fontWeight: '700' },
  rute: { alignItems: 'flex-end', flexDirection: 'row', gap: 14, justifyContent: 'center', marginTop: 2 },
  ruteSisi: { alignItems: 'center', gap: 6 },
  ruteLabel: { color: Palette.textMuted, fontSize: 11.5, fontWeight: '700' },
  ruteUbin: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: GARIS,
    borderRadius: 20,
    borderWidth: 2,
    boxShadow: `0 4px 0 ${GARIS}`,
    height: 64,
    justifyContent: 'center',
    marginBottom: 4,
    width: 84,
  },
  ruteUbinTujuan: { backgroundColor: Palette.primary, borderColor: Palette.primary, boxShadow: '0 4px 0 #A3148F' },
  ruteKode: { color: Palette.text, fontSize: 24, fontWeight: '800' },
  rutePanah: { color: Palette.primary, fontSize: 26, fontWeight: '800', marginBottom: 20 },
  syncInfoBox: { backgroundColor: Palette.lavender, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 11 },
  syncInfoText: { color: Palette.text, fontSize: 12.5, lineHeight: 18 },
  aksiLembar: { gap: 4, marginTop: 4 },
});
