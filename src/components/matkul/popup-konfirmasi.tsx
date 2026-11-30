// Matkul & Kelas (PIC B — Annis): pop up konfirmasi di tengah layar untuk aksi yang menutup/menghapus.
// - jenis "kunci" (Tutup kelas): gembok naik dari bawah, gagangnya turun "klik", lalu jatuh lagi.
// - jenis "hapus" (Hapus matkul / lab): papan klip miring lalu jatuh keluar.
// - jenis "pindah" (Pindah kelas praktikan): praktikan melompat dari ubin kelas asal ke ubin tujuan.
// - jenis "ubah" (Simpan pengaturan lab): papan klip memantul lalu centang magenta muncul.
// - jenis "buka" (Buka sesi): gagang gembok terangkat, gembok jatuh dari pintu.
// - jenis "kirim" (Ajukan izin): amplop bergoyang lalu terbang ke kanan atas.
// - jenis "terima" (Terima izin): stempel centang magenta jatuh ke surat.
// - jenis "tolak" (Tolak izin / pindah kelas): surat diberi silang hitam, bergoyang, lalu jatuh.
// - jenis "keluar" (Keluar akun): orang melambai lalu melangkah keluar pintu.
// Animasi berjalan dulu sampai selesai, baru onYa dipanggil. Penulisan Firestore dilakukan pemanggil
// setelah itu: dokumen yang dihapus langsung hilang dari snapshot lokal, jadi kalau ditulis lebih dulu
// lembar dan pop up ikut hilang di tengah animasi.
// Semua gerak memakai transform (tidak memakai layout animation `entering`) supaya area sentuh di
// dalam Modal tetap tepat. Ilustrasi ditumpuk per lapisan seperti components/ilustrasi.tsx.
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, Ellipse, Path, Rect, Text as SvgText } from 'react-native-svg';

import { Palette } from '@/constants/theme';

type Jenis = 'kunci' | 'hapus' | 'pindah' | 'ubah' | 'buka' | 'kirim' | 'terima' | 'tolak' | 'keluar';

const LEBAR = 150;
const VB: [number, number] = [120, 90];
const S = LEBAR / VB[0];
const TINGGI = VB[1] * S;
const LAMA: Record<Jenis, number> = {
  kunci: 1700,
  hapus: 850,
  pindah: 1300,
  ubah: 1000,
  buka: 1300,
  kirim: 1000,
  terima: 1100,
  tolak: 1000,
  keluar: 1100,
};

/** Tombol tebal ala game: bibir bawah 4px yang ikut turun saat ditekan. */
export function TombolTebal({
  label,
  onPress,
  varian = 'hitam',
  disabled = false,
  sibuk = false,
}: {
  label: string;
  onPress: () => void;
  varian?: 'hitam' | 'teks';
  disabled?: boolean;
  sibuk?: boolean;
}) {
  const mati = disabled || sibuk;
  if (varian === 'teks') {
    return (
      <Pressable onPress={onPress} disabled={mati} accessibilityRole="button" hitSlop={4} style={styles.teks}>
        {({ pressed }) => <Text style={[styles.teksLabel, pressed && { color: Palette.text }, mati && { opacity: 0.4 }]}>{label}</Text>}
      </Pressable>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      disabled={mati}
      accessibilityRole="button"
      accessibilityState={{ disabled: mati, busy: sibuk }}
      style={({ pressed }) => [styles.hitam, disabled && !sibuk && { opacity: 0.4 }, pressed && !mati && styles.hitamDitekan]}>
      {sibuk ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.hitamLabel}>{label}</Text>}
    </Pressable>
  );
}

