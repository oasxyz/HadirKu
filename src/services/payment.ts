// SRS4-08 (PIC C): layanan klien untuk memanggil backend Vercel Midtrans Sandbox.
// Klien TIDAK pernah menyimpan Midtrans Server Key; autentikasi memakai Firebase ID Token.
import { auth } from '@/services/firebase';
import type { FineStatus, PaymentStatus } from '@/types';
import { Logger } from '@/utils/logger';

const PAYMENT_REQUEST_TIMEOUT_MS = 15_000;

const VALID_FINE_STATUSES: readonly FineStatus[] = [
  'pending',
  'processing',
  'paid',
  'cancelled',
  'failed',
  'expired',
];

const VALID_PAYMENT_STATUSES: readonly PaymentStatus[] = [
  'pending',
  'settlement',
  'expire',
  'cancel',
  'deny',
  'failure',
];

export class PaymentServiceError extends Error {
  readonly statusCode?: number;

  constructor(message: string, statusCode?: number) {
    super(message);
    this.name = 'PaymentServiceError';
    this.statusCode = statusCode;
  }
}

export interface CreateMidtransTransactionResult {
  token: string;
  snapToken: string;
  redirectUrl: string;
  orderId: string;
}

export interface RefreshFineStatusResult {
  status: FineStatus;
  paymentStatus?: PaymentStatus;
  fineId: string;
  orderId: string | null;
  synced: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readString(obj: Record<string, unknown>, key: string): string | null {
  const value = obj[key];
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function isFineStatus(value: unknown): value is FineStatus {
  return (
    typeof value === 'string' &&
    (VALID_FINE_STATUSES as readonly string[]).includes(value)
  );
}

function isPaymentStatus(value: unknown): value is PaymentStatus {
  return (
    typeof value === 'string' &&
    (VALID_PAYMENT_STATUSES as readonly string[]).includes(value)
  );
}

function getVercelBaseUrl(): string {
  const raw = process.env.EXPO_PUBLIC_VERCEL_BASE_URL?.trim() ?? '';
  if (!raw) {
    throw new PaymentServiceError(
      'Alamat server pembayaran belum dikonfigurasi. Hubungi asisten laboratorium.',
    );
  }
  return raw.replace(/\/+$/, '');
}

async function getFirebaseIdToken(): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new PaymentServiceError(
      'Sesi masuk tidak ditemukan. Silakan masuk kembali terlebih dahulu.',
      401,
    );
  }
  try {
    return await user.getIdToken();
  } catch (err: unknown) {
    Logger.error('AUTH', 'PAY_GET_ID_TOKEN', err);
    throw new PaymentServiceError(
      'Gagal memverifikasi akun Anda. Periksa koneksi internet lalu coba lagi.',
      401,
    );
  }
}

function mapHttpErrorMessage(status: number, serverError: string | null): string {
  if (status === 401) {
    return 'Sesi masuk Anda telah berakhir. Silakan masuk kembali.';
  }
  if (status === 403) {
    return 'Anda tidak memiliki akses ke tagihan denda ini.';
  }
  if (status === 404) {
    return 'Tagihan denda tidak ditemukan.';
  }
  if (status === 409) {
    return (
      serverError ??
      'Status tagihan sudah berubah. Perbarui halaman untuk melihat status terbaru.'
    );
  }
  if (status >= 500) {
    return 'Layanan pembayaran sedang mengalami gangguan. Silakan coba beberapa saat lagi.';
  }
  return serverError ?? 'Permintaan pembayaran gagal diproses. Silakan coba lagi.';
}

