// Hadi si kucing, pemandu tur Beranda (PIC B — Annis).
// Digambar per lapisan SVG yang ditumpuk (pola sama dengan components/ilustrasi.tsx): tiap bagian
// yang bergerak (ekor, tangan, kepala, telinga, mata, efek) punya Animated.View sendiri dengan
// titik putar di sendinya. Ekspresi berganti tiap langkah tur, dan Hadi bisa diketuk untuk dielus.
// Semua gerak berhenti bila "Kurangi gerakan" aktif.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Ellipse, Path, Polygon, Rect, Text as SvgText } from 'react-native-svg';

import { Palette } from '@/constants/theme';

export type Ekspresi = 'normal' | 'senang' | 'kedip' | 'kaget' | 'bangga' | 'mikir' | 'sedih';
export type EfekMaskot = 'hati' | 'seru' | 'tanya' | 'kilau' | null;
export type GayaMaskot = 'diam' | 'lambai' | 'tunjuk' | 'lompat';

const X0 = -6;
const Y0 = -14;
const VB_W = 112;
const VB_H = 122;
const VIEWBOX = `${X0} ${Y0} ${VB_W} ${VB_H}`;

const INK = Palette.ink;
const LAV = Palette.lavender;
const PINK = Palette.lilac;
const MAG = Palette.primary;
const GARIS_KEPALA = '#C9B6E4';

const SUARA = ['Meong~', 'Purr purr', 'Hehe, geli!', 'Miaw!'];
const LAMA_ELUS = 1300;

// ---------- Bagian wajah per ekspresi ----------

function MataBulat({ cx, cy }: { cx: number; cy: number }) {
  return (
    <>
      <Ellipse cx={cx} cy={cy} rx={6.5} ry={8} fill={INK} />
      <Circle cx={cx + 2.2} cy={cy - 3} r={2.6} fill="#FFFFFF" />
      <Circle cx={cx - 2} cy={cy + 3} r={1.1} fill="#FFFFFF" />
    </>
  );
}

function MataSenyum({ cx, cy }: { cx: number; cy: number }) {
  return <Path d={`M${cx - 7} ${cy + 2} q7 -10 14 0`} fill="none" stroke={INK} strokeWidth={3.4} strokeLinecap="round" />;
}

function titikBintang(cx: number, cy: number, r: number): string {
  const titik: string[] = [];
  for (let k = 0; k < 10; k++) {
    const sudut = -Math.PI / 2 + (k * Math.PI) / 5;
    const rr = k % 2 ? r * 0.45 : r;
    titik.push(`${(cx + rr * Math.cos(sudut)).toFixed(1)},${(cy + rr * Math.sin(sudut)).toFixed(1)}`);
  }
  return titik.join(' ');
}

const MULUT_W = <Path d="M50 53 q-4 5 -8 2 M50 53 q4 5 8 2" fill="none" stroke={INK} strokeWidth={2.4} strokeLinecap="round" />;
const MULUT_BUKA = (
  <>
    <Path d="M43 54 q7 11 14 0 z" fill={INK} stroke={INK} strokeWidth={2} strokeLinejoin="round" />
    <Ellipse cx={50} cy={60} rx={3.6} ry={2.4} fill={MAG} />
  </>
);

type Wajah = { mata: ReactNode; mulut: ReactNode; alis?: ReactNode; kedip: boolean };

