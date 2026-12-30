import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Bell, Check, Hand, Truck } from 'lucide-react';
import type { Order, OrderStatus } from '../../types/domain';
import { extractApiError, restaurantApi } from '../../services/api';
import { realtimeService } from '../../services/realtime';
import { useToastStore } from '../../stores/useToastStore';
import {
  formatDateTime,
  formatRupiah,
  ORDER_SOURCE_LABEL,
  ORDER_STATUS_META,
  ORDER_TYPE_LABEL,
  PAYMENT_METHOD_LABEL,
  PAYMENT_STATUS_META,
} from '../../utils/format';
import { Button } from '../../components/common/Button';
import { ConfirmDialog, ErrorState, LoadingState } from '../../components/common/Feedback';
import { StatusLabel } from '../../components/common/StatusBadge';

export const WaiterOrderDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const pushToast = useToastStore((s) => s.push);

  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const loadOrder = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const data = await restaurantApi.getOrderById(id);
      setOrder(data);
    } catch (err) {
      setError(extractApiError(err, 'Detail pesanan tidak ditemukan.'));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadOrder();
  }, [loadOrder]);

  useEffect(() => {
    if (!id) return;
    return realtimeService.subscribe((evt) => {
      if (evt.payload.orderId === id && evt.payload.order) {
        setOrder(evt.payload.order);
      }
    });
  }, [id]);

  const handleAssign = async () => {
    if (!order) return;
    setBusy(true);
    try {
      const updated = await restaurantApi.assignOrder(order.id);
      setOrder(updated);
      pushToast({ title: 'Order berhasil diambil.', tone: 'success' });
    } catch (err) {
      pushToast({ title: extractApiError(err), tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const handleStatus = async (status: OrderStatus, note?: string) => {
    if (!order) return;
    setBusy(true);
    try {
      const updated = await restaurantApi.updateOrderStatus(order.id, status, note);
      setOrder(updated);
      setConfirmCancel(false);
      pushToast({
        title: `Status diperbarui: ${ORDER_STATUS_META[status].label}`,
        tone: 'success',
      });
    } catch (err) {
      pushToast({ title: extractApiError(err), tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const handleCall = async () => {
    if (!order) return;
    setBusy(true);
    try {
      const updated = await restaurantApi.callOrder(order.id);
      setOrder(updated);
      pushToast({ title: `Antrean ${order.queueNumber} dipanggil di Layar TV`, tone: 'success' });
    } catch (err) {
      pushToast({ title: extractApiError(err), tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <LoadingState label="Memuat detail pesanan..." />;
  if (error || !order) return <ErrorState message={error || 'Pesanan tidak ditemukan.'} onRetry={loadOrder} />;

  const statusMeta = ORDER_STATUS_META[order.orderStatus];
  const payMeta = PAYMENT_STATUS_META[order.paymentStatus];

  return (
    <div className="space-y-6">
      <Link
        to="/waiter/orders"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-[#63635E] hover:text-[#18181B]"
      >
        <ArrowLeft className="h-4 w-4" />
        Kembali ke Daftar Pesanan
      </Link>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <section className="rounded-xl border border-[#E6E5E0] bg-white p-6">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E6E5E0] pb-4">
              <div>
                <p className="text-xs text-[#63635E]">
                  {ORDER_SOURCE_LABEL[order.source]} · {ORDER_TYPE_LABEL[order.orderType]} ·{' '}
                  {order.tableNumber ? `Meja ${order.tableNumber}` : 'Takeaway'}
                </p>
                <div className="mt-1 flex items-center gap-3">
                  <h1 className="font-mono text-3xl font-bold tabular-nums text-[#18181B]">
                    {order.queueNumber}
                  </h1>
                  <span className="font-mono text-sm text-[#63635E]">{order.orderNumber}</span>
                </div>
                <p className="mt-1 text-sm text-[#52524E]">
                  Pemesan: <strong>{order.customerName}</strong> ·{' '}
                  {formatDateTime(order.createdAt)}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <StatusLabel label={`Order: ${statusMeta.label}`} tone={statusMeta.tone} />
                <StatusLabel label={`Bayar: ${payMeta.label}`} tone={payMeta.tone} />
              </div>
            </div>

            <div className="mt-4">
              <h2 className="text-sm font-semibold text-[#18181B]">Item Pesanan</h2>
              <ul className="mt-2 divide-y divide-[#F0EFEA] text-sm">
                {order.items.map((item) => (
                  <li key={item.id} className="flex justify-between gap-4 py-3">
                    <div>
                      <p className="font-medium text-[#18181B]">
                        <span className="font-mono tabular-nums">{item.quantity}x</span>{' '}
                        {item.productName}
                      </p>
                      <p className="text-xs text-[#63635E]">
                        {formatRupiah(item.unitPrice)} / porsi
                        {item.notes ? ` · Catatan: ${item.notes}` : ''}
                      </p>
                    </div>
                    <span className="font-mono font-semibold tabular-nums text-[#18181B]">
                      {formatRupiah(item.subtotal)}
                    </span>
                  </li>
                ))}
              </ul>
              {order.notes && (
                <div className="mt-3 rounded-lg bg-[#F7F7F5] px-4 py-3 text-xs text-[#52524E]">
                  <strong>Catatan Pesanan:</strong> {order.notes}
                </div>
              )}
            </div>

            <dl className="mt-4 space-y-1.5 border-t border-[#E6E5E0] pt-4 text-sm">
              <div className="flex justify-between text-[#63635E]">
                <dt>Subtotal</dt>
                <dd className="font-mono tabular-nums">{formatRupiah(order.subtotal)}</dd>
              </div>
              <div className="flex justify-between text-[#63635E]">
                <dt>Biaya Layanan</dt>
                <dd className="font-mono tabular-nums">{formatRupiah(order.serviceCharge)}</dd>
              </div>
              <div className="flex justify-between text-[#63635E]">
                <dt>Pajak PB1 (10%)</dt>
                <dd className="font-mono tabular-nums">{formatRupiah(order.taxAmount)}</dd>
              </div>
              <div className="flex justify-between pt-2 text-base font-semibold text-[#18181B]">
                <dt>Total Tagihan</dt>
                <dd className="font-mono tabular-nums">{formatRupiah(order.totalAmount)}</dd>
              </div>
            </dl>
          </section>

          <section className="rounded-xl border border-[#E6E5E0] bg-white p-6">
            <h2 className="text-sm font-semibold text-[#18181B]">Riwayat Perubahan Status</h2>
            <ol className="mt-4 space-y-3 border-l border-[#E6E5E0] pl-4">
              {order.statusHistory.map((h) => (
                <li key={h.id} className="text-xs">
                  <p className="font-semibold text-[#18181B]">
                    {ORDER_STATUS_META[h.toStatus]?.label || h.toStatus}
                    <span className="ml-2 font-normal text-[#63635E]">
                      {formatDateTime(h.createdAt)}
                    </span>
                  </p>
                  <p className="mt-0.5 text-[#52524E]">
                    {h.changedByName} ({h.changedByRole}) — {h.note}
                  </p>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside className="space-y-5">
          <section className="rounded-xl border border-[#E6E5E0] bg-white p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#18181B]">Aksi Operasional</h2>
            <p className="text-xs text-[#63635E]">
              Penanggung jawab:{' '}
              <strong className="text-[#18181B]">
                {order.assignedWaiterName || 'Belum ada'}
              </strong>
            </p>

            {!order.assignedWaiterId &&
              ['pending', 'processing', 'ready'].includes(order.orderStatus) && (
                <Button fullWidth variant="outline" loading={busy} onClick={handleAssign}>
                  <Hand className="h-4 w-4" />
                  Ambil Tanggung Jawab
                </Button>
              )}

            {order.orderStatus === 'ready' && (
              <>
                <Button
                  fullWidth
                  loading={busy}
                  onClick={() => handleStatus('delivering', 'Pesanan mulai diantar ke meja')}
                >
                  <Truck className="h-4 w-4" />
                  Mulai Antar ke Meja
                </Button>
                <Button fullWidth variant="outline" loading={busy} onClick={handleCall}>
                  <Bell className="h-4 w-4" />
                  Panggil Ulang di TV
                </Button>
              </>
            )}

            {(order.orderStatus === 'ready' || order.orderStatus === 'delivering') && (
              <Button
                fullWidth
                variant="secondary"
                loading={busy}
                onClick={() => handleStatus('completed', 'Pelanggan mengonfirmasi pesanan diterima')}
              >
                <Check className="h-4 w-4" />
                Konfirmasi Diterima &amp; Selesai
              </Button>
            )}

            {['pending', 'processing'].includes(order.orderStatus) && (
              <Button
                fullWidth
                variant="outline"
                disabled={busy}
                className="text-[#991B1B] border-[#FECACA] hover:bg-[#FEF2F2]"
                onClick={() => setConfirmCancel(true)}
              >
                Batalkan Pesanan
              </Button>
            )}
          </section>

          {order.payment && (
            <section className="rounded-xl border border-[#E6E5E0] bg-white p-5">
              <h2 className="text-sm font-semibold text-[#18181B]">Info Pembayaran</h2>
              <dl className="mt-3 space-y-2 text-xs">
                <div className="flex justify-between">
                  <dt className="text-[#63635E]">Invoice</dt>
                  <dd className="font-mono text-[#18181B]">{order.payment.invoiceNumber}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#63635E]">Metode</dt>
                  <dd className="font-medium text-[#18181B]">
                    {PAYMENT_METHOD_LABEL[order.payment.method]}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#63635E]">Nominal</dt>
                  <dd className="font-mono font-semibold tabular-nums text-[#18181B]">
                    {formatRupiah(order.payment.amount)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#63635E]">Status Bayar</dt>
                  <dd className="font-medium text-[#18181B]">{payMeta.label}</dd>
                </div>
              </dl>
            </section>
          )}
        </aside>
      </div>

      <ConfirmDialog
        open={confirmCancel}
        title="Batalkan Pesanan"
        message={`Apakah Anda yakin ingin membatalkan pesanan ${order.queueNumber} (${order.orderNumber})?`}
        confirmLabel="Ya, Batalkan"
        danger
        loading={busy}
        onCancel={() => setConfirmCancel(false)}
        onConfirm={() => handleStatus('cancelled', 'Dibatalkan oleh pelayan')}
      />
    </div>
  );
};
