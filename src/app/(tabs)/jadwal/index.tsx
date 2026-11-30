import { Ionicons } from '@expo/vector-icons';
import { router, type Href } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { ExpandableCalendar } from '@/components/expandable-calendar';
import { PilihSegmen } from '@/components/kelola/bagian-kelola';
import { IlustrasiKosong, IlustrasiLaptop, IlustrasiMenunggu } from '@/components/ilustrasi';
import { KartuKosong } from '@/components/kartu-kosong';
import { useTur, type IdTargetTur } from '@/components/tur/tur-context';
import {
  Avatar,
  GlassCard,
  Illustration,
  RoundButton,
  Screen,
  SectionTitle,
  shadow,
} from '@/components/ui';
import { Palette } from '@/constants/theme';
import { useCurrentUser } from '@/context/auth-context';
import { useKelasPraktikum } from '@/hooks/use-kelas';
import { useSessions } from '@/hooks/use-sessions';
import type { Attendance, Session } from '@/types';
import { isAslabLike, isStafLab } from '@/types';
import { kelasDiampu, sesiMilik } from '@/utils/kelas-praktikum';
import { peranTur, sudahLihatTur } from '@/utils/tur';

const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

const STATUS_TEXT = {
  belum_dibuka: 'Belum dibuka',
  dibuka: 'Sedang dibuka',
  ditutup: 'Sudah ditutup',
} as const;

