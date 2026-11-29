// Potongan tampilan bersama untuk layar alat aslab (Kelola Lab, Bulk Import), bergaya Dashboard Aslab:
// kartu gradasi putih→lilac, kartu kaca, pemilih segmen hitam, ubin berilustrasi, stepper, preset.
// Hanya tampilan; logika tetap di layar masing-masing.
import type { ReactNode } from 'react';
import { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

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
          {label ? (
            <View style={styles.label}>
              <Text style={styles.labelTeks}>{label}</Text>
            </View>
          ) : null}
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
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 3 }}>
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

export function Isian({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={styles.isianKolom}>
      <Text style={styles.isianLabel}>{label}</Text>
      <TextInput placeholderTextColor={Palette.textMuted} {...props} style={[styles.isian, props.style]} />
    </View>
  );
}

/** Tombol sekunder bulat. `lavender` untuk aksi yang lebih sering dipakai. */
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
        pressed && { transform: [{ scale: 0.97 }] },
      ]}>
      {children ?? <Text style={styles.kecilTeks}>{label}</Text>}
    </Pressable>
  );
}

/** Stepper: tombol lavender − / +, isian angka di tengah. */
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
  const geser = (arah: 1 | -1) => {
    const kini = parseInt(nilai, 10);
    const dasar = Number.isNaN(kini) ? min : kini;
    onUbah(String(Math.min(max, Math.max(min, dasar + arah * langkah))));
  };
  return (
    <View style={styles.stepper}>
      <Pressable onPress={() => geser(-1)} accessibilityRole="button" accessibilityLabel={`Kurangi ${langkah} ${satuan}`} style={styles.stepTombol}>
        <Text style={styles.stepTeks}>
          − {langkah} {satuan}
        </Text>
      </Pressable>
      <TextInput
        value={nilai}
        onChangeText={onUbah}
        keyboardType="number-pad"
        maxLength={3}
        style={[styles.isian, styles.stepAngka]}
      />
      <Pressable onPress={() => geser(1)} accessibilityRole="button" accessibilityLabel={`Tambah ${langkah} ${satuan}`} style={styles.stepTombol}>
        <Text style={styles.stepTeks}>
          + {langkah} {satuan}
        </Text>
      </Pressable>
    </View>
  );
}

/** Baris preset; yang terpilih hitam. */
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
            style={[styles.presetItem, aktif && styles.presetAktif]}>
            <Text style={[styles.presetTeks, aktif && { color: '#FFFFFF', fontWeight: '700' }]}>{label(v)}</Text>
          </Pressable>
        );
      })}
    </View>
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
  label: { backgroundColor: Palette.primary, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 },
  labelTeks: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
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
  segmenItemGulir: { flex: 0, paddingHorizontal: 16 },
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
  isianLabel: { color: Palette.textSecondary, fontSize: 12.5, fontWeight: '700' },
  isian: {
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderRadius: 16,
    borderWidth: 1,
    color: Palette.text,
    fontSize: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  kecil: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderRadius: 999,
    borderWidth: 1,
    flex: 1,
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: 12,
  },
  kecilLavender: { backgroundColor: Palette.lavender, borderColor: Palette.lavender },
  kecilTeks: { color: Palette.text, fontSize: 13, fontWeight: '700' },
  stepper: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  stepTombol: { alignItems: 'center', backgroundColor: Palette.lavender, borderRadius: 16, justifyContent: 'center', minHeight: 46, minWidth: 74, paddingHorizontal: 10 },
  stepTeks: { color: Palette.text, fontSize: 13, fontWeight: '700' },
  // Sama dengan isian lain (Inter Bold), hanya lebih besar.
  stepAngka: { flex: 1, fontFamily: 'Inter_700Bold', fontSize: 18, textAlign: 'center' },
  preset: { flexDirection: 'row', gap: 8 },
  presetItem: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderRadius: 999,
    borderWidth: 1,
    flex: 1,
    justifyContent: 'center',
    minHeight: 38,
  },
  presetAktif: { backgroundColor: Palette.ink, borderColor: Palette.ink },
  presetTeks: { color: Palette.text, fontSize: 12.5, fontWeight: '600' },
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