function wajah(eks: Ekspresi): Wajah {
  const L = 37;
  const R = 63;
  const Y = 42;
  switch (eks) {
    case 'senang':
      return { mata: <><MataSenyum cx={L} cy={Y} /><MataSenyum cx={R} cy={Y} /></>, mulut: MULUT_BUKA, kedip: false };
    case 'kedip':
      return {
        mata: <><MataBulat cx={L} cy={Y} /><MataSenyum cx={R} cy={Y} /></>,
        mulut: <>{MULUT_W}<Path d="M52 56 q2 6 5 1" fill={MAG} stroke={INK} strokeWidth={1.6} /></>,
        kedip: false,
      };
    case 'kaget':
      return {
        mata: (
          <>
            {[L, R].map((x) => (
              <Circle key={`p${x}`} cx={x} cy={Y} r={9} fill="#FFFFFF" stroke={INK} strokeWidth={2.6} />
            ))}
            {[L, R].map((x) => (
              <Circle key={`b${x}`} cx={x} cy={Y + 1} r={4.6} fill={INK} />
            ))}
            {[L, R].map((x) => (
              <Circle key={`k${x}`} cx={x + 1.6} cy={Y - 1} r={1.6} fill="#FFFFFF" />
            ))}
          </>
        ),
        mulut: <Ellipse cx={50} cy={58} rx={3.4} ry={4.4} fill={INK} />,
        alis: <Path d="M29 29 q7 -5 14 -1 M57 28 q7 -4 14 1" fill="none" stroke={INK} strokeWidth={2.6} strokeLinecap="round" />,
        kedip: true,
      };
    case 'bangga':
      return {
        mata: (
          <>
            <Polygon points={titikBintang(L, Y, 9)} fill={MAG} stroke={INK} strokeWidth={1.5} strokeLinejoin="round" />
            <Polygon points={titikBintang(R, Y, 9)} fill={MAG} stroke={INK} strokeWidth={1.5} strokeLinejoin="round" />
          </>
        ),
        mulut: MULUT_BUKA,
        kedip: false,
      };
    case 'mikir':
      return {
        mata: <><MataBulat cx={L + 2} cy={Y - 3} /><MataBulat cx={R + 2} cy={Y - 3} /></>,
        mulut: <Path d="M45 57 q4 -2 9 1" fill="none" stroke={INK} strokeWidth={2.6} strokeLinecap="round" />,
        alis: <Path d="M31 31 l11 2 M58 30 q6 -4 12 0" fill="none" stroke={INK} strokeWidth={2.6} strokeLinecap="round" />,
        kedip: true,
      };
    case 'sedih':
      return {
        mata: <><MataBulat cx={L} cy={Y + 1} /><MataBulat cx={R} cy={Y + 1} /></>,
        mulut: <Path d="M44 59 q6 -5 12 0" fill="none" stroke={INK} strokeWidth={2.6} strokeLinecap="round" />,
        alis: <Path d="M30 32 l11 -3 M70 32 l-11 -3" fill="none" stroke={INK} strokeWidth={2.6} strokeLinecap="round" />,
        kedip: true,
      };
    default:
      return { mata: <><MataBulat cx={L} cy={Y} /><MataBulat cx={R} cy={Y} /></>, mulut: MULUT_W, kedip: true };
  }
}

function GambarEfek({ efek }: { efek: Exclude<EfekMaskot, null> }) {
  if (efek === 'hati') {
    return (
      <Path
        d="M90 2 c-3 -5 -11 -3 -9 3 c1 4 9 9 9 9 s8 -5 9 -9 c2 -6 -6 -8 -9 -3 z"
        fill={MAG}
        stroke={INK}
        strokeWidth={2}
      />
    );
  }
  if (efek === 'seru') {
    return (
      <>
        <Rect x={86} y={-8} width={7} height={15} rx={3.5} fill={MAG} stroke={INK} strokeWidth={2} />
        <Circle cx={89.5} cy={12} r={3.6} fill={MAG} stroke={INK} strokeWidth={2} />
      </>
    );
  }
  if (efek === 'tanya') {
    return (
      <SvgText x={90} y={10} textAnchor="middle" fontSize={22} fontWeight="800" fill={MAG} stroke={INK} strokeWidth={1.5}>
        ?
      </SvgText>
    );
  }
  return (
    <>
      <Path d="M90 -8 l3 8 l8 3 l-8 3 l-3 8 l-3 -8 l-8 -3 l8 -3 z" fill={MAG} stroke={INK} strokeWidth={1.6} strokeLinejoin="round" />
      <Path d="M8 4 l1.6 4 l4 1.6 l-4 1.6 l-1.6 4 l-1.6 -4 l-4 -1.6 l4 -1.6 z" fill={PINK} stroke={INK} strokeWidth={1.3} />
    </>
  );
}

// ---------- Komponen ----------

