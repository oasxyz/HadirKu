import { Tabs } from 'expo-router';
import { View } from 'react-native';

import { FloatingTabBar } from '@/components/floating-tab-bar';
import { TurProvider } from '@/components/tur/tur-context';
import { TurOverlay } from '@/components/tur/tur-overlay';
import { gradientStyle } from '@/components/screen-background';
import { useBukaDariNotifikasi, useDaftarkanPushToken } from '@/services/notifications';
import { usePengingatSesi } from '@/services/pengingat-sesi';
import { useSinkronAkun } from '@/services/sinkron-akun';

export default function TabsLayout() {
  // SRS3-04: simpan token notifikasi perangkat begitu pengguna masuk ke aplikasi.
  useDaftarkanPushToken();
  // SRS4-04: ketuk notifikasi push → langsung ke halaman spesifiknya (deep link).
  useBukaDariNotifikasi();
  // Pengingat lokal 15 menit sebelum sesi untuk praktikan (2 Des 2026).
  usePengingatSesi();
  // Audit 30 Nov 2026: sambung akun bulk import & sinkron peserta sesi sesuai kelas (backend).
  // Seeder lama tidak lagi berjalan otomatis saat login (SRS 4 Bab 2 poin 1: dijalankan PM).
  useSinkronAkun();

  // Tur Beranda (PIC B): overlay dipasang di atas Tabs supaya tombol tab bar juga bisa disorot.
  return (
    <TurProvider>
      <View style={{ flex: 1 }}>
    <Tabs
      tabBar={(props) => <FloatingTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        sceneStyle: gradientStyle,
      }}>
      <Tabs.Screen name="jadwal" />
      <Tabs.Screen name="peta" />
      <Tabs.Screen name="rekap/index" />
      <Tabs.Screen name="catatan" />
      <Tabs.Screen name="izin" />
      <Tabs.Screen name="profil" />
      {/* Sprint 4 (SRS4-03): tab Dashboard khusus Aslab. FloatingTabBar
          menyembunyikannya untuk role lain. */}
      <Tabs.Screen name="dashboard" />
    </Tabs>
        <TurOverlay />
      </View>
    </TurProvider>
  );
}