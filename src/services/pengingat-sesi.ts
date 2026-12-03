// Pengingat sesi lokal untuk praktikan (PIC B — Annis, 2 Des 2026).
//
// Dijadwalkan di HP praktikan dengan expo-notifications (tanpa server/cron), MENIT_PENGINGAT menit
// sebelum jam mulai. Setiap kali daftar sesi praktikan berubah (sesi baru, jadwal diubah, sesi
// dihapus, pindah kelas), jadwal pengingat diselaraskan: yang tidak berlaku dibatalkan, yang baru
// dijadwalkan. Saat logout semua pengingat dibatalkan.
import { collection, onSnapshot, query, where } from '@react-native-firebase/firestore';
import * as Notifications from 'expo-notifications';
import { useEffect } from 'react';

import { useCurrentUser } from '@/context/auth-context';
import { COLLECTIONS, db } from '@/services/firebase';
import type { Session } from '@/types';
import { Logger } from '@/utils/logger';
import { AWALAN_PENGINGAT, daftarPengingat, selisihPengingat } from '@/utils/pengingat-sesi';

const CHANNEL_ID = 'default';

async function selaraskan(sessions: Session[], userId: string) {
  const izin = await Notifications.getPermissionsAsync();
  if (izin.status !== 'granted') return;
  const terjadwal = await Notifications.getAllScheduledNotificationsAsync();
  const { batalkan, jadwalkan } = selisihPengingat(
    terjadwal.map((r) => r.identifier),
    daftarPengingat(sessions, userId, new Date()),
  );
  await Promise.all(batalkan.map((id) => Notifications.cancelScheduledNotificationAsync(id)));
  for (const p of jadwalkan) {
    await Notifications.scheduleNotificationAsync({
      identifier: p.id,
      content: {
        title: p.judul,
        body: p.isi,
        // Diketuk → detail sesi (lihat tujuanNotifikasi).
        data: { type: 'pengingat_sesi', sessionId: p.sessionId },
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: p.waktu, channelId: CHANNEL_ID },
    });
  }
}

/** Batalkan semua pengingat sesi di perangkat ini (dipanggil saat logout). */
export async function batalkanSemuaPengingat(): Promise<void> {
  try {
    const terjadwal = await Notifications.getAllScheduledNotificationsAsync();
    await Promise.all(
      terjadwal
        .filter((r) => r.identifier.startsWith(AWALAN_PENGINGAT))
        .map((r) => Notifications.cancelScheduledNotificationAsync(r.identifier)),
    );
  } catch (error) {
    Logger.error('FCM', 'batalkanPengingat', error);
  }
}

/** Dipasang sekali di layout tab. Hanya aktif untuk praktikan. */
export function usePengingatSesi() {
  const currentUser = useCurrentUser();
  const userId = currentUser?.role === 'praktikan' ? currentUser.id : null;
  const staf = Boolean(currentUser) && currentUser?.role !== 'praktikan';

  // Akun yang dinaikkan dari praktikan menjadi asprak: pengingat kelas lamanya dibatalkan.
  useEffect(() => {
    if (staf) void batalkanSemuaPengingat();
  }, [staf]);

  useEffect(() => {
    if (!userId) return;
    // Listener ringan khusus sesi yang memuat praktikan ini (sama dengan query useSessions praktikan).
    const q = query(collection(db, COLLECTIONS.sessions), where('pesertaIds', 'array-contains', userId));
    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const sessions: Session[] = [];
        snap?.forEach((d) => {
          const data = d.data();
          sessions.push({
            id: d.id,
            praktikum: data.praktikum ?? '',
            kelasLab: data.kelasLab ?? '',
            tanggal: data.tanggal ?? '',
            jamMulai: data.jamMulai ?? '',
            jamSelesai: data.jamSelesai ?? '',
            asistenId: data.asistenId ?? '',
            pesertaIds: Array.isArray(data.pesertaIds) ? data.pesertaIds : [],
            status: data.status ?? 'belum_dibuka',
            diarsipkan: data.diarsipkan === true,
          });
        });
        selaraskan(sessions, userId).catch((error) => Logger.error('FCM', 'selaraskanPengingat', error));
      },
      (error) => Logger.error('FIRESTORE', 'pengingatSesi', error),
    );
    return () => unsubscribe();
  }, [userId]);
}
