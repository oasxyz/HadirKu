// Potongan tampilan bersama untuk layar alat aslab (Kelola Lab, Bulk Import), bergaya Dashboard Aslab:
// kartu gradasi putih→lilac, kartu kaca, pemilih segmen hitam, ubin berilustrasi, stepper, preset.
// Hanya tampilan; logika tetap di layar masing-masing.
import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';

import { KotakTebal } from '@/components/kotak-tebal';
import { shadow } from '@/components/ui';
import { Palette } from '@/constants/theme';

/** Kartu atas bergaya "Sedang Berlangsung": label magenta, judul, isi, ilustrasi di kanan. */
export function KartuFitur({
  label,
  judul,
  children,
  ilustrasi,
  bawah,
}: {
  label?: string;
  judul: string;
  children?: ReactNode;
  ilustrasi?: ReactNode;
  /** Isi selebar kartu di bawah bagian judul (mis. kolom CSV dan tombol). */
  bawah?: ReactNode;
}) {
  return (
    <View style={[styles.fitur, styles.fiturGradien]}>
      <View style={styles.fiturAtas}>
        <View style={styles.fiturTeks}>
          {label ? <KotakTebal label={label} nada="magenta" /> : null}
          <Text style={styles.fiturJudul}>{judul}</Text>
          {children}
        </View>
        {ilustrasi ? <View style={{ marginRight: -6 }}>{ilustrasi}</View> : null}
      </View>
      {bawah}
    </View>
  );
}

/** Pil putih kecil di kartu fitur (mis. "60 meter"). */
export function Pil({ children, tebal = false }: { children: ReactNode; tebal?: boolean }) {
  return (
    <View style={styles.pil}>
      <Text style={[styles.pilTeks, tebal && { fontWeight: '700' }]}>{children}</Text>
    </View>
  );
}

/** Pemilih segmen: yang aktif hitam (seperti pemilih lab di Dashboard). */
export function PilihSegmen<T extends string>({
  opsi,
  nilai,
  onPilih,
  gulir = false,
}: {
  opsi: { value: T; label: string }[];
  nilai: T;
  onPilih: (v: T) => void;
  /** Banyak opsi: bisa digeser ke samping, lebar item mengikuti teks. */
  gulir?: boolean;
}) {
  const isi = opsi.map((o) => {
    const aktif = o.value === nilai;
    return (
      <Pressable
        key={o.value}
        onPress={() => onPilih(o.value)}
        accessibilityRole="tab"
        accessibilityState={{ selected: aktif }}
        hitSlop={{ top: 4, bottom: 4 }}
        style={[styles.segmenItem, gulir && styles.segmenItemGulir, aktif && styles.segmenAktif]}>
        <Text style={[styles.segmenTeks, aktif && styles.segmenTeksAktif]} numberOfLines={1}>
          {o.label}
        </Text>
      </Pressable>
    );
  });
  if (gulir) {
    return (
      <View style={styles.segmen} accessibilityRole="tablist">
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.segmenGulir}>
          {isi}
        </ScrollView>
      </View>
    );
  }
  return (
    <View style={styles.segmen} accessibilityRole="tablist">
      {isi}
    </View>
  );
}

