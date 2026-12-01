// SRS4-04 (PIC B — Annis): pengarsipan sesi lama, dipanggil cron-job.org tiap 6 jam
// dengan header `x-cron-secret: <CRON_SECRET>`.
//
// Keputusan tim (28 Nov 2026): sesi DIARSIPKAN, bukan dihapus. Dokumen sessions diberi
// `diarsipkan: true` + `diarsipkanAt`, lalu Beranda menyembunyikannya. Catatan Kehadiran,
// Rekap, dan Dashboard tetap membaca sesi itu, jadi riwayat tidak hilang. Koleksi
// attendances, leaveRequests, fines, payments, dan notifications tidak disentuh.
//
// Sesi diarsipkan bila (SRS Sprint 4 poin 10 "Auto-Hapus Sesi Selesai"):
//   - status `ditutup` dan sudah ditutup lebih dari 24 jam, ATAU
//   - jamSelesai sesi sudah lewat lebih dari 24 jam (termasuk sesi yang lupa ditutup).
//
// Denda alpha (keputusan PM 30 Nov 2026): sebelum diarsipkan, sesi yang pernah dibuka (status
// `dibuka`/`ditutup`) dan jam selesainya sudah lewat mendenda peserta yang tidak presensi dan
// tidak punya izin diterima, nominal sama dengan denda telat lab. Ini cadangan bila HP asprak
// tidak sempat membuatnya saat menutup sesi. `create()` gagal bila denda sudah ada, jadi aman
// dijalankan berulang.

import type { VercelRequest, VercelResponse } from "@vercel/node";

import { adminDb } from "../lib/firebase-admin";

const BATAS_JAM = 24;
// Sama dengan TOLERANSI_TUTUP_MENIT di aplikasi: presensi masih diterima sampai jam selesai + 15 menit.
const TOLERANSI_TUTUP_MENIT = 15;
const MAKS_PER_BATCH = 450; // batas Firestore 500 tulis per batch
// Tanggal dan jam sesi ditulis dalam waktu Indonesia Barat; server Vercel berjalan di UTC.
const ZONA_WIB = "+07:00";

export type SesiUntukArsip = {
  status?: unknown;
  tanggal?: unknown;
  jamSelesai?: unknown;
  updatedAt?: unknown;
  diarsipkan?: unknown;
};

/** Waktu selesai sesi (tanggal + jamSelesai, WIB) dalam milidetik, atau null bila tidak valid. */
export function waktuSelesaiMs(sesi: SesiUntukArsip): number | null {
  if (typeof sesi.tanggal !== "string" || typeof sesi.jamSelesai !== "string") return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(sesi.tanggal) || !/^\d{2}:\d{2}$/.test(sesi.jamSelesai)) return null;
  const ms = Date.parse(`${sesi.tanggal}T${sesi.jamSelesai}:00${ZONA_WIB}`);
  return Number.isNaN(ms) ? null : ms;
}

/** updatedAt bisa string ISO (aplikasi) atau Timestamp Firestore (serverTimestamp). */
function keMs(nilai: unknown): number | null {
  if (typeof nilai === "string") {
    const ms = Date.parse(nilai);
    return Number.isNaN(ms) ? null : ms;
  }
  if (nilai && typeof nilai === "object" && "toMillis" in nilai && typeof nilai.toMillis === "function") {
    const ms: unknown = nilai.toMillis();
    return typeof ms === "number" ? ms : null;
  }
  return null;
}

export function perluDiarsipkan(sesi: SesiUntukArsip, sekarangMs: number): boolean {
  if (sesi.diarsipkan === true) return false;
  const batas = sekarangMs - BATAS_JAM * 60 * 60 * 1000;

  const selesai = waktuSelesaiMs(sesi);
  if (selesai !== null && selesai < batas) return true;

  if (sesi.status === "ditutup") {
    const ditutup = keMs(sesi.updatedAt);
    if (ditutup !== null && ditutup < batas) return true;
  }
  return false;
}

const DENDA_DEFAULT = 10_000;

/** Batas presensi: jam selesai + 15 menit (ms), atau null bila tanggal/jam tidak valid. */
export function batasPresensiMs(sesi: SesiUntukArsip): number | null {
  const selesai = waktuSelesaiMs(sesi);
  return selesai === null ? null : selesai + TOLERANSI_TUTUP_MENIT * 60 * 1000;
}

/**
 * Sesi yang perlu dicek denda alphanya: pernah dibuka, sudah lewat batas presensi
 * (jam selesai + 15 menit, audit 30 Nov 2026), belum diarsipkan.
 */
export function perluDendaAlpha(sesi: SesiUntukArsip, sekarangMs: number): boolean {
  if (sesi.diarsipkan === true) return false;
  if (sesi.status !== "dibuka" && sesi.status !== "ditutup") return false;
  const batas = batasPresensiMs(sesi);
  return batas !== null && batas <= sekarangMs;
}

/** Sesi yang lupa ditutup: masih `dibuka` padahal sudah lewat jam selesai + 15 menit. */
export function perluDitutupOtomatis(sesi: SesiUntukArsip, sekarangMs: number): boolean {
  if (sesi.status !== "dibuka") return false;
  const batas = batasPresensiMs(sesi);
  return batas !== null && batas <= sekarangMs;
}

