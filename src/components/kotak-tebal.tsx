// Kotak label gaya ubin tebal (PIC B — Annis, 30 Nov 2026): satu gaya untuk semua status & label
// kecil di aplikasi — status sesi, status kehadiran, kategori izin, status pengajuan, dan Badge
// umum. Latar lembut + teks senada + garis tepi + bibir bawah 2px, sama dengan tombol & ubin di
// pop up dan Matkul & Kelas. Warna mengikuti palet tim (magenta, lilac, lavender, hitam, abu, putih).
import { StyleSheet, Text, View } from 'react-native';

import { Palette } from '@/constants/theme';

export type NadaKotak = 'abu' | 'magenta' | 'magentaPekat' | 'lilac' | 'lavender' | 'hitam' | 'putih';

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
    borderRadius: 8,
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
