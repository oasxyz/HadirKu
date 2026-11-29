// SRS4-07 (PIC C — Yustinus): buat transaksi Midtrans Snap Sandbox untuk tagihan denda.
//
// Request (client aplikasi):
//   POST /api/midtrans-create
//   Authorization: Bearer <firebaseIdToken>
//   Body: { fineId: string }
//
// Response:
//   { token: string, snapToken: string, redirectUrl: string, orderId: string }

import type { VercelRequest, VercelResponse } from "@vercel/node";

import { applyCors, AuthError, verifyIdToken } from "../lib/auth";
import { adminDb } from "../lib/firebase-admin";

type FineStatus =
  | "pending"
  | "processing"
  | "paid"
  | "cancelled"
  | "failed"
  | "expired";

type PaymentStatus =
  | "pending"
  | "settlement"
  | "expire"
  | "cancel"
  | "deny"
  | "failure";

interface MidtransSnapResponse {
  token?: unknown;
  redirect_url?: unknown;
  error_messages?: unknown;
}

const VALID_FINE_STATUSES: readonly FineStatus[] = [
  "pending",
  "processing",
  "paid",
  "cancelled",
  "failed",
  "expired",
];

const MAX_MIDTRANS_ORDER_ID_LENGTH = 50;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(obj: Record<string, unknown>, key: string): string | null {
  const value = obj[key];
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function readPositiveNumber(obj: Record<string, unknown>, key: string): number | null {
  const value = obj[key];
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
}

function isFineStatus(value: unknown): value is FineStatus {
  return (
    typeof value === "string" &&
    (VALID_FINE_STATUSES as readonly string[]).includes(value)
  );
}

function sanitizeOrderSegment(segment: string): string {
  return segment.replace(/[^A-Za-z0-9_-]/g, "");
}

function buildOrderId(sessionId: string, uid: string, epochMs: number): string {
  const safeSession = sanitizeOrderSegment(sessionId) || "sesi";
  const safeUid = sanitizeOrderSegment(uid) || "user";
  const ts = String(epochMs);
  const full = `fine_${safeSession}_${safeUid}_${ts}`;
  if (full.length <= MAX_MIDTRANS_ORDER_ID_LENGTH) {
    return full;
  }

  // Midtrans membatasi order_id maksimal 50 karakter: pertahankan format fine_<session>_<uid>_<ts>.
  const overhead = "fine___".length + ts.length;
  const budget = Math.max(8, MAX_MIDTRANS_ORDER_ID_LENGTH - overhead);
  const sessionBudget = Math.floor(budget / 2);
  const uidBudget = budget - sessionBudget;
  return `fine_${safeSession.slice(0, sessionBudget)}_${safeUid.slice(0, uidBudget)}_${ts}`;
}

function getMidtransSnapUrl(): string {
  const isProduction = process.env.MIDTRANS_IS_PRODUCTION === "true";
  return isProduction
    ? "https://app.midtrans.com/snap/v1/transactions"
    : "https://app.sandbox.midtrans.com/snap/v1/transactions";
}

function getErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return "Terjadi kesalahan internal server.";
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse,
): Promise<VercelResponse | void> {
  if (applyCors(req, res)) return;
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const uid = await verifyIdToken(req);

    const body = isRecord(req.body) ? req.body : {};
    const fineId = readString(body, "fineId");
    if (!fineId) {
      return res.status(400).json({ error: "fineId wajib diisi" });
    }

    const serverKey = process.env.MIDTRANS_SERVER_KEY?.trim();
    if (!serverKey) {
      return res.status(500).json({ error: "MIDTRANS_SERVER_KEY belum dikonfigurasi." });
    }

    const db = adminDb();
    const fineRef = db.collection("fines").doc(fineId);
    const fineSnap = await fineRef.get();

    if (!fineSnap.exists) {
      return res.status(404).json({ error: "Tagihan denda tidak ditemukan." });
    }

    const fineData = fineSnap.data();
    if (!isRecord(fineData)) {
      return res.status(500).json({ error: "Format dokumen denda tidak valid." });
    }

    // Admin SDK bypass firestore.rules: wajib verifikasi ownership secara manual.
    const fineUserId = readString(fineData, "userId");
    if (fineUserId !== uid) {
      return res.status(403).json({ error: "Anda tidak memiliki akses ke tagihan ini." });
    }

    const rawStatus = fineData.status;
    const fineStatus: FineStatus = isFineStatus(rawStatus) ? rawStatus : "pending";

    if (fineStatus === "paid") {
      return res.status(409).json({ error: "Tagihan denda ini sudah lunas." });
    }
    if (fineStatus === "cancelled") {
      return res.status(409).json({ error: "Tagihan denda ini sudah dibatalkan." });
    }

    // Jika sedang processing dan sesi Snap sudah ada, kembalikan sesi yang sama (idempotent).
    const existingOrderId = readString(fineData, "midtransOrderId");
    const existingSnapToken = readString(fineData, "snapToken");
    const existingRedirectUrl = readString(fineData, "snapRedirectUrl");
    if (
      fineStatus === "processing" &&
      existingOrderId &&
      existingSnapToken &&
      existingRedirectUrl
    ) {
      return res.status(200).json({
        token: existingSnapToken,
        snapToken: existingSnapToken,
        redirectUrl: existingRedirectUrl,
        orderId: existingOrderId,
      });
    }

    if (fineStatus !== "pending" && fineStatus !== "failed" && fineStatus !== "expired") {
      return res.status(409).json({
        error: `Tagihan dengan status '${fineStatus}' tidak dapat dibayar.`,
      });
    }

    const nominal = readPositiveNumber(fineData, "nominal");
    if (nominal === null) {
      return res.status(400).json({ error: "Nominal denda tidak valid." });
    }
    const grossAmount = Math.round(nominal);
    const sessionId = readString(fineData, "sessionId") ?? fineId;
    const praktikum = readString(fineData, "praktikum") ?? "Praktikum";
    const kelasLab = readString(fineData, "kelasLab") ?? "";

    // Ambil profil praktikan (opsional) untuk melengkapi customer_details Midtrans.
    let customerName = "Praktikan HadirKu";
    let customerEmail: string | undefined;
    const userSnap = await db.collection("users").doc(uid).get();
    const userData = userSnap.exists ? userSnap.data() : undefined;
    if (isRecord(userData)) {
      const nama = readString(userData, "nama");
      const email = readString(userData, "email");
      if (nama) customerName = nama;
      if (email) customerEmail = email;
    }

    const orderId = buildOrderId(sessionId, uid, Date.now());
    const itemName = `Denda ${praktikum}${kelasLab ? ` (${kelasLab})` : ""}`.slice(0, 50);

    const authHeader = `Basic ${Buffer.from(`${serverKey}:`).toString("base64")}`;
    const snapRes = await fetch(getMidtransSnapUrl(), {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: authHeader,
      },
      body: JSON.stringify({
        transaction_details: {
          order_id: orderId,
          gross_amount: grossAmount,
        },
        item_details: [
          {
            id: fineId.slice(0, 50),
            price: grossAmount,
            quantity: 1,
            name: itemName,
          },
        ],
        customer_details: {
          first_name: customerName.slice(0, 255),
          ...(customerEmail ? { email: customerEmail } : {}),
        },
      }),
    });

    const snapRaw: unknown = await snapRes.json().catch(() => null);
    const snapJson: MidtransSnapResponse = isRecord(snapRaw) ? snapRaw : {};

    if (!snapRes.ok) {
      const midtransErrors = Array.isArray(snapJson.error_messages)
        ? snapJson.error_messages.filter((m): m is string => typeof m === "string").join("; ")
        : "";
      console.error("[midtrans-create] Midtrans API error", {
        status: snapRes.status,
        orderId,
        midtransErrors,
      });
      return res.status(502).json({
        error: midtransErrors || "Gagal membuat transaksi di Midtrans Snap.",
      });
    }

    const token = typeof snapJson.token === "string" ? snapJson.token : null;
    const redirectUrl =
      typeof snapJson.redirect_url === "string" ? snapJson.redirect_url : null;

    if (!token || !redirectUrl) {
      console.error("[midtrans-create] Respons Midtrans tidak lengkap", { orderId, snapJson });
      return res.status(502).json({
        error: "Respons Midtrans Snap tidak menyertakan token atau URL pembayaran.",
      });
    }

    const now = new Date().toISOString();
    const initialPaymentStatus: PaymentStatus = "pending";

    const paymentRef = db.collection("payments").doc(orderId);
    const batch = db.batch();

    batch.set(paymentRef, {
      fineId,
      userId: uid,
      nominal: grossAmount,
      midtransOrderId: orderId,
      status: initialPaymentStatus,
      snapToken: token,
      redirectUrl,
      createdAt: now,
      updatedAt: now,
      settledAt: null,
    });

    batch.update(fineRef, {
      midtransOrderId: orderId,
      snapToken: token,
      snapRedirectUrl: redirectUrl,
      status: "processing" satisfies FineStatus,
      updatedAt: now,
    });

    await batch.commit();

    return res.status(200).json({
      token,
      snapToken: token,
      redirectUrl,
      orderId,
    });
  } catch (err: unknown) {
    if (err instanceof AuthError) {
      return res.status(401).json({ error: err.message });
    }
    console.error("[midtrans-create] error", err);
    return res.status(500).json({ error: getErrorMessage(err) });
  }
}
