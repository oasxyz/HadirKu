// Dua bentuk filter (PIC B — Annis, 30 Nov 2026):
// - FilterKotak: kotak angka ubin tebal untuk filter yang menyaring DAFTAR (Riwayat Pengajuan,
//   Pemeriksaan Izin, Riwayat Dashboard; Tagihan/Catatan/Rekap/Bulk/Status Denda memakai
//   KOTAK_FILTER_TEBAL yang sama).
// - PilFilter: segmen seperti panel Peta untuk pilihan TANPA angka (lab di Peta, periode grafik
//   denda). Sengaja terpisah dari PilihSegmen (pilihan hitam, dipakai Bulk Import / Kelola Lab).
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { KOTAK_FILTER_TEBAL } from '@/components/kotak-tebal';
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
  gulir: { flexGrow: 1, gap: 2 },
  item: {
    alignItems: 'center',
    borderRadius: 999,
    flex: 1,
    paddingHorizontal: 4,
    paddingVertical: 9,
  },
  // Mulai dari lebar teks lalu melebar rata bila masih ada sisa ruang (tanpa ruang kosong di kanan).
  itemGulir: { flexBasis: 'auto', flexGrow: 1, flexShrink: 0, paddingHorizontal: 14 },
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

export type OpsiKotak<T extends string> = { value: T; label: string; jumlah: number; warna?: string };

/**
 * Filter kotak angka ubin tebal (keputusan 30 Nov 2026: semua filter daftar memakai gaya ini, sama
 * dengan Tagihan, Catatan, Rekap, Bulk Import, Status Denda). Angka besar berwarna + label kecil;
 * yang dipilih hitam; turun saat ditekan. `bisaKosong`: mengetuk kotak terpilih lagi membatalkan
 * filter (onPilih(null)), seperti di Catatan.
 */
export function FilterKotak<T extends string>({
  opsi,
  nilai,
  onPilih,
  bisaKosong = false,
}: {
  opsi: OpsiKotak<T>[];
  nilai: T | null;
  onPilih: (value: T | null) => void;
  bisaKosong?: boolean;
}) {
  return (
    <View style={gayaKotak.baris}>
      {opsi.map((o) => {
        const terpilih = o.value === nilai;
        return (
          <Pressable
            key={o.value}
            onPress={() => onPilih(terpilih && bisaKosong ? null : o.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: terpilih }}
            accessibilityLabel={`${o.label} ${o.jumlah}, ketuk untuk menyaring`}
            style={({ pressed }) => [gayaKotak.kotak, terpilih && gayaKotak.terpilih, pressed && gayaKotak.ditekan]}>
            <Text style={[gayaKotak.angka, { color: terpilih ? '#FFFFFF' : (o.warna ?? Palette.ink) }]}>{o.jumlah}</Text>
            <Text style={[gayaKotak.label, terpilih && { color: '#FFFFFF' }]} numberOfLines={1}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const gayaKotak = StyleSheet.create({
  baris: { flexDirection: 'row', gap: 8 },
  kotak: KOTAK_FILTER_TEBAL.kotak,
  terpilih: KOTAK_FILTER_TEBAL.terpilih,
  ditekan: KOTAK_FILTER_TEBAL.ditekan,
  angka: KOTAK_FILTER_TEBAL.angka,
  label: KOTAK_FILTER_TEBAL.label,
});
