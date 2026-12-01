// Denda alpha & pembatalan denda oleh asprak/aslab (PIC B — Annis, keputusan PM 30 Nov 2026).
// Aturan murni ada di utils/denda-alpha.ts; berkas ini hanya membaca/menulis Firestore.
import { doc, getDoc, setDoc, updateDoc } from '@react-native-firebase/firestore';

import { COLLECTIONS, db, fineDocId, getCompositeId } from '@/services/firebase';
import { kirimNotifikasi, pesanDendaAlpha, pesanTagihanDibatalkan } from '@/services/notifications';
import type { Fine, Session } from '@/types';
import { pesertaAlpha } from '@/utils/denda-alpha';
import { bacaKonfigurasiDendaApp, buildSessionSnapshot, tentukanNominalDenda } from '@/utils/keterlambatan';
import { Logger } from '@/utils/logger';

/**
 * Buat denda alpha untuk peserta yang tidak presensi dan tidak punya izin diterima.
 * Dipanggil dari HP asprak setelah sesi ditutup (manual atau otomatis). Status presensi, izin,
 * dan denda dibaca langsung per peserta dari Firestore (bukan dari daftar di layar yang mungkin
 * belum selesai dimuat), jadi aman dipanggil berulang: peserta yang sudah didenda dilewati.
 * Tiap denda ditulis sendiri-sendiri karena rules memeriksa presensi & izin tiap peserta.
 */
export async function buatDendaAlpha(
  session: Session,
  nominalLab?: number | null,
  namaLab?: string | null,
): Promise<number> {
  const peserta = [...new Set(session.pesertaIds ?? [])];
  if (peserta.length === 0) return 0;

  const status = await Promise.all(
    peserta.map(async (uid) => {
      const id = getCompositeId(session.id, uid);
      const [hadir, izin, denda] = await Promise.all([
        getDoc(doc(db, COLLECTIONS.attendances, id)),
        getDoc(doc(db, COLLECTIONS.leaveRequests, id)),
        getDoc(doc(db, COLLECTIONS.fines, fineDocId(session.id, uid))),
      ]);
      return {
        uid,
        hadir: hadir.exists(),
        izinDiterima: izin.exists() && izin.data()?.status === 'diterima',
        sudahDidenda: denda.exists(),
      };
    }),
  );

  const target = pesertaAlpha({
    pesertaIds: peserta,
    hadirIds: new Set(status.filter((s) => s.hadir).map((s) => s.uid)),
    izinDiterimaIds: new Set(status.filter((s) => s.izinDiterima).map((s) => s.uid)),
    sudahDidendaIds: new Set(status.filter((s) => s.sudahDidenda).map((s) => s.uid)),
  });
  if (target.length === 0) return 0;

  // Urutan nominal sama dengan denda telat: lab → appConfig.dendaDefault → Rp10.000 (audit 30 Nov 2026).
  let configRaw: Record<string, unknown> | undefined;
  try {
    const config = await getDoc(doc(db, COLLECTIONS.appConfig, 'runtime'));
    configRaw = config.exists() ? (config.data() as Record<string, unknown> | undefined) : undefined;
  } catch (err) {
    Logger.warn('FIRESTORE', 'BUAT_DENDA_ALPHA', 'appConfig tidak terbaca, pakai nominal bawaan', { error: String(err) });
  }
  const nominal = tentukanNominalDenda({ dendaPerKelambatan: nominalLab ?? undefined }, bacaKonfigurasiDendaApp(configRaw));
  const sekarang = new Date().toISOString();
  let dibuat = 0;
  for (const uid of target) {
    const id = fineDocId(session.id, uid);
    const denda: Omit<Fine, 'id'> = {
      sessionId: session.id,
      userId: uid,
      ...(session.labId ? { labId: session.labId } : {}),
      praktikum: session.praktikum,
      kelasLab: session.kelasLab,
      jumlahMenitTerlambat: 0,
      jenis: 'alpha',
      nominal,
      status: 'pending',
      createdAt: sekarang,
      updatedAt: sekarang,
      midtransOrderId: null,
      snapToken: null,
      snapRedirectUrl: null,
      sessionSnapshot: buildSessionSnapshot(session, namaLab),
    };
    try {
      await setDoc(doc(db, COLLECTIONS.fines, id), denda);
      dibuat += 1;
      kirimNotifikasi(pesanDendaAlpha({ id, userId: uid, sessionId: session.id, nominal }, session)).catch((err) =>
        Logger.error('FCM', 'NOTIF_DENDA_ALPHA', err),
      );
    } catch (err) {
      Logger.error('FIRESTORE', 'BUAT_DENDA_ALPHA', err, { sessionId: session.id, uid });
    }
  }
  return dibuat;
}

/**
 * Asprak/aslab membatalkan denda yang belum lunas, dengan alasan yang bisa dibaca praktikan
 * (mis. izin telat karena hal mendesak). Praktikan diberi tahu lewat notifikasi.
 */
export async function batalkanDenda(params: {
  fine: Pick<Fine, 'id' | 'userId' | 'sessionId' | 'nominal' | 'praktikum' | 'kelasLab'>;
  alasan: string;
  olehId: string;
  olehNama: string;
}): Promise<void> {
  const { fine, alasan, olehId, olehNama } = params;
  const bersih = alasan.trim();
  await updateDoc(doc(db, COLLECTIONS.fines, fine.id), {
    status: 'cancelled',
    cancelledReason: `${bersih} — ${olehNama}`,
    cancelledBy: olehId,
    updatedAt: new Date().toISOString(),
  });
  kirimNotifikasi(
    pesanTagihanDibatalkan(fine, { praktikum: fine.praktikum, kelasLab: fine.kelasLab }, bersih),
  ).catch((err) => Logger.error('FCM', 'NOTIF_DENDA_DIBATALKAN', err));
}