export function PopupKonfirmasi({
  terbuka,
  jenis,
  judul,
  pesan,
  labelYa,
  onYa,
  onBatal,
  asal,
  tujuan,
}: {
  terbuka: boolean;
  jenis: Jenis;
  judul: string;
  pesan: string;
  labelYa: string;
  /** Dipanggil setelah animasi selesai dan pop up tertutup. Lakukan penulisan data di sini. */
  onYa: () => void;
  onBatal: () => void;
  /** Jenis "pindah": kode kelas asal dan tujuan yang tertulis di ubin. */
  asal?: string;
  tujuan?: string;
}) {
  return (
    <Modal visible={terbuka} transparent animationType="fade" statusBarTranslucent onRequestClose={() => undefined}>
      {terbuka ? (
        <IsiPopup
          jenis={jenis}
          judul={judul}
          pesan={pesan}
          labelYa={labelYa}
          onYa={onYa}
          onBatal={onBatal}
          asal={asal ?? '–'}
          tujuan={tujuan ?? '?'}
        />
      ) : null}
    </Modal>
  );
}

function IsiPopup({
  jenis,
  judul,
  pesan,
  labelYa,
  onYa,
  onBatal,
  asal,
  tujuan,
}: {
  jenis: Jenis;
  judul: string;
  pesan: string;
  labelYa: string;
  onYa: () => void;
  onBatal: () => void;
  asal: string;
  tujuan: string;
}) {
  const kurangiGerak = useReducedMotion();
  const [sibuk, setSibuk] = useState(false);
  const muncul = useSharedValue(kurangiGerak ? 1 : 0);
  const jalan = useSharedValue(0);
  const geleng = useSharedValue(0);

  useEffect(() => {
    muncul.set(withSpring(1, { damping: 13, stiffness: 220 }));
  }, [muncul]);

  const gayaKartu = useAnimatedStyle(() => ({
    opacity: interpolate(muncul.get(), [0, 0.6], [0, 1], Extrapolation.CLAMP),
    transform: [
      { translateY: interpolate(muncul.get(), [0, 1], [30, 0]) },
      { scale: interpolate(muncul.get(), [0, 1], [0.7, 1]) },
    ],
  }));

  function tutup(lalu: () => void) {
    if (kurangiGerak) return lalu();
    muncul.set(withTiming(0, { duration: 200 }));
    setTimeout(lalu, 200);
  }

  function batal() {
    if (sibuk) return;
    if (kurangiGerak) return onBatal();
    geleng.set(
      withSequence(
        withTiming(-1, { duration: 110 }),
        withTiming(1, { duration: 160 }),
        withTiming(0, { duration: 110 }),
      ),
    );
    setTimeout(() => tutup(onBatal), 380);
  }

  function ya() {
    if (sibuk) return;
    setSibuk(true);
    if (kurangiGerak) return onYa();
    const lama = LAMA[jenis];
    jalan.set(withTiming(1, { duration: lama, easing: Easing.linear }));
    setTimeout(() => tutup(onYa), lama);
  }

  return (
    <View style={styles.latar}>
      <Pressable style={StyleSheet.absoluteFill} onPress={batal} accessibilityLabel="Batal" />
      <Animated.View style={[styles.kartu, gayaKartu]} accessibilityViewIsModal>
        {jenis === 'kunci' ? (
          <IlustrasiKunci jalan={jalan} geleng={geleng} />
        ) : jenis === 'pindah' ? (
          <IlustrasiPindah jalan={jalan} geleng={geleng} kodeAsal={asal} kodeTujuan={tujuan} />
        ) : jenis === 'ubah' ? (
          <IlustrasiUbah jalan={jalan} geleng={geleng} />
        ) : jenis === 'buka' ? (
          <IlustrasiBuka jalan={jalan} geleng={geleng} />
        ) : jenis === 'kirim' ? (
          <IlustrasiKirim jalan={jalan} geleng={geleng} />
        ) : jenis === 'terima' ? (
          <IlustrasiTerima jalan={jalan} geleng={geleng} />
        ) : jenis === 'tolak' ? (
          <IlustrasiTolak jalan={jalan} geleng={geleng} />
        ) : jenis === 'keluar' ? (
          <IlustrasiKeluar jalan={jalan} geleng={geleng} />
        ) : (
          <IlustrasiHapus jalan={jalan} geleng={geleng} />
        )}
        <Text style={styles.judul}>{judul}</Text>
        <Text style={styles.pesan}>{pesan}</Text>
        <View style={styles.aksi}>
          {/* Selama animasi tombol tidak dimatikan supaya tidak memudar; ya() dan batal() sudah dijaga `sibuk`. */}
          <TombolTebal label={labelYa} onPress={ya} />
          <TombolTebal label="Batal" varian="teks" onPress={batal} />
        </View>
      </Animated.View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Ilustrasi
// ---------------------------------------------------------------------------

function Lapisan({ gaya, children }: { gaya?: object; children: ReactNode }) {
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, gaya]}>
      <Svg width={LEBAR} height={TINGGI} viewBox={`0 0 ${VB[0]} ${VB[1]}`}>
        {children}
      </Svg>
    </Animated.View>
  );
}

