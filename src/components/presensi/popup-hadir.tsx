// Pop up "Presensi Berhasil" ala Duolingo (gaya sama dengan PopupKonfirmasi): kartu memantul
// masuk, centang besar meletup dengan percikan. Bila telat, centangnya hitam dan nominal denda
// tampil di bawahnya beserta tombol ke Detail Tagihan. Gerak memakai transform; diam bila
// "Kurangi gerakan" aktif.
import { useEffect } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { TombolTebal } from '@/components/matkul/popup-konfirmasi';
import { formatRupiah } from '@/components/ui';
import { Palette } from '@/constants/theme';

const PERCIKAN = [0, 60, 120, 180, 240, 300];

export function PopupHadir({
  terbuka,
  terlambat,
  menitTerlambat,
  nominalDenda,
  onDetailTagihan,
  onTutup,
}: {
  terbuka: boolean;
  terlambat: boolean;
  menitTerlambat: number;
  nominalDenda: number | null;
  /** Ada bila denda dibuat: buka Detail Tagihan. */
  onDetailTagihan?: () => void;
  onTutup: () => void;
}) {
  return (
    <Modal visible={terbuka} transparent animationType="fade" statusBarTranslucent onRequestClose={onTutup}>
      {terbuka ? (
        <Isi
          terlambat={terlambat}
          menitTerlambat={menitTerlambat}
          nominalDenda={nominalDenda}
          onDetailTagihan={onDetailTagihan}
          onTutup={onTutup}
        />
      ) : null}
    </Modal>
  );
}

function Isi({
  terlambat,
  menitTerlambat,
  nominalDenda,
  onDetailTagihan,
  onTutup,
}: {
  terlambat: boolean;
  menitTerlambat: number;
  nominalDenda: number | null;
  onDetailTagihan?: () => void;
  onTutup: () => void;
}) {
  const kurangiGerak = useReducedMotion();
  const muncul = useSharedValue(kurangiGerak ? 1 : 0);
  const centang = useSharedValue(kurangiGerak ? 1 : 0);
  const letup = useSharedValue(kurangiGerak ? 1 : 0);

  useEffect(() => {
    if (kurangiGerak) return;
    muncul.set(withSpring(1, { damping: 13, stiffness: 220 }));
    centang.set(withDelay(180, withSpring(1, { damping: 7, stiffness: 260 })));
    letup.set(withDelay(260, withTiming(1, { duration: 650, easing: Easing.out(Easing.cubic) })));
  }, [kurangiGerak, muncul, centang, letup]);

  const gayaKartu = useAnimatedStyle(() => ({
    opacity: interpolate(muncul.get(), [0, 0.6], [0, 1]),
    transform: [{ translateY: interpolate(muncul.get(), [0, 1], [30, 0]) }, { scale: interpolate(muncul.get(), [0, 1], [0.7, 1]) }],
  }));
  const gayaCentang = useAnimatedStyle(() => ({ transform: [{ scale: centang.get() }] }));

  const warna = terlambat ? Palette.ink : Palette.primary;

  return (
    <View style={styles.latar}>
      <Animated.View style={[styles.kartu, gayaKartu]} accessibilityViewIsModal>
        <View style={styles.ikonWadah}>
          {PERCIKAN.map((sudut, i) => (
            <Percikan key={sudut} sudut={sudut} letup={letup} warna={i % 2 ? Palette.lilac : Palette.primary} />
          ))}
          <Animated.View style={[styles.lingkaran, { backgroundColor: warna }, gayaCentang]}>
            <Svg width={46} height={46} viewBox="0 0 24 24">
              <Path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="#FFFFFF" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
            </Svg>
          </Animated.View>
        </View>

        <Text style={styles.judul}>{terlambat ? 'Hadir, tapi telat' : 'Presensi berhasil!'}</Text>
        <Text style={styles.pesan}>
          {terlambat
            ? `Kamu terlambat ${menitTerlambat} menit dari batas toleransi. Kehadiranmu tetap tercatat.`
            : 'Kehadiranmu tercatat tepat waktu. Selamat praktikum!'}
        </Text>

        {terlambat && nominalDenda !== null ? (
          <View style={styles.denda}>
            <Text style={styles.dendaLabel}>Denda keterlambatan</Text>
            <Text style={styles.dendaAngka}>{formatRupiah(nominalDenda)}</Text>
            <Text style={styles.dendaKet}>Telat karena hal mendesak? Sampaikan ke asprak sebelum membayar.</Text>
          </View>
        ) : null}

        <View style={styles.aksi}>
          {onDetailTagihan ? (
            <>
              <TombolTebal label="Lihat detail tagihan" onPress={onDetailTagihan} />
              <TombolTebal label="Tutup" varian="teks" onPress={onTutup} />
            </>
          ) : (
            <TombolTebal label="Lanjut" onPress={onTutup} />
          )}
        </View>
      </Animated.View>
    </View>
  );
}

function Percikan({ sudut, letup, warna }: { sudut: number; letup: SharedValue<number>; warna: string }) {
  const rad = (sudut * Math.PI) / 180;
  const gaya = useAnimatedStyle(() => ({
    opacity: interpolate(letup.get(), [0, 0.2, 1], [0, 1, 0]),
    transform: [
      { translateX: Math.cos(rad) * interpolate(letup.get(), [0, 1], [10, 58]) },
      { translateY: Math.sin(rad) * interpolate(letup.get(), [0, 1], [10, 58]) },
      { scale: interpolate(letup.get(), [0, 0.3, 1], [0.4, 1.1, 0.6]) },
    ],
  }));
  return <Animated.View style={[styles.percik, { backgroundColor: warna }, gaya]} />;
}

const styles = StyleSheet.create({
  latar: {
    alignItems: 'center',
    backgroundColor: 'rgba(23, 21, 28, 0.45)',
    flex: 1,
    justifyContent: 'center',
    padding: 22,
  },
  kartu: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 28,
    gap: 8,
    maxWidth: 380,
    paddingBottom: 14,
    paddingHorizontal: 20,
    paddingTop: 26,
    width: '100%',
  },
  ikonWadah: { alignItems: 'center', height: 120, justifyContent: 'center', width: 140 },
  lingkaran: {
    alignItems: 'center',
    borderColor: '#FFFFFF',
    borderRadius: 44,
    borderWidth: 4,
    boxShadow: '0 6px 18px rgba(90, 70, 130, 0.25)',
    height: 88,
    justifyContent: 'center',
    width: 88,
  },
  percik: { borderRadius: 6, height: 12, position: 'absolute', width: 12 },
  judul: { color: Palette.text, fontSize: 22, fontWeight: '800', textAlign: 'center' },
  pesan: { color: Palette.textSecondary, fontSize: 13.5, lineHeight: 20, textAlign: 'center' },
  denda: { alignItems: 'center', alignSelf: 'stretch', backgroundColor: Palette.lavender, borderRadius: 18, gap: 2, marginTop: 4, padding: 12 },
  dendaLabel: { color: Palette.textSecondary, fontSize: 12, fontWeight: '600' },
  dendaAngka: { color: Palette.text, fontSize: 24, fontWeight: '800' },
  dendaKet: { color: Palette.textSecondary, fontSize: 11.5, lineHeight: 16, textAlign: 'center' },
  aksi: { alignSelf: 'stretch', gap: 4, marginTop: 10 },
});
