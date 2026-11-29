// SRS4-07 (PIC C — Yustinus): polling status transaksi Midtrans untuk menyinkronkan
// dokumen `payments/{orderId}` dan `fines/{fineId}` saat praktikan menekan "Perbarui Status".
//
// Request:
//   POST /api/refresh-fine-status
//   Authorization: Bearer <firebaseIdToken>
//   Body: { fineId: string }
//
// Response:
//   { status: FineStatus, fineId: string, orderId: string | null, paymentStatus?: PaymentStatus, synced: boolean }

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

type PaymentNotificationType = "pembayaran_sukses" | "pembayaran_gagal";

interface MappedMidtransStatus {
  paymentStatus: PaymentStatus;
  fineStatus: FineStatus;
  notificationType: PaymentNotificationType | null;
}

const VALID_FINE_STATUSES: readonly FineStatus[] = [
  "pending",
  "processing",
  "paid",
  "cancelled",
  "failed",
  "expired",
];

const VALID_PAYMENT_STATUSES: readonly PaymentStatus[] = [
  "pending",
  "settlement",
  "expire",
  "cancel",
  "deny",
  "failure",
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(obj: Record<string, unknown>, key: string): string | null {
  const value = obj[key];
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function isFineStatus(value: unknown): value is FineStatus {
  return (
    typeof value === "string" &&
    (VALID_FINE_STATUSES as readonly string[]).includes(value)
  );
}

function isPaymentStatus(value: unknown): value is PaymentStatus {
  return (
    typeof value === "string" &&
    (VALID_PAYMENT_STATUSES as readonly string[]).includes(value)
  );
}

function formatRupiah(nominal: number): string {
  return "Rp" + Math.round(nominal).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

function getMidtransStatusUrl(orderId: string): string {
  const isProduction = process.env.MIDTRANS_IS_PRODUCTION === "true";
  const baseUrl = isProduction
    ? "https://api.midtrans.com"
    : "https://api.sandbox.midtrans.com";
  return `${baseUrl}/v2/${encodeURIComponent(orderId)}/status`;
}

function mapMidtransStatus(
  transactionStatus: string,
  fraudStatus: string | null,
): MappedMidtransStatus | null {
  switch (transactionStatus.toLowerCase()) {
    case "settlement":
      return {
        paymentStatus: "settlement",
        fineStatus: "paid",
        notificationType: "pembayaran_sukses",
      };
    case "capture":
      if (fraudStatus?.toLowerCase() === "challenge") {
        return {
          paymentStatus: "pending",
          fineStatus: "processing",
          notificationType: null,
        };
      }
      if (fraudStatus?.toLowerCase() === "deny") {
        return {
          paymentStatus: "deny",
          fineStatus: "failed",
          notificationType: "pembayaran_gagal",
        };
      }
      return {
        paymentStatus: "settlement",
        fineStatus: "paid",
        notificationType: "pembayaran_sukses",
      };
    case "pending":
      return {
        paymentStatus: "pending",
        fineStatus: "processing",
        notificationType: null,
      };
    case "expire":
      return {
        paymentStatus: "expire",
        fineStatus: "expired",
        notificationType: "pembayaran_gagal",
      };
    case "cancel":
      return {
        paymentStatus: "cancel",
        fineStatus: "failed",
        notificationType: "pembayaran_gagal",
      };
    case "deny":
      return {
        paymentStatus: "deny",
        fineStatus: "failed",
        notificationType: "pembayaran_gagal",
      };
    case "failure":
      return {
        paymentStatus: "failure",
        fineStatus: "failed",
        notificationType: "pembayaran_gagal",
      };
    default:
      return null;
  }
}

function parseSettledAt(settlementTime: string | null, fallbackIso: string): string {
  if (!settlementTime) return fallbackIso;
  const isoCandidate = settlementTime.includes("T")
    ? settlementTime
    : `${settlementTime.replace(" ", "T")}+07:00`;
  const parsed = new Date(isoCandidate);
  return Number.isNaN(parsed.getTime()) ? fallbackIso : parsed.toISOString();
}

function resolveNextFineStatus(
  currentFineStatus: FineStatus,
  mappedFineStatus: FineStatus,
): FineStatus {
  if (currentFineStatus === "paid") {
    return "paid";
  }
  if (currentFineStatus === "cancelled" && mappedFineStatus !== "paid") {
    return "cancelled";
  }
  return mappedFineStatus;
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

    const currentFineStatus: FineStatus = isFineStatus(fineData.status)
      ? fineData.status
      : "pending";
    const orderId =
      readString(fineData, "midtransOrderId") ?? readString(fineData, "orderId");

    // Jika belum ada orderId atau status sudah final (paid/cancelled), langsung kembalikan status saat ini.
    if (!orderId || currentFineStatus === "paid" || currentFineStatus === "cancelled") {
      return res.status(200).json({
        status: currentFineStatus,
        fineId,
        orderId: orderId ?? null,
        synced: false,
      });
    }

    const serverKey = process.env.MIDTRANS_SERVER_KEY?.trim();
    if (!serverKey) {
      return res.status(500).json({ error: "MIDTRANS_SERVER_KEY belum dikonfigurasi." });
    }

    const authHeader = `Basic ${Buffer.from(`${serverKey}:`).toString("base64")}`;
    const statusRes = await fetch(getMidtransStatusUrl(orderId), {
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: authHeader,
      },
    });

    const rawStatusBody: unknown = await statusRes.json().catch(() => null);
    const statusJson = isRecord(rawStatusBody) ? rawStatusBody : {};
    const midtransStatusCode = readString(statusJson, "status_code");

    // Midtrans mengembalikan 404 bila Snap token sudah dibuat tetapi user belum memilih metode bayar.
    if (statusRes.status === 404 || midtransStatusCode === "404") {
      return res.status(200).json({
        status: currentFineStatus,
        paymentStatus: "pending" satisfies PaymentStatus,
        fineId,
        orderId,
        synced: false,
      });
    }

    if (!statusRes.ok) {
      const statusMsg = readString(statusJson, "status_message");
      console.error("[refresh-fine-status] Midtrans Status API error", {
        httpStatus: statusRes.status,
        orderId,
        statusMsg,
      });
      return res.status(502).json({
        error: statusMsg || "Gagal memeriksa status pembayaran ke Midtrans.",
      });
    }

    const transactionStatus = readString(statusJson, "transaction_status");
    const fraudStatus = readString(statusJson, "fraud_status");
    const paymentType = readString(statusJson, "payment_type");
    const transactionId = readString(statusJson, "transaction_id");
    const settlementTime = readString(statusJson, "settlement_time");

    if (!transactionStatus) {
      return res.status(200).json({
        status: currentFineStatus,
        fineId,
        orderId,
        synced: false,
      });
    }

    const mapped = mapMidtransStatus(transactionStatus, fraudStatus);
    if (!mapped) {
      return res.status(200).json({
        status: currentFineStatus,
        fineId,
        orderId,
        synced: false,
      });
    }

    const paymentRef = db.collection("payments").doc(orderId);
    const now = new Date().toISOString();

    const txResult = await db.runTransaction(async (tx) => {
      const [latestFineSnap, paymentSnap] = await Promise.all([
        tx.get(fineRef),
        tx.get(paymentRef),
      ]);

      const latestFineData = latestFineSnap.exists ? latestFineSnap.data() : undefined;
      const latestFineStatus: FineStatus =
        isRecord(latestFineData) && isFineStatus(latestFineData.status)
          ? latestFineData.status
          : currentFineStatus;

      const paymentData = paymentSnap.exists ? paymentSnap.data() : undefined;
      const currentPaymentStatus: PaymentStatus | null =
        isRecord(paymentData) && isPaymentStatus(paymentData.status)
          ? paymentData.status
          : null;

      const nextFineStatus = resolveNextFineStatus(latestFineStatus, mapped.fineStatus);

      // Idempotent: bila payment & fine sudah sinkron dengan status terbaru, tidak perlu tulis ulang.
      if (
        paymentSnap.exists &&
        currentPaymentStatus === mapped.paymentStatus &&
        latestFineStatus === nextFineStatus
      ) {
        return {
          changed: false as const,
          fineStatus: latestFineStatus,
          paymentStatus: currentPaymentStatus,
        };
      }

      const nominal =
        isRecord(latestFineData) &&
        typeof latestFineData.nominal === "number" &&
        Number.isFinite(latestFineData.nominal)
          ? latestFineData.nominal
          : 0;

      if (paymentSnap.exists) {
        const paymentUpdate: {
          status: PaymentStatus;
          rawPayload: Record<string, unknown>;
          updatedAt: string;
          midtransTransactionId?: string;
          paymentType?: string;
          settledAt?: string;
        } = {
          status: mapped.paymentStatus,
          rawPayload: statusJson,
          updatedAt: now,
          ...(transactionId ? { midtransTransactionId: transactionId } : {}),
          ...(paymentType ? { paymentType } : {}),
          ...(mapped.paymentStatus === "settlement"
            ? { settledAt: parseSettledAt(settlementTime, now) }
            : {}),
        };
        tx.update(paymentRef, paymentUpdate);
      } else {
        tx.set(paymentRef, {
          fineId,
          userId: uid,
          nominal,
          midtransOrderId: orderId,
          ...(transactionId ? { midtransTransactionId: transactionId } : {}),
          ...(paymentType ? { paymentType } : {}),
          status: mapped.paymentStatus,
          rawPayload: statusJson,
          createdAt: now,
          updatedAt: now,
          settledAt:
            mapped.paymentStatus === "settlement"
              ? parseSettledAt(settlementTime, now)
              : null,
        });
      }

      if (latestFineSnap.exists && nextFineStatus !== latestFineStatus) {
        tx.update(fineRef, {
          status: nextFineStatus,
          updatedAt: now,
        });
      }

      // Bila webhook belum masuk dan polling mendeteksi perubahan ke status akhir, tulis notifikasi sekali.
      if (
        mapped.notificationType &&
        currentPaymentStatus !== mapped.paymentStatus &&
        latestFineStatus !== "paid"
      ) {
        const praktikum = isRecord(latestFineData)
          ? readString(latestFineData, "praktikum")
          : null;
        const sessionId = isRecord(latestFineData)
          ? readString(latestFineData, "sessionId")
          : null;
        const labelPraktikum = praktikum ? ` ${praktikum}` : "";
        const nominalStr = formatRupiah(nominal);

        const title =
          mapped.notificationType === "pembayaran_sukses"
            ? "Pembayaran denda berhasil"
            : mapped.fineStatus === "expired"
              ? "Pembayaran denda kedaluwarsa"
              : "Pembayaran denda gagal";

        const notifBody =
          mapped.notificationType === "pembayaran_sukses"
            ? `Pembayaran denda${labelPraktikum} sebesar ${nominalStr} telah lunas.`
            : mapped.fineStatus === "expired"
              ? `Pembayaran denda${labelPraktikum} sebesar ${nominalStr} kedaluwarsa. Silakan lakukan pembayaran ulang.`
              : `Pembayaran denda${labelPraktikum} sebesar ${nominalStr} tidak berhasil. Silakan coba kembali.`;

        const notifRef = db.collection("notifications").doc();
        tx.set(notifRef, {
          targetUserIds: [uid],
          title,
          body: notifBody,
          type: mapped.notificationType,
          ...(sessionId ? { sessionId } : {}),
          fineId,
          payload: { fineId, orderId },
          createdAt: now,
          readBy: [],
          hiddenFor: [],
        });
      }

      return {
        changed: true as const,
        fineStatus: nextFineStatus,
        paymentStatus: mapped.paymentStatus,
      };
    });

    return res.status(200).json({
      status: txResult.fineStatus,
      paymentStatus: txResult.paymentStatus,
      fineId,
      orderId,
      synced: txResult.changed,
    });
  } catch (err: unknown) {
    if (err instanceof AuthError) {
      return res.status(401).json({ error: err.message });
    }
    console.error("[refresh-fine-status] error", err);
    return res.status(500).json({ error: getErrorMessage(err) });
  }
}