// Persen dibulatkan ke bilangan bulat: pengurai transformOrigin RN (regex \d+%) tidak menerima desimal.
const persen = (n: number) => Math.round(n);
const asal = (x: number, y: number) => ({ transformOrigin: `${persen((x / VB[0]) * 100)}% ${persen((y / VB[1]) * 100)}%` });

type PropsIlustrasi = { jalan: SharedValue<number>; geleng: SharedValue<number> };

function IlustrasiKunci({ jalan, geleng }: PropsIlustrasi) {
  // Waktu (0→1): naik 0–0.36, gagang turun 0.40–0.54, "klik" 0.46–0.62, jatuh 0.72–1.
  const gayaPintu = useAnimatedStyle(() => ({
    transform: [
      { rotate: `${geleng.get() * 5}deg` },
      { scaleY: interpolate(jalan.get(), [0, 0.46, 0.52, 0.62, 1], [1, 1, 0.96, 1, 1]) },
    ],
  }));
  const gayaGembok = useAnimatedStyle(() => ({
    transform: [{ translateY: interpolate(jalan.get(), [0, 0.28, 0.36, 0.72, 1], [70, -4, 0, 0, 80]) * S }],
  }));
  const gayaGagang = useAnimatedStyle(() => ({
    transform: [{ translateY: interpolate(jalan.get(), [0, 0.4, 0.48, 0.54, 1], [-7, -7, 1, 0, 0]) * S }],
  }));
  const gayaBadan = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(jalan.get(), [0, 0.46, 0.52, 0.62, 1], [1, 1, 1.14, 1, 1]) }],
  }));
  const gayaPercik = useAnimatedStyle(() => ({
    opacity: interpolate(jalan.get(), [0, 0.46, 0.56, 0.75, 1], [0, 0, 1, 0, 0]),
    transform: [{ translateY: interpolate(jalan.get(), [0.56, 0.75], [0, -8], Extrapolation.CLAMP) * S }],
  }));

  return (
    <View style={styles.kanvas}>
      <Lapisan>
        <Ellipse cx={60} cy={84} rx={44} ry={5} fill={Palette.ink} opacity={0.08} />
        <Circle cx={18} cy={24} r={4} fill={Palette.primary} opacity={0.5} />
      </Lapisan>
      <Lapisan gaya={[asal(52, 82), gayaPintu]}>
        <Rect x={30} y={10} width={44} height={72} rx={6} fill={Palette.lavender} />
        <Rect x={36} y={16} width={32} height={60} rx={4} fill="#FFFFFF" />
        <Circle cx={62} cy={48} r={2.5} fill={Palette.ink} />
      </Lapisan>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, gayaGembok]}>
        <Lapisan gaya={gayaGagang}>
          <Path d="M78 46v-8a10 10 0 0 1 20 0v8" fill="none" stroke={Palette.ink} strokeWidth={5} strokeLinecap="round" />
        </Lapisan>
        <Lapisan gaya={[asal(88, 58), gayaBadan]}>
          <Rect x={72} y={44} width={32} height={28} rx={6} fill={Palette.ink} />
          <Circle cx={88} cy={56} r={4} fill="#FFFFFF" />
          <Rect x={86.5} y={57} width={3} height={8} rx={1.5} fill="#FFFFFF" />
        </Lapisan>
      </Animated.View>
      <Lapisan gaya={gayaPercik}>
        <Circle cx={110} cy={34} r={4} fill={Palette.primary} />
        <Circle cx={112} cy={62} r={3} fill={Palette.lilac} />
        <Circle cx={66} cy={36} r={3} fill={Palette.primary} />
      </Lapisan>
    </View>
  );
}

