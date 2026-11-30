// Label status (PIC B — Annis, 30 Nov 2026): satu gaya untuk semua status & label kecil di aplikasi —
// status sesi, status kehadiran, kategori izin, status pengajuan, dan Badge umum.
// Gaya ubin tebal kecil: latar lembut, teks senada, garis tepi, bibir bawah 2px. Kotak filter angka
// yang bisa ditekan memakai KOTAK_FILTER_TEBAL di bawah (ubin lebih besar, bibir 4px, turun saat ditekan).
// Warna mengikuti palet tim (magenta, lilac, lavender, hitam, abu, putih).
import { StyleSheet, Text, View } from 'react-native';

import { Palette } from '@/constants/theme';

export type NadaKotak = 'abu' | 'magenta' | 'magentaPekat' | 'lilac' | 'lavender' | 'hitam' | 'putih';

// Ubin tebal: latar lembut + teks senada + garis tepi + bibir bawah 2px (keputusan 30 Nov 2026).
const GAYA: Record<NadaKotak, { latar: string; teks: string; tepi: string; bibir: string }> = {
  abu: { latar: '#F3EFF8', teks: Palette.textSecondary, tepi: '#E2DAEC', bibir: '#E2DAEC' },
  magenta: { latar: '#FDE8FA', teks: '#A8129A', tepi: '#F4BDEC', bibir: '#F4BDEC' },
  magentaPekat: { latar: Palette.primary, teks: '#FFFFFF', tepi: Palette.primary, bibir: '#A8129A' },
  lilac: { latar: '#FBE4F6', teks: '#8E1180', tepi: '#EFB9E6', bibir: '#EFB9E6' },
  lavender: { latar: '#EEE8F6', teks: '#4A3A6B', tepi: '#D9CEE8', bibir: '#D9CEE8' },
  hitam: { latar: Palette.ink, teks: '#FFFFFF', tepi: Palette.ink, bibir: '#000000' },
  putih: { latar: '#FFFFFF', teks: Palette.text, tepi: '#E2DAEC', bibir: '#E2DAEC' },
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
        { backgroundColor: g.latar, borderColor: g.tepi, boxShadow: `0 2px 0 ${g.bibir}` },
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
    marginBottom: 2,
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
 * Gaya kotak filter angka (Catatan, Rekap, Tagihan, Bulk Import, Status Denda Peserta): ubin
 * putih tebal berbibir 4px, jadi hitam saat dipilih, turun saat ditekan. Disebar ke StyleSheet
 * tiap layar supaya kelima tempat selalu sama.
 */
export const KOTAK_FILTER_TEBAL = {
  kotak: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: '#E6E0EE',
    borderRadius: 16,
    borderWidth: 2,
    boxShadow: '0 4px 0 #E6E0EE',
    flex: 1,
    gap: 2,
    marginBottom: 4,
    paddingHorizontal: 4,
    paddingVertical: 12,
  },
  terpilih: {
    backgroundColor: Palette.ink,
    borderColor: Palette.ink,
    boxShadow: '0 4px 0 #000000',
  },
  ditekan: {
    boxShadow: 'none',
    transform: [{ translateY: 4 }],
  },
  angka: { fontSize: 24, fontWeight: '800' },
  label: { color: Palette.textSecondary, fontSize: 11.5, fontWeight: '700' },
} as const;