async function postPaymentEndpoint(
  path: string,
  payload: Record<string, unknown>,
  actionName: string,
): Promise<Record<string, unknown>> {
  const baseUrl = getVercelBaseUrl();
  const idToken = await getFirebaseIdToken();
  const url = `${baseUrl}${path}`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), PAYMENT_REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const parsedBody: unknown = await response.json().catch(() => null);
    const data = isRecord(parsedBody) ? parsedBody : {};

    if (!response.ok) {
      const serverMessage = readString(data, 'error');
      const friendlyMessage = mapHttpErrorMessage(response.status, serverMessage);
      Logger.warn('FIRESTORE', actionName, `HTTP ${response.status}`, {
        path,
        serverMessage,
      });
      throw new PaymentServiceError(friendlyMessage, response.status);
    }

    return data;
  } catch (err: unknown) {
    if (err instanceof PaymentServiceError) {
      throw err;
    }

    const isAbortError =
      typeof err === 'object' &&
      err !== null &&
      'name' in err &&
      (err as { name?: unknown }).name === 'AbortError';

    if (isAbortError) {
      Logger.warn('FIRESTORE', actionName, 'Permintaan pembayaran timeout', { path });
      throw new PaymentServiceError(
        'Koneksi ke server pembayaran melebihi batas waktu. Periksa internet Anda lalu coba lagi.',
      );
    }

    Logger.error('FIRESTORE', actionName, err, { path });
    throw new PaymentServiceError(
      'Tidak dapat terhubung ke server pembayaran. Pastikan perangkat terhubung ke internet.',
    );
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Meminta pembuatan transaksi Midtrans Snap untuk tagihan `fineId`.
 * Mengembalikan token Snap, URL pembayaran, dan orderId.
 */
export async function createMidtransTransaction(
  fineId: string,
): Promise<CreateMidtransTransactionResult> {
  const trimmedFineId = fineId.trim();
  if (!trimmedFineId) {
    throw new PaymentServiceError('ID tagihan tidak valid.', 400);
  }

  Logger.info('FIRESTORE', 'PAY_CREATE_TRANSACTION', 'Membuat transaksi Midtrans', {
    fineId: trimmedFineId,
  });

  const data = await postPaymentEndpoint(
    '/api/midtrans-create',
    { fineId: trimmedFineId },
    'PAY_CREATE_TRANSACTION',
  );

  const token = readString(data, 'token') ?? readString(data, 'snapToken');
  const snapToken = readString(data, 'snapToken') ?? token;
  const redirectUrl = readString(data, 'redirectUrl');
  const orderId = readString(data, 'orderId');

  if (!token || !snapToken || !redirectUrl || !orderId) {
    Logger.error(
      'FIRESTORE',
      'PAY_CREATE_TRANSACTION',
      new Error('Respons server pembayaran tidak lengkap'),
      { fineId: trimmedFineId },
    );
    throw new PaymentServiceError(
      'Data pembayaran dari server tidak lengkap. Silakan coba lagi.',
    );
  }

  return {
    token,
    snapToken,
    redirectUrl,
    orderId,
  };
}

/**
 * Meminta backend memeriksa status terbaru transaksi Midtrans dan menyinkronkan ke Firestore.
 */
export async function refreshFineStatus(
  fineId: string,
): Promise<RefreshFineStatusResult> {
  const trimmedFineId = fineId.trim();
  if (!trimmedFineId) {
    throw new PaymentServiceError('ID tagihan tidak valid.', 400);
  }

  Logger.info('FIRESTORE', 'PAY_REFRESH_STATUS', 'Memperbarui status tagihan', {
    fineId: trimmedFineId,
  });

  const data = await postPaymentEndpoint(
    '/api/refresh-fine-status',
    { fineId: trimmedFineId },
    'PAY_REFRESH_STATUS',
  );

  const rawStatus = data.status;
  if (!isFineStatus(rawStatus)) {
    Logger.error(
      'FIRESTORE',
      'PAY_REFRESH_STATUS',
      new Error('Status denda dari server tidak dikenali'),
      { fineId: trimmedFineId, rawStatus },
    );
    throw new PaymentServiceError(
      'Status pembayaran dari server tidak dikenali. Silakan coba lagi.',
    );
  }

  const rawPaymentStatus = data.paymentStatus;
  const paymentStatus = isPaymentStatus(rawPaymentStatus)
    ? rawPaymentStatus
    : undefined;
  const orderId = readString(data, 'orderId');
  const synced = data.synced === true;

  return {
    status: rawStatus,
    paymentStatus,
    fineId: readString(data, 'fineId') ?? trimmedFineId,
    orderId,
    synced,
  };
}

export function getPaymentErrorMessage(err: unknown): string {
  if (err instanceof PaymentServiceError) {
    return err.message;
  }
  if (err instanceof Error && err.message.trim().length > 0) {
    return err.message;
  }
  return 'Terjadi kesalahan saat memproses pembayaran. Silakan coba lagi.';
}
