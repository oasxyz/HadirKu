// Sinkron akun (PIC B — Annis, audit 30 Nov 2026; keputusan: endpoint backend otomatis).
// Dipanggil aplikasi setiap praktikan/asprak membuka aplikasi setelah login, dengan header
// `Authorization: Bearer <firebaseIdToken>`. Dua tugas, keduanya aman diulang:
//
// 1. Menyambung akun hasil bulk import (`praktikan-{nim}` / `asprak-{nim}`) ke akun asli:
//    dicocokkan lewat NIM **dan** email yang sama. Peran asprak hanya diberikan bila email akun
//    sudah terverifikasi (masuk dengan Google), supaya orang lain tidak bisa mengaku-ngaku NIM.
//    Rujukan di sesi (peserta & pengajar) dan kelas (pengampu) dipindah ke uid asli, lalu
//    dokumen placeholder dihapus.
// 2. Menyinkronkan peserta sesi mendatang (`belum_dibuka`, mulai hari ini WIB) dengan kelas
//    praktikan saat ini. `users.kelasTersinkron` mencatat kelas yang terakhir disinkronkan; bila
//    berbeda (kelas baru dari pengajuan pindah kelas, atau akun baru), uid dikeluarkan dari sesi
//    kelas lama dan dimasukkan ke sesi kelas baru, sama seperti jalur pindah kelas oleh aslab.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { FieldValue, type DocumentReference } from "firebase-admin/firestore";

import { applyCors, AuthError, verifyIdTokenLengkap } from "../lib/auth";
import { adminDb } from "../lib/firebase-admin";
import { aksiPeserta, daftarTeks, hariIniWib, kodeKelas, placeholderCocok, teks } from "../lib/sinkron-murni";

const MAKS_PER_BATCH = 450;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (applyCors(req, res)) return;
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  try {
    const { uid, email, emailTerverifikasi } = await verifyIdTokenLengkap(req);
    const db = adminDb();
    const userRef = db.collection("users").doc(uid);
    const userSnap = await userRef.get();
    if (!userSnap.exists) return res.status(200).json({ disambung: 0, ditambahkan: 0, dikeluarkan: 0 });

    const user = userSnap.data() ?? {};
    const nim = teks(user.nim);
    let role = teks(user.role) ?? "praktikan";
    const perubahanUser: Record<string, unknown> = {};
    let disambung = 0;

    // ---------- 1. Sambung akun bulk import ----------
    if (nim) {
      const kandidat = await db.collection("users").where("nim", "==", nim).get();
      for (const d of kandidat.docs) {
        const data = d.data();
        if (!placeholderCocok(d.id, data, { uid, nim, email })) continue;
        const placeholderAsprak = data.role === "asprak" || data.role === "asisten";
        if (placeholderAsprak && !emailTerverifikasi) {
          console.warn(`[sinkron-akun] ${d.id} butuh email terverifikasi (masuk dengan Google)`);
          continue;
        }

        if (placeholderAsprak && role === "praktikan") {
          role = "asprak";
          perubahanUser.role = "asprak";
        }
        if (!teks(user.kelas) && teks(data.kelas)) perubahanUser.kelas = data.kelas;
        if (!teks(user.kelasKuliah) && teks(data.kelasKuliah)) perubahanUser.kelasKuliah = data.kelasKuliah;
        const labIds = [...new Set([...daftarTeks(user.labIds), ...daftarTeks(data.labIds)])];
        if (labIds.length > 0) perubahanUser.labIds = labIds;
        if (!teks(user.aslabParentId) && teks(data.aslabParentId)) perubahanUser.aslabParentId = data.aslabParentId;

        const [sesiPeserta, sesiPengajar, kelasPengampu] = await Promise.all([
          db.collection("sessions").where("pesertaIds", "array-contains", d.id).get(),
          db.collection("sessions").where("asistenId", "==", d.id).get(),
          db.collection("classes").where("asprakIds", "array-contains", d.id).get(),
        ]);
        const tulis: { ref: DocumentReference; data: Record<string, string | string[]> }[] = [];
        sesiPeserta.docs.forEach((s) => {
          const peserta = daftarTeks(s.get("pesertaIds")).map((x) => (x === d.id ? uid : x));
          tulis.push({ ref: s.ref, data: { pesertaIds: [...new Set(peserta)] } });
        });
        sesiPengajar.docs.forEach((s) => tulis.push({ ref: s.ref, data: { asistenId: uid } }));
        kelasPengampu.docs.forEach((k) => {
          const pengampu = daftarTeks(k.get("asprakIds")).map((x) => (x === d.id ? uid : x));
          tulis.push({ ref: k.ref, data: { asprakIds: [...new Set(pengampu)] } });
        });
        for (let i = 0; i < tulis.length; i += MAKS_PER_BATCH) {
          const batch = db.batch();
          tulis.slice(i, i + MAKS_PER_BATCH).forEach((w) => batch.update(w.ref, w.data));
          await batch.commit();
        }
        await d.ref.delete();
        disambung += 1;
      }
    }

    // ---------- 2. Sinkron peserta sesi mendatang sesuai kelas ----------
    let ditambahkan = 0;
    let dikeluarkan = 0;
    const kelasSekarang = kodeKelas(perubahanUser.kelas ?? user.kelas);
    const kelasTersinkron = kodeKelas(user.kelasTersinkron);
    if (role === "praktikan" && kelasSekarang && kelasSekarang !== kelasTersinkron) {
      const hariIni = hariIniWib(Date.now());
      const sesi = await db.collection("sessions").where("status", "==", "belum_dibuka").get();
      const tulis: { ref: DocumentReference; aksi: "tambah" | "keluarkan" }[] = [];
      sesi.docs.forEach((s) => {
        const tanggal = teks(s.get("tanggal"));
        if (!tanggal || tanggal < hariIni) return;
        const aksi = aksiPeserta(s.data(), uid, kelasTersinkron, kelasSekarang);
        if (aksi) tulis.push({ ref: s.ref, aksi });
      });
      for (let i = 0; i < tulis.length; i += MAKS_PER_BATCH) {
        const batch = db.batch();
        tulis.slice(i, i + MAKS_PER_BATCH).forEach((w) =>
          batch.update(w.ref, {
            pesertaIds: w.aksi === "tambah" ? FieldValue.arrayUnion(uid) : FieldValue.arrayRemove(uid),
          }),
        );
        await batch.commit();
      }
      ditambahkan = tulis.filter((w) => w.aksi === "tambah").length;
      dikeluarkan = tulis.length - ditambahkan;
      perubahanUser.kelasTersinkron = kelasSekarang;
    }

    if (Object.keys(perubahanUser).length > 0) await userRef.update(perubahanUser);
    return res.status(200).json({ disambung, ditambahkan, dikeluarkan, role });
  } catch (err) {
    if (err instanceof AuthError) return res.status(401).json({ error: err.message });
    console.error("[sinkron-akun] gagal", err);
    return res.status(500).json({ error: (err as Error).message });
  }
}