function IlustrasiHapus({ jalan, geleng }: PropsIlustrasi) {
  const gayaKlip = useAnimatedStyle(() => ({
    transform: [
      { translateY: interpolate(jalan.get(), [0, 0.35, 1], [0, 0, 90]) * S },
      { rotate: `${interpolate(jalan.get(), [0, 0.35, 1], [0, -10, 25]) + geleng.get() * 5}deg` },
    ],
  }));
  return (
    <View style={styles.kanvas}>
      <Lapisan>
        <Ellipse cx={60} cy={84} rx={40} ry={5} fill={Palette.ink} opacity={0.08} />
        <Circle cx={100} cy={20} r={3} fill={Palette.primary} />
        <Circle cx={18} cy={60} r={4} fill={Palette.primary} opacity={0.5} />
      </Lapisan>
      <Lapisan gaya={[asal(60, 45), gayaKlip]}>
        <Rect x={34} y={10} width={52} height={70} rx={8} fill={Palette.lavender} />
        <Rect x={40} y={18} width={40} height={56} rx={4} fill="#FFFFFF" />
        <Rect x={48} y={6} width={24} height={10} rx={4} fill={Palette.ink} />
        <Rect x={46} y={30} width={28} height={4} rx={2} fill={Palette.lilac} />
        <Rect x={46} y={40} width={22} height={4} rx={2} fill={Palette.lavender} />
        <Rect x={46} y={50} width={26} height={4} rx={2} fill={Palette.lavender} />
      </Lapisan>
    </View>
  );
}

function IlustrasiPindah({ jalan, geleng, kodeAsal, kodeTujuan }: PropsIlustrasi & { kodeAsal: string; kodeTujuan: string }) {
  // Waktu (0→1): ancang-ancang 0–0.2, melompat 0.2–0.75, ubin tujuan menyala 0.72–0.9.
  const gayaOrang = useAnimatedStyle(() => ({
    transform: [
      { translateX: (interpolate(jalan.get(), [0, 0.2, 0.75, 1], [0, 0, 56, 56]) + geleng.get() * 3) * S },
      { translateY: interpolate(jalan.get(), [0, 0.12, 0.2, 0.47, 0.75, 0.82, 1], [0, 3, 0, -22, 0, 2, 0]) * S },
    ],
  }));
  const gayaTujuan = useAnimatedStyle(() => ({
    opacity: interpolate(jalan.get(), [0, 0.72, 0.82, 1], [0, 0, 1, 1]),
    transform: [{ scale: interpolate(jalan.get(), [0, 0.74, 0.84, 0.95, 1], [1, 1, 1.12, 1, 1]) }],
  }));
  return (
    <View style={styles.kanvas}>
      <Lapisan>
        <Ellipse cx={60} cy={84} rx={48} ry={4} fill={Palette.ink} opacity={0.08} />
        <Rect x={12} y={44} width={40} height={32} rx={9} fill="#FFFFFF" stroke="#E2DCEB" strokeWidth={2.5} />
        <SvgText x={32} y={66} fontSize={13} fontFamily="Inter_800ExtraBold" fill={Palette.ink} textAnchor="middle">
          {kodeAsal}
        </SvgText>
        <Rect x={68} y={44} width={40} height={32} rx={9} fill="#FFFFFF" stroke="#E2DCEB" strokeWidth={2.5} />
        <SvgText x={88} y={66} fontSize={13} fontFamily="Inter_800ExtraBold" fill={Palette.ink} textAnchor="middle">
          {kodeTujuan}
        </SvgText>
        <Path d="M54 34 q6 -6 12 0" fill="none" stroke={Palette.primary} strokeWidth={2.5} strokeLinecap="round" opacity={0.5} />
      </Lapisan>
      <Lapisan gaya={[asal(88, 60), gayaTujuan]}>
        <Rect x={68} y={44} width={40} height={32} rx={9} fill={Palette.primary} />
        <SvgText x={88} y={66} fontSize={13} fontFamily="Inter_800ExtraBold" fill="#FFFFFF" textAnchor="middle">
          {kodeTujuan}
        </SvgText>
      </Lapisan>
      <Lapisan gaya={gayaOrang}>
        <Path d="M22 44c0-8 4-13 10-13s10 5 10 13z" fill={Palette.lavender} stroke={Palette.ink} strokeWidth={1.8} />
        <Circle cx={32} cy={23} r={7} fill="#F6D9EF" />
        <Path d="M25 22c0-5 3-8 7-8 5 0 8 3 8 7-3-2-6-2-9-1-2 1-4 1-6 2z" fill={Palette.ink} />
      </Lapisan>
    </View>
  );
}

