// Matkul & Kelas (PIC B — Annis): kelas-kelas satu mata praktikum.
// Baris seperti Timeline Beranda (kode kelas di kiri), ketuk kelas → lembar atur lab dan asprak.
// Tombol pensil: ganti nama / hapus matkul. Baris terakhir: buka kelas baru.
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { LembarKelas, LembarKelasBaru, LembarUbahMatkul } from '@/components/matkul/lembar-matkul';
import { useToast } from '@/components/toast';
import { EmptyNote, RoundButton, Screen, TopBar } from '@/components/ui';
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
      <Text style={styles.petunjuk}>{matkul.kelas.length} kelas · ketuk kelas untuk mengatur lab dan asprak</Text>

      <View style={{ gap: 10 }}>
        {matkul.kelas.map((k) => {
          const kosong = k.asprakIds.length === 0;
          return (
            <View key={k.id} style={styles.baris}>
              <Text style={[styles.kode, kosong && styles.kodeRedup]}>{k.kelasLab}</Text>
              <Pressable
                onPress={() => setKelasDipilihId(k.id)}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.kartu,
                  kosong && styles.kartuKosong,
                  disorot === k.id && styles.kartuSorot,
                  pressed && styles.ditekan,
                ]}>
                <View style={{ flex: 1, gap: 1 }}>
                  <Text style={styles.judul}>{namaLab(k.labId)}</Text>
                  <Text style={[styles.sub, kosong && { color: Palette.textMuted }]} numberOfLines={1}>
                    {kosong ? 'Belum ada asprak · ketuk untuk mengatur' : k.asprakIds.map(namaAsprak).join(', ')}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={Palette.textMuted} />
              </Pressable>
            </View>
          );
        })}
        <View style={styles.baris}>
          <Text style={[styles.kode, styles.kodeRedup]}>+</Text>
          <Pressable onPress={() => setKelasBaru(true)} accessibilityRole="button" style={({ pressed }) => [styles.tambah, pressed && styles.ditekan]}>
            <Text style={styles.tambahTeks}>Buka kelas baru</Text>
          </Pressable>
        </View>
      </View>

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

const styles = StyleSheet.create({
  ditekan: { transform: [{ scale: 0.98 }] },
  petunjuk: { color: Palette.textMuted, fontSize: 12 },
  baris: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  kode: { color: Palette.text, fontSize: 14, fontWeight: '700', width: 32 },
  kodeRedup: { color: Palette.textMuted, fontWeight: '500' },
  kartu: {
    alignItems: 'center',
    backgroundColor: '#F7F6FB',
    borderColor: Palette.border,
    borderRadius: 18,
    borderWidth: 1,
    flex: 1,
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  kartuKosong: { backgroundColor: '#FFFFFF', borderStyle: 'dashed' },
  kartuSorot: { backgroundColor: '#FBEAF8', borderColor: Palette.primary, borderWidth: 1.5 },
  judul: { color: Palette.text, fontSize: 14, fontWeight: '700' },
  sub: { color: Palette.textSecondary, fontSize: 12 },
  tambah: {
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderRadius: 18,
    borderStyle: 'dashed',
    borderWidth: 1,
    flex: 1,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  tambahTeks: { color: Palette.textSecondary, fontSize: 13, fontWeight: '700' },
});
