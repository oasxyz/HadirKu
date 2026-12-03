// Matkul & Kelas (PIC B — Annis): kelas-kelas satu mata praktikum.
// Tata letak sama dengan Catatan Kehadiran: kartu ringkasan berilustrasi dengan kotak angka filter
// (Lengkap · Perlu diatur), lalu baris kartu per kelas dengan label status. Ketuk kelas → lembar
// atur lab dan asprak. Tombol pensil: ganti nama / hapus matkul. Tombol tebal: buka kelas baru.
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { IlustrasiPapanKlip } from '@/components/ilustrasi';
import { KotakTebal } from '@/components/kotak-tebal';
import { LembarKelas, LembarKelasBaru, LembarUbahMatkul } from '@/components/matkul/lembar-matkul';
import { TombolTebal } from '@/components/matkul/popup-konfirmasi';
import { useToast } from '@/components/toast';
import { FilterKotak } from '@/components/pil-filter';
import { EmptyNote, GlassCard, RoundButton, Screen, SectionTitle, TopBar } from '@/components/ui';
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
  const [filter, setFilter] = useState<'lengkap' | 'perlu' | null>(null);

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

  const jumlahLab = new Set(matkul.kelas.map((k) => k.labId).filter(Boolean)).size;
  const jumlahAsprak = new Set(matkul.kelas.flatMap((k) => k.asprakIds)).size;
  const kelasPerlu = matkul.kelas.filter((k) => k.asprakIds.length === 0);
  const kelasLengkap = matkul.kelas.filter((k) => k.asprakIds.length > 0);
  const kelasTampil = filter === 'perlu' ? kelasPerlu : filter === 'lengkap' ? kelasLengkap : matkul.kelas;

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
      {/* Ringkasan, sama dengan kartu Ringkasan Kehadiran di Catatan. */}
      <GlassCard style={[styles.ringkasan, styles.ringkasanGradien]}>
        <View style={styles.ringkasanAtas}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.ringkasanJudul}>{matkul.nama}</Text>
            <Text style={styles.ringkasanSub}>
              {matkul.kelas.length} kelas · {jumlahLab} lab · {jumlahAsprak} asprak
            </Text>
          </View>
          <IlustrasiPapanKlip lebar={84} />
        </View>
        <FilterKotak
          opsi={[
            { value: 'lengkap', label: 'Lengkap', jumlah: kelasLengkap.length, warna: Palette.primary },
            { value: 'perlu', label: 'Perlu diatur', jumlah: kelasPerlu.length, warna: Palette.ink },
          ]}
          nilai={filter}
          onPilih={setFilter}
          bisaKosong
        />
      </GlassCard>

      <SectionTitle
        title={filter === 'perlu' ? 'Kelas perlu diatur' : filter === 'lengkap' ? 'Kelas lengkap' : 'Kelas'}
        right={
          filter ? (
            <Pressable onPress={() => setFilter(null)} hitSlop={8} accessibilityRole="button" style={styles.reset}>
              <Text style={styles.resetTeks}>Tampilkan semua</Text>
            </Pressable>
          ) : undefined
        }
      />
      <View style={{ gap: 10 }}>
        {kelasTampil.map((k) => {
          const kosong = k.asprakIds.length === 0;
          return (
            <Pressable
              key={k.id}
              onPress={() => setKelasDipilihId(k.id)}
              accessibilityRole="button"
              accessibilityLabel={`Kelas ${k.kelasLab}, ${namaLab(k.labId)}`}
              style={({ pressed }) => pressed && styles.ditekan}>
              <GlassCard style={[styles.baris, disorot === k.id && styles.barisSorot]}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.barisJudul} numberOfLines={1}>
                    Kelas {k.kelasLab}
                  </Text>
                  <Text style={styles.barisSub} numberOfLines={1}>
                    {namaLab(k.labId)}
                    {kosong ? '' : ` · ${k.asprakIds.map(namaAsprak).join(', ')}`}
                  </Text>
                </View>
                {kosong ? <KotakTebal label="Belum ada asprak" nada="magenta" /> : null}
                <Ionicons name="chevron-forward" size={16} color={Palette.textMuted} />
              </GlassCard>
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
          // Kelas terakhir ditutup → matkul hilang dari daftar; kembali ke daftar matkul,
          // bukan berhenti di halaman "tidak ditemukan".
          const kelasTerakhir = matkul.kelas.length === 1;
          // Lembar ditutup dulu supaya toast (berhasil atau gagal) terlihat.
          setKelasDipilihId(null);
          jalankan(() => tutupKelas(id), 'Sesi lama tetap tersimpan.', `Kelas ${kelasLab} ditutup`)
            .then(() => {
              if (kelasTerakhir) router.back();
            })
            .catch(() => undefined);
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
  ditekan: { opacity: 0.85, transform: [{ scale: 0.98 }] },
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
  // Kelas yang baru disimpan: garis magenta sebagai penanda.
  barisSorot: { borderColor: Palette.primary, borderWidth: 1.5 },
  barisJudul: { color: Palette.text, fontSize: 15, fontWeight: '600' },
  barisSub: { color: Palette.textMuted, fontSize: 12 },
});
