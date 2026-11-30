// Pil filter bersama (PIC B — Annis, 30 Nov 2026), gaya sama dengan pilihan lab di tab Peta:
// pil lavender, jadi hitam saat dipilih. Dipakai untuk semua filter berbentuk deretan pil —
// Peta (lab), Riwayat Pengajuan izin (status), Pemeriksaan Izin (waktu), Dashboard (periode
// grafik denda, jenis riwayat). Bisa digeser ke samping bila tidak muat.
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';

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
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.baris}>
      {opsi.map((o) => {
        const terpilih = o.value === nilai;
        return (
          <Pressable
            key={o.value}
            onPress={() => onPilih(o.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: terpilih }}
            style={({ pressed }) => [styles.pil, terpilih && styles.pilTerpilih, pressed && styles.ditekan]}>
            <Text style={[styles.teks, terpilih && styles.teksTerpilih]}>
              {o.label}
              {o.jumlah !== undefined ? (
                <Text style={[styles.jumlah, terpilih && styles.teksTerpilih]}> {o.jumlah}</Text>
              ) : null}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  baris: {
    gap: 6,
  },
  pil: {
    backgroundColor: Palette.lavender,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  pilTerpilih: {
    backgroundColor: Palette.ink,
  },
  teks: {
    color: Palette.text,
    fontSize: 13,
    fontWeight: '500',
  },
  jumlah: {
    color: Palette.textSecondary,
    fontWeight: '700',
  },
  teksTerpilih: {
    color: '#FFFFFF',
  },
  ditekan: {
    opacity: 0.7,
  },
});
