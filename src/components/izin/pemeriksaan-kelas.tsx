// Aslab: memeriksa pengajuan pindah kelas dari semua praktikan (revisi presentasi 2 Des 2026;
// sebelumnya asprak di tab Izin). Ditampilkan di Distribusi Praktikan. Terima = kelas praktikan
// pindah dan peserta sesi mendatang ikut disesuaikan.
import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { IlustrasiKosong } from '@/components/ilustrasi';
import { PopupKonfirmasi } from '@/components/matkul/popup-konfirmasi';
import { PelacakPengajuan } from '@/components/pelacak-pengajuan';
import { useToast } from '@/components/toast';
import { Avatar, Badge, type BadgeTone } from '@/components/ui';
import { Palette, Spacing } from '@/constants/theme';
import { usePengajuanKelasMasuk } from '@/hooks/use-pengajuan-kelas';
import type { PengajuanKelas } from '@/types';
import { Logger } from '@/utils/logger';

type Keputusan = { pengajuan: PengajuanKelas; aksi: 'diterima' | 'ditolak' } | null;

/** Data dari usePengajuanKelasMasuk() milik layar induk (supaya jumlah menunggu bisa tampil di tab). */
export function PemeriksaanKelas({ sumber }: { sumber: ReturnType<typeof usePengajuanKelasMasuk> }) {
  const { daftar, loading, error, putuskan } = sumber;
  const { tampilkanToast } = useToast();
  const [keputusan, setKeputusan] = useState<Keputusan>(null);
  const [lihatRiwayat, setLihatRiwayat] = useState(false);
  const [, setMemproses] = useState(false);
  const kunciRef = useRef(false);

  if (loading) {
    return (
      <View style={styles.kosong}>
        <ActivityIndicator color={Palette.primary} />
        <Text style={styles.kosongTeks}>Memuat pengajuan pindah kelas…</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.kosong}>
        <Text style={styles.kosongTeks}>{error} Periksa koneksi internet lalu coba lagi.</Text>
      </View>
    );
  }

  const menunggu = daftar.filter((p) => p.status === 'menunggu');
  const selesai = daftar.filter((p) => p.status !== 'menunggu');

  async function konfirmasi() {
    if (!keputusan || kunciRef.current) return;
    kunciRef.current = true;
    try {
      setMemproses(true);
      const sinkron = await putuskan(keputusan.pengajuan, keputusan.aksi);
      const ketSesi = sinkron
        ? ` Dilepas dari ${sinkron.dilepasDariSesi} sesi, ditambahkan ke ${sinkron.ditambahKeSesi} sesi mendatang.`
        : '';
      tampilkanToast(
        keputusan.aksi === 'diterima'
          ? `Kelas ${keputusan.pengajuan.nama} sekarang ${keputusan.pengajuan.kelasBaru}.${ketSesi}`
          : 'Praktikan diberi tahu lewat notifikasi.',
        'sukses',
        keputusan.aksi === 'diterima' ? 'Pindah kelas diterima' : 'Pindah kelas ditolak',
      );
    } catch (err) {
      Logger.error('FIRESTORE', 'putuskanPindahKelas', err);
      tampilkanToast('Periksa koneksi internet lalu coba lagi.', 'error', 'Keputusan gagal disimpan');
    } finally {
      kunciRef.current = false;
      setMemproses(false);
      setKeputusan(null);
    }
  }

  return (
    <View style={{ gap: Spacing.three }}>
      {menunggu.length === 0 ? (
        <View style={styles.kosong}>
          <IlustrasiKosong lebar={100} />
          <Text style={styles.kosongTeks}>Tidak ada pengajuan pindah kelas yang menunggu.</Text>
        </View>
      ) : null}

      {menunggu.length > 0 ? <Text style={styles.grup}>{menunggu.length} menunggu keputusan</Text> : null}
      {menunggu.map((p) => (
        <KartuPengajuan key={p.id} pengajuan={p} onPutuskan={(aksi) => setKeputusan({ pengajuan: p, aksi })} />
      ))}

      {/* Riwayat dilipat supaya daftar praktikan di bawahnya tidak terdorong jauh. */}
      {selesai.length > 0 ? (
        <Pressable
          onPress={() => setLihatRiwayat((v) => !v)}
          accessibilityRole="button"
          style={({ pressed }) => [styles.riwayat, pressed && { opacity: 0.7 }]}>
          <Text style={styles.riwayatTeks}>
            {lihatRiwayat ? 'Sembunyikan riwayat' : `Lihat riwayat (${selesai.length} sudah diputuskan)`}
          </Text>
        </Pressable>
      ) : null}
      {lihatRiwayat
        ? selesai.map((p) => <KartuPengajuan key={p.id} pengajuan={p} />)
        : null}

      {/* Konfirmasi pindah kelas: praktikan melompat ke kelas baru, atau surat ditolak. */}
      <PopupKonfirmasi
        terbuka={!!keputusan}
        jenis={keputusan?.aksi === 'diterima' ? 'pindah' : 'tolak'}
        asal={keputusan?.pengajuan.kelasLama || '–'}
        tujuan={keputusan?.pengajuan.kelasBaru ?? '?'}
        judul={keputusan?.aksi === 'diterima' ? 'Terima pindah kelas?' : 'Tolak pindah kelas?'}
        pesan={
          keputusan?.aksi === 'diterima'
            ? `${keputusan.pengajuan.nama} akan pindah ke kelas ${keputusan.pengajuan.kelasBaru}. Sesi mendatang yang belum dibuka ikut disesuaikan; sesi yang sudah berjalan tidak berubah.`
            : 'Kelas praktikan tetap seperti sekarang.'
        }
        labelYa={keputusan?.aksi === 'diterima' ? 'Terima pindah' : 'Tolak pindah'}
        onYa={() => {
          // Tutup pop up dulu; konfirmasi memakai keputusan dari render ini.
          setKeputusan(null);
          void konfirmasi();
        }}
        onBatal={() => setKeputusan(null)}
      />
    </View>
  );
}

