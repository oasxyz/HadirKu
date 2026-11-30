// Sinkron akun (PIC B — Annis, audit 30 Nov 2026): memanggil endpoint Vercel `/api/sinkron-akun`
// setiap praktikan/asprak masuk dan setiap kelasnya berubah. Endpoint menyambung akun hasil bulk
// import (NIM + email sama) dan menyinkronkan peserta sesi mendatang dengan kelas saat ini.
// Gagal (offline, server belum di-deploy) tidak mengganggu aplikasi: dicoba lagi saat dibuka ulang.
import { useEffect, useRef } from 'react';

import { useAuth } from '@/context/auth-context';
import { auth } from '@/services/firebase';
import { isAslabLike } from '@/types';
import { Logger } from '@/utils/logger';

type HasilSinkron = { disambung: number; ditambahkan: number; dikeluarkan: number; role?: string };

function angka(nilai: unknown): number {
  return typeof nilai === 'number' && Number.isFinite(nilai) ? nilai : 0;
}

export async function sinkronAkun(): Promise<HasilSinkron | null> {
  const baseUrl = process.env.EXPO_PUBLIC_VERCEL_BASE_URL?.trim().replace(/\/+$/, '');
  const user = auth.currentUser;
  if (!baseUrl || !user) return null;
  try {
    const token = await user.getIdToken();
    const res = await fetch(`${baseUrl}/api/sinkron-akun`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: '{}',
    });
    const json: unknown = await res.json().catch(() => null);
    if (!res.ok || typeof json !== 'object' || json === null) {
      Logger.warn('AUTH', 'sinkronAkun', `HTTP ${res.status}`);
      return null;
    }
    const data = json as Record<string, unknown>;
    return {
      disambung: angka(data.disambung),
      ditambahkan: angka(data.ditambahkan),
      dikeluarkan: angka(data.dikeluarkan),
      role: typeof data.role === 'string' ? data.role : undefined,
    };
  } catch (err) {
    Logger.warn('AUTH', 'sinkronAkun', 'Sinkron akun gagal, dicoba lagi nanti', { error: String(err) });
    return null;
  }
}

/** Dipasang sekali di layout tab. Aslab tidak perlu disinkronkan. */
export function useSinkronAkun() {
  const { currentUser, reloadProfile } = useAuth();
  const uid = currentUser?.id;
  const kelas = currentUser?.kelas ?? null;
  const lewati = !currentUser || isAslabLike(currentUser.role);
  // Disimpan di ref supaya effect tidak berjalan ulang setiap reloadProfile berganti identitas.
  const muatUlangRef = useRef(reloadProfile);
  useEffect(() => {
    muatUlangRef.current = reloadProfile;
  }, [reloadProfile]);

  useEffect(() => {
    if (lewati || !uid) return;
    let aktif = true;
    void sinkronAkun().then((hasil) => {
      // Akun bulk tersambung (peran/kelas bisa berubah): muat ulang profil.
      if (aktif && hasil && hasil.disambung > 0) void muatUlangRef.current();
    });
    return () => {
      aktif = false;
    };
  }, [uid, kelas, lewati]);
}
