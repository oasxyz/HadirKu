import { Tabs } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';

import { FloatingTabBar } from '@/components/floating-tab-bar';
import { TurProvider } from '@/components/tur/tur-context';
import { TurOverlay } from '@/components/tur/tur-overlay';
import { gradientStyle } from '@/components/screen-background';
import { useCurrentUser } from '@/context/auth-context';
import { seedDummyPraktikan200IfNeeded, seedInitialLabsIfNeeded } from '@/services/firebase';
import { useBukaDariNotifikasi, useDaftarkanPushToken } from '@/services/notifications';

export default function TabsLayout() {
  const currentUser = useCurrentUser();
  // SRS3-04: simpan token notifikasi perangkat begitu pengguna masuk ke aplikasi.
  useDaftarkanPushToken();
  // SRS4-04: ketuk notifikasi push → langsung ke halaman spesifiknya (deep link).
  useBukaDariNotifikasi();

  useEffect(() => {
    // Seeder hanya berjalan jika pengguna yang login adalah asisten
    if (currentUser?.role === 'asisten') {
      seedInitialLabsIfNeeded();
      seedDummyPraktikan200IfNeeded();
    }
  }, [currentUser]);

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