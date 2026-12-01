// Matkul & Kelas (PIC B — Annis): daftar mata praktikum untuk aslab.
// Dibuka dari bagian Kelola di Dashboard. Tata letak sama dengan Catatan Kehadiran: kartu ringkasan
// berilustrasi dengan kotak angka filter (Semua · Lengkap · Perlu diatur), lalu baris kartu per
// mata praktikum dengan label status.
import { Ionicons } from '@expo/vector-icons';
import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { IlustrasiPapanKlip } from '@/components/ilustrasi';
import { KartuKosong } from '@/components/kartu-kosong';
import { KotakTebal } from '@/components/kotak-tebal';
import { FilterKotak } from '@/components/pil-filter';
import { EmptyNote, GlassCard, RoundButton, Screen, SectionTitle, TopBar } from '@/components/ui';
import { Palette } from '@/constants/theme';
import { useCurrentUser } from '@/context/auth-context';
import { useKelasPraktikum } from '@/hooks/use-kelas';
import { useAsprakList } from '@/hooks/use-users';
import { isAslabLike } from '@/types';
import { kelompokkanMatkul } from '@/utils/kelas-praktikum';

export default function MatkulScreen() {
  const currentUser = useCurrentUser();
  const { kelas, siap, gagal } = useKelasPraktikum();
  const { asprakList } = useAsprakList();
  const matkul = kelompokkanMatkul(kelas);
  const tanpaAsprak = matkul.reduce((n, m) => n + m.tanpaAsprak, 0);
  const namaAsprak = (id: string) => asprakList.find((a) => a.id === id)?.nama.split(' ')[0];
  const [filter, setFilter] = useState<'lengkap' | 'perlu' | null>(null);

  const header = (
    <TopBar
      title="Matkul & Kelas"
      back
      fallback="/dashboard"
      right={<RoundButton icon="add" onPress={() => router.push('/matkul/tambah' as Href)} />}
    />
  );

  if (!isAslabLike(currentUser?.role)) {
    return (
      <Screen withTabBar={false} header={<TopBar title="Matkul & Kelas" back fallback="/jadwal" />}>
        <EmptyNote icon="lock-closed-outline" message="Halaman ini hanya untuk akun Aslab." />
      </Screen>
    );
  }

  if (!siap) {
    return (
      <Screen withTabBar={false} header={header}>
        <GlassCard style={styles.memuat}>
          <ActivityIndicator size="large" color={Palette.primary} />
          <Text style={styles.memuatTeks}>Memuat mata praktikum…</Text>
        </GlassCard>
      </Screen>
    );
  }

  if (gagal) {
    return (
      <Screen withTabBar={false} header={header}>
        <EmptyNote icon="cloud-offline-outline" message="Mata praktikum belum bisa dimuat. Periksa koneksi internet lalu coba lagi." />
      </Screen>
    );
  }

  if (matkul.length === 0) {
    return (
      <Screen withTabBar={false} header={header}>
        <KartuKosong
          judul="Belum ada mata praktikum"
          pesan="Tambahkan mata praktikum dan kelas yang dibuka, lalu atur lab serta asprak pengampunya."
          ilustrasi={<IlustrasiPapanKlip lebar={100} />}
          aksi={{ label: 'Tambah matkul', icon: 'add', onPress: () => router.push('/matkul/tambah' as Href) }}
        />
      </Screen>
    );
  }

  const perlu = matkul.filter((m) => m.tanpaAsprak > 0);
  const lengkap = matkul.filter((m) => m.tanpaAsprak === 0);
  const tampil = filter === 'perlu' ? perlu : filter === 'lengkap' ? lengkap : matkul;

  return (
    <Screen withTabBar={false} header={header}>
      {/* Ringkasan, sama dengan kartu Ringkasan Kehadiran di Catatan. */}
      <GlassCard style={[styles.ringkasan, styles.ringkasanGradien]}>
        <View style={styles.ringkasanAtas}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.ringkasanJudul}>Ringkasan Matkul</Text>
            <Text style={styles.ringkasanSub}>
              {tanpaAsprak
                ? `${tanpaAsprak} kelas belum punya asprak, jadi belum bisa dibuatkan sesi.`
                : `Semua ${kelas.length} kelas sudah punya asprak.`}
            </Text>
          </View>
          <IlustrasiPapanKlip lebar={84} />
        </View>
        <FilterKotak
          opsi={[
            { value: 'lengkap', label: 'Lengkap', jumlah: lengkap.length, warna: Palette.primary },
            { value: 'perlu', label: 'Perlu diatur', jumlah: perlu.length, warna: Palette.ink },
          ]}
          nilai={filter}
          onPilih={setFilter}
          bisaKosong
        />
      </GlassCard>

      <SectionTitle
        title={filter === 'perlu' ? 'Perlu diatur' : filter === 'lengkap' ? 'Sudah lengkap' : 'Mata Praktikum'}
        right={
          filter ? (
            <Pressable onPress={() => setFilter(null)} hitSlop={8} accessibilityRole="button" style={styles.reset}>
              <Text style={styles.resetTeks}>Tampilkan semua</Text>
            </Pressable>
          ) : undefined
        }
      />
      <View style={{ gap: 10 }}>
        {tampil.map((m) => {
          const asprak = m.asprakIds.map(namaAsprak).filter(Boolean);
          return (
            <Pressable
              key={m.nama}
              onPress={() =>
                router.push(
                  `/matkul/${encodeURIComponent(m.nama)}${m.tanpaAsprak ? '?atur=kosong' : ''}` as Href,
                )
              }
              accessibilityRole="button"
              style={({ pressed }) => pressed && styles.ditekan}>
              <GlassCard style={styles.baris}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.barisJudul} numberOfLines={1}>
                    {m.nama}
                  </Text>
                  <Text style={styles.barisSub} numberOfLines={1}>
                    {m.kelas.length} kelas · {asprak.length ? asprak.join(', ') : 'belum ada asprak'}
                  </Text>
                </View>
                {m.tanpaAsprak ? <KotakTebal label={`${m.tanpaAsprak} tanpa asprak`} nada="magenta" /> : null}
                <Ionicons name="chevron-forward" size={16} color={Palette.textMuted} />
              </GlassCard>
            </Pressable>
          );
        })}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  ditekan: { opacity: 0.85, transform: [{ scale: 0.98 }] },
  memuat: { alignItems: 'center', gap: 12, padding: 24 },
  memuatTeks: { color: Palette.textSecondary, fontSize: 14 },
  ringkasan: { gap: 12 },
  ringkasanGradien: {
    experimental_backgroundImage:
      'linear-gradient(135deg, rgba(255, 255, 255, 0.88) 0%, rgba(244, 207, 239, 0.8) 100%)',
  } as object,
  ringkasanAtas: { alignItems: 'center', flexDirection: 'row', gap: 8, marginRight: -6 },
  ringkasanJudul: { color: Palette.text, fontSize: 16, fontWeight: '700' },
  ringkasanSub: { color: Palette.textSecondary, fontSize: 12, lineHeight: 17 },
  reset: { backgroundColor: Palette.lavender, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  resetTeks: { color: Palette.text, fontSize: 12, fontWeight: '700' },
  baris: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  barisJudul: { color: Palette.text, fontSize: 15, fontWeight: '600' },
  barisSub: { color: Palette.textMuted, fontSize: 12 },
});
