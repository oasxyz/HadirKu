// Label status (PIC B — Annis, 30 Nov 2026): satu gaya untuk semua status & label kecil di aplikasi —
// status sesi, status kehadiran, kategori izin, status pengajuan, dan Badge umum.
// Gaya label: latar berwarna penuh, teks putih, datar tanpa bibir. Kotak filter angka
// yang bisa ditekan memakai KOTAK_FILTER_TEBAL di bawah (kotak lebih besar, bergaris, tanpa bibir).
// Warna mengikuti palet tim (magenta, lilac, lavender, hitam, abu, putih).
import { StyleSheet, Text, View } from 'react-native';

import { Palette } from '@/constants/theme';

export type NadaKotak = 'abu' | 'magenta' | 'magentaPekat' | 'lilac' | 'lavender' | 'hitam' | 'putih';

// Label berwarna penuh + teks putih, datar tanpa bibir supaya tidak terlihat seperti tombol
// (keputusan 1 Des 2026). Nada lilac/lavender/abu/magenta dibuat lebih tua dari latar lama agar
// teks putih tetap terbaca. Hanya nada putih yang tetap berlatar putih dengan teks gelap.
const GAYA: Record<NadaKotak, { latar: string; teks: string; tepi: string }> = {
  abu: { latar: '#9A93AA', teks: '#FFFFFF', tepi: '#9A93AA' },
  magenta: { latar: '#D46BC8', teks: '#FFFFFF', tepi: '#D46BC8' },
  magentaPekat: { latar: Palette.primary, teks: '#FFFFFF', tepi: Palette.primary },
  lilac: { latar: '#C44DB5', teks: '#FFFFFF', tepi: '#C44DB5' },
  lavender: { latar: '#7E6AAE', teks: '#FFFFFF', tepi: '#7E6AAE' },
  hitam: { latar: Palette.ink, teks: '#FFFFFF', tepi: Palette.ink },
  putih: { latar: '#FFFFFF', teks: Palette.text, tepi: '#E2DAEC' },
};

export function KotakTebal({
  label,
  nada,
  kecil = false,
}: {
  label: string;
  nada: NadaKotak;
  /** Versi ringkas untuk baris daftar (timeline, rekap, jadwal lab). */
  kecil?: boolean;
}) {
  const g = GAYA[nada];
  return (
    <View
      style={[
        styles.kotak,
        kecil && styles.kotakKecil,
        { backgroundColor: g.latar, borderColor: g.tepi },
      ]}>
      <Text style={[styles.teks, kecil && styles.teksKecil, { color: g.teks }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  kotak: {
    alignSelf: 'flex-start',
    borderRadius: 9,
    borderWidth: 1.5,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  kotakKecil: {
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  teks: {
    fontSize: 12,
    fontWeight: '700',
  },
  teksKecil: {
    fontSize: 11,
  },
});

/**
 * Gaya kotak filter angka (Catatan, Rekap, Tagihan, Bulk Import, Status Denda Peserta, Riwayat
 * Pengajuan, Pemeriksaan Izin, Riwayat Dashboard): kotak putih bergaris 2px TANPA bibir (keputusan
 * 30 Nov 2026), jadi hitam saat dipilih, sedikit mengecil saat ditekan. Disebar ke StyleSheet tiap
 * layar supaya semua tempat selalu sama.
 */
export const KOTAK_FILTER_TEBAL = {
  kotak: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: '#E6E0EE',
    borderRadius: 16,
    borderWidth: 2,
    flex: 1,
    gap: 2,
    paddingHorizontal: 4,
    paddingVertical: 12,
  },
  terpilih: {
    backgroundColor: Palette.ink,
    borderColor: Palette.ink,
  },
  ditekan: {
    opacity: 0.85,
    transform: [{ scale: 0.97 }],
  },
  angka: { fontSize: 24, fontWeight: '800' },
  label: { color: Palette.textSecondary, fontSize: 11.5, fontWeight: '700' },
} as const;
