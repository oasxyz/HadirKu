// Kirim push notification Expo dari server (audit 30 Nov 2026, keputusan: notifikasi pembayaran
// dikirim sebagai push dari webhook, bukan hanya in-app). Isi data sama dengan aplikasi
// (src/services/notifications.ts → kirimKeExpo), jadi deep link di HP tetap bekerja.
import { adminDb } from "./firebase-admin";

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";
const CHANNEL_ID = "default";
const MAKS_PER_KIRIM = 100;

export type PesanPush = {
  userId: string;
  title: string;
  body: string;
  type: string;
  sessionId?: string | null;
  fineId?: string | null;
};

type BalasanExpo = {
  data?: { status?: string }[];
  errors?: { code?: string; details?: Record<string, string[]> }[];
};

/** Mengembalikan jumlah push yang diterima Expo. Gagal kirim tidak melempar galat. */
export async function kirimPushKePengguna(pesan: PesanPush): Promise<number> {
  try {
    const user = await adminDb().collection("users").doc(pesan.userId).get();
    const raw: unknown = user.get("pushTokens");
    const tokens = Array.isArray(raw) ? raw.filter((t): t is string => typeof t === "string" && t.length > 0) : [];
    if (tokens.length === 0) return 0;

    const antrian: string[][] = [];
    for (let i = 0; i < tokens.length; i += MAKS_PER_KIRIM) antrian.push(tokens.slice(i, i + MAKS_PER_KIRIM));

    let terkirim = 0;
    let kelompok = antrian.shift();
    while (kelompok) {
      const res = await fetch(EXPO_PUSH_URL, {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify(
          kelompok.map((to) => ({
            to,
            title: pesan.title,
            body: pesan.body,
            sound: "default",
            channelId: CHANNEL_ID,
            data: { type: pesan.type, sessionId: pesan.sessionId ?? null, fineId: pesan.fineId ?? null },
          })),
        ),
      });
      const json = (await res.json()) as BalasanExpo;
      // Token dari beberapa project Expo sekaligus ditolak Expo: kirim ulang per project.
      const campuran = json.errors?.find((e) => e.code === "PUSH_TOO_MANY_EXPERIENCE_IDS");
      if (campuran?.details && kelompok.length > 1) {
        Object.values(campuran.details).forEach((daftar) => {
          if (daftar.length > 0) antrian.push(daftar);
        });
      } else {
        terkirim += (json.data ?? []).filter((t) => t.status === "ok").length;
      }
      kelompok = antrian.shift();
    }
    return terkirim;
  } catch (err) {
    console.error("[expo-push] gagal mengirim push", err);
    return 0;
  }
}
