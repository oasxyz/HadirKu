// Matkul & Kelas (PIC B — Annis): daftar mata praktikum untuk aslab.
// Dibuka dari bagian Kelola di Dashboard. Kartu atas bergaya Sesi Terdekat (apa yang perlu
// diatur), lalu baris solid per mata praktikum seperti daftar Rekap.
import { Ionicons } from '@expo/vector-icons';
import { router, type Href } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { IlustrasiPapanKlip } from '@/components/ilustrasi';
import { KartuKosong } from '@/components/kartu-kosong';
import { TombolHitam } from '@/components/matkul/lembar-matkul';
import { EmptyNote, GlassCard, RoundButton, Screen, SectionTitle, shadow, TopBar } from '@/components/ui';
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

  const pertamaKosong = matkul.find((m) => m.tanpaAsprak > 0);

  return (
    <Screen withTabBar={false} header={header}>
      <View style={[styles.feat, styles.featGradien]}>
        <View style={styles.featTeks}>
          <View style={[styles.kotakStatus, { backgroundColor: tanpaAsprak ? Palette.primary : Palette.ink }]}>
            <Text style={styles.kotakStatusTeks}>{tanpaAsprak ? 'Perlu diatur' : 'Lengkap'}</Text>
          </View>
          <Text style={styles.featJudul}>
            {tanpaAsprak ? `${tanpaAsprak} kelas belum ada asprak` : 'Semua kelas sudah punya asprak'}
          </Text>
          <Text style={styles.featSub}>
            {tanpaAsprak
              ? 'Kelas tanpa asprak belum bisa dibuatkan sesi.'
              : `${kelas.length} kelas di ${matkul.length} mata praktikum.`}
          </Text>
          {pertamaKosong ? (
            <View style={{ alignSelf: 'flex-start', marginTop: 4 }}>
              <TombolHitam
                label="Atur sekarang"
                onPress={() => router.push(`/matkul/${encodeURIComponent(pertamaKosong.nama)}?atur=kosong` as Href)}
              />
            </View>
          ) : null}
        </View>
        <IlustrasiPapanKlip lebar={96} />
      </View>

      <SectionTitle title="Mata Praktikum" />
      <View style={{ gap: 10 }}>
        {matkul.map((m) => {
          const asprak = m.asprakIds.map(namaAsprak).filter(Boolean);
          return (
            <Pressable
              key={m.nama}
              onPress={() => router.push(`/matkul/${encodeURIComponent(m.nama)}` as Href)}
              accessibilityRole="button"
              style={({ pressed }) => [styles.baris, pressed && styles.ditekan]}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.barisJudul} numberOfLines={1}>
                  {m.nama}
                </Text>
                <Text style={styles.barisSub} numberOfLines={1}>
                  {m.kelas.length} kelas · {asprak.length ? asprak.join(', ') : 'belum ada asprak'}
                </Text>
              </View>
              {m.tanpaAsprak ? (
                <View style={styles.tag}>
                  <Text style={styles.tagTeks}>{m.tanpaAsprak} tanpa asprak</Text>
                </View>
              ) : null}
              <Ionicons name="chevron-forward" size={16} color={Palette.textMuted} />
            </Pressable>
          );
        })}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  ditekan: { transform: [{ scale: 0.98 }] },
  memuat: { alignItems: 'center', gap: 12, padding: 24 },
  memuatTeks: { color: Palette.textSecondary, fontSize: 14 },
  feat: {
    alignItems: 'flex-end',
    borderColor: 'rgba(255, 255, 255, 0.95)',
    borderRadius: 28,
    borderWidth: 1,
    boxShadow: shadow,
    flexDirection: 'row',
    gap: 4,
    paddingBottom: 16,
    paddingLeft: 18,
    paddingRight: 8,
    paddingTop: 16,
  },
  featGradien: {
    experimental_backgroundImage:
      'linear-gradient(135deg, rgba(255, 255, 255, 0.88) 0%, rgba(244, 207, 239, 0.8) 100%)',
  } as object,
  featTeks: { alignItems: 'flex-start', flex: 1, gap: 6 },
  kotakStatus: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 },
  kotakStatusTeks: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  featJudul: { color: Palette.text, fontSize: 19, fontWeight: '700', lineHeight: 24 },
  featSub: { color: Palette.textSecondary, fontSize: 12.5, lineHeight: 18 },
  baris: {
    alignItems: 'center',
    backgroundColor: '#F7F6FB',
    borderColor: Palette.border,
    borderRadius: 18,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  barisJudul: { color: Palette.text, fontSize: 15, fontWeight: '700' },
  barisSub: { color: Palette.textSecondary, fontSize: 12 },
  tag: { backgroundColor: Palette.ink, borderRadius: 8, paddingHorizontal: 9, paddingVertical: 4 },
  tagTeks: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },
});
