import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertTriangle, Check, ChefHat, Clock, Receipt, RefreshCw, Truck } from 'lucide-react';
import type { Order, OrderStatus } from '../../types/domain';
import { extractApiError, restaurantApi } from '../../services/api';
import { realtimeService } from '../../services/realtime';
import {
  cn,
  formatDateTime,
  formatRupiah,
  ORDER_STATUS_META,
  PAYMENT_METHOD_LABEL,
  PAYMENT_STATUS_META,
} from '../../utils/format';
import { ErrorState, LoadingState } from '../../components/common/Feedback';
import { StatusLabel } from '../../components/common/StatusBadge';
import { Button } from '../../components/common/Button';

const STEPS: { key: OrderStatus; label: string; desc: string; icon: React.FC<{ className?: string }> }[] = [
  { key: 'pending', label: 'Diterima Dapur', desc: 'Pesanan masuk ke antrean', icon: Clock },
  { key: 'processing', label: 'Sedang Dimasak', desc: 'Tim dapur menyiapkan hidangan', icon: ChefHat },
  { key: 'ready', label: 'Siap Disajikan', desc: 'Menunggu pengantaran pelayan', icon: Check },
  { key: 'delivering', label: 'Sedang Diantar', desc: 'Pesanan menuju meja Anda', icon: Truck },
  { key: 'completed', label: 'Selesai', desc: 'Pesanan telah diterima', icon: Receipt },
];

const ORDER_RANK: Record<OrderStatus, number> = {
  awaiting_payment: -1,
  paid: 0,
  pending: 0,
  processing: 1,
  ready: 2,
  delivering: 3,
  completed: 4,
  cancelled: -2,
  refunded: -2,
};