function IlustrasiUbah({ jalan, geleng }: PropsIlustrasi) {
  const gayaKlip = useAnimatedStyle(() => ({
    transform: [
      { translateY: interpolate(jalan.get(), [0, 0.15, 0.3, 0.45, 1], [0, 4, -6, 0, 0]) * S },
      { rotate: `${geleng.get() * 5}deg` },
    ],
  }));
  const gayaCentang = useAnimatedStyle(() => ({
    opacity: interpolate(jalan.get(), [0, 0.35, 0.45, 1], [0, 0, 1, 1]),
    transform: [{ scale: interpolate(jalan.get(), [0, 0.38, 0.55, 0.68, 1], [0.2, 0.2, 1.25, 1, 1]) }],
  }));
  return (
    <View style={styles.kanvas}>
      <Lapisan>
        <Ellipse cx={60} cy={84} rx={40} ry={5} fill={Palette.ink} opacity={0.08} />
        <Circle cx={18} cy={60} r={4} fill={Palette.primary} opacity={0.5} />
      </Lapisan>
      <Lapisan gaya={[asal(60, 45), gayaKlip]}>
        <Rect x={34} y={10} width={52} height={70} rx={8} fill={Palette.lavender} />
        <Rect x={40} y={18} width={40} height={56} rx={4} fill="#FFFFFF" />
        <Rect x={48} y={6} width={24} height={10} rx={4} fill={Palette.ink} />
        <Rect x={46} y={30} width={28} height={4} rx={2} fill={Palette.lilac} />
        <Rect x={46} y={40} width={22} height={4} rx={2} fill={Palette.lavender} />
        <Rect x={46} y={50} width={26} height={4} rx={2} fill={Palette.lavender} />
      </Lapisan>
      <Lapisan gaya={[asal(90, 66), gayaCentang]}>
        <Circle cx={90} cy={66} r={14} fill={Palette.primary} stroke="#FFFFFF" strokeWidth={3} />
        <Path d="M83 66l5 5 9-10" fill="none" stroke="#FFFFFF" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" />
      </Lapisan>
    </View>
  );
}

