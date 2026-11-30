// SRS4-03 (PIC B — Annis): lembar dari bawah untuk Dashboard Aslab.
// - LembarAsprak: daftar asprak, yang sedang mengajar di atas (hanya baca).
// Dibuat dengan Modal bawaan supaya tidak menambah paket baru.
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState, type ReactNode } from 'react';
import { Keyboard, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Palette } from '@/constants/theme';

import type { BarisAsprak } from './data-dashboard';

/** Lembar dari bawah bergaya HadirKu; dipakai juga di Matkul & Kelas. */
export function LembarBawah({
  terbuka,
  onTutup,
  judul,
  sub,
  lencana,
  children,
}: {
  terbuka: boolean;
  onTutup: () => void;
  judul: string;
  sub: string;
  /** Kode pendek di kotak hitam sebelah judul, mis. kode kelas "D1". */
  lencana?: string;
  children: ReactNode;
}) {
  return (
    <Modal visible={terbuka} transparent animationType="fade" onRequestClose={onTutup} statusBarTranslucent>
      {terbuka ? (
        <IsiLembar onTutup={onTutup} judul={judul} sub={sub} lencana={lencana}>
          {children}
        </IsiLembar>
      ) : null}
    </Modal>
  );
}

// Animasi masuk memakai transform (bukan layout animation `entering`): layout animation di dalam
// Modal membuat area sentuh tombol bergeser sehingga terasa susah dipencet.
function IsiLembar({
  onTutup,
  judul,
  sub,
  lencana,
  children,
}: {
  onTutup: () => void;
  judul: string;
  sub: string;
  lencana?: string;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const kurangiGerak = useReducedMotion();
  const geser = useSharedValue(kurangiGerak ? 0 : 480);
  useEffect(() => {
    geser.set(withTiming(0, { duration: 280, easing: Easing.out(Easing.cubic) }));
  }, [geser]);
  const gayaGeser = useAnimatedStyle(() => ({ transform: [{ translateY: geser.get() }] }));

  // Modal tidak ikut mengecil saat keyboard muncul (Android edge-to-edge dan iOS), jadi lembar
  // dinaikkan sendiri setinggi keyboard supaya kolom isian tidak tertutup.
  const { height: tinggiLayar } = useWindowDimensions();
  const [tinggiKeyboard, setTinggiKeyboard] = useState(0);
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const muncul = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', (e) =>
      setTinggiKeyboard(e.endCoordinates.height),
    );
    const hilang = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setTinggiKeyboard(0));
    return () => {
      muncul.remove();
      hilang.remove();
    };
  }, []);
  const posisiKeyboard = tinggiKeyboard
    ? { bottom: tinggiKeyboard, paddingBottom: 18, maxHeight: (tinggiLayar - tinggiKeyboard - insets.top) * 0.95 }
    : { paddingBottom: insets.bottom + 18 };

  return (
    <>
      <Pressable style={styles.latar} onPress={onTutup} accessibilityLabel="Tutup" />
      <Animated.View style={[styles.lembar, posisiKeyboard, gayaGeser]}>
        <View style={styles.pegangan} />
        <View style={styles.kepala}>
          {lencana ? (
            <View style={styles.lencana}>
              <Text style={styles.lencanaTeks} numberOfLines={1} adjustsFontSizeToFit>
                {lencana}
              </Text>
            </View>
          ) : null}
          <View style={{ flex: 1 }}>
            <Text style={styles.judul}>{judul}</Text>
            <Text style={styles.sub}>{sub}</Text>
          </View>
          <Pressable onPress={onTutup} accessibilityRole="button" accessibilityLabel="Tutup" hitSlop={8} style={styles.tutup}>
            <Ionicons name="close" size={18} color={Palette.text} />
          </Pressable>
        </View>
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ gap: 8 }}>
          {children}
        </ScrollView>
      </Animated.View>
    </>
  );
}

/** Titik magenta berdenyut, penanda "sedang mengajar". Diam bila Kurangi gerakan aktif. */
function TitikHidup() {
  const kurangiGerak = useReducedMotion();
  const denyut = useSharedValue(0);
  useEffect(() => {
    if (kurangiGerak) return;
    denyut.set(withRepeat(withTiming(1, { duration: 1100, easing: Easing.out(Easing.quad) }), -1, false));
  }, [denyut, kurangiGerak]);
  const gayaCincin = useAnimatedStyle(() => ({
    opacity: 1 - denyut.get(),
    transform: [{ scale: 1 + denyut.get() * 1.4 }],
  }));
  return (
    <View style={styles.titikWadah}>
      <Animated.View style={[styles.titikCincin, gayaCincin]} />
      <View style={styles.titik} />
    </View>
  );
}