function toIso(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function fromIso(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function openDetail(session: Session) {
  router.push({ pathname: '/jadwal/[id]', params: { id: session.id } });
}

export default function BerandaJadwalScreen() {
  const currentUser = useCurrentUser();
  const { sessions, attendances, loading, error } = useSessions();

  const isAsisten = isStafLab(currentUser?.role);

  // Aslab melihat semua sesi; tab "Sesi saya" menyaring ke sesi yang dia ajar / kelas yang dia ampu.
  const isAslab = isAslabLike(currentUser?.role);
  const [lingkup, setLingkup] = useState<'saya' | 'semua'>('saya');
  const { kelas: daftarKelas } = useKelasPraktikum();
  const uid = currentUser?.id ?? '';
  const kelasIdSaya = new Set(kelasDiampu(daftarKelas, uid).map((k) => k.id));
  const sesiLingkup = isAslab && lingkup === 'saya' ? sessions.filter((s) => sesiMilik(s, uid, kelasIdSaya)) : sessions;

  // Urutkan sesi berdasarkan tanggal dan jam mulai. Sesi yang diarsipkan cron (selesai > 24 jam,
  // SRS4-04) tidak tampil di Beranda; riwayatnya tetap ada di Catatan, Rekap, dan Dashboard.
  const sortedSessions = sesiLingkup
    .filter((session) => !session.diarsipkan)
    .sort((a, b) => (a.tanggal + a.jamMulai).localeCompare(b.tanggal + b.jamMulai));

  const featured = sortedSessions.find((session) => session.status !== 'ditutup') ?? sortedSessions[0];
  const anchor = featured?.tanggal ?? toIso(new Date());
  const [selectedDate, setSelectedDate] = useState(anchor);
  const sessionDates = useMemo(
    () => new Set(sortedSessions.map((session) => session.tanggal)),
    [sortedSessions],
  );
  const daySessions = sortedSessions.filter((session) => session.tanggal === selectedDate);

  // Tur Beranda: muncul sekali per akun & peran setelah pertama kali masuk (bisa diulang dari Profil).
  const tur = useTur();
  const mulaiTur = tur?.mulai;
  const peran = !loading && !error ? peranTur(currentUser?.role) : null;
  useEffect(() => {
    if (!peran || !uid || !mulaiTur || sudahLihatTur(uid, peran)) return;
    const t = setTimeout(() => mulaiTur(peran), 700);
    return () => clearTimeout(t);
  }, [peran, uid, mulaiTur]);
  const target = (id: IdTargetTur) => tur?.daftarTarget(id);

  if (loading) {
    return (
      <Screen>
        <View style={styles.loadingContainer}>
          <GlassCard style={styles.loadingCard}>
            <ActivityIndicator size="large" color={Palette.primary} />
            <Text style={styles.loadingText}>Memuat jadwal praktikum…</Text>
          </GlassCard>
        </View>
      </Screen>
    );
  }

  if (error) {
    return (
      <Screen>
        <View style={styles.loadingContainer}>
          <GlassCard style={styles.loadingCard}>
            <Illustration icon="cloud-offline-outline" />
            <Text style={styles.loadingText}>{error}</Text>
          </GlassCard>
        </View>
      </Screen>
    );
  }

  return (
    <Screen scrollRef={tur?.gulirRef} onScroll={tur?.onGulir}>
      <View style={styles.topRow}>
        <View style={styles.greeting}>
          <Text style={styles.hello}>Halo,</Text>
          <Text style={styles.name} numberOfLines={1}>
            {currentUser?.nama ?? '-'}
          </Text>
        </View>

        <View style={styles.headerActions}>
          {isAsisten ? (
            <View ref={target('tambah')} collapsable={false}>
              <RoundButton icon="add" onPress={() => router.push('/jadwal/form' as Href)} />
            </View>
          ) : null}
          <Pressable onPress={() => router.push('/profil' as Href)}>
            <Avatar nama={currentUser?.nama ?? '?'} size={48} />
          </Pressable>
        </View>
      </View>

      {isAslab ? (
        <View ref={target('segmen')} collapsable={false}>
        <PilihSegmen
          opsi={[
            { value: 'saya', label: 'Sesi saya' },
            { value: 'semua', label: 'Semua sesi' },
          ]}
          nilai={lingkup}
          onPilih={setLingkup}
        />
        </View>
      ) : null}

      <View ref={target('sesi')} collapsable={false} style={styles.targetTur}>
      <SectionTitle title="Sesi Terdekat" />
      {featured ? (
        <FeaturedCard session={featured} attendances={attendances} />
      ) : (
        <KartuKosong
          judul={isAsisten ? 'Belum ada sesi' : 'Belum ada jadwal'}
          pesan={
            isAsisten
              ? 'Buat sesi praktikum pertamamu, lalu buka sesi saat praktikum dimulai.'
              : 'Sesi praktikum kelasmu akan muncul di sini setelah asisten membuatnya.'
          }
          ilustrasi={isAsisten ? <IlustrasiLaptop lebar={108} /> : <IlustrasiMenunggu lebar={108} />}
          aksi={
            isAsisten
              ? { label: 'Tambah sesi', icon: 'add', onPress: () => router.push('/jadwal/form' as Href) }
              : undefined
          }
        />
      )}
      </View>

      <View ref={target('kalender')} collapsable={false} style={styles.targetTur}>
        <SectionTitle title="Jadwal Praktikum" />
        <ExpandableCalendar
          selectedDate={selectedDate}
          onSelectDate={setSelectedDate}
          markedDates={sessionDates}
        />
      </View>

      <View ref={target('timeline')} collapsable={false} style={styles.targetTur}>
      <SectionTitle title="Timeline" />
      {daySessions.length === 0 ? (
        <KartuKosong
          ringkas
          judul="Tidak ada sesi"
          pesan="Pilih tanggal yang bertanda titik di kalender untuk melihat sesinya."
          ilustrasi={<IlustrasiKosong lebar={92} />}
        />
      ) : (
        <View style={styles.timeline}>
          {daySessions.map((session) => {
            const now = new Date();
            const todayIso = toIso(now);
            const currentHourMin = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
            const isAktif = session.status === 'dibuka';
            const isLewat =
              session.status === 'ditutup' ||
              session.tanggal < todayIso ||
              (session.tanggal === todayIso && currentHourMin > session.jamSelesai);

            return (
              <View key={session.id} style={styles.timelineRow}>
                <Text
                  style={[
                    styles.timelineHour,
                    isAktif && styles.timelineHourActive,
                    isLewat && styles.timelineHourPast,
                  ]}>
                  {session.jamMulai}
                </Text>
                <Pressable
                  onPress={() => openDetail(session)}
                  style={({ pressed }) => [
                    styles.timelineChip,
                    isAktif && styles.timelineChipActive,
                    isLewat && styles.timelineChipPast,
                    pressed && styles.pressed,
                  ]}>
                  <View style={styles.timelineText}>
                    <Text
                      style={[
                        styles.timelineTitle,
                        isAktif && styles.timelineTitleActive,
                        isLewat && styles.timelineTitlePast,
                      ]}
                      numberOfLines={1}>
                      {session.praktikum}
                    </Text>
                    <Text style={styles.timelineSub}>
                      {session.jamMulai}-{session.jamSelesai} · {session.kelasLab}
                    </Text>
                  </View>
                  {isAktif ? (
                    <View style={styles.liveTag}>
                      <Text style={styles.liveTagText}>Dibuka</Text>
                    </View>
                  ) : isLewat ? (
                    <View style={styles.pastTag}>
                      <Text style={styles.liveTagText}>Selesai</Text>
                    </View>
                  ) : (
                    <Ionicons name="chevron-forward" size={16} color={Palette.textMuted} />
                  )}
                </Pressable>
              </View>
            );
          })}
        </View>
      )}
      </View>
    </Screen>
  );
}

function FeaturedCard({
  session,
  attendances,
}: {
  session: Session;
  attendances: Attendance[];
}) {
  const hadir = attendances.filter((item) => item.sessionId === session.id).length;
  const total = session.pesertaIds.length;
  const ratio = total === 0 ? 0 : hadir / total;
  const tanggal = fromIso(session.tanggal);

  const isDibuka = session.status === 'dibuka';
  const isDitutup = session.status === 'ditutup';
  // Kotak status berteks putih: magenta (dibuka), hitam (ditutup), abu-abu (belum dibuka).
  const statusBg = isDibuka ? Palette.primary : isDitutup ? Palette.ink : Palette.textMuted;

  return (
    <GlassCard style={[styles.featured, styles.featuredGradien]}>
      <View style={styles.featuredText}>
        <View style={[styles.statusBox, { backgroundColor: statusBg }]}>
          <Text style={styles.statusText}>{STATUS_TEXT[session.status]}</Text>
        </View>
        <Text style={styles.featuredTitle}>{session.praktikum}</Text>
        <Text style={styles.featuredMeta}>
          {session.kelasLab} · {tanggal.getDate()} {BULAN[tanggal.getMonth()]}
        </Text>
        <Text style={styles.progressLabel}>
          Hadir {hadir}/{total}
        </Text>
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${Math.max(ratio * 100, 6)}%` }]} />
        </View>
        <Pressable
          onPress={() => openDetail(session)}
          accessibilityLabel="Buka detail sesi"
          style={({ pressed }) => [styles.play, pressed && styles.pressed]}>
          <Ionicons name="play" size={16} color="#FFFFFF" />
        </Pressable>
      </View>
      <View style={styles.art}>
        <IlustrasiLaptop lebar={116} />
      </View>
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  // Pembungkus bagian yang disorot tur; gap disamakan dengan jarak antarbagian Screen.
  targetTur: {
    gap: 18,
  },
  pressed: {
    opacity: 0.7,
  },
  topRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  greeting: {
    flex: 1,
  },
  headerActions: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
  },
  hello: {
    color: Palette.textMuted,
    fontSize: 13,
  },
  name: {
    color: Palette.text,
    fontSize: 22,
    fontWeight: '600',
  },
  loadingContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 300,
  },
  loadingCard: {
    alignItems: 'center',
    borderRadius: 28,
    gap: 12,
    paddingHorizontal: 28,
    paddingVertical: 24,
  },
  loadingText: {
    color: Palette.textSecondary,
    fontSize: 14,
  },
  featured: {
    flexDirection: 'row',
    gap: 8,
  },
  featuredText: {
    alignItems: 'flex-start',
    flex: 1,
    gap: 6,
  },
  // Gradasi lilac tipis di belakang ilustrasi (native: experimental_backgroundImage).
  featuredGradien: {
    experimental_backgroundImage:
      'linear-gradient(135deg, rgba(255, 255, 255, 0.88) 0%, rgba(244, 207, 239, 0.8) 100%)',
  } as object,
  statusBox: {
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  statusText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  featuredTitle: {
    color: Palette.text,
    fontSize: 21,
    fontWeight: '600',
    lineHeight: 26,
  },
  featuredMeta: {
    color: Palette.text,
    fontSize: 13,
  },
  progressLabel: {
    color: Palette.textMuted,
    fontSize: 11,
    marginTop: 6,
  },
  progressTrack: {
    backgroundColor: 'rgba(226, 27, 208, 0.14)',
    borderRadius: 999,
    height: 5,
    width: '90%',
  },
  progressFill: {
    backgroundColor: Palette.primary,
    borderRadius: 999,
    height: 5,
  },
  play: {
    alignItems: 'center',
    backgroundColor: Palette.primary,
    borderRadius: 12,
    height: 38,
    justifyContent: 'center',
    marginTop: 8,
    width: 38,
  },
  art: {
    alignItems: 'flex-end',
    justifyContent: 'flex-end',
    marginRight: -6,
    width: 116,
  },
  monthPill: {
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.8)',
    borderRadius: 999,
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  monthText: {
    color: Palette.text,
    fontSize: 12,
  },
  week: {
    flexDirection: 'row',
    gap: 6,
  },
  day: {
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.72)',
    borderRadius: 18,
    boxShadow: shadow,
    flex: 1,
    gap: 4,
    paddingVertical: 10,
  },
  daySelected: {
    backgroundColor: Palette.primary,
  },
  dayName: {
    color: Palette.textMuted,
    fontSize: 10,
  },
  dayNumber: {
    color: Palette.text,
    fontSize: 15,
    fontWeight: '600',
  },
  dayTextSelected: {
    color: '#FFFFFF',
  },
  dayDot: {
    borderRadius: 999,
    height: 4,
    width: 4,
  },
  timeline: {
    gap: 12,
  },
  timelineRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
  },
  timelineHour: {
    color: Palette.text,
    fontSize: 13,
    width: 42,
  },
  // Timeline: kartu solid (tanpa transparan), teks hitam; status ditandai kotak berwarna.
  timelineHourActive: {
    color: Palette.text,
    fontWeight: '700',
  },
  timelineHourPast: {
    color: Palette.textMuted,
  },
  timelineChip: {
    alignItems: 'center',
    // Disamakan dengan kartu kalender Jadwal Praktikum di atasnya.
    backgroundColor: '#F7F6FB',
    borderColor: Palette.border,
    borderRadius: 18,
    borderWidth: 1,
    boxShadow: shadow,
    flex: 1,
    flexDirection: 'row',
    gap: 10,
    paddingLeft: 16,
    paddingRight: 12,
    paddingVertical: 11,
  },
  timelineChipActive: {
    borderColor: Palette.primary,
    borderWidth: 1.5,
  },
  timelineChipPast: {
    backgroundColor: '#F3F1F6',
    boxShadow: 'none',
  },
  timelineText: {
    flex: 1,
  },
  timelineTitle: {
    color: Palette.text,
    fontSize: 13,
    fontWeight: '600',
  },
  timelineTitleActive: {
    fontWeight: '700',
  },
  timelineTitlePast: {
    color: Palette.textSecondary,
  },
  timelineSub: {
    color: Palette.textMuted,
    fontSize: 11,
  },
  liveTag: {
    backgroundColor: Palette.primary,
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  liveTagText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
  pastTag: {
    backgroundColor: Palette.textMuted,
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
});