function KartuPengajuan({
  pengajuan,
  onPutuskan,
}: {
  pengajuan: PengajuanKelas;
  onPutuskan?: (aksi: 'diterima' | 'ditolak') => void;
}) {
  const tone: BadgeTone =
    pengajuan.status === 'diterima' ? 'primary' : pengajuan.status === 'ditolak' ? 'dark' : 'muted';
  const label =
    pengajuan.status === 'diterima' ? 'Diterima' : pengajuan.status === 'ditolak' ? 'Ditolak' : 'Menunggu';

  return (
    <View style={styles.kartu}>
      <View style={styles.kepala}>
        <Avatar nama={pengajuan.nama || '?'} size={40} />
        <View style={{ flex: 1 }}>
          <Text style={styles.nama}>{pengajuan.nama || 'Praktikan'}</Text>
          <Text style={styles.nim}>{pengajuan.nim}</Text>
        </View>
        <Badge label={label} tone={tone} />
      </View>

      <View style={styles.pindah}>
        <View style={styles.kotakKelas}>
          <Text style={styles.kotakKelasTeks}>{pengajuan.kelasLama ?? '–'}</Text>
        </View>
        <Text style={styles.panah}>→</Text>
        <View style={[styles.kotakKelas, styles.kotakKelasBaru]}>
          <Text style={[styles.kotakKelasTeks, styles.kotakKelasTeksBaru]}>{pengajuan.kelasBaru}</Text>
        </View>
      </View>

      <Text style={styles.alasan}>{pengajuan.alasan}</Text>

      {pengajuan.status === 'menunggu' && onPutuskan ? (
        <View style={styles.aksi}>
          <Pressable
            onPress={() => onPutuskan('ditolak')}
            style={({ pressed }) => [styles.batal, pressed && { opacity: 0.7 }]}>
            <Text style={styles.batalTeks}>Tolak</Text>
          </Pressable>
          <Pressable
            onPress={() => onPutuskan('diterima')}
            style={({ pressed }) => [styles.ya, pressed && { opacity: 0.7 }]}>
            <Text style={styles.yaTeks}>Terima</Text>
          </Pressable>
        </View>
      ) : (
        <PelacakPengajuan
          status={pengajuan.status}
          createdAt={pengajuan.createdAt}
          diputuskanAt={pengajuan.diputuskanAt}
          pemeriksa="aslab"
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  kosong: {
    alignItems: 'center',
    backgroundColor: '#F7F6FB',
    borderColor: Palette.border,
    borderRadius: 22,
    borderWidth: 1,
    gap: 8,
    paddingVertical: 24,
  },
  kosongTeks: { color: Palette.textMuted, fontSize: 13, textAlign: 'center', paddingHorizontal: 16 },
  riwayat: {
    alignItems: 'center',
    borderColor: Palette.border,
    borderRadius: 999,
    borderWidth: 1,
    paddingVertical: 10,
  },
  riwayatTeks: { color: Palette.textSecondary, fontSize: 13, fontWeight: '700' },
  grup: { color: Palette.text, fontSize: 15, fontWeight: '600', paddingHorizontal: Spacing.one },
  kartu: {
    backgroundColor: '#F7F6FB',
    borderColor: Palette.border,
    borderRadius: 22,
    borderWidth: 1,
    gap: Spacing.three,
    padding: 16,
  },
  kepala: { alignItems: 'center', flexDirection: 'row', gap: Spacing.two },
  nama: { color: Palette.text, fontSize: 15, fontWeight: '600' },
  nim: { color: Palette.textSecondary, fontSize: 12 },
  pindah: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  kotakKelas: {
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  kotakKelasBaru: { backgroundColor: Palette.ink, borderColor: Palette.ink },
  kotakKelasTeks: { color: Palette.text, fontSize: 14, fontWeight: '800' },
  kotakKelasTeksBaru: { color: '#FFFFFF' },
  panah: { color: Palette.textMuted, fontSize: 16 },
  alasan: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    color: Palette.text,
    fontSize: 14,
    lineHeight: 20,
    padding: Spacing.two,
  },
  aksi: { flexDirection: 'row', gap: Spacing.two },
  batal: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderRadius: 999,
    borderWidth: 1,
    flex: 1,
    paddingVertical: 12,
  },
  batalTeks: { color: Palette.text, fontSize: 14, fontWeight: '700' },
  ya: {
    alignItems: 'center',
    backgroundColor: Palette.ink,
    borderRadius: 999,
    flex: 1,
    paddingVertical: 12,
  },
  yaTeks: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  overlay: {
    alignItems: 'center',
    backgroundColor: 'rgba(30, 20, 50, 0.4)',
    flex: 1,
    justifyContent: 'center',
    padding: Spacing.four,
  },
  modal: { backgroundColor: '#FFFFFF', borderRadius: 24, gap: Spacing.two, padding: Spacing.four, width: '100%' },
  modalJudul: { color: Palette.text, fontSize: 18, fontWeight: '800', textAlign: 'center' },
  modalPesan: { color: Palette.textSecondary, fontSize: 14, lineHeight: 21, textAlign: 'center' },
});