export function MaskotHadi({
  lebar = 74,
  ekspresi = 'normal',
  efek = null,
  gaya = 'diam',
  kunci,
}: {
  lebar?: number;
  ekspresi?: Ekspresi;
  efek?: EfekMaskot;
  gaya?: GayaMaskot;
  /** Ganti nilai ini (mis. id langkah tur) untuk memutar ulang animasi muncul. */
  kunci?: string;
}) {
  const tinggi = (lebar * VB_H) / VB_W;
  const k = lebar / VB_W;
  const kurangiGerak = useReducedMotion();
  const [elus, setElus] = useState(false);
  const [suaraKe, setSuaraKe] = useState(0);
  const timerElus = useRef<ReturnType<typeof setTimeout> | null>(null);

  const eks: Ekspresi = elus ? 'senang' : ekspresi;
  const efekAktif: EfekMaskot = elus ? 'hati' : efek;
  const w = wajah(eks);

  // Titik putar (dalam piksel) dari koordinat viewBox; bilangan bulat supaya aman di parser RN.
  const asal = (vx: number, vy: number): [number, number, number] => [
    Math.round((vx - X0) * k),
    Math.round((vy - Y0) * k),
    0,
  ];

  const bob = useSharedValue(0);
  const loncat = useSharedValue(0);
  const sx = useSharedValue(1);
  const sy = useSharedValue(1);
  const ekor = useSharedValue(0);
  const tangan = useSharedValue(0);
  const kepala = useSharedValue(0);
  const telinga = useSharedValue(0);
  const kedip = useSharedValue(1);
  const efekSkala = useSharedValue(1);
  const efekNaik = useSharedValue(0);
  const pipi = useSharedValue(0.8);
  const air = useSharedValue(0);
  const label = useSharedValue(0);

  // Muncul kenyal seperti jeli setiap langkah berganti.
  useEffect(() => {
    if (kurangiGerak) return;
    sx.set(0.6);
    sy.set(1.3);
    sx.set(withSpring(1, { damping: 7, stiffness: 180 }));
    sy.set(withSpring(1, { damping: 7, stiffness: 180 }));
  }, [kunci, kurangiGerak, sx, sy]);

  // Gerak berulang mengikuti ekspresi dan gaya.
  useEffect(() => {
    const semua = [bob, loncat, ekor, tangan, kepala, telinga, kedip, efekSkala, efekNaik, pipi, air];
    if (kurangiGerak) {
      semua.forEach((v) => cancelAnimation(v));
      tangan.set(gaya === 'tunjuk' ? -35 : 0);
      kepala.set(eks === 'mikir' ? -10 : eks === 'sedih' ? 6 : 0);
      telinga.set(eks === 'sedih' ? 22 : 0);
      efekSkala.set(1);
      return;
    }
    const lembut = Easing.inOut(Easing.quad);

    bob.set(withRepeat(withSequence(withTiming(-3 * k, { duration: 1100, easing: lembut }), withTiming(0, { duration: 1100, easing: lembut })), -1));

    const lamaEkor = eks === 'senang' || eks === 'bangga' ? 450 : eks === 'sedih' ? 3000 : 1600;
    ekor.set(-6);
    ekor.set(withRepeat(withTiming(8, { duration: lamaEkor, easing: lembut }), -1, true));

    if (gaya === 'lambai' && !elus) {
      tangan.set(-10);
      tangan.set(withRepeat(withTiming(30, { duration: 500, easing: lembut }), 4, true));
    } else {
      tangan.set(withSpring(gaya === 'tunjuk' ? -35 : 0));
    }

    if (gaya === 'lompat' && !elus) {
      loncat.set(
        withRepeat(
          withSequence(
            withTiming(-16 * k, { duration: 240, easing: Easing.out(Easing.quad) }),
            withSpring(0, { damping: 6, stiffness: 220 }),
          ),
          3,
        ),
      );
    } else {
      loncat.set(0);
    }

    if (eks === 'mikir') kepala.set(withSpring(-10));
    else if (eks === 'sedih') kepala.set(withSpring(6));
    else {
      kepala.set(0);
      kepala.set(
        withRepeat(
          withSequence(
            withDelay(2200, withTiming(-8, { duration: 500, easing: lembut })),
            withTiming(5, { duration: 600, easing: lembut }),
            withTiming(0, { duration: 500, easing: lembut }),
          ),
          -1,
        ),
      );
    }

    if (eks === 'sedih') telinga.set(withSpring(22));
    else {
      telinga.set(0);
      telinga.set(
        withRepeat(
          withSequence(
            withDelay(2800, withTiming(16, { duration: 100 })),
            withTiming(-5, { duration: 120 }),
            withTiming(0, { duration: 120 }),
          ),
          -1,
        ),
      );
    }

    kedip.set(1);
    if (w.kedip) {
      kedip.set(withRepeat(withSequence(withDelay(3300, withTiming(0.1, { duration: 90 })), withTiming(1, { duration: 110 })), -1));
    }

    efekSkala.set(0);
    efekSkala.set(withDelay(200, withSpring(1, { damping: 6, stiffness: 200 })));
    efekNaik.set(0);
    efekNaik.set(withDelay(700, withRepeat(withTiming(-4 * k, { duration: 800, easing: lembut }), -1, true)));

    pipi.set(0.55);
    pipi.set(withRepeat(withTiming(1, { duration: 1800, easing: lembut }), -1, true));

    air.set(0);
    if (eks === 'sedih') air.set(withRepeat(withTiming(1, { duration: 1600, easing: Easing.in(Easing.quad) }), -1));

    return () => semua.forEach((v) => cancelAnimation(v));
  }, [eks, efekAktif, gaya, elus, kurangiGerak, k, w.kedip, bob, loncat, ekor, tangan, kepala, telinga, kedip, efekSkala, efekNaik, pipi, air]);

  useEffect(
    () => () => {
      if (timerElus.current) clearTimeout(timerElus.current);
    },
    [],
  );

  function elusHadi() {
    if (timerElus.current) clearTimeout(timerElus.current);
    setElus(true);
    setSuaraKe((n) => n + 1);
    if (!kurangiGerak) {
      sx.set(withRepeat(withSequence(withTiming(1.08, { duration: 170 }), withTiming(1, { duration: 170 })), 3));
      sy.set(withRepeat(withSequence(withTiming(0.9, { duration: 170 }), withTiming(1, { duration: 170 })), 3));
    }
    label.set(0);
    label.set(withTiming(1, { duration: 1100 }));
    timerElus.current = setTimeout(() => setElus(false), LAMA_ELUS);
  }

  const gayaTubuh = useAnimatedStyle(() => ({
    transform: [{ translateY: bob.get() + loncat.get() }, { scaleX: sx.get() }, { scaleY: sy.get() }],
  }));
  const gayaEkor = useAnimatedStyle(() => ({ transform: [{ rotate: `${ekor.get()}deg` }] }));
  const gayaTangan = useAnimatedStyle(() => ({ transform: [{ rotate: `${tangan.get()}deg` }] }));
  const gayaKepala = useAnimatedStyle(() => ({ transform: [{ rotate: `${kepala.get()}deg` }] }));
  const gayaTelinga = useAnimatedStyle(() => ({ transform: [{ rotate: `${telinga.get()}deg` }] }));
  const gayaMata = useAnimatedStyle(() => ({ transform: [{ scaleY: kedip.get() }] }));
  const gayaEfek = useAnimatedStyle(() => ({
    opacity: efekSkala.get() > 0.05 ? 1 : 0,
    transform: [{ translateY: efekNaik.get() }, { scale: efekSkala.get() }],
  }));
  const gayaPipi = useAnimatedStyle(() => ({ opacity: pipi.get() }));
  const gayaAir = useAnimatedStyle(() => ({
    opacity: interpolate(air.get(), [0, 0.2, 1], [0, 1, 0]),
    transform: [{ translateY: air.get() * 12 * k }],
  }));
  const gayaLabel = useAnimatedStyle(() => ({
    opacity: interpolate(label.get(), [0, 0.2, 0.8, 1], [0, 1, 1, 0]),
    transform: [
      { translateY: interpolate(label.get(), [0, 0.2, 1], [6, 0, -14]) },
      { scale: interpolate(label.get(), [0, 0.2, 0.3], [0.6, 1.1, 1], 'clamp') },
    ],
  }));

  const ukuran = { width: lebar, height: tinggi };
  const lapis = (isi: ReactNode) => (
    <Svg width={lebar} height={tinggi} viewBox={VIEWBOX}>
      {isi}
    </Svg>
  );
  const penuh = (gaya2: ViewStyle | object, isi: ReactNode, asalPutar?: [number, number, number]) => (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, asalPutar ? { transformOrigin: asalPutar } : null, gaya2]}>
      {isi}
    </Animated.View>
  );

  return (
    <Pressable
      onPress={elusHadi}
      accessibilityRole="button"
      accessibilityLabel="Hadi si kucing. Ketuk untuk mengelus"
      style={ukuran}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        {lapis(<Ellipse cx={50} cy={104} rx={30} ry={4} fill={INK} opacity={0.1} />)}
      </View>

      {penuh(
        gayaTubuh,
        <>
          {penuh(
            gayaEkor,
            lapis(
              <>
                <Path d="M78 92 q20 -4 14 -26 q-3 -8 -8 -4" fill="none" stroke={INK} strokeWidth={9} strokeLinecap="round" />
                <Path d="M78 92 q20 -4 14 -26 q-3 -8 -8 -4" fill="none" stroke={LAV} strokeWidth={5} strokeLinecap="round" />
              </>,
            ),
            asal(78, 92),
          )}

          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            {lapis(
              <>
                <Ellipse cx={50} cy={86} rx={24} ry={17} fill={LAV} stroke={INK} strokeWidth={3} />
                <Path d="M41 100 v-6 M59 100 v-6" stroke={INK} strokeWidth={3} strokeLinecap="round" />
              </>,
            )}
          </View>

          {penuh(
            gayaTangan,
            lapis(
              <>
                <Path d="M70 80 q12 -8 12 -20" fill="none" stroke={INK} strokeWidth={5} strokeLinecap="round" />
                <Circle cx={82} cy={58} r={5} fill={LAV} stroke={INK} strokeWidth={2.5} />
              </>,
            ),
            asal(70, 80),
          )}

          {penuh(
            gayaKepala,
            <>
              {penuh(
                gayaTelinga,
                lapis(
                  <>
                    <Path d="M80 26 L74 4 L58 20 Z" fill={LAV} stroke={INK} strokeWidth={3} strokeLinejoin="round" />
                    <Path d="M74 21 L72 11 L65 18 Z" fill={PINK} />
                  </>,
                ),
                asal(69, 24),
              )}
              <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                {lapis(
                  <>
                    <Path d="M20 26 L26 4 L42 20 Z" fill={LAV} stroke={INK} strokeWidth={3} strokeLinejoin="round" />
                    <Path d="M26 21 L28 11 L35 18 Z" fill={PINK} />
                    <Ellipse cx={50} cy={44} rx={34} ry={29} fill={LAV} stroke={INK} strokeWidth={3} />
                    <Path d="M44 16 q6 6 12 0" fill="none" stroke={GARIS_KEPALA} strokeWidth={3} strokeLinecap="round" />
                    {w.alis}
                    <Path d="M47 50 h6 l-3 3 z" fill={MAG} />
                    {w.mulut}
                    <Path d="M22 47 l-12 -3 M22 51 l-12 1 M78 47 l12 -3 M78 51 l12 1" stroke={INK} strokeWidth={2} strokeLinecap="round" />
                  </>,
                )}
              </View>
              {penuh(
                gayaPipi,
                lapis(
                  <>
                    <Ellipse cx={25} cy={53} rx={6} ry={3.4} fill={PINK} />
                    <Ellipse cx={75} cy={53} rx={6} ry={3.4} fill={PINK} />
                  </>,
                ),
              )}
              {penuh(gayaMata, lapis(w.mata), asal(50, 42))}
              {eks === 'sedih'
                ? penuh(
                    gayaAir,
                    lapis(<Path d="M30 50 q-3 5 0 7 q3 -2 0 -7 z" fill={GARIS_KEPALA} stroke={INK} strokeWidth={1.2} />),
                  )
                : null}
              {efekAktif ? penuh(gayaEfek, lapis(<GambarEfek efek={efekAktif} />), asal(90, 8)) : null}
            </>,
            asal(50, 70),
          )}

          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            {lapis(
              <>
                <Path d="M30 69 q20 8 40 0" fill="none" stroke={MAG} strokeWidth={5} strokeLinecap="round" />
                <Circle cx={50} cy={75} r={5.5} fill={MAG} stroke={INK} strokeWidth={2} />
                <SvgText x={50} y={78} textAnchor="middle" fontSize={7} fontWeight="800" fill="#FFFFFF">
                  H
                </SvgText>
              </>,
            )}
          </View>
        </>,
        asal(50, 104),
      )}

      {suaraKe > 0 ? (
        <Animated.View pointerEvents="none" style={[styles.label, { left: lebar * 0.5, top: -10 }, gayaLabel]}>
          <Text style={styles.labelTeks}>{SUARA[(suaraKe - 1) % SUARA.length]}</Text>
        </Animated.View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  label: {
    backgroundColor: '#FFFFFF',
    borderColor: Palette.lavender,
    borderRadius: 999,
    borderWidth: 2,
    paddingHorizontal: 9,
    paddingVertical: 3,
    position: 'absolute',
  },
  labelTeks: {
    color: Palette.primary,
    fontFamily: 'Inter_700Bold',
    fontSize: 12,
  },
});