/** Satu asprak: ubin tebal seperti ubin asprak di lembar kelas Matkul & Kelas. */
function Baris({ judul, sub, mengajar }: { judul: string; sub: string; mengajar: boolean }) {
  return (
    <View style={[styles.baris, mengajar && styles.barisMengajar]} accessible accessibilityLabel={`${judul}. ${sub}`}>
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={styles.barisJudul} numberOfLines={1}>
          {judul}
        </Text>
        <Text style={styles.barisSub} numberOfLines={2}>
          {sub}
        </Text>
      </View>
      {mengajar ? (
        <View style={styles.status}>
          <TitikHidup />
          <Text style={styles.statusTeks}>Mengajar</Text>
        </View>
      ) : null}
    </View>
  );
}

export function LembarAsprak({
  terbuka,
  onTutup,
  daftar,
}: {
  terbuka: boolean;
  onTutup: () => void;
  daftar: BarisAsprak[];
}) {
  const mengajar = daftar.filter((d) => d.mengajar);
  const lainnya = daftar.filter((d) => !d.mengajar);
  return (
    <LembarBawah
      terbuka={terbuka}
      onTutup={onTutup}
      judul="Asprak"
      sub={`${mengajar.length} sedang mengajar · ${lainnya.length} lainnya`}
      lencana={String(daftar.length)}>
      <View style={{ gap: 10 }}>
        {daftar.length === 0 ? <Text style={styles.kosong}>Belum ada akun asprak.</Text> : null}
        {mengajar.length > 0 ? <Text style={styles.blok}>Sedang mengajar</Text> : null}
        {mengajar.map((d) => (
          <Baris key={d.user.id} judul={d.user.nama} sub={d.keterangan} mengajar />
        ))}
        {lainnya.length > 0 ? <Text style={styles.blok}>Lainnya</Text> : null}
        {lainnya.map((d) => (
          <Baris key={d.user.id} judul={d.user.nama} sub={d.keterangan} mengajar={false} />
        ))}
      </View>
    </LembarBawah>
  );
}

const GARIS = '#E2DCEB';

const styles = StyleSheet.create({
  lencana: {
    alignItems: 'center',
    backgroundColor: Palette.ink,
    borderRadius: 16,
    boxShadow: '0 4px 0 #000000',
    height: 48,
    justifyContent: 'center',
    marginBottom: 4,
    paddingHorizontal: 4,
    width: 48,
  },
  lencanaTeks: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  latar: { backgroundColor: 'rgba(23, 21, 28, 0.32)', bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 },
  lembar: {
    backgroundColor: '#F7F6FB',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    bottom: 0,
    gap: 10,
    left: 0,
    maxHeight: '80%',
    paddingHorizontal: 18,
    paddingTop: 10,
    position: 'absolute',
    right: 0,
  },
  pegangan: { alignSelf: 'center', backgroundColor: '#D9D3E3', borderRadius: 9, height: 5, width: 42 },
  kepala: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  judul: { color: Palette.text, fontSize: 18, fontWeight: '700' },
  sub: { color: Palette.textSecondary, fontSize: 12, marginTop: 2 },
  tutup: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderRadius: 999,
    borderWidth: 1,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  blok: { color: Palette.textSecondary, fontSize: 13, fontWeight: '700', marginTop: 6 },
  kosong: { color: Palette.textMuted, fontSize: 13 },
  baris: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: GARIS,
    borderRadius: 18,
    borderWidth: 2,
    boxShadow: `0 3px 0 ${GARIS}`,
    flexDirection: 'row',
    gap: 10,
    marginBottom: 3,
    minHeight: 58,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  barisMengajar: { borderColor: Palette.ink, boxShadow: `0 3px 0 ${Palette.ink}` },
  barisJudul: { color: Palette.text, fontSize: 14, fontWeight: '700' },
  barisSub: { color: Palette.textMuted, fontSize: 11.5 },
  status: { alignItems: 'center', flexDirection: 'row', gap: 7 },
  statusTeks: { color: Palette.primary, fontSize: 11.5, fontWeight: '700' },
  titikWadah: { alignItems: 'center', height: 10, justifyContent: 'center', width: 10 },
  titik: { backgroundColor: Palette.primary, borderRadius: 5, height: 8, width: 8 },
  titikCincin: { backgroundColor: Palette.primary, borderRadius: 5, height: 8, position: 'absolute', width: 8 },
});
