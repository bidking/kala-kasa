import type {
  OrderSource,
  OrderStatus,
  OrderType,
  PaymentMethod,
  PaymentStatus,
  TableStatus,
  UserRole,
} from '../types/domain';

export function formatRupiah(amount: number): string {
  return `Rp ${Math.round(amount).toLocaleString('id-ID')}`;
}

export function formatDateTime(iso: string): string {
  const dt = new Date(iso);
  return dt.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function elapsedMinutes(iso: string, nowMs = Date.now()): number {
  return Math.max(0, Math.floor((nowMs - new Date(iso).getTime()) / 60_000));
}

export function formatElapsed(iso: string, nowMs = Date.now()): string {
  const totalSec = Math.max(0, Math.floor((nowMs - new Date(iso).getTime()) / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const ORDER_STATUS_META: Record<
  OrderStatus,
  { label: string; tone: 'neutral' | 'brand' | 'amber' | 'crimson' }
> = {
  awaiting_payment: { label: 'Menunggu Bayar', tone: 'amber' },
  paid: { label: 'Terbayar', tone: 'brand' },
  pending: { label: 'Antrean Baru', tone: 'amber' },
  processing: { label: 'Sedang Diproses', tone: 'neutral' },
  ready: { label: 'Siap Disajikan', tone: 'brand' },
  delivering: { label: 'Sedang Diantar', tone: 'brand' },
  completed: { label: 'Selesai', tone: 'brand' },
  cancelled: { label: 'Dibatalkan', tone: 'crimson' },
  refunded: { label: 'Dikembalikan', tone: 'crimson' },
};

export const PAYMENT_STATUS_META: Record<
  PaymentStatus,
  { label: string; tone: 'neutral' | 'brand' | 'amber' | 'crimson' }
> = {
  unpaid: { label: 'Belum Dibayar', tone: 'neutral' },
  pending: { label: 'Menunggu Konfirmasi', tone: 'amber' },
  paid: { label: 'Lunas', tone: 'brand' },
  failed: { label: 'Gagal', tone: 'crimson' },
  expired: { label: 'Kedaluwarsa', tone: 'crimson' },
  refunded: { label: 'Refund', tone: 'crimson' },
};

export const TABLE_STATUS_META: Record<
  TableStatus,
  { label: string; tone: 'neutral' | 'brand' | 'amber' | 'crimson' }
> = {
  available: { label: 'Tersedia', tone: 'brand' },
  occupied: { label: 'Terisi', tone: 'amber' },
  reserved: { label: 'Reservasi', tone: 'neutral' },
  inactive: { label: 'Nonaktif', tone: 'crimson' },
};

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  qris: 'QRIS',
  ewallet: 'E-Wallet / VA',
  cash: 'Tunai',
  card: 'Kartu Debit / Kredit',
};

export const ORDER_SOURCE_LABEL: Record<OrderSource, string> = {
  qr: 'QR Meja',
  cashier: 'POS Kasir',
};

export const ORDER_TYPE_LABEL: Record<OrderType, string> = {
  dine_in: 'Makan di Tempat',
  takeaway: 'Bawa Pulang',
};

export const ROLE_LABEL: Record<UserRole, string> = {
  admin: 'Admin',
  waiter: 'Pelayan / Kasir',
  kitchen: 'Staf Dapur',
};

export function cn(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(' ');
}
