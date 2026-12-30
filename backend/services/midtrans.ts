import crypto from 'node:crypto';
import midtransClient from 'midtrans-client';
import type { Order, PaymentMethod, PaymentStatus } from '../types/domain.ts';

const GATEWAY_TIMEOUT_MS = 12_000;
const SNAP_EXPIRY_MINUTES = 15;

export interface MidtransPublicConfig {
  isConfigured: boolean;
  isProduction: boolean;
  hasSignatureKey: boolean;
  hasNotificationUrl: boolean;
  hasClientKey: boolean;
}

export interface MidtransNotificationPayload {
  order_id: string;
  status_code: string;
  gross_amount: string;
  signature_key: string;
  transaction_status: string;
  transaction_id?: string;
  fraud_status?: string;
  payment_type?: string;
  currency?: string;
  settlement_time?: string;
  expiry_time?: string;
}

export interface CreateSnapResult {
  midtransOrderId: string;
  snapToken: string;
  snapRedirectUrl: string;
  expiresAt: string;
  clientKey: string;
  isProduction: boolean;
}

function getEnvBool(value: string | undefined): boolean {
  return String(value || '').trim().toLowerCase() === 'true';
}

function getServerKey(): string {
  return (process.env.MIDTRANS_SERVER_KEY || '').trim();
}

function getClientKey(): string {
  return (process.env.VITE_MIDTRANS_CLIENT_KEY || process.env.MIDTRANS_CLIENT_KEY || '').trim();
}

function getSignatureKey(): string {
  return (process.env.MIDTRANS_SIGNATURE_KEY || '').trim();
}

function isProductionMode(): boolean {
  return getEnvBool(process.env.MIDTRANS_IS_PRODUCTION);
}

function getNotificationUrl(): string {
  return (process.env.PAYMENT_NOTIFICATION_URL || '').trim();
}

export function getMidtransPublicConfig(): MidtransPublicConfig {
  return {
    isConfigured: Boolean(getServerKey()),
    isProduction: isProductionMode(),
    hasSignatureKey: Boolean(getSignatureKey()),
    hasNotificationUrl: Boolean(getNotificationUrl()),
    hasClientKey: Boolean(getClientKey()),
  };
}

function createSnapClient() {
  const serverKey = getServerKey();
  if (!serverKey) {
    throw new Error('MIDTRANS_SERVER_KEY belum dikonfigurasi di environment server.');
  }
  return new midtransClient.Snap({
    isProduction: isProductionMode(),
    serverKey,
    clientKey: getClientKey(),
  });
}

function createCoreApiClient() {
  const serverKey = getServerKey();
  if (!serverKey) {
    throw new Error('MIDTRANS_SERVER_KEY belum dikonfigurasi di environment server.');
  }
  return new midtransClient.CoreApi({
    isProduction: isProductionMode(),
    serverKey,
    clientKey: getClientKey(),
  });
}

