// SRS4-07 (PIC C — Yustinus): webhook notifikasi pembayaran dari Midtrans Sandbox/Production.
//
// Request: POST dari Midtrans ke URL ini (tanpa Authorization Bearer; keamanan lewat SHA-512 signature).
// Idempotent: webhook berulang dengan status sama tidak menulis ulang dan tidak membuat duplikat notifikasi.
// Tidak mengirim Expo Push dari backend; cukup menulis dokumen ke koleksi `notifications` di Firestore.

import { createHash, timingSafeEqual } from "node:crypto";
import type { VercelRequest, VercelResponse } from "@vercel/node";

import { applyCors } from "../lib/auth";
import { adminDb } from "../lib/firebase-admin";
import { kirimPushKePengguna, type PesanPush } from "../lib/expo-push";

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

function readRawString(obj: Record<string, unknown>, key: string): string | null {
  const value = obj[key];
  return typeof value === "string" && value.length > 0 ? value : null;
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

function verifyMidtransSignature(params: {
  orderId: string;
  statusCode: string;
  grossAmount: string;
  signatureKey: string;
  serverKey: string;
}): boolean {
  const expected = createHash("sha512")
    .update(`${params.orderId}${params.statusCode}${params.grossAmount}${params.serverKey}`)
    .digest("hex");

  const expectedBuf = Buffer.from(expected.toLowerCase(), "utf8");
  const receivedBuf = Buffer.from(params.signatureKey.toLowerCase(), "utf8");

  if (expectedBuf.length !== receivedBuf.length) {
    return false;
  }
  return timingSafeEqual(expectedBuf, receivedBuf);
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
  // Midtrans settlement_time berformat "YYYY-MM-DD HH:mm:ss" (WIB/UTC+7).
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
  // Jangan turunkan status denda yang sudah lunas.
  if (currentFineStatus === "paid") {
    return "paid";
  }
  // Denda yang dibatalkan izin tetap dibatalkan kecuali pembayaran benar-benar lunas.
  if (currentFineStatus === "cancelled" && mappedFineStatus !== "paid") {
    return "cancelled";
  }
  return mappedFineStatus;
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
    const serverKey = process.env.MIDTRANS_SERVER_KEY?.trim();
    if (!serverKey) {
      console.error("[midtrans-webhook] MIDTRANS_SERVER_KEY belum dikonfigurasi.");
      return res.status(200).json({ received: true, verified: false });
    }

    const body = isRecord(req.body) ? req.body : {};
    const orderId = readRawString(body, "order_id");
    const statusCode = readRawString(body, "status_code");
    const grossAmount = readRawString(body, "gross_amount");
    const signatureKey = readRawString(body, "signature_key");
    const transactionStatus = readString(body, "transaction_status");
    const fraudStatus = readString(body, "fraud_status");
    const paymentType = readString(body, "payment_type");
    const transactionId = readString(body, "transaction_id");
    const settlementTime = readString(body, "settlement_time");

    if (!orderId || !statusCode || !grossAmount || !signatureKey || !transactionStatus) {
      console.warn("[midtrans-webhook] Payload tidak lengkap, diabaikan.");
      return res.status(200).json({ received: true, verified: false });
    }

    const isSignatureValid = verifyMidtransSignature({
      orderId,
      statusCode,
      grossAmount,
      signatureKey,
      serverKey,
    });

    if (!isSignatureValid) {
      console.warn("[midtrans-webhook] Signature tidak cocok, tidak ada data diubah.", {
        orderId,
      });
      return res.status(200).json({ received: true, verified: false });
    }

    const mapped = mapMidtransStatus(transactionStatus, fraudStatus);
    if (!mapped) {
      console.warn("[midtrans-webhook] transaction_status tidak dikenali:", {
        orderId,
        transactionStatus,
      });
      return res.status(200).json({ received: true, verified: true, ignored: true });
    }

    const db = adminDb();
    const paymentRef = db.collection("payments").doc(orderId);
    const now = new Date().toISOString();

    const txResult = await db.runTransaction(async (tx) => {
      const paymentSnap = await tx.get(paymentRef);
      if (!paymentSnap.exists) {
        return { found: false as const, changed: false as const };
      }

      const paymentData = paymentSnap.data();
      if (!isRecord(paymentData)) {
        return { found: false as const, changed: false as const };
      }

      const fineId = readString(paymentData, "fineId");
      const userId = readString(paymentData, "userId");
      const paymentNominal =
        typeof paymentData.nominal === "number" && Number.isFinite(paymentData.nominal)
          ? paymentData.nominal
          : Number(grossAmount) || 0;

      const currentPaymentStatus: PaymentStatus | null = isPaymentStatus(paymentData.status)
        ? paymentData.status
        : null;

      // Idempotent: jika status di payments/{orderId} sudah sama, jangan tulis ulang / duplikasi notifikasi.
      if (currentPaymentStatus === mapped.paymentStatus) {
        return {
          found: true as const,
          changed: false as const,
          paymentStatus: currentPaymentStatus,
          fineStatus: mapped.fineStatus,
        };
      }

      const fineRef = fineId ? db.collection("fines").doc(fineId) : null;
      const fineSnap = fineRef ? await tx.get(fineRef) : null;
      const fineData = fineSnap?.exists ? fineSnap.data() : undefined;

      const currentFineStatus: FineStatus =
        isRecord(fineData) && isFineStatus(fineData.status) ? fineData.status : "pending";
      // Audit 30 Nov 2026: webhook dari order lama (praktikan sudah membuat order baru) tidak boleh
      // mengubah denda, kecuali order lama itu ternyata lunas (uang sudah masuk).
      const orderTerbaru = isRecord(fineData)
        ? readString(fineData, "midtransOrderId") ?? readString(fineData, "orderId")
        : null;
      const orderLama = orderTerbaru !== null && orderTerbaru !== orderId;
      const nextFineStatus =
        orderLama && mapped.fineStatus !== "paid"
          ? currentFineStatus
          : resolveNextFineStatus(currentFineStatus, mapped.fineStatus);

      const paymentUpdate: {
        status: PaymentStatus;
        rawPayload: Record<string, unknown>;
        updatedAt: string;
        midtransTransactionId?: string;
        paymentType?: string;
        settledAt?: string;
      } = {
        status: mapped.paymentStatus,
        rawPayload: body,
        updatedAt: now,
        ...(transactionId ? { midtransTransactionId: transactionId } : {}),
        ...(paymentType ? { paymentType } : {}),
        ...(mapped.paymentStatus === "settlement"
          ? { settledAt: parseSettledAt(settlementTime, now) }
          : {}),
      };

      tx.update(paymentRef, paymentUpdate);

      if (fineRef && fineSnap?.exists && nextFineStatus !== currentFineStatus) {
        tx.update(fineRef, {
          status: nextFineStatus,
          updatedAt: now,
        });
      }

      // Tulis notifikasi in-app ke Firestore (tanpa push Expo dari backend) saat status mencapai hasil akhir.
      let push: PesanPush | null = null;
      if (mapped.notificationType && userId && fineId && currentFineStatus !== "paid" && nextFineStatus !== currentFineStatus) {
        const praktikum =
          isRecord(fineData) ? readString(fineData, "praktikum") : null;
        const sessionId =
          isRecord(fineData) ? readString(fineData, "sessionId") : null;
        const labelPraktikum = praktikum ? ` ${praktikum}` : "";
        const nominalStr = formatRupiah(paymentNominal);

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
          targetUserIds: [userId],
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
        push = { userId, title, body: notifBody, type: mapped.notificationType, sessionId, fineId };
      }

      return {
        found: true as const,
        changed: true as const,
        paymentStatus: mapped.paymentStatus,
        fineStatus: nextFineStatus,
        push,
      };
    });

    // Push ke HP praktikan dikirim setelah transaksi berhasil (keputusan 30 Nov 2026).
    if (txResult.found && txResult.changed && txResult.push) {
      await kirimPushKePengguna(txResult.push);
    }

    return res.status(200).json({
      received: true,
      verified: true,
      orderId,
      changed: txResult.changed,
      ...(txResult.found
        ? {
            paymentStatus: txResult.paymentStatus,
            fineStatus: txResult.fineStatus,
          }
        : {}),
    });
  } catch (err: unknown) {
    console.error("[midtrans-webhook] error", err);
    return res.status(200).json({ received: true, error: "Internal processing error" });
  }
}
