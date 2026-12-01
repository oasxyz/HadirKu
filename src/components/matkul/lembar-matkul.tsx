// Matkul & Kelas (PIC B — Annis): lembar dari bawah untuk aslab.
// - LembarKelas: lab bawaan + asprak pengampu (boleh lebih dari satu) + tutup kelas (pop up gembok).
// - LembarUbahMatkul: ganti nama atau hapus mata praktikum (pop up papan klip).
// - LembarKelasBaru: buka kelas baru di matkul yang sudah ada.
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';

import { LembarBawah } from '@/components/dashboard/lembar-bawah';
import { Palette } from '@/constants/theme';
import { DAFTAR_KELAS } from '@/constants/kelas';
import type { LabDetail } from '@/hooks/use-labs';
import type { Kelas, User } from '@/types';
import { namaLabSingkat } from '@/components/peta/aktivitas-lab';
import { labUntukKelas } from '@/utils/kelas-praktikum';

import { PopupKonfirmasi, TombolTebal } from './popup-konfirmasi';

/** Tombol utama Matkul & Kelas (hitam, bergaya tebal). */
export function TombolHitam(props: { label: string; onPress: () => void; disabled?: boolean; sibuk?: boolean }) {
  return <TombolTebal {...props} />;
}

/** Bulatan centang di kanan baris asprak; memantul saat dicentang. */
function Centang({ aktif }: { aktif: boolean }) {
  const skala = useSharedValue(1);
  useEffect(() => {
    if (aktif) skala.set(withSequence(withTiming(0.4, { duration: 0 }), withSpring(1, { damping: 8, stiffness: 320 })));
  }, [aktif, skala]);
  const gaya = useAnimatedStyle(() => ({ transform: [{ scale: skala.get() }] }));
  return (
    <Animated.View style={[styles.bulat, aktif && styles.bulatAktif, gaya]}>
      {aktif ? <Ionicons name="checkmark" size={15} color="#FFFFFF" /> : null}
    </Animated.View>
  );
}

/**
 * Ubin pilihan tebal (judul + keterangan + bulatan centang yang memantul), sama dengan baris asprak
 * pengampu. Dipakai juga untuk memilih sesi di lembar Ajukan Izin.
 */
export function UbinPilihan({
  judul,
  sub,
  aktif,
  onTekan,
  jenis = 'checkbox',
}: {
  judul: string;
  sub?: string;
  aktif: boolean;
  onTekan: () => void;
  jenis?: 'checkbox' | 'radio';
}) {
  return (
    <Pressable
      onPress={onTekan}
      accessibilityRole={jenis}
      accessibilityState={{ checked: aktif }}
      style={({ pressed }) => [styles.ubin, aktif && styles.ubinAktif, pressed && styles.ubinDitekan]}>
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={styles.ubinJudul} numberOfLines={1}>
          {judul}
        </Text>
        {sub ? (
          <Text style={styles.ubinSub} numberOfLines={1}>
            {sub}
          </Text>
        ) : null}
      </View>
      <Centang aktif={aktif} />
    </Pressable>
  );
}

/** "Basis Data D1, Sisop C2" — kelas lain yang sudah diampu asprak. */
function ampuanLain(kelasSemua: Kelas[], asprakId: string, kecuali: string): string {
  const daftar = kelasSemua.filter((k) => k.id !== kecuali && k.asprakIds.includes(asprakId));
  return daftar.length === 0 ? 'Belum mengampu kelas lain' : `Juga mengampu: ${daftar.map((k) => `${k.praktikum} ${k.kelasLab}`).join(', ')}`;
}