export const OrderTrackingPage: React.FC = () => {
  const { orderNumber } = useParams<{ orderNumber: string }>();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const loadOrder = useCallback(async (silent = false) => {
    if (!orderNumber) return;
    if (silent) {
      setRefreshing(true);
    } else {
      setLoading(true);
      setError(null);
    }
    try {
      const data = await restaurantApi.getOrderByNumber(orderNumber);
      if (isMountedRef.current) {
        setOrder(data);
        setError(null);
      }
    } catch (err) {
      if (isMountedRef.current && !silent) {
        setError(extractApiError(err, 'Nomor pesanan tidak ditemukan.'));
      }
    } finally {
      if (isMountedRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [orderNumber]);

  useEffect(() => {
    loadOrder(false);
  }, [loadOrder]);

  useEffect(() => {
    if (!orderNumber) return;
    return realtimeService.subscribe((evt) => {
      if (evt.payload.orderNumber === orderNumber && evt.payload.order) {
        setOrder(evt.payload.order);
      }
    });
  }, [orderNumber]);

  // If the customer returns from Midtrans finish redirect before webhook arrives,
  // poll the backend authoritatively until payment settles or fails.
  useEffect(() => {
    if (!order || order.orderStatus !== 'awaiting_payment') return;
    const interval = window.setInterval(() => {
      void loadOrder(true);
    }, 3000);
    return () => window.clearInterval(interval);
  }, [order, loadOrder]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F7F7F5]">
        <LoadingState label="Memuat status pesanan..." className="min-h-screen" />
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F7F5] p-6">
        <div className="w-full max-w-md space-y-4">
          <ErrorState message={error || 'Pesanan tidak ditemukan.'} onRetry={() => loadOrder(false)} />
          <div className="text-center">
            <Link to="/" className="text-sm font-medium text-[#0F5C4A] hover:underline">
              Kembali ke Beranda
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const orderMeta = ORDER_STATUS_META[order.orderStatus];
  const payMeta = PAYMENT_STATUS_META[order.paymentStatus];
  const currentRank = ORDER_RANK[order.orderStatus];
  const isAwaitingPayment = order.orderStatus === 'awaiting_payment';
  const isPaymentFailedOrExpired =
    isAwaitingPayment &&
    (order.paymentStatus === 'failed' || order.paymentStatus === 'expired');

  return (
    <div className="min-h-screen bg-[#F7F7F5] pb-16 text-[#18181B]">
      <header className="sticky top-0 z-20 border-b border-[#E6E5E0] bg-white">
        <div className="mx-auto flex h-14 max-w-2xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="text-sm font-bold tracking-tight text-[#18181B]">
            Kala Rasa
          </Link>
          <span className="font-mono text-xs text-[#63635E]">{order.orderNumber}</span>
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-5 px-4 pt-6 sm:px-6">
        {/* Waiting for authoritative Midtrans webhook (e.g. redirect before webhook arrives) */}
        {isAwaitingPayment ? (
          <section className="rounded-2xl border border-[#E6E5E0] bg-white p-6 text-center">
            <div
              className={cn(
                'mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full',
                isPaymentFailedOrExpired
                  ? 'bg-[#FEE2E2] text-[#991B1B]'
                  : 'bg-[#FEF3C7] text-[#B45309]'
              )}
            >
              {isPaymentFailedOrExpired ? (
                <AlertTriangle className="h-6 w-6" />
              ) : (
                <Clock className="h-6 w-6" />
              )}
            </div>
            <h1 className="text-xl font-bold text-[#18181B]">
              {isPaymentFailedOrExpired
                ? order.paymentStatus === 'expired'
                  ? 'Pembayaran Kedaluwarsa'
                  : 'Pembayaran Belum Berhasil'
                : 'Menunggu Konfirmasi Pembayaran dari Server'}
            </h1>
            <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-[#63635E]">
              {isPaymentFailedOrExpired
                ? 'Pesanan belum diteruskan ke dapur karena pembayaran belum terkonfirmasi lunas oleh server Midtrans.'
                : 'Jika Anda baru saja menyelesaikan pembayaran di Midtrans, halaman ini akan memperbarui nomor antrean secara otomatis segera setelah notifikasi resmi (webhook) terverifikasi.'}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <StatusLabel label={`Order: ${orderMeta.label}`} tone={orderMeta.tone} />
              <StatusLabel label={`Bayar: ${payMeta.label}`} tone={payMeta.tone} />
            </div>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <Button
                variant="outline"
                size="sm"
                loading={refreshing}
                onClick={() => loadOrder(true)}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Periksa Status Sekarang
              </Button>
              {order.tableToken && (
                <Link
                  to={`/menu/${order.tableToken}`}
                  className="inline-flex h-9 items-center justify-center rounded-lg border border-[#DCDAD3] bg-white px-3 text-xs font-medium text-[#18181B] hover:bg-[#F7F7F5]"
                >
                  Kembali ke Menu
                </Link>
              )}
            </div>
          </section>
        ) : (
          /* Confirmed Queue Ticket Hero */
          <section className="rounded-2xl border border-[#E6E5E0] bg-white p-6 text-center">
            <p className="text-xs text-[#63635E]">
              Nomor Antrean Anda {order.tableNumber ? `· Meja ${order.tableNumber}` : '· Takeaway'}
            </p>
            <p className="mt-2 font-mono text-5xl font-bold tracking-tight tabular-nums text-[#0F5C4A]">
              {order.queueNumber}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <StatusLabel label={`Order: ${orderMeta.label}`} tone={orderMeta.tone} />
              <StatusLabel label={`Bayar: ${payMeta.label}`} tone={payMeta.tone} />
            </div>
            <p className="mt-3 text-xs text-[#63635E]">
              Status diperbarui otomatis secara realtime saat dapur dan pelayan memproses pesanan.
            </p>
          </section>
        )}

        {/* Live Progress Timeline */}
        {!isAwaitingPayment &&
          order.orderStatus !== 'cancelled' &&
          order.orderStatus !== 'refunded' && (
            <section className="rounded-xl border border-[#E6E5E0] bg-white p-5">
              <h2 className="text-sm font-semibold text-[#18181B]">Perkembangan Pesanan</h2>
              <ol className="mt-4 space-y-4">
                {STEPS.map((step, idx) => {
                  const Icon = step.icon;
                  const done = currentRank >= idx;
                  const isCurrent = currentRank === idx;
                  return (
                    <li key={step.key} className="flex items-start gap-3.5">
                      <div
                        className={cn(
                          'flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-xs',
                          done
                            ? 'border-[#0F5C4A] bg-[#0F5C4A] text-white'
                            : 'border-[#DCDAD3] bg-[#F7F7F5] text-[#9A9A92]'
                        )}
                      >
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="pt-0.5">
                        <p
                          className={cn(
                            'text-sm font-medium',
                            isCurrent
                              ? 'text-[#0F5C4A]'
                              : done
                              ? 'text-[#18181B]'
                              : 'text-[#9A9A92]'
                          )}
                        >
                          {step.label}
                        </p>
                        <p className="text-xs text-[#63635E]">{step.desc}</p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          )}

        {/* Receipt Summary */}
        <section className="rounded-xl border border-[#E6E5E0] bg-white p-5">
          <div className="flex items-center justify-between border-b border-[#E6E5E0] pb-3">
            <h2 className="text-sm font-semibold text-[#18181B]">Rincian Pesanan</h2>
            <span className="text-xs text-[#63635E]">{formatDateTime(order.createdAt)}</span>
          </div>
          <ul className="divide-y divide-[#F0EFEA] text-sm">
            {order.items.map((item) => (
              <li key={item.id} className="flex justify-between gap-3 py-3">
                <div>
                  <p className="font-medium text-[#18181B]">
                    {item.quantity}x {item.productName}
                  </p>
                  {item.notes && (
                    <p className="text-xs text-[#63635E]">Catatan: {item.notes}</p>
                  )}
                </div>
                <span className="font-mono tabular-nums text-[#18181B]">
                  {formatRupiah(item.subtotal)}
                </span>
              </li>
            ))}
          </ul>
          <dl className="mt-2 space-y-1.5 border-t border-[#E6E5E0] pt-3 text-sm">
            <div className="flex justify-between text-[#63635E]">
              <dt>Metode Pembayaran</dt>
              <dd>{order.payment ? PAYMENT_METHOD_LABEL[order.payment.method] : '-'}</dd>
            </div>
            {order.payment?.midtransOrderId && (
              <div className="flex justify-between gap-3 text-[#63635E]">
                <dt>Referensi Midtrans</dt>
                <dd className="truncate font-mono text-xs">{order.payment.midtransOrderId}</dd>
              </div>
            )}
            <div className="flex justify-between text-[#63635E]">
              <dt>Subtotal</dt>
              <dd className="font-mono tabular-nums">{formatRupiah(order.subtotal)}</dd>
            </div>
            <div className="flex justify-between text-[#63635E]">
              <dt>Biaya Layanan</dt>
              <dd className="font-mono tabular-nums">{formatRupiah(order.serviceCharge)}</dd>
            </div>
            <div className="flex justify-between text-[#63635E]">
              <dt>PB1 (10%)</dt>
              <dd className="font-mono tabular-nums">{formatRupiah(order.taxAmount)}</dd>
            </div>
            <div className="flex justify-between pt-2 text-base font-semibold text-[#18181B]">
              <dt>Total</dt>
              <dd className="font-mono tabular-nums">{formatRupiah(order.totalAmount)}</dd>
            </div>
          </dl>

          <div className="mt-5 flex flex-wrap gap-3">
            {order.tableToken && (
              <Link
                to={`/menu/${order.tableToken}`}
                className="inline-flex h-10 items-center justify-center rounded-lg border border-[#DCDAD3] bg-white px-4 text-sm font-medium text-[#18181B] hover:bg-[#F7F7F5]"
              >
                Pesan Lagi
              </Link>
            )}
            <Link
              to="/display"
              className="inline-flex h-10 items-center justify-center rounded-lg bg-[#0F5C4A] px-4 text-sm font-medium text-white hover:bg-[#0B4739]"
            >
              Lihat Layar Antrean TV
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
};