/** Ubin aksi berilustrasi seperti Ringkasan Lab di Dashboard. */
export function UbinAksi({
  judul,
  keterangan,
  ilustrasi,
  latar,
  onPress,
}: {
  judul: string;
  keterangan: string;
  ilustrasi: ReactNode;
  latar: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${judul}. ${keterangan}`}
      style={({ pressed }) => [styles.ubin, pressed && { transform: [{ scale: 0.96 }] }]}>
      <View style={[styles.ubinArt, { backgroundColor: latar }]}>{ilustrasi}</View>
      <Text style={styles.ubinJudul}>{judul}</Text>
      <Text style={styles.ubinKet} numberOfLines={2}>
        {keterangan}
      </Text>
    </Pressable>
  );
}

/** Kartu kaca putih bergaya Dashboard. */
export function KartuKaca({ children, gap = 10 }: { children: ReactNode; gap?: number }) {
  return <View style={[styles.kaca, { gap }]}>{children}</View>;
}

export function JudulBagian({ judul, kanan }: { judul: string; kanan?: ReactNode }) {
  return (
    <View style={styles.judulBagian}>
      <Text style={styles.judulBagianTeks}>{judul}</Text>
      {kanan}
    </View>
  );
}

export function KeteranganKecil({ children }: { children: ReactNode }) {
  return <Text style={styles.keteranganKecil}>{children}</Text>;
}

/** Abu keunguan untuk garis dan bibir bawah komponen "tebal". */
export const GARIS_TEBAL = '#E2DCEB';
const BIBIR_LAVENDER = '#CDBFE4';

/**
 * Isian tebal ala Duolingo: garis 2px dan bibir bawah. Saat diketik garisnya sedikit lebih gelap;
 * `galat` membuat garisnya merah (hanya untuk kesalahan).
 */
export function Isian({ label, galat = false, ...props }: TextInputProps & { label: string; galat?: boolean }) {
  const [fokus, setFokus] = useState(false);
  return (
    <View style={styles.isianKolom}>
      <Text style={[styles.isianLabel, galat && { color: Palette.danger }]}>{label}</Text>
      {/* Garis, bibir, dan latar di View pembungkus; TextInput polos di dalamnya. Di Android,
          boxShadow pada TextInput mengganti latar bawaannya sehingga padding kiri hilang. */}
      <View style={[styles.bingkai, props.multiline && styles.bingkaiBanyakBaris, fokus && styles.isianFokus, galat && styles.isianGalat]}>
        <TextInput
          placeholderTextColor={Palette.textMuted}
          {...props}
          onFocus={(e) => {
            setFokus(true);
            props.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFokus(false);
            props.onBlur?.(e);
          }}
          style={[styles.isian, props.style]}
        />
      </View>
    </View>
  );
}

/** Tombol sekunder tebal dengan bibir bawah yang ikut turun saat ditekan. */
export function TombolKecil({
  label,
  onPress,
  lavender = false,
  disabled = false,
  children,
}: {
  label: string;
  onPress: () => void;
  lavender?: boolean;
  disabled?: boolean;
  children?: ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.kecil,
        lavender && styles.kecilLavender,
        disabled && { opacity: 0.5 },
        pressed && styles.tebalDitekan,
      ]}>
      {children ?? <Text style={styles.kecilTeks}>{label}</Text>}
    </Pressable>
  );
}

/** Stepper: tombol tebal − / +, angka di tengah memantul setiap berubah. */
export function Stepper({
  nilai,
  onUbah,
  langkah,
  min,
  max,
  satuan,
}: {
  nilai: string;
  onUbah: (v: string) => void;
  langkah: number;
  min: number;
  max: number;
  satuan: string;
}) {
  const skala = useSharedValue(1);
  const geser = (arah: 1 | -1) => {
    const kini = parseInt(nilai, 10);
    const dasar = Number.isNaN(kini) ? min : kini;
    const baru = Math.min(max, Math.max(min, dasar + arah * langkah));
    // Sudah di batas: angka bergoyang kecil sebagai tanda tidak bisa lebih.
    skala.set(withSequence(withTiming(baru === dasar ? 0.94 : 1.12, { duration: 90 }), withSpring(1, { damping: 9, stiffness: 300 })));
    onUbah(String(baru));
  };
  const gayaAngka = useAnimatedStyle(() => ({ transform: [{ scale: skala.get() }] }));
  return (
    <View style={styles.stepper}>
      <Pressable
        onPress={() => geser(-1)}
        accessibilityRole="button"
        accessibilityLabel={`Kurangi ${langkah} ${satuan}`}
        style={({ pressed }) => [styles.stepTombol, pressed && styles.tebalDitekan]}>
        <Text style={styles.stepTeks}>
          − {langkah} {satuan}
        </Text>
      </Pressable>
      <Animated.View style={[{ flex: 1 }, gayaAngka]}>
        <View style={styles.bingkai}>
          <TextInput
            value={nilai}
            onChangeText={onUbah}
            keyboardType="number-pad"
            maxLength={3}
            style={[styles.isian, styles.stepAngka]}
          />
        </View>
      </Animated.View>
      <Pressable
        onPress={() => geser(1)}
        accessibilityRole="button"
        accessibilityLabel={`Tambah ${langkah} ${satuan}`}
        style={({ pressed }) => [styles.stepTombol, pressed && styles.tebalDitekan]}>
        <Text style={styles.stepTeks}>
          + {langkah} {satuan}
        </Text>
      </Pressable>
    </View>
  );
}

/** Baris preset tebal; yang terpilih hitam dengan bibir hitam. */
export function Preset<T extends number>({
  opsi,
  terpilih,
  label,
  onPilih,
}: {
  opsi: readonly T[];
  terpilih: (v: T) => boolean;
  label: (v: T) => string;
  onPilih: (v: T) => void;
}) {
  return (
    <View style={styles.preset}>
      {opsi.map((v) => {
        const aktif = terpilih(v);
        return (
          <Pressable
            key={v}
            onPress={() => onPilih(v)}
            accessibilityRole="button"
            accessibilityState={{ selected: aktif }}
            style={({ pressed }) => [styles.presetItem, aktif && styles.presetAktif, pressed && styles.tebalDitekan]}>
            <Text style={[styles.presetTeks, aktif && { color: '#FFFFFF', fontWeight: '700' }]}>{label(v)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * Bilah kemajuan isian wajib ala Duolingo di atas lembar: magenta mengisi seiring isian lengkap,
 * teksnya berubah jadi "Siap disimpan" saat semua terisi.
 */
export function ProgresIsian({ terisi, total }: { terisi: number; total: number }) {
  const persen = total ? (terisi / total) * 100 : 0;
  const lebar = useSharedValue(persen);
  useEffect(() => {
    lebar.set(withSpring(persen, { damping: 14, stiffness: 160 }));
  }, [persen, lebar]);
  const gaya = useAnimatedStyle(() => ({ width: `${lebar.get()}%` }));
  const lengkap = terisi >= total;
  return (
    <View style={styles.progres} accessible accessibilityLabel={`${terisi} dari ${total} isian wajib terisi`}>
      <View style={styles.progresLatar}>
        <Animated.View style={[styles.progresIsi, gaya]} />
      </View>
      <Text style={[styles.progresTeks, lengkap && { color: Palette.primary }]}>
        {lengkap ? 'Siap disimpan' : `${terisi}/${total} isian wajib`}
      </Text>
    </View>
  );
}

/** Pesan galat yang bergoyang setiap muncul atau berubah (mis. saat simpan ditolak). */
export function PesanGalat({ pesan, kunci }: { pesan: string | null; kunci?: number }) {
  const geser = useSharedValue(0);
  useEffect(() => {
    if (!pesan) return;
    geser.set(
      withSequence(
        withTiming(-8, { duration: 50 }),
        withTiming(8, { duration: 70 }),
        withTiming(-5, { duration: 60 }),
        withTiming(5, { duration: 60 }),
        withTiming(0, { duration: 50 }),
      ),
    );
  }, [pesan, kunci, geser]);
  const gaya = useAnimatedStyle(() => ({ transform: [{ translateX: geser.get() }] }));
  if (!pesan) return null;
  return (
    <Animated.View style={[styles.galat, gaya]} accessibilityLiveRegion="polite">
      <Text style={styles.galatTeks}>{pesan}</Text>
    </Animated.View>
  );
}

/** Garis kemajuan magenta seperti di Dashboard. persen 0–100. */
export function GarisMagenta({ persen }: { persen: number }) {
  return (
    <View style={styles.garisLatar}>
      <View style={[styles.garisIsi, { width: `${Math.max(0, Math.min(100, persen))}%` }]} />
    </View>
  );
}

/** Peta mini: pin magenta di tengah, lingkaran membesar sesuai radius (memantul). */
export function PetaRadius({ radius }: { radius: number }) {
  const target = Math.max(24, Math.min(120, (Number.isNaN(radius) ? 20 : radius) * 1.1));
  const ukuran = useSharedValue(target);
  useEffect(() => {
    ukuran.set(withSpring(target, { damping: 12, stiffness: 180 }));
  }, [target, ukuran]);
  const gaya = useAnimatedStyle(() => ({
    width: ukuran.get(),
    height: ukuran.get(),
    borderRadius: ukuran.get() / 2,
    marginLeft: -ukuran.get() / 2,
    marginTop: -ukuran.get() / 2,
  }));
  return (
    <View style={styles.peta} accessible accessibilityLabel={`Radius presensi ${radius} meter`}>
      <View style={[styles.jalan, { top: '46%', left: 0, right: 0, height: '8%' }]} />
      <View style={[styles.jalan, { left: '28%', top: 0, bottom: 0, width: '4%' }]} />
      <View style={[styles.jalan, { left: '72%', top: 0, bottom: 0, width: '3%' }]} />
      <Animated.View style={[styles.cincin, gaya]} />
      <View style={styles.pin} />
    </View>
  );
}

const styles = StyleSheet.create({
  fitur: {
    borderColor: 'rgba(255, 255, 255, 0.95)',
    borderRadius: 28,
    borderWidth: 1,
    boxShadow: shadow,
    gap: 12,
    padding: 16,
  },
  fiturGradien: {
    experimental_backgroundImage:
      'linear-gradient(135deg, rgba(255, 255, 255, 0.88) 0%, rgba(244, 207, 239, 0.8) 100%)',
  } as object,
  fiturAtas: { alignItems: 'flex-end', flexDirection: 'row', gap: 4 },
  fiturTeks: { alignItems: 'flex-start', flex: 1, gap: 7 },
  fiturJudul: { color: Palette.text, fontSize: 19, fontWeight: '700', lineHeight: 24 },
  pil: {
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    borderColor: Palette.border,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  pilTeks: { color: Palette.text, fontSize: 11.5 },
  segmen: {
    backgroundColor: 'rgba(255, 255, 255, 0.6)',
    borderColor: 'rgba(255, 255, 255, 0.95)',
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 3,
    padding: 4,
  },
  segmenItem: { alignItems: 'center', borderRadius: 999, flex: 1, justifyContent: 'center', minHeight: 42, paddingHorizontal: 2 },
  // Item segmen gulir: mulai dari lebar teks lalu ikut melebar rata bila masih ada sisa ruang,
  // jadi tidak ada ruang kosong besar di kanan saat semua lab muat di layar.
  segmenGulir: { flexGrow: 1, gap: 3 },
  segmenItemGulir: { flexBasis: 'auto', flexGrow: 1, flexShrink: 0, paddingHorizontal: 14 },
  segmenAktif: { backgroundColor: Palette.ink },
  segmenTeks: { color: Palette.textSecondary, fontSize: 13, fontWeight: '700' },
  segmenTeksAktif: { color: '#FFFFFF' },
  ubin: {
    backgroundColor: 'rgba(255, 255, 255, 0.75)',
    borderColor: 'rgba(255, 255, 255, 0.95)',
    borderRadius: 22,
    borderWidth: 1,
    boxShadow: shadow,
    flex: 1,
    gap: 1,
    paddingBottom: 12,
    paddingHorizontal: 10,
    paddingTop: 10,
  },
  ubinArt: { alignItems: 'center', borderRadius: 16, height: 52, justifyContent: 'center', marginBottom: 8 },
  ubinJudul: { color: Palette.text, fontSize: 13.5, fontWeight: '700' },
  ubinKet: { color: Palette.textMuted, fontSize: 11 },
  kaca: {
    backgroundColor: 'rgba(255, 255, 255, 0.75)',
    borderColor: 'rgba(255, 255, 255, 0.95)',
    borderRadius: 24,
    borderWidth: 1,
    boxShadow: shadow,
    padding: 16,
  },
  judulBagian: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: -2, marginTop: 4 },
  judulBagianTeks: { color: Palette.text, fontSize: 16, fontWeight: '700' },
  keteranganKecil: { color: Palette.textSecondary, fontSize: 12, lineHeight: 17 },
  isianKolom: { flex: 1, gap: 6 },
  isianLabel: { color: Palette.textSecondary, fontSize: 13, fontWeight: '700' },
  // Sama dengan isian di lembar Matkul & Kelas: pil putih.
  bingkai: {
    backgroundColor: '#FFFFFF',
    borderColor: GARIS_TEBAL,
    borderRadius: 999,
    borderWidth: 2,
    boxShadow: `0 3px 0 ${GARIS_TEBAL}`,
    marginBottom: 3,
    overflow: 'hidden',
  },
  // Isian banyak baris (mis. alasan izin): sudut kotak biasa, bukan pil.
  bingkaiBanyakBaris: { borderRadius: 18 },
  isian: {
    color: Palette.text,
    fontSize: 15,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  // Saat diketik garisnya sedikit lebih gelap (tanpa magenta).
  isianFokus: { borderColor: '#BDB3CD', boxShadow: '0 3px 0 #BDB3CD' },
  isianGalat: { borderColor: Palette.danger, boxShadow: '0 3px 0 rgba(225, 29, 72, 0.25)' },
  tebalDitekan: { boxShadow: '0 0 0 transparent', transform: [{ translateY: 3 }] },
  kecil: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: GARIS_TEBAL,
    borderRadius: 999,
    borderWidth: 2,
    boxShadow: `0 3px 0 ${GARIS_TEBAL}`,
    flex: 1,
    justifyContent: 'center',
    marginBottom: 3,
    minHeight: 44,
    paddingHorizontal: 12,
  },
  kecilLavender: { backgroundColor: Palette.lavender, borderColor: Palette.lavender, boxShadow: `0 3px 0 ${BIBIR_LAVENDER}` },
  kecilTeks: { color: Palette.text, fontSize: 13, fontWeight: '700' },
  stepper: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  stepTombol: {
    alignItems: 'center',
    backgroundColor: Palette.lavender,
    borderRadius: 999,
    boxShadow: `0 3px 0 ${BIBIR_LAVENDER}`,
    justifyContent: 'center',
    marginBottom: 3,
    minHeight: 46,
    minWidth: 74,
    paddingHorizontal: 10,
  },
  stepTeks: { color: Palette.text, fontSize: 13, fontWeight: '700' },
  // Sama dengan isian lain (Inter Bold), hanya lebih besar.
  stepAngka: { fontFamily: 'Inter_700Bold', fontSize: 18, textAlign: 'center' },
  preset: { flexDirection: 'row', gap: 8 },
  presetItem: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: GARIS_TEBAL,
    borderRadius: 999,
    borderWidth: 2,
    boxShadow: `0 3px 0 ${GARIS_TEBAL}`,
    flex: 1,
    justifyContent: 'center',
    marginBottom: 3,
    minHeight: 40,
  },
  presetAktif: { backgroundColor: Palette.ink, borderColor: Palette.ink, boxShadow: '0 3px 0 #000000' },
  presetTeks: { color: Palette.text, fontSize: 12.5, fontWeight: '600' },
  progres: { alignItems: 'center', flexDirection: 'row', gap: 10, marginBottom: 2 },
  progresLatar: { backgroundColor: Palette.lavender, borderRadius: 999, flex: 1, height: 12, overflow: 'hidden' },
  progresIsi: { backgroundColor: Palette.primary, borderRadius: 999, height: 12 },
  progresTeks: { color: Palette.textSecondary, fontSize: 12, fontWeight: '700' },
  galat: { backgroundColor: Palette.dangerMuted, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10 },
  galatTeks: { color: Palette.danger, fontSize: 12.5, fontWeight: '600', lineHeight: 18 },
  garisLatar: { backgroundColor: 'rgba(226, 27, 208, 0.14)', borderRadius: 999, height: 5, overflow: 'hidden' },
  garisIsi: { backgroundColor: Palette.primary, borderRadius: 999, height: 5 },
  peta: {
    backgroundColor: '#FBFAFD',
    borderColor: 'rgba(255, 255, 255, 0.95)',
    borderRadius: 18,
    borderWidth: 1,
    height: 130,
    overflow: 'hidden',
  },
  jalan: { backgroundColor: 'rgba(110, 90, 150, 0.10)', position: 'absolute' },
  cincin: {
    backgroundColor: 'rgba(226, 27, 208, 0.13)',
    borderColor: 'rgba(226, 27, 208, 0.55)',
    borderWidth: 2,
    left: '50%',
    position: 'absolute',
    top: '50%',
  },
  pin: {
    backgroundColor: Palette.primary,
    borderColor: '#FFFFFF',
    borderRadius: 9,
    borderWidth: 3,
    height: 18,
    left: '50%',
    marginLeft: -9,
    marginTop: -9,
    position: 'absolute',
    top: '50%',
    width: 18,
  },
});
