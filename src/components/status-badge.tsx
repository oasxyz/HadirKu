// Kotak status sesi gaya ubin tebal (sama dengan tombol & ubin pop up / Matkul & Kelas):
// latar lembut, teks warna senada, garis tepi, dan bibir bawah 2px. "Sudah ditutup" tetap hitam
// pekat supaya tegas. Dipakai di Beranda, Detail Sesi, Presensi, Rekap, dan Peta.
import { StyleSheet, Text, View } from 'react-native';

import { Palette } from '@/constants/theme';
import type { SessionStatus } from '@/types';

const LABELS: Record<SessionStatus, string> = {
  belum_dibuka: 'Belum dibuka',
  dibuka: 'Sedang dibuka',
  ditutup: 'Sudah ditutup',
};

const GAYA: Record<SessionStatus, { latar: string; teks: string; tepi: string; bibir: string }> = {
  belum_dibuka: { latar: '#F3EFF8', teks: Palette.textSecondary, tepi: '#E2DAEC', bibir: '#E2DAEC' },
  dibuka: { latar: '#FDE8FA', teks: '#A8129A', tepi: '#F4BDEC', bibir: '#F4BDEC' },
  ditutup: { latar: Palette.ink, teks: '#FFFFFF', tepi: Palette.ink, bibir: '#000000' },
};

export function StatusBadge({ status }: { status: SessionStatus }) {
  const g = GAYA[status];
  return (
    <View
      style={[
        styles.kotak,
        { backgroundColor: g.latar, borderColor: g.tepi, boxShadow: `0 2px 0 ${g.bibir}` },
      ]}>
      <Text style={[styles.teks, { color: g.teks }]}>{LABELS[status]}</Text>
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
  teks: {
    fontSize: 12,
    fontWeight: '700',
  },
});
