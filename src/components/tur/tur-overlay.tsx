// Overlay tur Beranda (PIC B — Annis): layar diredupkan dengan lubang sorotan di elemen yang sedang
// dijelaskan (lingkar magenta berdenyut), lalu kartu berisi Hadi + gelembung teks dan bilah
// kemajuan ala Duolingo. Langkah sambutan & penutup tampil sebagai kartu besar di tengah.
// Dipasang sekali di layout tab, di atas tab bar, supaya tombol tab juga bisa disorot.
import { useEffect, useState } from 'react';
import { BackHandler, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { TombolTebal } from '@/components/matkul/popup-konfirmasi';
import { LANGKAH_TUR, type LangkahTur } from '@/components/tur/langkah-tur';
import { MaskotHadi } from '@/components/tur/maskot-hadi';
import { useTur } from '@/components/tur/tur-context';
import { Palette } from '@/constants/theme';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const LAMA_GESER = 380;
// Ruang yang dipakai tab bar mengambang di bawah layar.
const RUANG_TAB_BAR = 120;

type Kotak = { x: number; y: number; w: number; h: number };

export function TurOverlay() {
  const tur = useTur();
  if (!tur?.peran || LANGKAH_TUR[tur.peran].length === 0) return null;
  return <IsiTur langkah={LANGKAH_TUR[tur.peran]} />;
}

function IsiTur({ langkah }: { langkah: LangkahTur[] }) {
  const tur = useTur();
  const insets = useSafeAreaInsets();
  const jendela = useWindowDimensions();
  const [layar, setLayar] = useState({ w: jendela.width, h: jendela.height });
  const [i, setI] = useState(0);
  // Kotak sorotan disimpan bersama id langkahnya; langkah lain otomatis dianggap belum terukur.
  const [ukuran, setUkuran] = useState<{ id: string; kotak: Kotak } | null>(null);
  const kurangiGerak = useReducedMotion();
  const l = langkah[i];
  const terakhir = i === langkah.length - 1;
  const sorotan = ukuran?.id === l.id ? ukuran.kotak : null;

  // Lubang sorotan (dalam piksel layar) dan denyut lingkarnya.
  const hx = useSharedValue(layar.w / 2);
  const hy = useSharedValue(layar.h / 2);
  const hw = useSharedValue(0);
  const hh = useSharedValue(0);
  const hr = useSharedValue(0);
  const denyut = useSharedValue(0);
  const masuk = useSharedValue(0);
  const kemajuan = useSharedValue(0);

  function selesai() {
    tur?.selesai();
  }

  function lanjut() {
    if (terakhir) selesai();
    else setI((n) => n + 1);
  }

  // Tombol kembali Android = lewati tur.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      tur?.selesai();
      return true;
    });
    return () => sub.remove();
  }, [tur]);

  // Mulai dari atas Beranda (sekali, saat tur dibuka).
  const gulirRef = tur?.gulirRef;
  useEffect(() => {
    gulirRef?.current?.scrollTo({ y: 0, animated: false });
  }, [gulirRef]);

  useEffect(() => {
    const geser = (nilai: SharedValue<number>, ke: number) =>
      nilai.set(kurangiGerak ? ke : withTiming(ke, { duration: LAMA_GESER, easing: Easing.out(Easing.cubic) }));

    kemajuan.set(kurangiGerak ? i / (langkah.length - 1) : withSpring(i / (langkah.length - 1), { damping: 14 }));
    masuk.set(0);
    masuk.set(kurangiGerak ? 1 : withSpring(1, { damping: 12, stiffness: 160 }));

    if (!l.target) {
      geser(hx, layar.w / 2);
      geser(hy, layar.h / 2);
      geser(hw, 0);
      geser(hh, 0);
      geser(hr, 0);
      return;
    }

    let batal = false;
    const pakai = (k: Kotak) => {
      if (batal) return;
      const pad = l.bulat ? 6 : 8;
      const kotak = { x: k.x - pad, y: k.y - pad, w: k.w + pad * 2, h: k.h + pad * 2 };
      setUkuran({ id: l.id, kotak });
      geser(hx, kotak.x);
      geser(hy, kotak.y);
      geser(hw, kotak.w);
      geser(hh, kotak.h);
      geser(hr, l.bulat ? kotak.h / 2 : 22);
    };
    const ukur = (bolehGulir: boolean) => {
      const node = l.target ? tur?.ambilTarget(l.target) : undefined;
      if (!node) {
        // Elemen tidak ada di layar (mis. belum dimuat): lewati langkah ini.
        if (!batal) setI((n) => Math.min(n + 1, langkah.length - 1));
        return;
      }
      node.measureInWindow((x, y, w, h) => {
        if (batal) return;
        const diGulir = !l.target?.startsWith('tab-');
        const atas = insets.top + 8;
        const bawah = layar.h - RUANG_TAB_BAR - insets.bottom;
        if (bolehGulir && diGulir && (y < atas || y + h > bawah)) {
          // Geser Beranda supaya elemen berada di bagian atas layar, lalu ukur lagi.
          const tujuan = Math.max(0, (tur?.offsetGulir.current ?? 0) + y - (insets.top + 56));
          tur?.gulirRef.current?.scrollTo({ y: tujuan, animated: true });
          setTimeout(() => ukur(false), 420);
          return;
        }
        pakai({ x, y, w, h });
      });
    };
    const t = setTimeout(() => ukur(true), i === 0 ? 0 : 60);
    return () => {
      batal = true;
      clearTimeout(t);
    };
  }, [i, l, langkah.length, layar.w, layar.h, insets.top, insets.bottom, kurangiGerak, tur, hx, hy, hw, hh, hr, masuk, kemajuan]);

  useEffect(() => {
    if (kurangiGerak) return;
    denyut.set(0);
    denyut.set(withRepeat(withTiming(1, { duration: 1400, easing: Easing.out(Easing.quad) }), -1));
  }, [denyut, kurangiGerak]);

  const propsRedup = useAnimatedProps(() => {
    const x = hx.get();
    const y = hy.get();
    const w = hw.get();
    const h = hh.get();
    const r = Math.max(0, Math.min(hr.get(), w / 2, h / 2));
    const W = layar.w;
    const H = layar.h;
    return {
      d:
        `M0 0H${W}V${H}H0Z ` +
        `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}` +
        `A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}` +
        `V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`,
    };
  });

  const gayaCincin = useAnimatedStyle(() => ({
    borderRadius: hr.get(),
    height: hh.get(),
    left: hx.get(),
    opacity: hw.get() > 4 ? 1 : 0,
    top: hy.get(),
    width: hw.get(),
  }));
  const gayaDenyut = useAnimatedStyle(() => ({
    borderRadius: hr.get() + 6,
    height: hh.get() + 12,
    left: hx.get() - 6,
    opacity: hw.get() > 4 ? 0.9 * (1 - denyut.get()) : 0,
    top: hy.get() - 6,
    transform: [{ scale: 1 + denyut.get() * 0.08 }],
    width: hw.get() + 12,
  }));
  const gayaMasuk = useAnimatedStyle(() => ({
    opacity: Math.min(1, masuk.get() * 1.5),
    transform: [{ translateY: (1 - masuk.get()) * 14 }, { scale: 0.85 + masuk.get() * 0.15 }],
  }));

  const kartuDiAtas = sorotan ? sorotan.y + sorotan.h / 2 > layar.h / 2 : false;
  const bilah = <Bilah kemajuan={kemajuan} onLewati={selesai} />;

  return (
    <View
      style={StyleSheet.absoluteFill}
      onLayout={(e) => setLayar({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      onStartShouldSetResponder={() => true}
      accessibilityViewIsModal>
      <Svg width={layar.w} height={layar.h} style={StyleSheet.absoluteFill} pointerEvents="none">
        <AnimatedPath animatedProps={propsRedup} fill="rgba(23, 21, 28, 0.58)" fillRule="evenodd" />
      </Svg>
      <Animated.View pointerEvents="none" style={[styles.denyut, gayaDenyut]} />
      <Animated.View pointerEvents="none" style={[styles.cincin, gayaCincin]} />

      {l.target ? (
        sorotan ? (
          <Animated.View
            style={[
              styles.kartu,
              kartuDiAtas ? { top: insets.top + 12 } : { bottom: insets.bottom + 24 },
              gayaMasuk,
            ]}>
            {bilah}
            <View style={styles.baris}>
              <MaskotHadi kunci={l.id} ekspresi={l.ekspresi} efek={l.efek} gaya="tunjuk" />
              <View style={styles.gelembung}>
                <Text style={styles.gelembungJudul}>{l.judul}</Text>
                <Text style={styles.gelembungIsi}>{l.isi}</Text>
              </View>
            </View>
            <TombolTebal label={i === langkah.length - 2 ? 'Selesai' : 'Lanjut'} onPress={lanjut} />
          </Animated.View>
        ) : null
      ) : (
        <View pointerEvents="box-none" style={styles.tengahWadah}>
          <Animated.View style={[styles.tengah, gayaMasuk]}>
            {l.konfeti ? <Konfeti /> : null}
            {bilah}
            <MaskotHadi lebar={130} kunci={l.id} ekspresi={l.ekspresi} efek={l.efek} gaya={l.gaya ?? 'diam'} />
            <Text style={styles.tengahJudul}>{l.judul}</Text>
            <Text style={styles.tengahIsi}>{l.isi}</Text>
            <View style={styles.tengahTombol}>
              <TombolTebal label={l.tombol ?? 'Lanjut'} onPress={lanjut} />
              {i === 0 ? <TombolTebal varian="teks" label="Nanti saja" onPress={selesai} /> : null}
            </View>
          </Animated.View>
        </View>
      )}
    </View>
  );
}

function Bilah({ kemajuan, onLewati }: { kemajuan: SharedValue<number>; onLewati: () => void }) {
  const gayaIsi = useAnimatedStyle(() => ({ width: `${Math.max(4, kemajuan.get() * 100)}%` }));
  return (
    <View style={styles.bilah}>
      <View style={styles.trek}>
        <Animated.View style={[styles.trekIsi, gayaIsi]}>
          <View style={styles.kilap} />
        </Animated.View>
      </View>
      <TombolTebal varian="teks" label="Lewati" onPress={onLewati} />
    </View>
  );
}

const WARNA_KONFETI = [Palette.primary, Palette.lilac, Palette.lavender, Palette.ink];

function Konfeti() {
  return (
    <View pointerEvents="none" style={styles.konfeti}>
      {Array.from({ length: 24 }, (_, k) => (
        <Serpih key={k} kiri={(k * 37) % 100} warna={WARNA_KONFETI[k % 4]} tunda={(k % 7) * 60} />
      ))}
    </View>
  );
}

function Serpih({ kiri, warna, tunda }: { kiri: number; warna: string; tunda: number }) {
  const jatuh = useSharedValue(0);
  const kurangiGerak = useReducedMotion();
  useEffect(() => {
    if (kurangiGerak) return;
    jatuh.set(withDelay(tunda, withTiming(1, { duration: 1600, easing: Easing.in(Easing.quad) })));
  }, [jatuh, tunda, kurangiGerak]);
  const gaya = useAnimatedStyle(() => ({
    opacity: kurangiGerak ? 0 : 1 - jatuh.get(),
    transform: [{ translateY: jatuh.get() * 300 }, { rotate: `${jatuh.get() * 540}deg` }],
  }));
  return <Animated.View style={[styles.serpih, { left: `${kiri}%`, backgroundColor: warna }, gaya]} />;
}

const styles = StyleSheet.create({
  cincin: {
    borderColor: Palette.primary,
    borderWidth: 3,
    position: 'absolute',
  },
  denyut: {
    borderColor: Palette.primary,
    borderWidth: 2,
    position: 'absolute',
  },
  kartu: {
    backgroundColor: '#FFFFFF',
    borderRadius: 26,
    boxShadow: '0 16px 40px rgba(23, 21, 28, 0.3)',
    gap: 12,
    left: 16,
    padding: 16,
    paddingTop: 12,
    position: 'absolute',
    right: 16,
  },
  baris: {
    alignItems: 'flex-end',
    flexDirection: 'row',
    gap: 10,
  },
  gelembung: {
    backgroundColor: '#FFFFFF',
    borderBottomLeftRadius: 6,
    borderColor: Palette.lavender,
    borderRadius: 18,
    borderWidth: 2,
    flex: 1,
    gap: 2,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  gelembungJudul: {
    color: Palette.text,
    fontFamily: 'Inter_700Bold',
    fontSize: 14,
  },
  gelembungIsi: {
    color: Palette.text,
    fontSize: 12.5,
    lineHeight: 19,
  },
  bilah: {
    alignItems: 'center',
    alignSelf: 'stretch',
    flexDirection: 'row',
    gap: 10,
  },
  trek: {
    backgroundColor: Palette.lavender,
    borderRadius: 999,
    flex: 1,
    height: 12,
    overflow: 'hidden',
  },
  trekIsi: {
    backgroundColor: Palette.primary,
    borderRadius: 999,
    height: '100%',
  },
  kilap: {
    backgroundColor: 'rgba(255, 255, 255, 0.45)',
    borderRadius: 3,
    height: 3,
    left: 6,
    position: 'absolute',
    right: 6,
    top: 3,
  },
  tengahWadah: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  tengah: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 28,
    boxShadow: '0 16px 40px rgba(23, 21, 28, 0.3)',
    gap: 8,
    overflow: 'hidden',
    paddingBottom: 14,
    paddingHorizontal: 18,
    paddingTop: 18,
  },
  tengahJudul: {
    color: Palette.text,
    fontFamily: 'Inter_700Bold',
    fontSize: 21,
    marginTop: 4,
  },
  tengahIsi: {
    color: Palette.textSecondary,
    fontSize: 13,
    lineHeight: 20,
    marginBottom: 6,
    textAlign: 'center',
  },
  tengahTombol: {
    alignSelf: 'stretch',
    gap: 2,
  },
  konfeti: {
    ...StyleSheet.absoluteFill,
  },
  serpih: {
    borderRadius: 2,
    height: 12,
    position: 'absolute',
    top: -10,
    width: 8,
  },
});
