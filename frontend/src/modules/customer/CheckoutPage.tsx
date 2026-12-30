import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import axios from 'axios';
import {
  AlertTriangle,
  ArrowLeft,
  Clock,
  ExternalLink,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import type { Order, Payment, PaymentMethod, PublicSnapPayload } from '../../types/domain';
import { extractApiError, restaurantApi } from '../../services/api';
import { realtimeService } from '../../services/realtime';
import {
  isSafeMidtransRedirectUrl,
  openMidtransSnap,
} from '../../services/midtransSnap';
import { useCartStore } from '../../stores/useCartStore';
import { useToastStore } from '../../stores/useToastStore';
import { cn, formatRupiah } from '../../utils/format';
import { Button } from '../../components/common/Button';
import { Input } from '../../components/common/Field';

function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `idem-${crypto.randomUUID()}`;
  }
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

type PaymentUiState = 'idle' | 'waiting' | 'verifying' | 'failed' | 'expired';

export const CustomerCheckoutPage: React.FC = () => {
  const navigate = useNavigate();
  const pushToast = useToastStore((s) => s.push);
  const {
    tableToken,
    tableName,
    items,
    orderNotes,
    customerName,
    setCustomerName,
    clearCart,
    getSubtotal,
  } = useCartStore();

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('qris');
  const [submitting, setSubmitting] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Midtrans Snap state
  const [pendingOrder, setPendingOrder] = useState<Order | null>(null);
  const [pendingPayment, setPendingPayment] = useState<Payment | null>(null);
  const [activeSnap, setActiveSnap] = useState<PublicSnapPayload | null>(null);
  const [paymentState, setPaymentState] = useState<PaymentUiState>('idle');
  const [remainingSec, setRemainingSec] = useState(900);
  const [snapOpenedOnce, setSnapOpenedOnce] = useState(false);

  // Stable idempotency key per checkout session; reset if cart contents change
  const cartFingerprint = useMemo(
    () =>
      JSON.stringify({
        tableToken,
        paymentMethod,
        items: items.map((i) => [i.productId, i.quantity, i.notes]),
      }),
    [tableToken, paymentMethod, items]
  );
  const idempotencyKeyRef = useRef<string>(generateIdempotencyKey());
  const prevFingerprintRef = useRef<string>(cartFingerprint);
  const hasNavigatedRef = useRef(false);

  useEffect(() => {
    if (prevFingerprintRef.current !== cartFingerprint && paymentState === 'idle') {
      prevFingerprintRef.current = cartFingerprint;
      idempotencyKeyRef.current = generateIdempotencyKey();
    }
  }, [cartFingerprint, paymentState]);

  const confirmOrderAndNavigate = useCallback(
    (order: Order) => {
      if (hasNavigatedRef.current) return;
      if (order.paymentStatus !== 'paid' || order.orderStatus === 'awaiting_payment') {
        return;
      }
      hasNavigatedRef.current = true;
      clearCart();
      pushToast({
        title: 'Pembayaran tervalidasi!',
        description: `Nomor antrean Anda: ${order.queueNumber}`,
        tone: 'success',
      });
      navigate(`/order/${order.orderNumber}`, { replace: true });
    },
    [clearCart, navigate, pushToast]
  );

  // Authoritative backend status check (never trusts frontend callbacks as proof)
  const checkOrderStatus = useCallback(
    async (orderNumber: string, showSpinner = false) => {
      if (showSpinner) setActionLoading(true);
      try {
        const latest = await restaurantApi.getOrderByNumber(orderNumber);
        setPendingOrder(latest);
        if (latest.payment) {
          setPendingPayment(latest.payment);
        }
        if (latest.paymentStatus === 'paid' && latest.orderStatus !== 'awaiting_payment') {
          confirmOrderAndNavigate(latest);
          return latest;
        }
        if (latest.paymentStatus === 'expired') {
          setPaymentState('expired');
          setStatusNotice(null);
        } else if (latest.paymentStatus === 'failed') {
          setPaymentState('failed');
          setStatusNotice(null);
        } else if (latest.orderStatus === 'cancelled') {
          setPendingOrder(null);
          setPendingPayment(null);
          setActiveSnap(null);
          setPaymentState('idle');
          idempotencyKeyRef.current = generateIdempotencyKey();
        }
        return latest;
      } catch (err) {
        if (showSpinner) {
          setError(extractApiError(err, 'Gagal memeriksa status pembayaran.'));
        }
        return null;
      } finally {
        if (showSpinner) setActionLoading(false);
      }
    },
    [confirmOrderAndNavigate]
  );

  // Listen to WebSocket updates for this pending order
  useEffect(() => {
    if (!pendingOrder?.orderNumber) return;
    return realtimeService.subscribe((evt) => {
      if (evt.payload.orderNumber !== pendingOrder.orderNumber) return;
      if (evt.payload.order) {
        const updated = evt.payload.order;
        setPendingOrder(updated);
        if (updated.payment) setPendingPayment(updated.payment);
        if (updated.paymentStatus === 'paid' && updated.orderStatus !== 'awaiting_payment') {
          confirmOrderAndNavigate(updated);
        } else if (updated.paymentStatus === 'failed') {
          setPaymentState('failed');
        } else if (updated.paymentStatus === 'expired') {
          setPaymentState('expired');
        }
      } else if (evt.event === 'PaymentConfirmed') {
        void checkOrderStatus(pendingOrder.orderNumber);
      }
    });
  }, [pendingOrder?.orderNumber, confirmOrderAndNavigate, checkOrderStatus]);

  // Poll authoritative backend order status every 3s while awaiting webhook confirmation
  useEffect(() => {
    if (
      !pendingOrder?.orderNumber ||
      (paymentState !== 'waiting' && paymentState !== 'verifying')
    ) {
      return;
    }
    const poll = window.setInterval(() => {
      void checkOrderStatus(pendingOrder.orderNumber);
    }, 3000);
    return () => window.clearInterval(poll);
  }, [pendingOrder?.orderNumber, paymentState, checkOrderStatus]);

  // Countdown timer synced to Midtrans expiry timestamp
  useEffect(() => {
    const expiresAt = activeSnap?.expiresAt || pendingPayment?.expiresAt;
    if ((paymentState !== 'waiting' && paymentState !== 'verifying') || !expiresAt) {
      return;
    }
    const updateRemaining = () => {
      const diff = Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000));
      setRemainingSec(diff);
      if (diff === 0 && pendingOrder?.orderNumber) {
        void checkOrderStatus(pendingOrder.orderNumber);
        setPaymentState('expired');
      }
    };
    updateRemaining();
    const timer = window.setInterval(updateRemaining, 1000);
    return () => window.clearInterval(timer);
  }, [paymentState, activeSnap?.expiresAt, pendingPayment?.expiresAt, pendingOrder?.orderNumber, checkOrderStatus]);

  const launchSnapPopup = useCallback(
    async (snap: PublicSnapPayload, orderNumber: string) => {
      const publicClientKey =
        snap.clientKey || (import.meta.env.VITE_MIDTRANS_CLIENT_KEY as string | undefined) || '';
      const envIsProduction =
        snap.isProduction ??
        String(import.meta.env.VITE_MIDTRANS_IS_PRODUCTION || '').toLowerCase() === 'true';

      setError(null);
      setSnapOpenedOnce(true);

      try {
        await openMidtransSnap({
          token: snap.token,
          clientKey: publicClientKey,
          isProduction: envIsProduction,
          callbacks: {
            onSuccess: () => {
              // Informational only: never treat onSuccess as proof of payment.
              setPaymentState('verifying');
              setStatusNotice(
                'Pembayaran sedang diverifikasi oleh server melalui webhook resmi Midtrans...'
              );
              void checkOrderStatus(orderNumber);
            },
            onPending: () => {
              setPaymentState('waiting');
              setStatusNotice(
                'Menunggu Anda menyelesaikan pembayaran QRIS. Status akan diperbarui otomatis setelah terkonfirmasi.'
              );
              void checkOrderStatus(orderNumber);
            },
            onError: () => {
              setPaymentState('verifying');
              setStatusNotice(
                'Midtrans melaporkan kendala pada proses pembayaran. Memeriksa status terbaru dari server...'
              );
              void checkOrderStatus(orderNumber);
            },
            onClose: () => {
              setPaymentState('waiting');
              setStatusNotice(
                'Jendela pembayaran ditutup. Jika Anda sudah membayar, tunggu beberapa saat untuk konfirmasi webhook atau buka ulang pembayaran.'
              );
              void checkOrderStatus(orderNumber);
            },
          },
        });
      } catch (err) {
        const msg = extractApiError(
          err,
          'Jendela Midtrans Snap gagal dimuat. Gunakan tombol halaman pembayaran Midtrans di bawah.'
        );
        setError(msg);
      }
    },
    [checkOrderStatus]
  );

  const subtotal = getSubtotal();
  const serviceCharge = Math.round(subtotal * 0.05);
  const tax = Math.round((subtotal + serviceCharge) * 0.1);
  const estimatedTotal = subtotal + serviceCharge + tax;

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tableToken || items.length === 0) {
      setError('Keranjang kosong atau meja belum terdeteksi.');
      return;
    }
    setSubmitting(true);
    setError(null);
    setStatusNotice(null);
    hasNavigatedRef.current = false;

    try {
      const { order, payment, snap } = await restaurantApi.createOrder({
        source: 'qr',
        orderType: 'dine_in',
        tableToken,
        customerName: customerName.trim() || undefined,
        notes: orderNotes,
        paymentMethod,
        idempotencyKey: idempotencyKeyRef.current,
        items: items.map((i) => ({
          productId: i.productId,
          quantity: i.quantity,
          notes: i.notes,
        })),
      });

      setPendingOrder(order);
      setPendingPayment(payment);
      setActiveSnap(snap);

      if (order.paymentStatus === 'paid' && order.orderStatus !== 'awaiting_payment') {
        confirmOrderAndNavigate(order);
        return;
      }

      if (snap) {
        const diff = snap.expiresAt
          ? Math.max(0, Math.floor((new Date(snap.expiresAt).getTime() - Date.now()) / 1000))
          : 900;
        setRemainingSec(diff);
        setPaymentState('waiting');
        setStatusNotice(
          'Pilih QRIS pada jendela Midtrans untuk menyelesaikan pembayaran. Pesanan dikirim ke dapur setelah webhook resmi terverifikasi.'
        );
        await launchSnapPopup(snap, order.orderNumber);
      } else {
        setPaymentState('failed');
        setError('Sesi pembayaran Midtrans belum tersedia. Silakan coba bayar ulang.');
      }
    } catch (err) {
      // Backend returns 502 with saved { order, payment } when Snap creation fails,
      // allowing retry without duplicating the order.
      if (axios.isAxiosError(err)) {
        const data = err.response?.data as
          | { message?: string; order?: Order; payment?: Payment }
          | undefined;
        if (data?.order && data?.payment) {
          setPendingOrder(data.order);
          setPendingPayment(data.payment);
          setActiveSnap(null);
          setPaymentState('failed');
          setError(
            data.message ||
              'Gagal membuat sesi pembayaran Midtrans. Pesanan Anda tersimpan dan dapat dicoba bayar ulang.'
          );
          return;
        }
      }
      setError(extractApiError(err, 'Gagal membuat transaksi pembayaran.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetryPayment = async () => {
    if (!pendingOrder) return;
    setActionLoading(true);
    setError(null);
    setStatusNotice(null);
    try {
      const result = await restaurantApi.retryOrderPayment(pendingOrder.orderNumber, paymentMethod);
      setPendingOrder(result.order);
      setPendingPayment(result.payment);
      setActiveSnap(result.snap);

      if (
        result.alreadyPaid ||
        (result.order.paymentStatus === 'paid' &&
          result.order.orderStatus !== 'awaiting_payment')
      ) {
        confirmOrderAndNavigate(result.order);
        return;
      }

      if (result.snap) {
        const diff = result.snap.expiresAt
          ? Math.max(
              0,
              Math.floor((new Date(result.snap.expiresAt).getTime() - Date.now()) / 1000)
            )
          : 900;
        setRemainingSec(diff);
        setPaymentState('waiting');
        setStatusNotice('Sesi pembayaran Midtrans baru telah dibuat. Silakan lanjutkan pembayaran.');
        await launchSnapPopup(result.snap, result.order.orderNumber);
      } else {
        setPaymentState('failed');
        setError(result.message || 'Sesi pembayaran baru belum berhasil dibuat.');
      }
    } catch (err) {
      setError(extractApiError(err, 'Gagal memulai ulang pembayaran Midtrans.'));
    } finally {
      setActionLoading(false);
    }
  };

  const handleCancelTransaction = async () => {
    if (!pendingOrder) return;
    setActionLoading(true);
    setError(null);
    try {
      await restaurantApi.cancelOrderPayment(pendingOrder.id);
      setPendingOrder(null);
      setPendingPayment(null);
      setActiveSnap(null);
      setPaymentState('idle');
      setStatusNotice(null);
      idempotencyKeyRef.current = generateIdempotencyKey();
      pushToast({
        title: 'Transaksi dibatalkan',
        description: 'Tidak ada pesanan aktif yang dikirim ke dapur.',
        tone: 'neutral',
      });
      navigate(tableToken ? `/menu/${tableToken}` : '/');
    } catch (err) {
      setError(extractApiError(err, 'Tidak dapat membatalkan transaksi ini.'));
    } finally {
      setActionLoading(false);
    }
  };

  const mm = String(Math.floor(remainingSec / 60)).padStart(2, '0');
  const ss = String(remainingSec % 60).padStart(2, '0');
  const safeRedirectUrl =
    activeSnap?.redirectUrl && isSafeMidtransRedirectUrl(activeSnap.redirectUrl)
      ? activeSnap.redirectUrl
      : null;

  if (!tableToken && !pendingOrder) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F7F5] p-6">
        <div className="max-w-sm rounded-xl border border-[#E6E5E0] bg-white p-6 text-center">
          <p className="text-sm font-medium text-[#18181B]">Sesi meja tidak ditemukan</p>
          <p className="mt-1 text-xs text-[#63635E]">
            Silakan scan QR Code pada meja terlebih dahulu.
          </p>
          <Button className="mt-4" onClick={() => navigate('/')}>
            Kembali ke Beranda
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F7F7F5] pb-16 text-[#18181B]">
      <header className="sticky top-0 z-20 border-b border-[#E6E5E0] bg-white">
        <div className="mx-auto flex h-14 max-w-2xl items-center justify-between px-4 sm:px-6">
          {paymentState === 'idle' ? (
            <Link
              to="/cart"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[#52524E] hover:text-[#18181B]"
            >
              <ArrowLeft className="h-4 w-4" />
              Keranjang
            </Link>
          ) : (
            <span className="font-mono text-xs text-[#63635E]">
              Invoice {pendingPayment?.invoiceNumber}
            </span>
          )}
          <span className="text-sm font-semibold">Pembayaran</span>
          <span className="text-xs font-medium text-[#0F5C4A]">
            {tableName || (pendingOrder?.tableNumber ? `Meja ${pendingOrder.tableNumber}` : '')}
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 pt-6 sm:px-6">
        {/* Authoritative Midtrans Snap payment waiting / verifying / failure state */}
        {paymentState !== 'idle' && pendingOrder && pendingPayment ? (
          <div className="rounded-2xl border border-[#E6E5E0] bg-white p-6 text-center sm:p-8">
            {paymentState === 'waiting' || paymentState === 'verifying' ? (
              <>
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#FEF3C7] text-[#B45309]">
                  <Clock className="h-6 w-6" />
                </div>
                <p className="text-xs font-medium text-[#B45309]">
                  {paymentState === 'verifying'
                    ? 'Memverifikasi Pembayaran dengan Server'
                    : 'Menunggu Pembayaran Midtrans'}{' '}
                  ·{' '}
                  <span className="font-mono tabular-nums">
                    {mm}:{ss}
                  </span>
                </p>
                <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#18181B]">
                  Selesaikan Pembayaran{' '}
                  {pendingPayment.method === 'qris' ? 'QRIS' : 'E-Wallet'}
                </h1>
                <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#0F5C4A]">
                  {formatRupiah(pendingOrder.totalAmount)}
                </p>

                <div className="mx-auto mt-5 max-w-md rounded-xl border border-[#E6E5E0] bg-[#F7F7F5] p-4 text-left text-xs text-[#52524E]">
                  <div className="flex justify-between gap-2 py-1">
                    <span>Nomor Pesanan</span>
                    <span className="font-mono font-medium text-[#18181B]">
                      {pendingOrder.orderNumber}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2 py-1">
                    <span>Referensi Midtrans</span>
                    <span className="truncate font-mono font-medium text-[#18181B]">
                      {pendingPayment.midtransOrderId || '-'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2 py-1">
                    <span>Status Server</span>
                    <span className="font-medium text-[#B45309]">Menunggu konfirmasi webhook</span>
                  </div>
                </div>

                {statusNotice && (
                  <p className="mx-auto mt-4 max-w-md text-xs leading-relaxed text-[#63635E]">
                    {statusNotice}
                  </p>
                )}

                {error && (
                  <div className="mx-auto mt-4 max-w-md rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]">
                    {error}
                  </div>
                )}

                <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
                  {activeSnap && (
                    <Button
                      onClick={() => void launchSnapPopup(activeSnap, pendingOrder.orderNumber)}
                      disabled={actionLoading}
                    >
                      <QrCode className="h-4 w-4" />
                      {snapOpenedOnce ? 'Buka Ulang Pembayaran' : 'Buka Pembayaran Midtrans'}
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    loading={actionLoading}
                    onClick={() => void checkOrderStatus(pendingOrder.orderNumber, true)}
                  >
                    <RefreshCw className="h-4 w-4" />
                    Cek Status Pembayaran
                  </Button>
                </div>

                {safeRedirectUrl && (
                  <div className="mt-3">
                    <a
                      href={safeRedirectUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0F5C4A] hover:underline"
                    >
                      Buka Halaman Pembayaran Midtrans di Tab Baru
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                )}

                <div className="mt-5 flex items-center justify-center gap-1.5 text-[11px] text-[#63635E]">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#0F5C4A]" />
                  <span>
                    Pesanan hanya masuk ke antrean dapur setelah webhook Midtrans tervalidasi.
                  </span>
                </div>

                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={handleCancelTransaction}
                  className="mt-4 cursor-pointer text-xs font-medium text-[#63635E] hover:text-[#991B1B]"
                >
                  Batalkan transaksi ini
                </button>
              </>
            ) : (
              <>
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#FEE2E2] text-[#991B1B]">
                  <AlertTriangle className="h-6 w-6" />
                </div>
                <h1 className="text-xl font-bold text-[#18181B]">
                  {paymentState === 'expired' ? 'Pembayaran Kedaluwarsa' : 'Pembayaran Gagal'}
                </h1>
                <p className="mx-auto mt-2 max-w-sm text-sm text-[#63635E]">
                  Tidak ada pesanan aktif yang diteruskan ke dapur. Anda dapat membuat sesi
                  pembayaran baru untuk pesanan{' '}
                  <span className="font-mono font-medium text-[#18181B]">
                    {pendingOrder.orderNumber}
                  </span>{' '}
                  tanpa menggandakan pesanan.
                </p>
                {error && (
                  <div className="mx-auto mt-4 max-w-md rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]">
                    {error}
                  </div>
                )}
                <div className="mt-6 flex flex-col justify-center gap-2.5 sm:flex-row">
                  <Button loading={actionLoading} onClick={handleRetryPayment}>
                    Coba Bayar Ulang ({formatRupiah(pendingOrder.totalAmount)})
                  </Button>
                  <Button
                    variant="outline"
                    disabled={actionLoading}
                    onClick={handleCancelTransaction}
                  >
                    Batalkan Transaksi
                  </Button>
                </div>
              </>
            )}
          </div>
        ) : (
          <form onSubmit={handleCreateOrder} className="space-y-6">
            <div className="rounded-xl border border-[#E6E5E0] bg-white p-5">
              <h1 className="text-base font-semibold text-[#18181B]">Data Pemesan</h1>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <Input
                  label="Nama Pemesan"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Contoh: Nadia"
                  required
                />
                <Input
                  label="Identitas Meja (QR Terkunci)"
                  value={tableName || ''}
                  disabled
                />
              </div>
            </div>

            <div className="rounded-xl border border-[#E6E5E0] bg-white p-5">
              <h2 className="text-base font-semibold text-[#18181B]">Pilih Metode Pembayaran</h2>
              <p className="mt-1 text-xs text-[#63635E]">
                Diproses aman melalui Midtrans Snap. Nominal final dihitung otomatis oleh server.
              </p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {[
                  {
                    id: 'qris' as PaymentMethod,
                    title: 'QRIS Instan',
                    desc: 'Scan melalui mobile banking atau dompet digital mana saja.',
                    icon: QrCode,
                  },
                  {
                    id: 'ewallet' as PaymentMethod,
                    title: 'E-Wallet / Virtual Account',
                    desc: 'GoPay, ShopeePay, atau transfer bank melalui Midtrans.',
                    icon: Smartphone,
                  },
                ].map((method) => {
                  const Icon = method.icon;
                  const active = paymentMethod === method.id;
                  return (
                    <button
                      key={method.id}
                      type="button"
                      onClick={() => setPaymentMethod(method.id)}
                      className={cn(
                        'flex cursor-pointer items-start gap-3 rounded-xl border p-4 text-left transition-colors',
                        active
                          ? 'border-[#0F5C4A] bg-[#E6F4F0]/50'
                          : 'border-[#E6E5E0] bg-white hover:border-[#CBC9C1]'
                      )}
                    >
                      <div
                        className={cn(
                          'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
                          active ? 'bg-[#0F5C4A] text-white' : 'bg-[#F7F7F5] text-[#52524E]'
                        )}
                      >
                        <Icon className="h-4 w-4" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-[#18181B]">{method.title}</p>
                        <p className="mt-0.5 text-xs text-[#63635E]">{method.desc}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-[#E6E5E0] bg-white p-5">
              <h2 className="text-base font-semibold text-[#18181B]">Ringkasan Pesanan</h2>
              <ul className="mt-3 divide-y divide-[#F0EFEA] text-sm">
                {items.map((item) => (
                  <li
                    key={`${item.productId}-${item.notes}`}
                    className="flex justify-between gap-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <span className="font-medium text-[#18181B]">
                        {item.quantity}x {item.name}
                      </span>
                      {item.notes && (
                        <p className="text-xs text-[#63635E]">Catatan: {item.notes}</p>
                      )}
                    </div>
                    <span className="shrink-0 font-mono tabular-nums text-[#18181B]">
                      {formatRupiah(item.price * item.quantity)}
                    </span>
                  </li>
                ))}
              </ul>
              <dl className="mt-3 space-y-1.5 border-t border-[#E6E5E0] pt-3 text-sm">
                <div className="flex justify-between text-[#63635E]">
                  <dt>Subtotal</dt>
                  <dd className="font-mono tabular-nums">{formatRupiah(subtotal)}</dd>
                </div>
                <div className="flex justify-between text-[#63635E]">
                  <dt>Biaya Layanan (5%)</dt>
                  <dd className="font-mono tabular-nums">{formatRupiah(serviceCharge)}</dd>
                </div>
                <div className="flex justify-between text-[#63635E]">
                  <dt>PB1 (10%)</dt>
                  <dd className="font-mono tabular-nums">{formatRupiah(tax)}</dd>
                </div>
                <div className="flex justify-between pt-2 text-base font-semibold text-[#18181B]">
                  <dt>Total Tagihan</dt>
                  <dd className="font-mono tabular-nums">{formatRupiah(estimatedTotal)}</dd>
                </div>
              </dl>

              {error && (
                <div className="mt-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]">
                  {error}
                </div>
              )}

              <div className="mt-5">
                <Button type="submit" fullWidth size="lg" loading={submitting}>
                  Bayar {formatRupiah(estimatedTotal)} dengan Midtrans
                </Button>
              </div>
            </div>
          </form>
        )}
      </main>
    </div>
  );
};