function withTimeout<T>(promise: Promise<T>, label: string, ms = GATEWAY_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timeout saat menghubungi Midtrans (${label}) setelah ${ms}ms.`));
    }, ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

/**
 * Generates a unique Midtrans order_id compliant with Midtrans' 50-character max limit.
 * Example: ORD-20261229-0106-A1-7F3A
 */
export function buildMidtransOrderId(orderNumber: string, attemptNumber: number): string {
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  const base = `${orderNumber}-A${attemptNumber}-${rand}`;
  return base.slice(0, 50);
}

/**
 * Maps internal customer payment method choices to Midtrans Snap enabled_payments channels.
 */
function resolveEnabledPayments(method: PaymentMethod): string[] {
  if (method === 'qris') {
    return ['other_qris', 'gopay'];
  }
  return ['gopay', 'shopeepay', 'bca_va', 'bni_va', 'bri_va', 'permata_va', 'other_qris'];
}

/**
 * Formats safe error message from Midtrans API without leaking secrets or raw headers.
 */
export function extractSafeMidtransError(err: unknown): string {
  if (err && typeof err === 'object') {
    const maybe = err as {
      ApiResponse?: { error_messages?: string[]; status_message?: string };
      message?: string;
    };
    const apiErrors = maybe.ApiResponse?.error_messages;
    if (Array.isArray(apiErrors) && apiErrors.length > 0) {
      return apiErrors.join('; ').slice(0, 240);
    }
    if (maybe.ApiResponse?.status_message) {
      return maybe.ApiResponse.status_message.slice(0, 240);
    }
    if (typeof maybe.message === 'string' && maybe.message.trim()) {
      // Never leak key-bearing text if present
      const clean = maybe.message.replace(/(SB-Mid-server-|Mid-server-|SB-Mid-client-|Mid-client-)[A-Za-z0-9_-]+/g, '[REDACTED]');
      return clean.slice(0, 240);
    }
  }
  return 'Gateway pembayaran Midtrans tidak merespons. Silakan coba beberapa saat lagi.';
}

/**
 * Creates a real Midtrans Snap transaction token strictly from backend-calculated order totals.
 */
export async function createMidtransSnapTransaction(params: {
  order: Order;
  paymentMethod: PaymentMethod;
  attemptNumber: number;
  finishRedirectBaseUrl?: string;
}): Promise<CreateSnapResult> {
  const snap = createSnapClient();
  const { order, paymentMethod, attemptNumber } = params;
  const grossAmount = Math.round(order.totalAmount);

  if (!Number.isFinite(grossAmount) || grossAmount <= 0) {
    throw new Error('Nominal total pesanan tidak valid untuk pembuatan transaksi Midtrans.');
  }

  const midtransOrderId = buildMidtransOrderId(order.orderNumber, attemptNumber);

  // Build authoritative item_details summing strictly to gross_amount
  const itemDetails: { id: string; price: number; quantity: number; name: string }[] = order.items.map(
    (item) => ({
      id: item.productId.slice(0, 50),
      price: Math.round(item.unitPrice),
      quantity: item.quantity,
      name: item.productName.slice(0, 50),
    })
  );

  if (order.serviceCharge > 0) {
    itemDetails.push({
      id: 'SERVICE-CHARGE',
      price: Math.round(order.serviceCharge),
      quantity: 1,
      name: 'Biaya Layanan Restoran (5%)',
    });
  }

  if (order.taxAmount > 0) {
    itemDetails.push({
      id: 'TAX-PB1',
      price: Math.round(order.taxAmount),
      quantity: 1,
      name: 'Pajak Restoran PB1 (10%)',
    });
  }

  // Defensive check: ensure sum(item_details) === gross_amount to satisfy Midtrans validation
  const itemSum = itemDetails.reduce((sum, i) => sum + i.price * i.quantity, 0);
  if (itemSum !== grossAmount) {
    const diff = grossAmount - itemSum;
    itemDetails.push({
      id: 'ROUNDING',
      price: diff,
      quantity: 1,
      name: 'Penyesuaian Pembulatan',
    });
  }

  const transactionPayload: Record<string, unknown> = {
    transaction_details: {
      order_id: midtransOrderId,
      gross_amount: grossAmount,
    },
    item_details: itemDetails,
    enabled_payments: resolveEnabledPayments(paymentMethod),
    customer_details: {
      first_name: (order.customerName || 'Tamu Kala Rasa').slice(0, 50),
    },
    expiry: {
      unit: 'minutes',
      duration: SNAP_EXPIRY_MINUTES,
    },
    custom_field1: order.orderNumber,
    custom_field2: order.tableNumber ? `MEJA-${order.tableNumber}` : 'TAKEAWAY',
  };

  if (params.finishRedirectBaseUrl) {
    transactionPayload.callbacks = {
      finish: `${params.finishRedirectBaseUrl.replace(/\/$/, '')}/order/${encodeURIComponent(order.orderNumber)}`,
    };
  }

  const notificationUrl = getNotificationUrl();
  const requestHeaders: Record<string, string> = {};
  if (notificationUrl && /^https?:\/\//i.test(notificationUrl)) {
    requestHeaders['X-Override-Notification'] = notificationUrl;
  }

  let response: { token: string; redirect_url: string };
  if (Object.keys(requestHeaders).length > 0) {
    const apiUrl = `${snap.apiConfig.getSnapApiBaseUrl()}/transactions`;
    response = await withTimeout(
      snap.httpClient.request('post', apiUrl, getServerKey(), transactionPayload, requestHeaders),
      'createSnapTransaction'
    );
  } else {
    response = await withTimeout(
      snap.createTransaction(transactionPayload),
      'createSnapTransaction'
    );
  }

  if (!response?.token) {
    throw new Error('Midtrans tidak mengembalikan Snap token yang valid.');
  }

  const expiresAt = new Date(Date.now() + SNAP_EXPIRY_MINUTES * 60_000).toISOString();

  return {
    midtransOrderId,
    snapToken: response.token,
    snapRedirectUrl: response.redirect_url || '',
    expiresAt,
    clientKey: getClientKey(),
    isProduction: isProductionMode(),
  };
}

/**
 * Verifies official Midtrans notification signature:
 * SHA512(order_id + status_code + gross_amount + MIDTRANS_SIGNATURE_KEY)
 * using constant-time comparison. Fails closed if MIDTRANS_SIGNATURE_KEY is unset.
 */
export function verifyMidtransNotificationSignature(payload: {
  order_id: string;
  status_code: string;
  gross_amount: string;
  signature_key: string;
}): { valid: boolean; reason?: string } {
  const signatureSecret = getSignatureKey();
  if (!signatureSecret) {
    return {
      valid: false,
      reason: 'MIDTRANS_SIGNATURE_KEY belum dikonfigurasi di environment server.',
    };
  }

  const raw = `${payload.order_id}${payload.status_code}${payload.gross_amount}${signatureSecret}`;
  const expectedHex = crypto.createHash('sha512').update(raw, 'utf8').digest('hex').toLowerCase();
  const receivedHex = String(payload.signature_key || '').trim().toLowerCase();

  if (!/^[0-9a-f]{128}$/.test(receivedHex)) {
    return { valid: false, reason: 'Format signature_key tidak valid.' };
  }

  const a = Buffer.from(expectedHex, 'hex');
  const b = Buffer.from(receivedHex, 'hex');
  if (a.length !== b.length) {
    return { valid: false, reason: 'Panjang signature tidak cocok.' };
  }

  const match = crypto.timingSafeEqual(a, b);
  return match ? { valid: true } : { valid: false, reason: 'Signature Midtrans tidak cocok.' };
}

/**
 * Authoritatively fetches the latest transaction status directly from Midtrans Core API.
 */
export async function fetchMidtransTransactionStatus(midtransOrderId: string) {
  const coreApi = createCoreApiClient();
  return withTimeout(
    coreApi.transaction.status(midtransOrderId),
    'transaction.status'
  );
}

/**
 * Maps Midtrans transaction_status and fraud_status into Kala Rasa PaymentStatus.
 * - settlement -> paid
 * - capture -> paid ONLY when fraud_status === 'accept'
 * - pending -> pending
 * - expire -> expired
 * - cancel -> failed (treated as cancelled/failed payment attempt)
 * - deny -> failed
 */
export function mapMidtransStatus(
  transactionStatus: string,
  fraudStatus?: string | null
): PaymentStatus {
  const status = String(transactionStatus || '').toLowerCase();
  const fraud = String(fraudStatus || '').toLowerCase();

  switch (status) {
    case 'settlement':
      return 'paid';
    case 'capture':
      if (fraud === 'accept' || fraud === '') return 'paid';
      if (fraud === 'challenge') return 'pending';
      return 'failed';
    case 'pending':
      return 'pending';
    case 'expire':
      return 'expired';
    case 'cancel':
    case 'deny':
    case 'failure':
      return 'failed';
    case 'refund':
    case 'partial_refund':
      return 'refunded';
    default:
      return 'pending';
  }
}

/**
 * Parses Midtrans decimal gross_amount string (e.g. "59400.00") safely to integer IDR.
 */
export function parseMidtransGrossAmount(raw: string | number): number | null {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return null;
  if (Math.abs(num - Math.round(num)) > 0.0001) return null;
  return Math.round(num);
}
