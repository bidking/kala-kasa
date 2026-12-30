import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Bell, Check, ClipboardList, Hand, Truck } from 'lucide-react';
import type { Order, OrderStatus } from '../../types/domain';
import { extractApiError, restaurantApi } from '../../services/api';
import { realtimeService } from '../../services/realtime';
import { useAuthStore } from '../../stores/useAuthStore';
import { useToastStore } from '../../stores/useToastStore';
import {
  cn,
  formatRupiah,
  formatTime,
  ORDER_SOURCE_LABEL,
  ORDER_STATUS_META,
  ORDER_TYPE_LABEL,
  PAYMENT_STATUS_META,
} from '../../utils/format';
import { Button } from '../../components/common/Button';
import { EmptyState, ErrorState, LoadingState } from '../../components/common/Feedback';
import { StatusLabel } from '../../components/common/StatusBadge';

export const WaiterOrdersPage: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const pushToast = useToastStore((s) => s.push);

  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [sourceFilter, setSourceFilter] = useState<'all' | 'qr' | 'cashier'>('all');
  const [statusFilter, setStatusFilter] = useState<'active' | 'ready' | 'mine' | 'completed' | 'all'>('active');

  const fetchOrders = useCallback(async () => {
    try {
      const list = await restaurantApi.getOrders();
      setOrders(list);
      setError(null);
    } catch (err) {
      setError(extractApiError(err, 'Gagal memuat daftar pesanan.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchOrders();
    return realtimeService.subscribe((evt) => {
      if (evt.event !== 'Connected' && evt.event !== 'MenuUpdated' && evt.event !== 'TableUpdated') {
        fetchOrders();
      }
    });
  }, [fetchOrders]);

  const handleAssign = async (order: Order) => {
    setBusyId(order.id);
    try {
      const updated = await restaurantApi.assignOrder(order.id);
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      pushToast({
        title: `Order ${updated.queueNumber} diambil`,
        description: `Sekarang menjadi tanggung jawab ${updated.assignedWaiterName}.`,
        tone: 'success',
      });
    } catch (err) {
      pushToast({ title: extractApiError(err), tone: 'error' });
    } finally {
      setBusyId(null);
    }
  };

  const handleStatus = async (order: Order, nextStatus: OrderStatus) => {
    setBusyId(order.id);
    try {
      const updated = await restaurantApi.updateOrderStatus(order.id, nextStatus);
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      pushToast({
        title: `${updated.queueNumber} · ${ORDER_STATUS_META[nextStatus].label}`,
        tone: 'success',
      });
    } catch (err) {
      pushToast({ title: extractApiError(err), tone: 'error' });
    } finally {
      setBusyId(null);
    }
  };

  const handleCall = async (order: Order) => {
    setBusyId(order.id);
    try {
      await restaurantApi.callOrder(order.id);
      pushToast({
        title: `Antrean ${order.queueNumber} dipanggil di Layar TV`,
        tone: 'success',
      });
    } catch (err) {
      pushToast({ title: extractApiError(err), tone: 'error' });
    } finally {
      setBusyId(null);
    }
  };

  const stats = useMemo(() => {
    const ready = orders.filter((o) => o.orderStatus === 'ready').length;
    const active = orders.filter((o) =>
      ['pending', 'processing', 'ready', 'delivering'].includes(o.orderStatus)
    ).length;
    const qrActive = orders.filter(
      (o) =>
        o.source === 'qr' &&
        ['pending', 'processing', 'ready', 'delivering'].includes(o.orderStatus)
    ).length;
    const mine = orders.filter(
      (o) =>
        o.assignedWaiterId === user?.id &&
        ['pending', 'processing', 'ready', 'delivering'].includes(o.orderStatus)
    ).length;
    return { ready, active, qrActive, mine };
  }, [orders, user?.id]);

  const filtered = useMemo(() => {
    return orders.filter((o) => {
      if (sourceFilter !== 'all' && o.source !== sourceFilter) return false;
      if (statusFilter === 'active') {
        return ['pending', 'processing', 'ready', 'delivering'].includes(o.orderStatus);
      }
      if (statusFilter === 'ready') return o.orderStatus === 'ready';
      if (statusFilter === 'mine') return o.assignedWaiterId === user?.id;
      if (statusFilter === 'completed') return o.orderStatus === 'completed';
      return true;
    });
  }, [orders, sourceFilter, statusFilter, user?.id]);

  if (loading) return <LoadingState label="Memuat antrean pesanan..." />;
  if (error) return <ErrorState message={error} onRetry={fetchOrders} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#18181B]">
            Antrean &amp; Pengelolaan Pesanan
          </h1>
          <p className="mt-1 text-sm text-[#63635E]">
            Pantau pesanan masuk dari QR Meja dan POS Kasir secara terpisah namun dalam satu alur.
          </p>
        </div>
        <Link
          to="/waiter/cashier"
          className="inline-flex h-10 items-center justify-center rounded-lg bg-[#0F5C4A] px-4 text-sm font-semibold text-white hover:bg-[#0B4739] whitespace-nowrap shrink-0"
        >
          + Order Walk-in Baru
        </Link>
      </div>

      {/* Summary KPI strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          { label: 'Pesanan Aktif', value: stats.active, accent: 'text-[#18181B]' },
          { label: 'Siap Diantar', value: stats.ready, accent: 'text-[#0F5C4A]' },
          { label: 'Aktif dari QR Meja', value: stats.qrActive, accent: 'text-[#B45309]' },
          { label: 'Tanggung Jawab Saya', value: stats.mine, accent: 'text-[#18181B]' },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-xl border border-[#E6E5E0] bg-white px-5 py-4"
          >
            <p className="text-xs text-[#63635E]">{kpi.label}</p>
            <p className={cn('mt-1 font-mono text-2xl font-bold tabular-nums', kpi.accent)}>
              {kpi.value}
            </p>
          </div>
        ))}
      </div>

      {/* Filter toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-[#E6E5E0] bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'active' as const, label: 'Aktif' },
            { id: 'ready' as const, label: `Siap (${stats.ready})` },
            { id: 'mine' as const, label: 'Order Saya' },
            { id: 'completed' as const, label: 'Selesai' },
            { id: 'all' as const, label: 'Semua' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={cn(
                'h-8 whitespace-nowrap rounded-md px-3 text-xs font-medium transition-colors cursor-pointer',
                statusFilter === tab.id
                  ? 'bg-[#18181B] text-white'
                  : 'bg-[#F7F7F5] text-[#52524E] hover:text-[#18181B]'
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          {[
            { id: 'all' as const, label: 'Semua Sumber' },
            { id: 'qr' as const, label: 'QR Meja' },
            { id: 'cashier' as const, label: 'POS Kasir' },
          ].map((src) => (
            <button
              key={src.id}
              type="button"
              onClick={() => setSourceFilter(src.id)}
              className={cn(
                'h-8 whitespace-nowrap rounded-md border px-2.5 text-xs font-medium transition-colors cursor-pointer',
                sourceFilter === src.id
                  ? 'border-[#0F5C4A] bg-[#E6F4F0] text-[#0F5C4A]'
                  : 'border-[#E6E5E0] bg-white text-[#63635E] hover:text-[#18181B]'
              )}
            >
              {src.label}
            </button>
          ))}
        </div>
      </div>

      {/* Orders List */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<ClipboardList className="h-5 w-5" />}
          title="Tidak ada pesanan pada filter ini"
          description="Pesanan QR yang telah terbayar maupun order walk-in kasir akan langsung tampil di sini."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((order) => {
            const statusMeta = ORDER_STATUS_META[order.orderStatus];
            const payMeta = PAYMENT_STATUS_META[order.paymentStatus];
            const isBusy = busyId === order.id;

            return (
              <article
                key={order.id}
                className={cn(
                  'flex flex-col justify-between rounded-xl border bg-white p-5 transition-colors',
                  order.orderStatus === 'ready'
                    ? 'border-[#0F5C4A] ring-1 ring-[#0F5C4A]/20'
                    : 'border-[#E6E5E0]'
                )}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-2xl font-bold tabular-nums text-[#18181B]">
                          {order.queueNumber}
                        </span>
                        <span className="text-xs font-medium text-[#63635E]">
                          {order.tableNumber ? `Meja ${order.tableNumber}` : ORDER_TYPE_LABEL[order.orderType]}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-[#63635E]">
                        {ORDER_SOURCE_LABEL[order.source]} · {formatTime(order.createdAt)} ·{' '}
                        {order.customerName}
                      </p>
                    </div>
                    <StatusLabel label={statusMeta.label} tone={statusMeta.tone} />
                  </div>

                  <ul className="mt-4 space-y-1.5 border-y border-[#F0EFEA] py-3 text-sm">
                    {order.items.slice(0, 4).map((item) => (
                      <li key={item.id} className="flex justify-between gap-2">
                        <span className="truncate text-[#18181B]">
                          <strong className="font-mono tabular-nums">{item.quantity}x</strong>{' '}
                          {item.productName}
                        </span>
                        <span className="shrink-0 font-mono text-xs tabular-nums text-[#63635E]">
                          {formatRupiah(item.subtotal)}
                        </span>
                      </li>
                    ))}
                    {order.items.length > 4 && (
                      <li className="text-xs text-[#63635E]">
                        +{order.items.length - 4} item lainnya
                      </li>
                    )}
                  </ul>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-[#63635E]">
                      Pembayaran:{' '}
                      <strong
                        className={
                          payMeta.tone === 'brand' ? 'text-[#0F5C4A]' : 'text-[#92400E]'
                        }
                      >
                        {payMeta.label}
                      </strong>
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-[#18181B]">
                      {formatRupiah(order.totalAmount)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#63635E]">
                    Penanggung jawab:{' '}
                    <span className="font-medium text-[#18181B]">
                      {order.assignedWaiterName || 'Belum diambil'}
                    </span>
                  </p>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2 pt-3 border-t border-[#F0EFEA]">
                  {!order.assignedWaiterId &&
                    ['pending', 'processing', 'ready'].includes(order.orderStatus) && (
                      <Button
                        size="sm"
                        variant="outline"
                        loading={isBusy}
                        onClick={() => handleAssign(order)}
                      >
                        <Hand className="h-3.5 w-3.5" />
                        Ambil Order
                      </Button>
                    )}

                  {order.orderStatus === 'ready' && (
                    <>
                      <Button
                        size="sm"
                        variant="primary"
                        loading={isBusy}
                        onClick={() => handleStatus(order, 'delivering')}
                      >
                        <Truck className="h-3.5 w-3.5" />
                        Antar
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        loading={isBusy}
                        onClick={() => handleCall(order)}
                      >
                        <Bell className="h-3.5 w-3.5" />
                        Panggil TV
                      </Button>
                    </>
                  )}

                  {order.orderStatus === 'delivering' && (
                    <Button
                      size="sm"
                      variant="primary"
                      loading={isBusy}
                      onClick={() => handleStatus(order, 'completed')}
                    >
                      <Check className="h-3.5 w-3.5" />
                      Diterima &amp; Selesai
                    </Button>
                  )}

                  <Link
                    to={`/waiter/orders/${order.id}`}
                    className="ml-auto inline-flex h-9 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-[#0F5C4A] hover:bg-[#E6F4F0]"
                  >
                    Detail
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