/** Pintu + gembok terkunci; gagang naik, lalu gembok jatuh (Buka sesi). */
function IlustrasiBuka({ jalan, geleng }: PropsIlustrasi) {
  const gayaPintu = useAnimatedStyle(() => ({ transform: [{ rotate: `${geleng.get() * 5}deg` }] }));
  const gayaGagang = useAnimatedStyle(() => ({
    transform: [{ translateY: interpolate(jalan.get(), [0, 0.2, 0.35, 0.45, 1], [0, 0, -9, -7, -7]) * S }],
  }));
  const gayaGembok = useAnimatedStyle(() => ({
    transform: [
      { translateY: interpolate(jalan.get(), [0, 0.55, 1], [0, 0, 80]) * S },
      { rotate: `${interpolate(jalan.get(), [0, 0.55, 1], [0, 0, 25])}deg` },
    ],
  }));
  const gayaPercik = useAnimatedStyle(() => ({
    opacity: interpolate(jalan.get(), [0, 0.35, 0.45, 0.65, 1], [0, 0, 1, 0, 0]),
    transform: [{ scale: interpolate(jalan.get(), [0.35, 0.45], [0.4, 1.1], Extrapolation.CLAMP) }],
  }));
  return (
    <View style={styles.kanvas}>
      <Lapisan>
        <Ellipse cx={60} cy={84} rx={44} ry={5} fill={Palette.ink} opacity={0.08} />
        <Circle cx={18} cy={24} r={4} fill={Palette.primary} opacity={0.5} />
      </Lapisan>
      <Lapisan gaya={[asal(52, 82), gayaPintu]}>
        <Rect x={30} y={10} width={44} height={72} rx={6} fill={Palette.lavender} />
        <Rect x={36} y={16} width={32} height={60} rx={4} fill="#FFFFFF" />
        <Circle cx={62} cy={48} r={2.5} fill={Palette.ink} />
      </Lapisan>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, gayaGembok]}>
        <Lapisan gaya={gayaGagang}>
          <Path d="M78 46v-8a10 10 0 0 1 20 0v8" fill="none" stroke={Palette.ink} strokeWidth={5} strokeLinecap="round" />
        </Lapisan>
        <Lapisan>
          <Rect x={72} y={44} width={32} height={28} rx={6} fill={Palette.ink} />
          <Circle cx={88} cy={56} r={4} fill="#FFFFFF" />
          <Rect x={86.5} y={57} width={3} height={8} rx={1.5} fill="#FFFFFF" />
        </Lapisan>
      </Animated.View>
      <Lapisan gaya={[asal(100, 30), gayaPercik]}>
        <Circle cx={108} cy={28} r={4} fill={Palette.primary} />
        <Circle cx={98} cy={20} r={2.5} fill={Palette.lilac} />
      </Lapisan>
    </View>
  );
}

/** Amplop bergoyang lalu terbang ke kanan atas (Ajukan izin). */
function IlustrasiKirim({ jalan, geleng }: PropsIlustrasi) {
  const gayaAmplop = useAnimatedStyle(() => ({
    opacity: interpolate(jalan.get(), [0, 0.8, 1], [1, 1, 0]),
    transform: [
      { translateX: (interpolate(jalan.get(), [0, 0.3, 1], [0, -4, 60]) + geleng.get() * 4) * S },
      { translateY: interpolate(jalan.get(), [0, 0.3, 1], [0, 3, -50]) * S },
      { rotate: `${interpolate(jalan.get(), [0, 0.15, 0.3, 1], [0, -6, 4, -18])}deg` },
      { scale: interpolate(jalan.get(), [0, 0.3, 1], [1, 1, 0.55]) },
    ],
  }));
  const gayaJejak = useAnimatedStyle(() => ({ opacity: interpolate(jalan.get(), [0, 0.35, 0.6, 1], [0, 0, 0.8, 0]) }));
  return (
    <View style={styles.kanvas}>
      <Lapisan>
        <Ellipse cx={60} cy={84} rx={40} ry={5} fill={Palette.ink} opacity={0.08} />
        <Circle cx={100} cy={16} r={3} fill={Palette.primary} />
      </Lapisan>
      <Lapisan gaya={gayaJejak}>
        <Circle cx={72} cy={40} r={2.5} fill={Palette.lilac} />
        <Circle cx={84} cy={30} r={2} fill={Palette.lilac} />
        <Circle cx={95} cy={22} r={1.6} fill={Palette.primary} />
      </Lapisan>
      <Lapisan gaya={[asal(60, 52), gayaAmplop]}>
        <Rect x={30} y={34} width={60} height={40} rx={7} fill="#FFFFFF" stroke={Palette.ink} strokeWidth={2.2} />
        <Path d="M31 37l29 20 29-20" fill="none" stroke={Palette.ink} strokeWidth={2.2} strokeLinejoin="round" />
        <Rect x={38} y={60} width={16} height={4} rx={2} fill={Palette.lavender} />
        <Circle cx={80} cy={64} r={5} fill={Palette.primary} />
      </Lapisan>
    </View>
  );
}

