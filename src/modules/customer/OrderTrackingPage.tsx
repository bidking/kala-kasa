import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Check, ChefHat, Clock, Receipt, Truck } from 'lucide-react';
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
  const [error, setError] = useState<string | null>(null);

  const loadOrder = useCallback(async () => {
    if (!orderNumber) return;
    setLoading(true);
    setError(null);
    try {
      const data = await restaurantApi.getOrderByNumber(orderNumber);
      setOrder(data);
    } catch (err) {
      setError(extractApiError(err, 'Nomor pesanan tidak ditemukan.'));
    } finally {
      setLoading(false);
    }
  }, [orderNumber]);

  useEffect(() => {
    loadOrder();
  }, [loadOrder]);

  useEffect(() => {
    if (!orderNumber) return;
    return realtimeService.subscribe((evt) => {
      if (evt.payload.orderNumber === orderNumber && evt.payload.order) {
        setOrder(evt.payload.order);
      }
    });
  }, [orderNumber]);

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
          <ErrorState message={error || 'Pesanan tidak ditemukan.'} onRetry={loadOrder} />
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
        {/* Queue Ticket Hero */}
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

        {/* Live Progress Timeline */}
        {order.orderStatus !== 'cancelled' && order.orderStatus !== 'refunded' && (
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
