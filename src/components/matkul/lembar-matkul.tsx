// Matkul & Kelas (PIC B — Annis): lembar dari bawah untuk aslab.
// - LembarKelas: lab bawaan + asprak pengampu (boleh lebih dari satu) + tutup kelas.
// - LembarUbahMatkul: ganti nama atau hapus mata praktikum.
// - LembarKelasBaru: buka kelas baru di matkul yang sudah ada.
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { LembarBawah } from '@/components/dashboard/lembar-bawah';
import { Palette } from '@/constants/theme';
import { DAFTAR_KELAS } from '@/constants/kelas';
import type { Kelas, Lab, User } from '@/types';
import { namaLabSingkat } from '@/components/peta/aktivitas-lab';

export function TombolHitam({
  label,
  onPress,
  disabled = false,
  sibuk = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  sibuk?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || sibuk}
      accessibilityRole="button"
      style={({ pressed }) => [styles.hitam, (disabled || sibuk) && { opacity: 0.4 }, pressed && styles.ditekan]}>
      {sibuk ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.hitamTeks}>{label}</Text>}
    </Pressable>
  );
}

function TombolGaris({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.garis, pressed && styles.ditekan]}>
      <Text style={styles.garisTeks}>{label}</Text>
    </Pressable>
  );
}

