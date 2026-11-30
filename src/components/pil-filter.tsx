// Filter berbentuk segmen (PIC B — Annis, 30 Nov 2026), gaya persis segmen lab di panel Peta:
// latar abu tipis, yang dipilih pil putih berbayang, teks hitam. Angka jumlah ditulis hitam tebal.
// Dipakai untuk semua filter deretan pilihan — Peta (lab), Riwayat Pengajuan izin (status),
// Pemeriksaan Izin (waktu), Dashboard (periode grafik denda, jenis riwayat).
// Sengaja terpisah dari PilihSegmen (pilihan hitam, dipakai Bulk Import / Kelola Lab).
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Palette } from '@/constants/theme';

export type OpsiPil<T extends string> = { value: T; label: string; jumlah?: number };

export function PilFilter<T extends string>({
  opsi,
  nilai,
  onPilih,
}: {
  opsi: OpsiPil<T>[];
  nilai: T | null;
  onPilih: (value: T) => void;
}) {
  // Lebih dari 4 pilihan (mis. banyak lab): bisa digeser, lebar mengikuti teks.
  const gulir = opsi.length > 4;
  const isi = opsi.map((o) => {
    const aktif = o.value === nilai;
    return (
      <Pressable
        key={o.value}
        onPress={() => onPilih(o.value)}
        accessibilityRole="tab"
        accessibilityState={{ selected: aktif }}
        style={[styles.item, gulir && styles.itemGulir, aktif && styles.itemAktif]}>
        <Text style={[styles.teks, aktif && styles.teksAktif]} numberOfLines={1}>
          {o.label}
          {o.jumlah !== undefined ? <Text style={styles.jumlah}> {o.jumlah}</Text> : null}
        </Text>
      </Pressable>
    );
  });
  return (
    <View style={styles.segmen} accessibilityRole="tablist">
      {gulir ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.gulir}>
          {isi}
        </ScrollView>
      ) : (
        isi
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  segmen: {
    backgroundColor: 'rgba(23, 21, 28, 0.06)',
    borderRadius: 999,
    flexDirection: 'row',
    gap: 2,
    padding: 3,
  },
  gulir: { gap: 2 },
  item: {
    alignItems: 'center',
    borderRadius: 999,
    flex: 1,
    paddingHorizontal: 4,
    paddingVertical: 9,
  },
  itemGulir: { flex: 0, paddingHorizontal: 16 },
  itemAktif: {
    backgroundColor: '#FFFFFF',
    boxShadow: '0 2px 6px rgba(60, 40, 90, 0.12)',
  },
  teks: {
    color: Palette.textSecondary,
    fontSize: 12.5,
    fontWeight: '600',
  },
  teksAktif: {
    color: Palette.ink,
  },
  jumlah: {
    color: Palette.ink,
    fontWeight: '800',
  },
});
