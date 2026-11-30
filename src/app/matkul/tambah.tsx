// Matkul & Kelas (PIC B — Annis): tambah mata praktikum baru beserta kelas yang dibuka.
// Lab bawaan dan asprak tiap kelas diatur setelahnya dari daftar kelas.
import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { IlustrasiPapanKlip } from '@/components/ilustrasi';
import { GridKelas, TombolHitam } from '@/components/matkul/lembar-matkul';
import { PopupKonfirmasi } from '@/components/matkul/popup-konfirmasi';
import { useToast } from '@/components/toast';
import { EmptyNote, GlassCard, Screen, shadow, TopBar } from '@/components/ui';
import { Palette } from '@/constants/theme';
import { useCurrentUser } from '@/context/auth-context';
import { tambahMatkul, useKelasPraktikum } from '@/hooks/use-kelas';
import { useLabs } from '@/hooks/use-labs';
import { isAslabLike } from '@/types';
import { labUntukKelas, urutKelas } from '@/utils/kelas-praktikum';
import { Logger } from '@/utils/logger';

export default function TambahMatkulScreen() {
  const currentUser = useCurrentUser();
  const { kelas } = useKelasPraktikum();
  const { labs } = useLabs();
  const { tampilkanToast } = useToast();
  const [nama, setNama] = useState('');
  const [pilihan, setPilihan] = useState<string[]>([]);
  const [sibuk, setSibuk] = useState(false);
  const [konfirm, setKonfirm] = useState(false);

  const bersih = nama.trim();
  const duplikat = kelas.some((k) => k.praktikum.toLowerCase() === bersih.toLowerCase());

  if (!isAslabLike(currentUser?.role)) {
    return (
      <Screen withTabBar={false} header={<TopBar title="Tambah Matkul" back fallback="/jadwal" />}>
        <EmptyNote icon="lock-closed-outline" message="Halaman ini hanya untuk akun Aslab." />
      </Screen>
    );
  }

  async function simpan() {
    if (!bersih || pilihan.length === 0 || duplikat) return;
    setSibuk(true);
    try {
      await tambahMatkul(bersih, [...pilihan].sort(urutKelas), (kl) => labUntukKelas(labs, kl)[0]?.id ?? null);
      tampilkanToast('Atur lab dan asprak tiap kelasnya.', 'sukses', `${bersih} ditambahkan`);
      router.replace(`/matkul/${encodeURIComponent(bersih)}` as Href);
    } catch (err) {
      Logger.error('FIRESTORE', 'tambahMatkul', err);
      tampilkanToast('Periksa koneksi internet lalu coba lagi.', 'error', 'Matkul gagal ditambahkan');
    } finally {
      setSibuk(false);
    }
  }

  return (
    <Screen withTabBar={false} header={<TopBar title="Tambah Matkul" back fallback="/matkul" />}>
      <View style={[styles.feat, styles.featGradien]}>
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={[styles.featJudul, !bersih && styles.featKosong]}>{bersih || 'Nama mata praktikum'}</Text>
          <Text style={styles.featSub}>
            {pilihan.length ? `${pilihan.length} kelas: ${[...pilihan].sort(urutKelas).join(', ')}` : 'Belum ada kelas dipilih'}
          </Text>
        </View>
        <IlustrasiPapanKlip lebar={92} />
      </View>

      <GlassCard style={{ gap: 8 }}>
        <Text style={styles.label}>Nama mata praktikum</Text>
        <TextInput
          value={nama}
          onChangeText={setNama}
          placeholder="Pembelajaran Mesin"
          placeholderTextColor={Palette.textMuted}
          style={styles.input}
        />
        {duplikat ? <Text style={styles.galat}>Mata praktikum ini sudah ada. Buka kelas baru dari daftarnya.</Text> : null}
      </GlassCard>

      <GlassCard style={{ gap: 10 }}>
        <Text style={styles.label}>Kelas yang dibuka</Text>
        <GridKelas
          pilihan={pilihan}
          onTekan={(k) => setPilihan(pilihan.includes(k) ? pilihan.filter((x) => x !== k) : [...pilihan, k])}
        />
        <Text style={styles.catatan}>Lab dan asprak tiap kelas diatur setelah mata praktikum dibuat.</Text>
      </GlassCard>

      <TombolHitam
        label="Tambah matkul"
        onPress={() => setKonfirm(true)}
        disabled={!bersih || pilihan.length === 0 || duplikat}
        sibuk={sibuk}
      />
      <PopupKonfirmasi
        terbuka={konfirm}
        jenis="ubah"
        judul={`Tambah ${bersih}?`}
        pesan={`${pilihan.length} kelas dibuka: ${[...pilihan].sort(urutKelas).join(', ')}. Lab bawaan dan asprak tiap kelas diatur setelahnya.`}
        labelYa="Tambah matkul"
        onYa={() => {
          setKonfirm(false);
          void simpan();
        }}
        onBatal={() => setKonfirm(false)}
      />
    </Screen>
  );
}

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
  featJudul: { color: Palette.text, fontSize: 19, fontWeight: '700' },
  featKosong: { color: Palette.textMuted, fontWeight: '500' },
  featSub: { color: Palette.textSecondary, fontSize: 12.5 },
  label: { color: Palette.text, fontSize: 14, fontWeight: '700' },
  input: {
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderRadius: 999,
    borderWidth: 1,
    color: Palette.text,
    fontSize: 15,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  galat: { color: Palette.danger, fontSize: 12 },
  catatan: { color: Palette.textMuted, fontSize: 12 },
});