/** Surat + stempel centang magenta jatuh dari atas (Terima). */
function IlustrasiTerima({ jalan, geleng }: PropsIlustrasi) {
  const gayaSurat = useAnimatedStyle(() => ({
    transform: [
      { rotate: `${geleng.get() * 5}deg` },
      { scaleY: interpolate(jalan.get(), [0, 0.45, 0.52, 0.62, 1], [1, 1, 0.95, 1, 1]) },
    ],
  }));
  const gayaStempel = useAnimatedStyle(() => ({
    opacity: interpolate(jalan.get(), [0, 0.15, 0.3, 1], [0, 0, 1, 1]),
    transform: [
      { translateY: interpolate(jalan.get(), [0, 0.15, 0.48, 1], [-40, -40, 0, 0]) * S },
      { scale: interpolate(jalan.get(), [0, 0.48, 0.56, 0.66, 1], [1.6, 1.6, 0.9, 1, 1]) },
    ],
  }));
  return (
    <View style={styles.kanvas}>
      <Lapisan>
        <Ellipse cx={60} cy={84} rx={40} ry={5} fill={Palette.ink} opacity={0.08} />
        <Circle cx={18} cy={30} r={4} fill={Palette.primary} opacity={0.5} />
      </Lapisan>
      <Lapisan gaya={[asal(60, 80), gayaSurat]}>
        <Rect x={34} y={12} width={50} height={66} rx={7} fill="#FFFFFF" stroke={Palette.ink} strokeWidth={2.2} />
        <Rect x={42} y={22} width={24} height={5} rx={2.5} fill={Palette.ink} />
        <Rect x={42} y={33} width={32} height={4} rx={2} fill={Palette.lavender} />
        <Rect x={42} y={42} width={26} height={4} rx={2} fill={Palette.lavender} />
      </Lapisan>
      <Lapisan gaya={[asal(72, 60), gayaStempel]}>
        <Circle cx={72} cy={60} r={15} fill={Palette.primary} stroke="#FFFFFF" strokeWidth={3} />
        <Path d="M64.5 60l5 5 9-10" fill="none" stroke="#FFFFFF" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" />
      </Lapisan>
    </View>
  );
}

/** Surat diberi tanda silang hitam, bergoyang, lalu jatuh (Tolak). Merah tidak dipakai: bukan galat. */
function IlustrasiTolak({ jalan, geleng }: PropsIlustrasi) {
  const gayaSurat = useAnimatedStyle(() => ({
    transform: [
      { translateY: interpolate(jalan.get(), [0, 0.55, 1], [0, 0, 90]) * S },
      {
        rotate: `${
          interpolate(jalan.get(), [0, 0.1, 0.2, 0.3, 0.4, 0.55, 1], [0, -8, 8, -6, 0, 0, 22]) + geleng.get() * 5
        }deg`,
      },
    ],
  }));
  const gayaSilang = useAnimatedStyle(() => ({
    opacity: interpolate(jalan.get(), [0, 0.05, 0.15, 1], [0, 0, 1, 1]),
    transform: [{ scale: interpolate(jalan.get(), [0, 0.05, 0.15, 0.22, 1], [0.3, 0.3, 1.2, 1, 1]) }],
  }));
  return (
    <View style={styles.kanvas}>
      <Lapisan>
        <Ellipse cx={60} cy={84} rx={40} ry={5} fill={Palette.ink} opacity={0.08} />
      </Lapisan>
      {/* Surat dan tanda silang bergerak bersama; silang punya pantulan muncul sendiri. */}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, asal(60, 45), gayaSurat]}>
        <Lapisan>
          <Rect x={34} y={12} width={50} height={66} rx={7} fill="#FFFFFF" stroke={Palette.ink} strokeWidth={2.2} />
          <Rect x={42} y={22} width={24} height={5} rx={2.5} fill={Palette.ink} />
          <Rect x={42} y={33} width={32} height={4} rx={2} fill={Palette.lavender} />
          <Rect x={42} y={42} width={26} height={4} rx={2} fill={Palette.lavender} />
        </Lapisan>
        <Lapisan gaya={[asal(72, 60), gayaSilang]}>
          <Circle cx={72} cy={60} r={14} fill={Palette.ink} />
          <Path d="M66 54l12 12M78 54l-12 12" stroke="#FFFFFF" strokeWidth={3.4} strokeLinecap="round" />
        </Lapisan>
      </Animated.View>
    </View>
  );
}

