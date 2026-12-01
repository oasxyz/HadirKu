// Baris keterangan di kartu sesi (Detail Sesi, Presensi, Rekap): label abu-abu dengan lebar tetap
// lalu nilainya, supaya Waktu / Tanggal / Kelas / Tempat sejajar rapi tanpa kotak di tiap baris.
import { StyleSheet, Text, View } from 'react-native';

import { Palette } from '@/constants/theme';

export function ChipInfo({ label, nilai }: { label: string; nilai: string }) {
  return (
    <View style={styles.baris} accessible accessibilityLabel={`${label}: ${nilai}`}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.nilai} numberOfLines={2}>
        {nilai}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  baris: {
    alignItems: 'baseline',
    alignSelf: 'stretch',
    flexDirection: 'row',
    gap: 10,
  },
  label: {
    color: Palette.textMuted,
    fontSize: 12,
    width: 56,
  },
  nilai: {
    color: Palette.text,
    // flexShrink, bukan flex: 1 — kolom induknya selebar isi, jadi flex: 1 membuat lebar nilai nol.
    flexShrink: 1,
    fontSize: 13.5,
    fontWeight: '600',
  },
});
