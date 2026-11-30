// Matkul & Kelas (PIC B — Annis): kelas-kelas satu mata praktikum.
// Kartu judul bergradasi (sama dengan Tambah Matkul), lalu ubin tebal per kelas: kotak kode kelas,
// lab bawaan, dan asprak pengampu. Ketuk kelas → lembar atur lab dan asprak. Tombol pensil: ganti
// nama / hapus matkul. Tombol tebal di bawah: buka kelas baru.
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { IlustrasiPapanKlip } from '@/components/ilustrasi';
import { LembarKelas, LembarKelasBaru, LembarUbahMatkul } from '@/components/matkul/lembar-matkul';
import { TombolTebal } from '@/components/matkul/popup-konfirmasi';
import { useToast } from '@/components/toast';
import { EmptyNote, RoundButton, Screen, SectionTitle, shadow, TopBar } from '@/components/ui';
import { Palette } from '@/constants/theme';
import { useCurrentUser } from '@/context/auth-context';
import { bukaKelas, hapusMatkul, simpanKelas, tutupKelas, ubahNamaMatkul, useKelasPraktikum } from '@/hooks/use-kelas';
import { useLabs } from '@/hooks/use-labs';
import { useAsprakList } from '@/hooks/use-users';
import { isAslabLike } from '@/types';
import { kelompokkanMatkul, labUntukKelas } from '@/utils/kelas-praktikum';
import { Logger } from '@/utils/logger';

export default function MatkulDetailScreen() {
  const { nama: namaParam, atur } = useLocalSearchParams<{ nama: string; atur?: string }>();
  const nama = decodeURIComponent(namaParam ?? '');
  const currentUser = useCurrentUser();
  const { kelas: semua, siap } = useKelasPraktikum();
  const { labs } = useLabs();
  const { asprakList } = useAsprakList();
  const { tampilkanToast } = useToast();

  const matkul = kelompokkanMatkul(semua).find((m) => m.nama === nama);
  // "Atur sekarang" dari daftar: langsung buka kelas pertama yang belum punya asprak.
  const [kelasDipilihId, setKelasDipilihId] = useState<string | null>(null);
  const [sudahBukaOtomatis, setSudahBukaOtomatis] = useState(false);
  if (atur === 'kosong' && !sudahBukaOtomatis && matkul) {
    const kosong = matkul.kelas.find((k) => k.asprakIds.length === 0);
    setSudahBukaOtomatis(true);
    if (kosong) setKelasDipilihId(kosong.id);
  }
  const [ubahMatkul, setUbahMatkul] = useState(false);
  const [kelasBaru, setKelasBaru] = useState(false);
  const [disorot, setDisorot] = useState<string | null>(null);

  const namaLab = (id?: string | null) => labs.find((l) => l.id === id)?.namaLab ?? 'Lab belum diatur';
  const namaAsprak = (id: string) => asprakList.find((a) => a.id === id)?.nama ?? 'Asprak';
  const kelasDipilih = matkul?.kelas.find((k) => k.id === kelasDipilihId) ?? null;

  if (!isAslabLike(currentUser?.role)) {
    return (
      <Screen withTabBar={false} header={<TopBar title="Matkul & Kelas" back fallback="/jadwal" />}>
        <EmptyNote icon="lock-closed-outline" message="Halaman ini hanya untuk akun Aslab." />
      </Screen>
    );
  }

  if (!matkul) {
    return (
      <Screen withTabBar={false} header={<TopBar title={nama || 'Matkul'} back fallback="/matkul" />}>
        <EmptyNote message={siap ? 'Mata praktikum ini tidak ditemukan atau sudah dihapus.' : 'Memuat…'} />
      </Screen>
    );
  }

  async function jalankan(aksi: () => Promise<void>, sukses: string, judul: string) {
    try {
      await aksi();
      tampilkanToast(sukses, 'sukses', judul);
    } catch (err) {
      Logger.error('FIRESTORE', 'kelolaKelas', err);
      tampilkanToast('Periksa koneksi internet lalu coba lagi.', 'error', 'Perubahan gagal disimpan');
      throw err;
    }
  }

  return (
    <Screen
      withTabBar={false}
      header={<TopBar title={matkul.nama} back fallback="/matkul" right={<RoundButton icon="create-outline" onPress={() => setUbahMatkul(true)} />} />}>
      {(() => {
        const jumlahLab = new Set(matkul.kelas.map((k) => k.labId).filter(Boolean)).size;
        const jumlahAsprak = new Set(matkul.kelas.flatMap((k) => k.asprakIds)).size;
        const tanpaAsprak = matkul.kelas.filter((k) => k.asprakIds.length === 0).length;
        return (
          <View style={[styles.feat, styles.featGradien]}>
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={styles.featJudul}>{matkul.nama}</Text>
              <Text style={styles.featSub}>
                {matkul.kelas.length} kelas · {jumlahLab} lab · {jumlahAsprak} asprak
              </Text>
              {tanpaAsprak > 0 ? (
                <Text style={styles.featPeringatan}>{tanpaAsprak} kelas belum punya asprak</Text>
              ) : null}
            </View>
            <IlustrasiPapanKlip lebar={92} />
          </View>
        );
      })()}

      <SectionTitle title="Kelas" />
      <Text style={styles.petunjuk}>Ketuk kelas untuk mengatur lab bawaan dan asprak pengampu.</Text>

      <View style={{ gap: 10 }}>
        {matkul.kelas.map((k) => {
          const kosong = k.asprakIds.length === 0;
          return (
            <Pressable
              key={k.id}
              onPress={() => setKelasDipilihId(k.id)}
              accessibilityRole="button"
              accessibilityLabel={`Kelas ${k.kelasLab}, ${namaLab(k.labId)}`}
              style={({ pressed }) => [styles.ubin, disorot === k.id && styles.ubinSorot, pressed && styles.ubinDitekan]}>
              <View style={[styles.kode, kosong && styles.kodeKosong]}>
                <Text style={[styles.kodeTeks, kosong && styles.kodeTeksKosong]}>{k.kelasLab}</Text>
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.judul} numberOfLines={1}>
                  {namaLab(k.labId)}
                </Text>
                <Text style={[styles.sub, kosong && styles.subKosong]} numberOfLines={1}>
                  {kosong ? 'Belum ada asprak · atur sekarang' : k.asprakIds.map(namaAsprak).join(', ')}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={Palette.textMuted} />
            </Pressable>
          );
        })}
      </View>

      <TombolTebal label="Buka kelas baru" onPress={() => setKelasBaru(true)} />

      <LembarKelas
        kelas={kelasDipilih}
        kelasSemua={semua}
        labs={labs}
        asprakList={asprakList}
        onTutup={() => setKelasDipilihId(null)}
        onSimpan={async (data) => {
          if (!kelasDipilih) return;
          const id = kelasDipilih.id;
          await jalankan(
            () => simpanKelas(id, data),
            data.asprakIds.length > 1
              ? 'Semua asprak pengampu bisa mengelola sesi kelas ini.'
              : 'Pengaturan kelas tersimpan.',
            `Kelas ${kelasDipilih.kelasLab} disimpan`,
          );
          setKelasDipilihId(null);
          setDisorot(id);
        }}
        onTutupKelas={() => {
          if (!kelasDipilih) return;
          const { id, kelasLab } = kelasDipilih;
          // Lembar ditutup dulu supaya toast (berhasil atau gagal) terlihat.
          setKelasDipilihId(null);
          jalankan(() => tutupKelas(id), 'Sesi lama tetap tersimpan.', `Kelas ${kelasLab} ditutup`).catch(() => undefined);
        }}
      />

      <LembarUbahMatkul
        key={`${matkul.nama}-${ubahMatkul}`}
        terbuka={ubahMatkul}
        namaAwal={matkul.nama}
        jumlahKelas={matkul.kelas.length}
        namaLain={kelompokkanMatkul(semua).map((m) => m.nama).filter((n) => n !== matkul.nama)}
        onTutup={() => setUbahMatkul(false)}
        onSimpanNama={async (baru) => {
          await jalankan(() => ubahNamaMatkul(matkul.kelas, baru), 'Sesi lama tetap memakai nama lama.', 'Nama diperbarui');
          setUbahMatkul(false);
          router.replace(`/matkul/${encodeURIComponent(baru)}` as Href);
        }}
        onHapus={() => {
          const { nama: namaMatkul, kelas: kelasMatkul } = matkul;
          setUbahMatkul(false);
          router.back();
          jalankan(() => hapusMatkul(kelasMatkul), 'Sesi lama tetap tersimpan.', `${namaMatkul} dihapus`).catch(() => undefined);
        }}
      />

      <LembarKelasBaru
        terbuka={kelasBaru}
        praktikum={matkul.nama}
        sudahAda={matkul.kelas.map((k) => k.kelasLab)}
        onTutup={() => setKelasBaru(false)}
        onBuka={async (kl) => {
          // Lab awal: lab kelas lain di matkul ini bila menerima kelas baru, kalau tidak lab pertama yang menerimanya.
          const labBoleh = labUntukKelas(labs, kl);
          const labMatkul = matkul.kelas[0]?.labId;
          const labBawaan = labBoleh.find((l) => l.id === labMatkul)?.id ?? labBoleh[0]?.id ?? null;
          await jalankan(() => bukaKelas(matkul.nama, kl, labBawaan), 'Atur asprak pengampunya.', `Kelas ${kl} dibuka`);
          setKelasBaru(false);
        }}
      />
    </Screen>
  );
}

