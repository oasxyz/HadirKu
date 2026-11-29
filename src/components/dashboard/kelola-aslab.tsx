// Bagian "Kelola" di Dashboard aslab: tiga alat aslab di satu tempat.
// Matkul & Kelas (PIC B), Kelola Lab dan Distribusi Praktikan (PIC A — Yoas).
import { Ionicons } from '@expo/vector-icons';
import { router, type Href } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Palette } from '@/constants/theme';

function Baris({
  judul,
  sub,
  tag,
  ke,
  sorot = false,
}: {
  judul: string;
  sub: string;
  tag?: string;
  ke: string;
  sorot?: boolean;
}) {
  return (
    <Pressable
      onPress={() => router.push(ke as Href)}
      accessibilityRole="button"
      accessibilityLabel={`${judul}. ${sub}${tag ? `. ${tag}` : ''}`}
      style={({ pressed }) => [styles.baris, sorot && styles.sorot, pressed && { transform: [{ scale: 0.98 }] }]}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.judul}>{judul}</Text>
        <Text style={styles.sub} numberOfLines={1}>
          {sub}
        </Text>
      </View>
      {tag ? (
        <View style={styles.tag}>
          <Text style={styles.tagTeks}>{tag}</Text>
        </View>
      ) : null}
      <Ionicons name="chevron-forward" size={16} color={Palette.textMuted} />
    </Pressable>
  );
}

export function KelolaAslab({
  jumlahLab,
  jumlahMatkul,
  jumlahKelas,
  kelasTanpaAsprak,
}: {
  jumlahLab: number;
  jumlahMatkul: number;
  jumlahKelas: number;
  kelasTanpaAsprak: number;
}) {
  return (
    <View style={{ gap: 10 }}>
      <Baris judul="Kelola Lab" sub={`${jumlahLab} lab · radius, toleransi, denda`} ke="/kelola-lab" />
      <Baris
        judul="Matkul & Kelas"
        sub={jumlahMatkul ? `${jumlahMatkul} matkul · ${jumlahKelas} kelas` : 'Atur mata praktikum dan asprak pengampu'}
        tag={kelasTanpaAsprak ? `${kelasTanpaAsprak} tanpa asprak` : undefined}
        sorot={kelasTanpaAsprak > 0 || jumlahMatkul === 0}
        ke="/matkul"
      />
      <Baris judul="Distribusi Praktikan" sub="Pindahkan praktikan antar kelas" ke="/distribusi-praktikan" />
    </View>
  );
}

const styles = StyleSheet.create({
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
  sorot: { borderColor: Palette.primary, borderWidth: 1.5 },
  judul: { color: Palette.text, fontSize: 15, fontWeight: '700' },
  sub: { color: Palette.textSecondary, fontSize: 12 },
  tag: { backgroundColor: Palette.ink, borderRadius: 8, paddingHorizontal: 9, paddingVertical: 4 },
  tagTeks: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },
});