/** Pintu terbuka, orang melangkah keluar ke kanan sambil melambai (Keluar akun). */
function IlustrasiKeluar({ jalan, geleng }: PropsIlustrasi) {
  const gayaOrang = useAnimatedStyle(() => ({
    opacity: interpolate(jalan.get(), [0, 0.75, 1], [1, 1, 0]),
    transform: [
      { translateX: (interpolate(jalan.get(), [0, 0.2, 1], [0, 0, 50]) + geleng.get() * 3) * S },
      { translateY: interpolate(jalan.get(), [0, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 1], [0, 0, -3, 0, -3, 0, -3, 0]) * S },
    ],
  }));
  const gayaTangan = useAnimatedStyle(() => ({
    transform: [{ rotate: `${interpolate(jalan.get(), [0, 0.1, 0.2, 0.3], [0, -25, 15, -10], Extrapolation.CLAMP)}deg` }],
  }));
  return (
    <View style={styles.kanvas}>
      <Lapisan>
        <Ellipse cx={60} cy={84} rx={46} ry={5} fill={Palette.ink} opacity={0.08} />
        <Rect x={24} y={10} width={40} height={72} rx={6} fill={Palette.lavender} />
        <Rect x={30} y={16} width={28} height={66} rx={3} fill={Palette.ink} opacity={0.85} />
        <Circle cx={108} cy={22} r={3} fill={Palette.primary} />
      </Lapisan>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, gayaOrang]}>
        <Lapisan>
          <Path d="M52 82c0-16 5-24 12-24s12 8 12 24z" fill={Palette.lilac} stroke={Palette.ink} strokeWidth={2} />
          <Circle cx={64} cy={46} r={9} fill="#F6D9EF" />
          <Path d="M55 45c0-7 5-10 9-10 6 0 10 4 10 9-3-2-7-3-11-2-3 1-6 2-8 3z" fill={Palette.ink} />
        </Lapisan>
        <Lapisan gaya={[asal(75, 64), gayaTangan]}>
          <Path d="M75 64l10-12" stroke={Palette.ink} strokeWidth={3.2} strokeLinecap="round" />
          <Circle cx={86} cy={50} r={3.5} fill="#F6D9EF" stroke={Palette.ink} strokeWidth={1.5} />
        </Lapisan>
      </Animated.View>
    </View>
  );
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
    gap: 6,
    maxWidth: 380,
    paddingBottom: 14,
    paddingHorizontal: 20,
    paddingTop: 22,
    width: '100%',
  },
  kanvas: { height: TINGGI, overflow: 'hidden', width: LEBAR },
  judul: { color: Palette.text, fontSize: 21, fontWeight: '800', marginTop: 4, textAlign: 'center' },
  pesan: { color: Palette.textSecondary, fontSize: 13.5, lineHeight: 20, textAlign: 'center' },
  aksi: { alignSelf: 'stretch', gap: 4, marginTop: 10 },
  hitam: {
    alignItems: 'center',
    backgroundColor: Palette.ink,
    borderRadius: 999,
    boxShadow: '0 4px 0 #000000',
    justifyContent: 'center',
    marginBottom: 4,
    minHeight: 52,
    paddingHorizontal: 18,
  },
  hitamDitekan: { boxShadow: '0 0 0 #000000', transform: [{ translateY: 4 }] },
  hitamLabel: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  teks: { alignItems: 'center', justifyContent: 'center', minHeight: 44 },
  teksLabel: { color: Palette.textSecondary, fontSize: 14, fontWeight: '700' },
});