export function LembarKelas({
  kelas,
  kelasSemua,
  labs,
  asprakList,
  onTutup,
  onSimpan,
  onTutupKelas,
}: {
  kelas: Kelas | null;
  kelasSemua: Kelas[];
  labs: LabDetail[];
  asprakList: User[];
  onTutup: () => void;
  onSimpan: (data: { labId: string | null; asprakIds: string[] }) => Promise<void>;
  /** Dipanggil setelah animasi pop up selesai: tutup lembar lalu hapus kelas. */
  onTutupKelas: () => void;
}) {
  // Kunci dengan id kelas: isian diatur ulang setiap lembar dibuka untuk kelas lain.
  return kelas ? (
    <IsiLembarKelas
      key={kelas.id}
      kelas={kelas}
      kelasSemua={kelasSemua}
      labs={labs}
      asprakList={asprakList}
      onTutup={onTutup}
      onSimpan={onSimpan}
      onTutupKelas={onTutupKelas}
    />
  ) : null;
}

function IsiLembarKelas({
  kelas,
  kelasSemua,
  labs,
  asprakList,
  onTutup,
  onSimpan,
  onTutupKelas,
}: {
  kelas: Kelas;
  kelasSemua: Kelas[];
  labs: LabDetail[];
  asprakList: User[];
  onTutup: () => void;
  onSimpan: (data: { labId: string | null; asprakIds: string[] }) => Promise<void>;
  onTutupKelas: () => void;
}) {
  // Hanya lab yang sub-kelasnya memuat kelas ini (diatur di Kelola Lab).
  const labBoleh = labUntukKelas(labs, kelas.kelasLab);
  const [labId, setLabId] = useState<string | null>(
    labBoleh.some((l) => l.id === kelas.labId) ? (kelas.labId ?? null) : (labBoleh[0]?.id ?? null),
  );
  const [asprakIds, setAsprakIds] = useState<string[]>(kelas.asprakIds);
  const [konfirm, setKonfirm] = useState(false);
  const [konfirmSimpan, setKonfirmSimpan] = useState(false);
  const [sibuk, setSibuk] = useState(false);

  const nama = (id: string) => asprakList.find((a) => a.id === id)?.nama.split(' ')[0] ?? 'Asprak';
  // Ringkasan perubahan untuk pop up konfirmasi Simpan kelas.
  const namaLab = (id: string | null | undefined) => (id ? namaLabSingkat(labs.find((l) => l.id === id)?.namaLab ?? id) : 'tanpa lab');
  const ditambah = asprakIds.filter((id) => !kelas.asprakIds.includes(id));
  const dilepas = kelas.asprakIds.filter((id) => !asprakIds.includes(id));
  const perubahan = [
    (kelas.labId ?? null) !== labId ? `Lab bawaan: ${namaLab(kelas.labId)} → ${namaLab(labId)}` : null,
    ditambah.length ? `Asprak ditambah: ${ditambah.map(nama).join(', ')}` : null,
    dilepas.length ? `Asprak dilepas: ${dilepas.map(nama).join(', ')}` : null,
  ].filter((x): x is string => x !== null);
  const catatan =
    asprakIds.length === 0
      ? 'Belum ada asprak: sesi kelas ini belum bisa dibuat.'
      : asprakIds.length === 1
        ? `${nama(asprakIds[0])} membuat dan mengelola semua sesi kelas ini.`
        : `${asprakIds.map(nama).join(' dan ')} sama-sama melihat, membuka, menutup, dan memeriksa izin semua sesi kelas ini.`;

  async function simpan() {
    setSibuk(true);
    try {
      await onSimpan({ labId, asprakIds });
    } finally {
      setSibuk(false);
    }
  }

  return (
    <LembarBawah
      terbuka
      onTutup={onTutup}
      judul={kelas.praktikum}
      sub="Peserta diatur lewat Distribusi Praktikan"
      lencana={kelas.kelasLab}>
      <Text style={styles.blok}>Lab bawaan</Text>
      {labBoleh.length === 0 ? (
        <Text style={styles.kosong}>Belum ada lab yang menerima kelas {kelas.kelasLab}. Atur sub-kelas di Kelola Lab.</Text>
      ) : null}
      <View style={styles.seg}>
        {labBoleh.map((l) => {
          const aktif = l.id === labId;
          return (
            <Pressable
              key={l.id}
              onPress={() => setLabId(l.id)}
              accessibilityRole="button"
              accessibilityState={{ selected: aktif }}
              hitSlop={{ top: 4, bottom: 4 }}
              style={[styles.segItem, aktif && styles.segAktif]}>
              <Text style={[styles.segTeks, aktif && styles.segTeksAktif]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                {namaLabSingkat(l.namaLab).replace(/^Dekanat FSM$/, 'Dekanat')}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.blok}>Asprak pengampu</Text>
      {asprakList.length === 0 ? <Text style={styles.kosong}>Belum ada akun asprak. Tambahkan lewat Bulk Import.</Text> : null}
      <View style={{ gap: 10 }}>
        {asprakList.map((a) => {
          const dipilih = asprakIds.includes(a.id);
          return (
            <Pressable
              key={a.id}
              onPress={() => setAsprakIds(dipilih ? asprakIds.filter((x) => x !== a.id) : [...asprakIds, a.id])}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: dipilih }}
              style={({ pressed }) => [styles.ubin, dipilih && styles.ubinAktif, pressed && styles.ubinDitekan]}>
              <View style={{ flex: 1, gap: 1 }}>
                <Text style={styles.ubinJudul} numberOfLines={1}>
                  {a.nama}
                </Text>
                <Text style={styles.ubinSub} numberOfLines={1}>
                  {ampuanLain(kelasSemua, a.id, kelas.id)}
                </Text>
              </View>
              <Centang aktif={dipilih} />
            </Pressable>
          );
        })}
      </View>
      <Text style={styles.catatan}>{catatan}</Text>

      <View style={styles.aksi}>
        <TombolTebal
          label="Simpan kelas"
          onPress={() => (perubahan.length > 0 ? setKonfirmSimpan(true) : onTutup())}
          sibuk={sibuk}
        />
        <TombolTebal label="Tutup kelas ini" varian="teks" onPress={() => setKonfirm(true)} />
      </View>

      <PopupKonfirmasi
        terbuka={konfirmSimpan}
        jenis="ubah"
        judul={`Simpan kelas ${kelas.kelasLab}?`}
        pesan={`${perubahan.join('. ')}. Berlaku untuk semua sesi kelas ini.`}
        labelYa="Simpan"
        onYa={() => {
          setKonfirmSimpan(false);
          void simpan();
        }}
        onBatal={() => setKonfirmSimpan(false)}
      />
      <PopupKonfirmasi
        terbuka={konfirm}
        jenis="kunci"
        judul={`Tutup kelas ${kelas.kelasLab}?`}
        pesan="Sesi dan riwayat lama tetap tersimpan. Kelas ini tidak bisa dipilih lagi untuk sesi baru."
        labelYa="Tutup kelas"
        onYa={() => {
          setKonfirm(false);
          onTutupKelas();
        }}
        onBatal={() => setKonfirm(false)}
      />
    </LembarBawah>
  );
}

export function LembarUbahMatkul({
  terbuka,
  namaAwal,
  jumlahKelas,
  namaLain,
  onTutup,
  onSimpanNama,
  onHapus,
}: {
  terbuka: boolean;
  namaAwal: string;
  jumlahKelas: number;
  namaLain: string[];
  onTutup: () => void;
  onSimpanNama: (nama: string) => Promise<void>;
  /** Dipanggil setelah animasi pop up selesai: kembali ke daftar lalu hapus. */
  onHapus: () => void;
}) {
  const [nama, setNama] = useState(namaAwal);
  const [konfirm, setKonfirm] = useState(false);
  const [konfirmNama, setKonfirmNama] = useState(false);
  const [sibuk, setSibuk] = useState(false);
  const bersih = nama.trim();
  const duplikat = bersih !== namaAwal && namaLain.some((n) => n.toLowerCase() === bersih.toLowerCase());

  return (
    <LembarBawah terbuka={terbuka} onTutup={onTutup} judul="Ubah mata praktikum" sub={`${jumlahKelas} kelas`}>
      <Text style={styles.blok}>Nama mata praktikum</Text>
      <TextInput value={nama} onChangeText={setNama} style={styles.input} placeholderTextColor={Palette.textMuted} />
      {duplikat ? <Text style={styles.galat}>Nama ini sudah dipakai mata praktikum lain.</Text> : null}
      <TombolTebal
        label="Simpan nama"
        disabled={!bersih || bersih === namaAwal || duplikat}
        sibuk={sibuk}
        onPress={() => setKonfirmNama(true)}
      />
      <TombolTebal label="Hapus mata praktikum" varian="teks" onPress={() => setKonfirm(true)} />
      <PopupKonfirmasi
        terbuka={konfirmNama}
        jenis="ubah"
        judul="Ganti nama mata praktikum?"
        pesan={`${namaAwal} → ${bersih}. ${jumlahKelas} kelasnya ikut memakai nama baru.`}
        labelYa="Ganti nama"
        onYa={async () => {
          setKonfirmNama(false);
          setSibuk(true);
          try {
            await onSimpanNama(bersih);
          } finally {
            setSibuk(false);
          }
        }}
        onBatal={() => setKonfirmNama(false)}
      />
      <PopupKonfirmasi
        terbuka={konfirm}
        jenis="hapus"
        judul={`Hapus ${namaAwal}?`}
        pesan={`${jumlahKelas} kelasnya ikut dihapus. Sesi dan riwayat lama tetap tersimpan.`}
        labelYa="Hapus matkul"
        onYa={() => {
          setKonfirm(false);
          onHapus();
        }}
        onBatal={() => setKonfirm(false)}
      />
    </LembarBawah>
  );
}

export function LembarKelasBaru({
  terbuka,
  praktikum,
  sudahAda,
  onTutup,
  onBuka,
}: {
  terbuka: boolean;
  praktikum: string;
  sudahAda: string[];
  onTutup: () => void;
  onBuka: (kelasLab: string) => Promise<void>;
}) {
  const [pilih, setPilih] = useState<string | null>(null);
  const [sibuk, setSibuk] = useState(false);
  const [konfirm, setKonfirm] = useState(false);
  async function buka() {
    if (!pilih) return;
    setSibuk(true);
    try {
      await onBuka(pilih);
      setPilih(null);
    } finally {
      setSibuk(false);
    }
  }
  return (
    <LembarBawah terbuka={terbuka} onTutup={onTutup} judul="Buka kelas baru" sub={praktikum}>
      <Text style={styles.blok}>Pilih kelas</Text>
      <GridKelas pilihan={pilih ? [pilih] : []} nonaktif={sudahAda} onTekan={(k) => setPilih(k)} />
      <Text style={styles.catatan}>Kelas yang sudah dibuka tidak bisa dipilih lagi.</Text>
      <TombolTebal
        label={pilih ? `Buka kelas ${pilih}` : 'Pilih kelas dulu'}
        disabled={!pilih}
        sibuk={sibuk}
        onPress={() => setKonfirm(true)}
      />
      <PopupKonfirmasi
        terbuka={konfirm}
        jenis="buka"
        judul={`Buka kelas ${pilih ?? ''}?`}
        pesan={`${praktikum} ${pilih ?? ''} dibuka. Lab bawaan dan asprak pengampunya diatur setelah ini.`}
        labelYa="Buka kelas"
        onYa={() => {
          setKonfirm(false);
          void buka();
        }}
        onBatal={() => setKonfirm(false)}
      />
    </LembarBawah>
  );
}

/** Kotak-kotak kode kelas A1–F2, 4 kolom. Tebal ala Duolingo; memantul saat dipilih. */
export function GridKelas({
  pilihan,
  nonaktif = [],
  onTekan,
}: {
  pilihan: string[];
  nonaktif?: string[];
  onTekan: (kelas: string) => void;
}) {
  return (
    <View style={styles.grid}>
      {DAFTAR_KELAS.map((k) => (
        <SelKelas key={k} kode={k} aktif={pilihan.includes(k)} mati={nonaktif.includes(k)} onTekan={onTekan} />
      ))}
    </View>
  );
}

function SelKelas({ kode, aktif, mati, onTekan }: { kode: string; aktif: boolean; mati: boolean; onTekan: (k: string) => void }) {
  const skala = useSharedValue(1);
  useEffect(() => {
    if (aktif) skala.set(withSequence(withTiming(0.85, { duration: 70 }), withSpring(1, { damping: 7, stiffness: 320 })));
  }, [aktif, skala]);
  const gaya = useAnimatedStyle(() => ({ transform: [{ scale: skala.get() }] }));
  return (
    <Animated.View style={[styles.gridSel, gaya]}>
      <Pressable
        disabled={mati}
        onPress={() => onTekan(kode)}
        accessibilityRole="button"
        accessibilityState={{ selected: aktif, disabled: mati }}
        style={({ pressed }) => [styles.gridItem, aktif && styles.gridAktif, mati && { opacity: 0.35 }, pressed && styles.ubinDitekan]}>
        <Text style={[styles.gridTeks, aktif && { color: '#FFFFFF' }]}>{kode}</Text>
      </Pressable>
    </Animated.View>
  );
}

/** Abu keunguan untuk garis dan bibir bawah ubin. */
const GARIS_UBIN = '#E2DCEB';

const styles = StyleSheet.create({
  aksi: { gap: 4, marginTop: 10 },
  blok: { color: Palette.textSecondary, fontSize: 13, fontWeight: '700', marginTop: 10 },
  kosong: { color: Palette.textMuted, fontSize: 13 },
  catatan: { color: Palette.textSecondary, fontSize: 12, lineHeight: 17 },
  galat: { color: Palette.danger, fontSize: 12 },
  seg: {
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 3,
    padding: 4,
  },
  segItem: { alignItems: 'center', borderRadius: 999, flex: 1, minHeight: 44, justifyContent: 'center', paddingHorizontal: 2, paddingVertical: 10 },
  segAktif: { backgroundColor: Palette.ink },
  segTeks: { color: Palette.textSecondary, fontSize: 13, fontWeight: '700' },
  segTeksAktif: { color: '#FFFFFF' },
  ubin: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: GARIS_UBIN,
    borderRadius: 18,
    borderWidth: 2,
    boxShadow: `0 3px 0 ${GARIS_UBIN}`,
    flexDirection: 'row',
    gap: 12,
    marginBottom: 3,
    minHeight: 58,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  ubinAktif: { borderColor: Palette.ink, boxShadow: `0 3px 0 ${Palette.ink}` },
  ubinDitekan: { boxShadow: '0 0 0 #000000', transform: [{ translateY: 3 }] },
  ubinJudul: { color: Palette.text, fontSize: 14, fontWeight: '700' },
  ubinSub: { color: Palette.textMuted, fontSize: 11.5, fontWeight: '500' },
  bulat: {
    alignItems: 'center',
    borderColor: GARIS_UBIN,
    borderRadius: 13,
    borderWidth: 2,
    height: 26,
    justifyContent: 'center',
    width: 26,
  },
  bulatAktif: { backgroundColor: Palette.ink, borderColor: Palette.ink },
  input: {
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderRadius: 999,
    borderWidth: 1,
    color: Palette.text,
    fontSize: 15,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  gridSel: { width: '22.5%' },
  gridItem: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: GARIS_UBIN,
    borderRadius: 999,
    borderWidth: 2,
    boxShadow: `0 3px 0 ${GARIS_UBIN}`,
    marginBottom: 3,
    paddingVertical: 9,
  },
  gridAktif: { backgroundColor: Palette.ink, borderColor: Palette.ink, boxShadow: '0 3px 0 #000000' },
  gridTeks: { color: Palette.text, fontSize: 14, fontWeight: '700' },
});