function Konfirmasi({ pesan, label, onYa, onBatal }: { pesan: string; label: string; onYa: () => void; onBatal: () => void }) {
  return (
    <View style={styles.konfirm}>
      <Text style={styles.konfirmTeks}>{pesan}</Text>
      <View style={styles.konfirmBaris}>
        <View style={{ flex: 1 }}>
          <TombolGaris label="Batal" onPress={onBatal} />
        </View>
        <View style={{ flex: 1 }}>
          <TombolHitam label={label} onPress={onYa} />
        </View>
      </View>
    </View>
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
  labs: Lab[];
  asprakList: User[];
  onTutup: () => void;
  onSimpan: (data: { labId: string | null; asprakIds: string[] }) => Promise<void>;
  onTutupKelas: () => Promise<void>;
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
  labs: Lab[];
  asprakList: User[];
  onTutup: () => void;
  onSimpan: (data: { labId: string | null; asprakIds: string[] }) => Promise<void>;
  onTutupKelas: () => Promise<void>;
}) {
  const [labId, setLabId] = useState<string | null>(kelas.labId ?? null);
  const [asprakIds, setAsprakIds] = useState<string[]>(kelas.asprakIds);
  const [konfirm, setKonfirm] = useState(false);
  const [sibuk, setSibuk] = useState(false);

  const nama = (id: string) => asprakList.find((a) => a.id === id)?.nama.split(' ')[0] ?? 'Asprak';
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
    <LembarBawah terbuka onTutup={onTutup} judul={`${kelas.praktikum} · ${kelas.kelasLab}`} sub="Peserta mengikuti kelas di profil praktikan (Distribusi Praktikan)">
      <Text style={styles.blok}>Laboratorium</Text>
      <View style={styles.seg}>
        {labs.map((l) => {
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

      <Text style={styles.blok}>Asprak pengampu (boleh lebih dari satu)</Text>
      {asprakList.length === 0 ? <Text style={styles.kosong}>Belum ada akun asprak. Tambahkan lewat Bulk Import.</Text> : null}
      {asprakList.map((a) => {
        const dipilih = asprakIds.includes(a.id);
        return (
          <Pressable
            key={a.id}
            onPress={() => setAsprakIds(dipilih ? asprakIds.filter((x) => x !== a.id) : [...asprakIds, a.id])}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: dipilih }}
            style={[styles.cek, dipilih && styles.cekAktif]}>
            <View style={[styles.kotak, dipilih && styles.kotakAktif]}>
              {dipilih ? <Ionicons name="checkmark" size={14} color="#FFFFFF" /> : null}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.cekJudul}>{a.nama}</Text>
              <Text style={styles.cekSub} numberOfLines={2}>
                {ampuanLain(kelasSemua, a.id, kelas.id)}
              </Text>
            </View>
          </Pressable>
        );
      })}
      <Text style={styles.catatan}>{catatan}</Text>

      <TombolHitam label="Simpan kelas" onPress={simpan} sibuk={sibuk} />
      {konfirm ? (
        <Konfirmasi
          pesan={`Tutup kelas ${kelas.kelasLab}? Sesi dan riwayat lama tetap tersimpan, tetapi kelas ini tidak bisa dipilih untuk sesi baru.`}
          label="Tutup kelas"
          onYa={onTutupKelas}
          onBatal={() => setKonfirm(false)}
        />
      ) : (
        <TombolGaris label="Tutup kelas ini" onPress={() => setKonfirm(true)} />
      )}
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
  onHapus: () => Promise<void>;
}) {
  const [nama, setNama] = useState(namaAwal);
  const [konfirm, setKonfirm] = useState(false);
  const [sibuk, setSibuk] = useState(false);
  const bersih = nama.trim();
  const duplikat = bersih !== namaAwal && namaLain.some((n) => n.toLowerCase() === bersih.toLowerCase());

  return (
    <LembarBawah terbuka={terbuka} onTutup={onTutup} judul="Ubah mata praktikum" sub={`${jumlahKelas} kelas`}>
      <Text style={styles.blok}>Nama mata praktikum</Text>
      <TextInput value={nama} onChangeText={setNama} style={styles.input} placeholderTextColor={Palette.textMuted} />
      {duplikat ? <Text style={styles.galat}>Nama ini sudah dipakai mata praktikum lain.</Text> : null}
      <TombolHitam
        label="Simpan nama"
        disabled={!bersih || bersih === namaAwal || duplikat}
        sibuk={sibuk}
        onPress={async () => {
          setSibuk(true);
          try {
            await onSimpanNama(bersih);
          } finally {
            setSibuk(false);
          }
        }}
      />
      {konfirm ? (
        <Konfirmasi
          pesan={`Hapus ${namaAwal} beserta ${jumlahKelas} kelasnya? Sesi dan riwayat lama tetap tersimpan.`}
          label="Hapus"
          onYa={onHapus}
          onBatal={() => setKonfirm(false)}
        />
      ) : (
        <TombolGaris label="Hapus mata praktikum" onPress={() => setKonfirm(true)} />
      )}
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
  return (
    <LembarBawah terbuka={terbuka} onTutup={onTutup} judul="Buka kelas baru" sub={praktikum}>
      <Text style={styles.blok}>Pilih kelas</Text>
      <GridKelas pilihan={pilih ? [pilih] : []} nonaktif={sudahAda} onTekan={(k) => setPilih(k)} />
      <Text style={styles.catatan}>Kelas yang sudah dibuka tidak bisa dipilih lagi.</Text>
      <TombolHitam
        label={pilih ? `Buka kelas ${pilih}` : 'Pilih kelas dulu'}
        disabled={!pilih}
        sibuk={sibuk}
        onPress={async () => {
          if (!pilih) return;
          setSibuk(true);
          try {
            await onBuka(pilih);
            setPilih(null);
          } finally {
            setSibuk(false);
          }
        }}
      />
    </LembarBawah>
  );
}

/** Kotak-kotak kode kelas A1–F2, 4 kolom. */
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
      {DAFTAR_KELAS.map((k) => {
        const aktif = pilihan.includes(k);
        const mati = nonaktif.includes(k);
        return (
          <Pressable
            key={k}
            disabled={mati}
            onPress={() => onTekan(k)}
            accessibilityRole="button"
            accessibilityState={{ selected: aktif, disabled: mati }}
            style={[styles.gridItem, aktif && styles.gridAktif, mati && { opacity: 0.35 }]}>
            <Text style={[styles.gridTeks, aktif && { color: '#FFFFFF' }]}>{k}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  ditekan: { transform: [{ scale: 0.98 }] },
  hitam: {
    alignItems: 'center',
    backgroundColor: Palette.ink,
    borderRadius: 999,
    justifyContent: 'center',
    marginTop: 4,
    minHeight: 50,
    paddingHorizontal: 18,
  },
  hitamTeks: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  garis: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderRadius: 999,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 46,
  },
  garisTeks: { color: Palette.text, fontSize: 14, fontWeight: '700' },
  konfirm: {
    backgroundColor: '#FFFFFF',
    borderColor: Palette.ink,
    borderRadius: 18,
    borderWidth: 1.5,
    gap: 10,
    padding: 14,
  },
  konfirmTeks: { color: Palette.text, fontSize: 13, lineHeight: 19 },
  konfirmBaris: { flexDirection: 'row', gap: 8 },
  blok: { color: Palette.text, fontSize: 14, fontWeight: '700', marginTop: 6 },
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
  cek: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderRadius: 18,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 12,
    minHeight: 56,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  cekAktif: { backgroundColor: '#FBEAF8', borderColor: Palette.primary, borderWidth: 1.5 },
  kotak: {
    alignItems: 'center',
    borderColor: Palette.border,
    borderRadius: 6,
    borderWidth: 2,
    height: 22,
    justifyContent: 'center',
    width: 22,
  },
  kotakAktif: { backgroundColor: Palette.primary, borderColor: Palette.primary },
  cekJudul: { color: Palette.text, fontSize: 14, fontWeight: '700' },
  cekSub: { color: Palette.textMuted, fontSize: 11.5 },
  input: {
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderRadius: 999,
    borderWidth: 1,
    color: Palette.text,
    fontSize: 15,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  gridItem: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderRadius: 999,
    borderWidth: 1,
    paddingVertical: 10,
    width: '22.5%',
  },
  gridAktif: { backgroundColor: Palette.ink, borderColor: Palette.ink },
  gridTeks: { color: Palette.text, fontSize: 14, fontWeight: '700' },
});
