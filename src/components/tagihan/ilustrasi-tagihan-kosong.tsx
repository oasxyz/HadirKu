// SRS4-08: ilustrasi bergerak untuk keadaan kosong di Pembayaran (dipasang di kartu tengah
// DeviceStatusCard, sama dengan "Sesi Belum Dibuka" di Detail Sesi).
// - IlustrasiStrukBeres: struk bercentang melayang + bintang berkelip (belum ada tagihan).
// - IlustrasiKartuBayar: kartu pembayaran berayun + koin melompat (belum ada transaksi).
// Gerak memakai transform Reanimated per lapisan SVG; berhenti bila "Kurangi gerakan" aktif.
import { useEffect, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, Ellipse, Path, Rect, Text as SvgText } from 'react-native-svg';

import { Palette } from '@/constants/theme';

/** Nilai 0→1 yang berulang (bolak-balik bila `balik`). */
function useUlang(durasi: number, balik = true, tunda = 0): SharedValue<number> {
  const kurangiGerak = useReducedMotion();
  const p = useSharedValue(0);
  useEffect(() => {
    if (kurangiGerak) return;
    p.set(withDelay(tunda, withRepeat(withTiming(1, { duration: durasi, easing: Easing.inOut(Easing.quad) }), -1, balik)));
  }, [p, durasi, balik, tunda, kurangiGerak]);
  return p;
}

function Lapisan({ lebar, vb, gaya, children }: { lebar: number; vb: [number, number]; gaya?: object; children: ReactNode }) {
  const tinggi = (lebar * vb[1]) / vb[0];
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, gaya]}>
      <Svg width={lebar} height={tinggi} viewBox={`0 0 ${vb[0]} ${vb[1]}`}>
        {children}
      </Svg>
    </Animated.View>
  );
}

const asal = (vb: [number, number], x: number, y: number) => ({
  // Dibulatkan: pengurai transformOrigin RN gagal membaca desimal panjang.
  transformOrigin: `${Math.round((x / vb[0]) * 10000) / 100}% ${Math.round((y / vb[1]) * 10000) / 100}%`,
});

export function IlustrasiStrukBeres({ lebar = 112 }: { lebar?: number }) {
  const vb: [number, number] = [110, 96];
  const s = lebar / vb[0];
  const layang = useUlang(1300);
  const k1 = useUlang(900, true, 0);
  const k2 = useUlang(900, true, 300);
  const k3 = useUlang(900, true, 600);
  const gayaStruk = useAnimatedStyle(() => ({
    transform: [
      { translateY: interpolate(layang.get(), [0, 1], [0, -6]) * s },
      { rotate: `${interpolate(layang.get(), [0, 1], [-3, 3])}deg` },
    ],
  }));
  const kelip = (p: SharedValue<number>) => () => {
    'worklet';
    return { opacity: interpolate(p.get(), [0, 1], [0.2, 1]), transform: [{ scale: interpolate(p.get(), [0, 1], [0.6, 1.15]) }] };
  };
  const g1 = useAnimatedStyle(kelip(k1));
  const g2 = useAnimatedStyle(kelip(k2));
  const g3 = useAnimatedStyle(kelip(k3));
  return (
    <View style={{ width: lebar, height: (lebar * vb[1]) / vb[0] }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Lapisan lebar={lebar} vb={vb}>
        <Ellipse cx={55} cy={90} rx={40} ry={4} fill={Palette.ink} opacity={0.08} />
      </Lapisan>
      <Lapisan lebar={lebar} vb={vb} gaya={[asal(vb, 52, 45), gayaStruk]}>
        <Path
          d="M30 14h44v62l-5.5-3.5-5.5 3.5-5.5-3.5-5.5 3.5-5.5-3.5-5.5 3.5-5.5-3.5-5.5 3.5z"
          fill="#FFFFFF"
          stroke={Palette.ink}
          strokeWidth={2.2}
          strokeLinejoin="round"
        />
        <Rect x={38} y={24} width={20} height={5} rx={2.5} fill={Palette.ink} />
        <Rect x={38} y={35} width={28} height={4} rx={2} fill={Palette.lavender} />
        <Rect x={38} y={44} width={22} height={4} rx={2} fill={Palette.lavender} />
        <Circle cx={52} cy={60} r={9} fill={Palette.primary} />
        <Path d="M47.5 60l3 3 6-6.5" fill="none" stroke="#FFFFFF" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
      </Lapisan>
      <Lapisan lebar={lebar} vb={vb} gaya={[asal(vb, 88, 25), g1]}>
        <Path d="M88 18l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill={Palette.primary} />
      </Lapisan>
      <Lapisan lebar={lebar} vb={vb} gaya={[asal(vb, 18, 45), g2]}>
        <Path d="M18 40l1.5 3.5 3.5 1.5-3.5 1.5-1.5 3.5-1.5-3.5-3.5-1.5 3.5-1.5z" fill={Palette.lilac} />
      </Lapisan>
      <Lapisan lebar={lebar} vb={vb} gaya={[asal(vb, 92, 58), g3]}>
        <Circle cx={92} cy={58} r={3} fill={Palette.primary} />
      </Lapisan>
    </View>
  );
}

export function IlustrasiKartuBayar({ lebar = 104 }: { lebar?: number }) {
  const vb: [number, number] = [100, 84];
  const s = lebar / vb[0];
  const ayun = useUlang(1100);
  const lompat = useUlang(800);
  const gayaKartu = useAnimatedStyle(() => ({
    transform: [{ rotate: `${interpolate(ayun.get(), [0, 1], [-8, 8])}deg` }],
  }));
  const gayaKoin = useAnimatedStyle(() => ({
    transform: [{ translateY: interpolate(lompat.get(), [0, 1], [0, -9]) * s }],
  }));
  return (
    <View style={{ width: lebar, height: (lebar * vb[1]) / vb[0] }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Lapisan lebar={lebar} vb={vb}>
        <Ellipse cx={50} cy={80} rx={36} ry={3.5} fill={Palette.ink} opacity={0.08} />
        <Path d="M50 6v14" stroke={Palette.ink} strokeWidth={2} strokeLinecap="round" />
      </Lapisan>
      <Lapisan lebar={lebar} vb={vb} gaya={[asal(vb, 50, 20), gayaKartu]}>
        <Rect x={22} y={20} width={56} height={38} rx={7} fill={Palette.lavender} stroke={Palette.ink} strokeWidth={2} />
        <Rect x={22} y={29} width={56} height={7} fill={Palette.ink} />
        <Rect x={30} y={44} width={18} height={5} rx={2.5} fill="#FFFFFF" />
      </Lapisan>
      <Lapisan lebar={lebar} vb={vb} gaya={gayaKoin}>
        <Circle cx={74} cy={66} r={9} fill={Palette.primary} stroke={Palette.ink} strokeWidth={2} />
        <SvgText x={74} y={69.5} textAnchor="middle" fontFamily="Inter_800ExtraBold" fontSize={8} fill="#FFFFFF">
          Rp
        </SvgText>
      </Lapisan>
    </View>
  );
}
