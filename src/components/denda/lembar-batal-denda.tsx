// Lembar bawah "Batalkan denda" untuk asprak/aslab (keputusan PM 30 Nov 2026): denda telat atau
// alpha yang belum lunas boleh dibatalkan dengan alasan wajib, mis. praktikan izin telat ke asprak.
// Alasan tersimpan di denda (`cancelledReason`) dan dikirim ke praktikan lewat notifikasi.
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { LembarBawah } from '@/components/dashboard/lembar-bawah';
import { Isian, PesanGalat } from '@/components/kelola/bagian-kelola';
import { PopupKonfirmasi, TombolTebal } from '@/components/matkul/popup-konfirmasi';
import { useToast } from '@/components/toast';
import { formatRupiah } from '@/components/ui';
import { Palette } from '@/constants/theme';
import { useCurrentUser } from '@/context/auth-context';
import { batalkanDenda } from '@/services/denda';
import type { Fine } from '@/types';
import { cekAlasanBatal, keteranganDenda } from '@/utils/denda-alpha';
import { Logger } from '@/utils/logger';

const ALASAN_CEPAT = ['Izin telat ke asprak', 'Asprak telat membuka sesi', 'Kendala GPS atau aplikasi'];

export function LembarBatalDenda({
  fine,
  namaPraktikan,
  onTutup,
  onSelesai,
}: {
  fine: Fine | null;
  namaPraktikan?: string;
  onTutup: () => void;
  onSelesai?: () => void;
}) {
  return fine ? (
    <IsiLembar key={fine.id} fine={fine} namaPraktikan={namaPraktikan} onTutup={onTutup} onSelesai={onSelesai} />
  ) : null;
}

function IsiLembar({
  fine,
  namaPraktikan,
  onTutup,
  onSelesai,
}: {
  fine: Fine;
  namaPraktikan?: string;
  onTutup: () => void;
  onSelesai?: () => void;
}) {
  const currentUser = useCurrentUser();
  const { tampilkanToast } = useToast();
  const [alasan, setAlasan] = useState('');
  const [galat, setGalat] = useState<string | null>(null);
  const [kunci, setKunci] = useState(0);
  const [sibuk, setSibuk] = useState(false);
  // Pop up konfirmasi sebelum benar-benar membatalkan (pembatalan tidak bisa diurungkan).
  const [konfirm, setKonfirm] = useState(false);

  function minta() {
    const salah = cekAlasanBatal(alasan);
    if (salah) {
      setGalat(salah);
      setKunci((n) => n + 1);
      return;
    }
    setKonfirm(true);
  }

  async function simpan() {
    if (!currentUser) return;
    setSibuk(true);
    try {
      await batalkanDenda({ fine, alasan, olehId: currentUser.id, olehNama: currentUser.nama });
      onTutup();
      tampilkanToast('Praktikan diberi tahu lewat notifikasi beserta alasannya.', 'sukses', 'Denda dibatalkan');
      onSelesai?.();
    } catch (err) {
      Logger.error('FIRESTORE', 'BATALKAN_DENDA', err, { fineId: fine.id });
      setGalat('Denda gagal dibatalkan. Periksa koneksi internet lalu coba lagi.');
      setKunci((n) => n + 1);
    } finally {
      setSibuk(false);
    }
  }

  return (
    <>
      <LembarBawah
        terbuka
        onTutup={onTutup}
        judul="Batalkan denda"
        sub={`${namaPraktikan ? `${namaPraktikan} · ` : ''}${keteranganDenda(fine)} · ${formatRupiah(fine.nominal)}`}>
        <View style={{ gap: 12 }}>
          <Text style={styles.ket}>
            Tulis alasannya. Alasan ini tersimpan di tagihan dan dikirim ke praktikan lewat notifikasi.
          </Text>
          <View style={styles.cepat}>
            {ALASAN_CEPAT.map((a) => (
              <Pressable
                key={a}
                onPress={() => {
                  setAlasan(a);
                  setGalat(null);
                }}
                accessibilityRole="button"
                style={({ pressed }) => [styles.pil, alasan === a && styles.pilAktif, pressed && { transform: [{ translateY: 2 }] }]}>
                <Text style={[styles.pilTeks, alasan === a && { color: '#FFFFFF' }]}>{a}</Text>
              </Pressable>
            ))}
          </View>
          <Isian
            label="Alasan pembatalan *"
            value={alasan}
            onChangeText={(v) => {
              setAlasan(v);
              setGalat(null);
            }}
            placeholder="Contoh: sudah izin telat karena kereta terlambat"
            multiline
            style={{ minHeight: 48 }}
          />
          <PesanGalat pesan={galat} kunci={kunci} />
          <View style={{ gap: 4, marginTop: 4 }}>
            <TombolTebal label="Batalkan denda" onPress={minta} sibuk={sibuk} />
            <TombolTebal label="Kembali" varian="teks" disabled={sibuk} onPress={onTutup} />
          </View>
        </View>
      </LembarBawah>
      <PopupKonfirmasi
        terbuka={konfirm}
        jenis="hapus"
        judul="Batalkan denda ini?"
        pesan={`Denda ${formatRupiah(fine.nominal)}${namaPraktikan ? ` milik ${namaPraktikan}` : ''} dibatalkan dengan alasan "${alasan.trim()}". Praktikan diberi tahu dan tidak perlu membayar. Pembatalan tidak bisa diurungkan.`}
        labelYa="Batalkan denda"
        onYa={() => {
          setKonfirm(false);
          void simpan();
        }}
        onBatal={() => setKonfirm(false)}
      />
    </>
  );
}

const GARIS = '#E2DCEB';

const styles = StyleSheet.create({
  ket: { color: Palette.textSecondary, fontSize: 12.5, lineHeight: 18 },
  cepat: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pil: {
    backgroundColor: '#FFFFFF',
    borderColor: GARIS,
    borderRadius: 999,
    borderWidth: 2,
    boxShadow: `0 3px 0 ${GARIS}`,
    marginBottom: 3,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  pilAktif: { backgroundColor: Palette.ink, borderColor: Palette.ink, boxShadow: '0 3px 0 #000000' },
  pilTeks: { color: Palette.text, fontSize: 12.5, fontWeight: '700' },
});