async function buatDendaAlphaSesi(
  db: ReturnType<typeof adminDb>,
  sessionId: string,
  sesi: Record<string, unknown>,
): Promise<number> {
  const peserta = Array.isArray(sesi.pesertaIds)
    ? [...new Set(sesi.pesertaIds.filter((x): x is string => typeof x === "string"))]
    : [];
  if (peserta.length === 0) return 0;
  const labId = typeof sesi.labId === "string" ? sesi.labId : null;
  // Urutan nominal sama dengan denda telat: lab → appConfig.dendaDefault → Rp10.000.
  let nominal = DENDA_DEFAULT;
  const config = await db.collection("appConfig").doc("runtime").get();
  const dendaDefault = config.get("dendaDefault");
  if (typeof dendaDefault === "number" && dendaDefault > 0) nominal = Math.round(dendaDefault);
  let labNama = "-";
  if (labId) {
    const lab = await db.collection("labs").doc(labId).get();
    const n = lab.get("dendaPerKelambatan") ?? lab.get("dendaNominal");
    if (typeof n === "number" && n > 0) nominal = Math.round(n);
    const nama = lab.get("namaLab");
    if (typeof nama === "string" && nama.trim()) labNama = nama.trim();
  }
  // SRS Sprint 4 Bab 2 poin 10: salinan info sesi di dokumen denda.
  const sessionSnapshot = {
    praktikum: sesi.praktikum ?? "Praktikum",
    kelasLab: sesi.kelasLab ?? "-",
    tanggal: sesi.tanggal ?? "",
    jamMulai: sesi.jamMulai ?? "",
    jamSelesai: sesi.jamSelesai ?? "",
    labNama,
  };
  const waktu = new Date().toISOString();
  let dibuat = 0;
  for (const uid of peserta) {
    const id = `${sessionId}_${uid}`;
    const [hadir, izin] = await Promise.all([
      db.collection("attendances").doc(id).get(),
      db.collection("leaveRequests").doc(id).get(),
    ]);
    if (hadir.exists) continue;
    if (izin.exists && izin.get("status") === "diterima") continue;
    try {
      await db.collection("fines").doc(id).create({
        sessionId,
        userId: uid,
        ...(labId ? { labId } : {}),
        praktikum: sesi.praktikum ?? "Praktikum",
        kelasLab: sesi.kelasLab ?? "-",
        jumlahMenitTerlambat: 0,
        jenis: "alpha",
        nominal,
        status: "pending",
        createdAt: waktu,
        updatedAt: waktu,
        midtransOrderId: null,
        snapToken: null,
        snapRedirectUrl: null,
        sessionSnapshot,
      });
      dibuat += 1;
    } catch {
      // Denda sudah ada (telat, alpha dari HP asprak, atau run cron sebelumnya): lewati.
    }
  }
  return dibuat;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  // Hanya GET (biar gampang dipanggil cron-job.org) atau POST
  if (req.method !== "GET" && req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const secretHeader = req.headers["x-cron-secret"];
  const expected = process.env.CRON_SECRET;
  if (!expected) {
    return res.status(500).json({ error: "CRON_SECRET belum di-set di Vercel." });
  }
  if (secretHeader !== expected) {
    return res.status(401).json({ error: "Invalid cron secret" });
  }

  try {
    const db = adminDb();
    const sekarang = Date.now();
    const snap = await db.collection("sessions").get();

    // Sesi yang lupa ditutup (tidak ada layar asprak yang terbuka) ditutup di sini, sama seperti
    // tombol Tutup Sesi: status ditutup + koordinat asisten dikosongkan.
    const lupaDitutup = snap.docs.filter((d) => perluDitutupOtomatis(d.data() as SesiUntukArsip, sekarang));
    for (let i = 0; i < lupaDitutup.length; i += MAKS_PER_BATCH) {
      const batch = db.batch();
      lupaDitutup.slice(i, i + MAKS_PER_BATCH).forEach((d) => {
        batch.update(d.ref, { status: "ditutup", asistenCoords: null, updatedAt: new Date(sekarang).toISOString() });
      });
      await batch.commit();
    }

    let dendaAlpha = 0;
    for (const d of snap.docs) {
      if (perluDendaAlpha(d.data() as SesiUntukArsip, sekarang)) {
        dendaAlpha += await buatDendaAlphaSesi(db, d.id, d.data());
      }
    }

    const target = snap.docs.filter((d) => perluDiarsipkan(d.data() as SesiUntukArsip, sekarang));

    const waktu = new Date(sekarang).toISOString();
    for (let i = 0; i < target.length; i += MAKS_PER_BATCH) {
      const batch = db.batch();
      target.slice(i, i + MAKS_PER_BATCH).forEach((d) => {
        batch.update(d.ref, { diarsipkan: true, diarsipkanAt: waktu });
      });
      await batch.commit();
    }

    console.log(
      `[cleanup-sessions] ${lupaDitutup.length} sesi ditutup, ${target.length} diarsipkan dari ${snap.size}, ${dendaAlpha} denda alpha dibuat`,
    );
    return res.status(200).json({ closed: lupaDitutup.length, archived: target.length, checked: snap.size, dendaAlpha });
  } catch (err) {
    console.error("[cleanup-sessions] gagal", err);
    return res.status(500).json({ error: (err as Error).message });
  }
}
