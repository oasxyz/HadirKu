// Konteks tur Beranda (PIC B — Annis): menyimpan apakah tur sedang jalan, daftar elemen yang bisa
// disorot (diukur dengan measureInWindow), dan ScrollView Beranda supaya tur bisa menggulir ke
// elemen yang ada di bawah layar. Overlay-nya ada di components/tur/tur-overlay.tsx.
import { createContext, useContext, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent, ScrollView, View } from 'react-native';

import { useCurrentUser } from '@/context/auth-context';
import { tandaiTurDilihat, type PeranTur } from '@/utils/tur';

export type IdTargetTur =
  | 'sesi'
  | 'kalender'
  | 'timeline'
  | 'tambah'
  | 'segmen'
  | 'tab-peta'
  | 'tab-absen'
  | 'tab-izin'
  | 'tab-catatan'
  | 'tab-rekap'
  | 'tab-dashboard'
  | 'tab-profil';

type NilaiTur = {
  peran: PeranTur | null;
  mulai: (peran: PeranTur) => void;
  /** Tutup tur (selesai atau dilewati) dan tandai sudah dilihat untuk akun ini. */
  selesai: () => void;
  daftarTarget: (id: IdTargetTur) => (node: View | null) => void;
  ambilTarget: (id: IdTargetTur) => View | undefined;
  gulirRef: RefObject<ScrollView | null>;
  offsetGulir: RefObject<number>;
  onGulir: (e: NativeSyntheticEvent<NativeScrollEvent>) => void;
};

const KonteksTur = createContext<NilaiTur | null>(null);

export function TurProvider({ children }: { children: ReactNode }) {
  const currentUser = useCurrentUser();
  const [peran, setPeran] = useState<PeranTur | null>(null);
  const target = useRef(new Map<IdTargetTur, View>());
  const pendaftar = useRef(new Map<IdTargetTur, (node: View | null) => void>());
  const gulirRef = useRef<ScrollView | null>(null);
  const offsetGulir = useRef(0);

  const nilai: NilaiTur = {
    peran,
    mulai: (p) => setPeran((lama) => lama ?? p),
    selesai: () => {
      if (currentUser && peran) tandaiTurDilihat(currentUser.id, peran);
      setPeran(null);
    },
    // Callback ref yang stabil per id, supaya tidak dipasang-lepas di tiap render.
    daftarTarget: (id) => {
      const ada = pendaftar.current.get(id);
      if (ada) return ada;
      const baru = (node: View | null) => {
        if (node) target.current.set(id, node);
        else target.current.delete(id);
      };
      pendaftar.current.set(id, baru);
      return baru;
    },
    ambilTarget: (id) => target.current.get(id),
    gulirRef,
    offsetGulir,
    onGulir: (e) => {
      offsetGulir.current = e.nativeEvent.contentOffset.y;
    },
  };

  return <KonteksTur.Provider value={nilai}>{children}</KonteksTur.Provider>;
}

export function useTur(): NilaiTur | null {
  return useContext(KonteksTur);
}

const TANPA_DAFTAR = () => () => undefined;

/** Pasang `ref={daftar('sesi')}` di View yang ingin disorot tur. Aman dipakai di luar TurProvider. */
export function useDaftarTargetTur(): (id: IdTargetTur) => ((node: View | null) => void) {
  return useContext(KonteksTur)?.daftarTarget ?? TANPA_DAFTAR;
}