const GARIS_UBIN = '#E2DCEB';

const styles = StyleSheet.create({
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
  featJudul: { color: Palette.text, fontSize: 21, fontWeight: '700' },
  featSub: { color: Palette.textSecondary, fontSize: 12.5 },
  featPeringatan: { color: '#A8129A', fontSize: 12.5, fontWeight: '700' },
  petunjuk: { color: Palette.textMuted, fontSize: 12, marginTop: -8 },
  // Ubin tebal berbibir (bisa ditekan), sama dengan ubin asprak di lembar kelas.
  ubin: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: GARIS_UBIN,
    borderRadius: 20,
    borderWidth: 2,
    boxShadow: `0 3px 0 ${GARIS_UBIN}`,
    flexDirection: 'row',
    gap: 12,
    marginBottom: 3,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  ubinSorot: { borderColor: Palette.primary, boxShadow: `0 3px 0 ${Palette.primary}` },
  ubinDitekan: { boxShadow: 'none', transform: [{ translateY: 3 }] },
  kode: {
    alignItems: 'center',
    backgroundColor: Palette.ink,
    borderRadius: 14,
    height: 46,
    justifyContent: 'center',
    width: 46,
  },
  kodeKosong: { backgroundColor: '#F3EFF8', borderColor: GARIS_UBIN, borderWidth: 2 },
  kodeTeks: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  kodeTeksKosong: { color: Palette.textSecondary },
  judul: { color: Palette.text, fontSize: 14.5, fontWeight: '700' },
  sub: { color: Palette.textSecondary, fontSize: 12 },
  subKosong: { color: '#A8129A', fontWeight: '600' },
});
