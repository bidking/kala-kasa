export interface SnapTransactionResult {
  order_id?: string;
  transaction_id?: string;
  transaction_status?: string;
  fraud_status?: string;
  payment_type?: string;
  status_code?: string;
  status_message?: string;
  gross_amount?: string;
}

export interface SnapPayCallbacks {
  onSuccess?: (result: SnapTransactionResult) => void;
  onPending?: (result: SnapTransactionResult) => void;
  onError?: (result: SnapTransactionResult) => void;
  onClose?: () => void;
}

interface MidtransSnapGlobal {
  pay: (snapToken: string, callbacks?: SnapPayCallbacks) => void;
  embed?: (snapToken: string, options: { embedId: string } & SnapPayCallbacks) => void;
  hide?: () => void;
}

declare global {
  interface Window {
    snap?: MidtransSnapGlobal;
  }
}

const SANDBOX_SNAP_URL = 'https://app.sandbox.midtrans.com/snap/snap.js';
const PRODUCTION_SNAP_URL = 'https://app.midtrans.com/snap/snap.js';
const SNAP_SCRIPT_ID = 'midtrans-snap-script';

let loadingPromise: Promise<void> | null = null;
let loadedKey: string | null = null;
let loadedEnv: 'sandbox' | 'production' | null = null;

/**
 * Dynamically load Midtrans Snap.js using only the public Client Key.
 * Never pass a Server Key or Signature Secret Key here.
 */
export function loadMidtransSnapScript(
  clientKey: string,
  isProduction: boolean
): Promise<void> {
  const trimmedKey = clientKey.trim();
  if (!trimmedKey) {
    return Promise.reject(
      new Error('VITE_MIDTRANS_CLIENT_KEY belum dikonfigurasi untuk memuat Midtrans Snap.')
    );
  }

  const targetEnv = isProduction ? 'production' : 'sandbox';
  if (window.snap && loadedKey === trimmedKey && loadedEnv === targetEnv) {
    return Promise.resolve();
  }

  if (loadingPromise && loadedKey === trimmedKey && loadedEnv === targetEnv) {
    return loadingPromise;
  }

  // Remove any stale script if environment or client key changed
  const existing = document.getElementById(SNAP_SCRIPT_ID);
  if (existing) {
    existing.remove();
    try {
      delete window.snap;
    } catch {
      window.snap = undefined;
    }
  }

  loadedKey = trimmedKey;
  loadedEnv = targetEnv;

  loadingPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.id = SNAP_SCRIPT_ID;
    script.src = isProduction ? PRODUCTION_SNAP_URL : SANDBOX_SNAP_URL;
    script.async = true;
    script.setAttribute('data-client-key', trimmedKey);

    const timeout = window.setTimeout(() => {
      loadingPromise = null;
      reject(new Error('Waktu memuat Midtrans Snap.js habis. Periksa koneksi internet Anda.'));
    }, 15000);

    script.onload = () => {
      window.clearTimeout(timeout);
      if (window.snap && typeof window.snap.pay === 'function') {
        resolve();
      } else {
        loadingPromise = null;
        reject(new Error('Midtrans Snap.js termuat tetapi objek window.snap tidak tersedia.'));
      }
    };

    script.onerror = () => {
      window.clearTimeout(timeout);
      loadingPromise = null;
      reject(new Error('Gagal memuat script pembayaran Midtrans Snap.js.'));
    };

    document.body.appendChild(script);
  });

  return loadingPromise;
}

export async function openMidtransSnap(options: {
  token: string;
  clientKey: string;
  isProduction: boolean;
  callbacks: SnapPayCallbacks;
}): Promise<void> {
  await loadMidtransSnapScript(options.clientKey, options.isProduction);
  if (!window.snap || typeof window.snap.pay !== 'function') {
    throw new Error('Antarmuka pembayaran Midtrans tidak tersedia.');
  }
  window.snap.pay(options.token, options.callbacks);
}

/**
 * Only permit HTTPS redirect URLs pointing to official Midtrans domains.
 */
export function isSafeMidtransRedirectUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return host === 'midtrans.com' || host.endsWith('.midtrans.com');
  } catch {
    return false;
  }
}
