import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, Check, ChefHat, Clock, LogOut, Play, Volume2, VolumeX } from 'lucide-react';
import type { Order, OrderStatus } from '../../types/domain';
import { extractApiError, restaurantApi } from '../../services/api';
import { realtimeService } from '../../services/realtime';
import { useAuthStore } from '../../stores/useAuthStore';
import { useToastStore } from '../../stores/useToastStore';
import {
  cn,
  elapsedMinutes,
  formatElapsed,
  formatTime,
  ORDER_SOURCE_LABEL,
  ORDER_TYPE_LABEL,
} from '../../utils/format';
import { Button } from '../../components/common/Button';
import { EmptyState, ErrorState, LoadingState } from '../../components/common/Feedback';
import { StaffLoginGate } from '../../components/common/StaffLoginGate';
import { StatusLabel } from '../../components/common/StatusBadge';

function playKitchenBell(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.15, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.52);
  } catch {
    // ignore autoplay restriction
  }
}

const KitchenBoardContent: React.FC = () => {
  const { user, logout } = useAuthStore();
  const pushToast = useToastStore((s) => s.push);

  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [connected, setConnected] = useState(realtimeService.getStatus());
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [nowMs, setNowMs] = useState(Date.now());

  const soundRef = useRef(soundEnabled);
  soundRef.current = soundEnabled;

  const fetchOrders = useCallback(async () => {
    try {
      const list = await restaurantApi.getKitchenOrders();
      setOrders(list);
      setError(null);
    } catch (err) {
      setError(extractApiError(err, 'Gagal memuat antrean dapur.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchOrders();
    const tick = window.setInterval(() => setNowMs(Date.now()), 1000);
    const offStatus = realtimeService.onStatusChange(setConnected);
    const offEvt = realtimeService.subscribe((evt) => {
      if (evt.event === 'OrderSentToKitchen') {
        if (soundRef.current) playKitchenBell();
        pushToast({
          title: `Tiket dapur baru: ${evt.payload.queueNumber || ''}`,
          tone: 'warning',
        });
        fetchOrders();
      } else if (
        evt.event === 'OrderProcessing' ||
        evt.event === 'OrderReady' ||
        evt.event === 'OrderDelivering' ||
        evt.event === 'OrderCompleted' ||
        evt.event === 'OrderCancelled'
      ) {
        fetchOrders();
      }
    });
    return () => {
      window.clearInterval(tick);
      offStatus();
      offEvt();
    };
  }, [fetchOrders, pushToast]);

  const handleTransition = async (order: Order, nextStatus: OrderStatus) => {
    setBusyId(order.id);
    try {
      const updated = await restaurantApi.updateKitchenOrderStatus(
        order.id,
        nextStatus,
        nextStatus === 'processing'
          ? 'Tim dapur mulai menyiapkan pesanan'
          : 'Pesanan selesai dimasak dan siap disajikan'
      );
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      pushToast({
        title:
          nextStatus === 'ready'
            ? `${updated.queueNumber} ditandai Siap — dikirim ke Pelayan & TV`
            : `${updated.queueNumber} mulai diproses`,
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
      await restaurantApi.callOrder(order.id, 'kitchen');
      pushToast({
        title: `Panggilan ulang ${order.queueNumber} dikirim ke Layar TV`,
        tone: 'success',
      });
    } catch (err) {
      pushToast({ title: extractApiError(err), tone: 'error' });
    } finally {
      setBusyId(null);
    }
  };

  const pendingOrders = useMemo(
    () => orders.filter((o) => o.orderStatus === 'pending'),
    [orders]
  );
  const processingOrders = useMemo(
    () => orders.filter((o) => o.orderStatus === 'processing'),
    [orders]
  );
  const readyOrders = useMemo(
    () => orders.filter((o) => o.orderStatus === 'ready'),
    [orders]
  );

  const renderTicket = (order: Order) => {
    const mins = elapsedMinutes(order.createdAt, nowMs);
    const isUrgent = order.orderStatus !== 'ready' && mins >= 12;
    const isWarning = order.orderStatus !== 'ready' && mins >= 8 && mins < 12;
    const busy = busyId === order.id;

    return (
      <article
        key={order.id}
        className={cn(
          'animate-queue-in flex flex-col justify-between rounded-xl border p-4',
          isUrgent
            ? 'border-[#DC2626] bg-[#241416]'
            : isWarning
            ? 'border-[#D97706] bg-[#221B12]'
            : order.orderStatus === 'ready'
            ? 'border-[#10B981]/60 bg-[#102520]'
            : 'border-[#263038] bg-[#171E24]'
        )}
      >
        <div>
          <div className="flex items-start justify-between gap-2 border-b border-white/10 pb-3">
            <div>
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-2xl font-bold tabular-nums text-white">
                  {order.queueNumber}
                </span>
                <span className="text-xs font-semibold text-[#E2E8F0]">
                  {order.tableNumber ? `Meja ${order.tableNumber}` : ORDER_TYPE_LABEL[order.orderType]}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[#94A3B8]">
                {ORDER_SOURCE_LABEL[order.source]} · Masuk {formatTime(order.createdAt)} ·{' '}
                {order.orderNumber.slice(-4)}
              </p>
            </div>
            <div className="text-right">
              <div
                className={cn(
                  'inline-flex items-center gap-1 font-mono text-xs font-semibold tabular-nums',
                  isUrgent
                    ? 'text-[#FCA5A5]'
                    : isWarning
                    ? 'text-[#FCD34D]'
                    : 'text-[#CBD5E1]'
                )}
              >
                <Clock className="h-3.5 w-3.5" />
                {formatElapsed(order.createdAt, nowMs)}
              </div>
              {isUrgent && (
                <p className="mt-1">
                  <StatusLabel label="Terlambat" tone="crimson" dark />
                </p>
              )}
              {isWarning && (
                <p className="mt-1">
                  <StatusLabel label="Perlu Perhatian" tone="amber" dark />
                </p>
              )}
            </div>
          </div>

          <ul className="mt-3 space-y-2.5">
            {order.items.map((item) => (
              <li key={item.id} className="flex items-start gap-2.5">
                <span className="flex h-6 min-w-7 items-center justify-center rounded bg-white/10 px-1.5 font-mono text-sm font-bold tabular-nums text-white">
                  {item.quantity}x
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold leading-snug text-[#F4F6F8]">
                    {item.productName}
                  </p>
                  {item.notes && (
                    <p className="mt-0.5 text-xs font-medium text-[#FCD34D]">
                      Catatan: {item.notes}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>

          {order.notes && (
            <div className="mt-3 rounded-lg border border-[#FCD34D]/30 bg-[#78350F]/30 px-3 py-2 text-xs text-[#FDE68A]">
              <strong>Catatan Order:</strong> {order.notes}
            </div>
          )}
        </div>

        <div className="mt-4 pt-3 border-t border-white/10">
          {order.orderStatus === 'pending' && (
            <Button
              variant="opsPrimary"
              fullWidth
              loading={busy}
              onClick={() => handleTransition(order, 'processing')}
            >
              <Play className="h-4 w-4" />
              Mulai Proses
            </Button>
          )}
          {order.orderStatus === 'processing' && (
            <Button
              variant="opsPrimary"
              fullWidth
              loading={busy}
              onClick={() => handleTransition(order, 'ready')}
            >
              <Check className="h-4 w-4" />
              Tandai Siap Disajikan
            </Button>
          )}
          {order.orderStatus === 'ready' && (
            <Button
              variant="opsGhost"
              fullWidth
              loading={busy}
              onClick={() => handleCall(order)}
            >
              <Bell className="h-4 w-4" />
              Panggil Ulang ke Pelayan / TV
            </Button>
          )}
        </div>
      </article>
    );
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#0F1418] text-[#F4F6F8]">
      <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-[#263038] bg-[#13191F] px-5">
        <div className="flex items-center gap-4 min-w-0">
          <Link to="/" className="text-base font-bold tracking-tight text-white whitespace-nowrap">
            Kala Rasa
          </Link>
          <span className="hidden text-sm text-[#94A3B8] sm:inline whitespace-nowrap">
            Kitchen Display System
          </span>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <span
            className={cn(
              'hidden rounded px-2 py-0.5 text-xs font-medium sm:inline-flex',
              connected
                ? 'bg-[#064E3B]/70 text-[#6EE7B7]'
                : 'bg-[#78350F]/60 text-[#FCD34D]'
            )}
          >
            {connected ? 'Realtime aktif' : 'Menghubungkan...'}
          </span>
          <span className="hidden text-xs text-[#94A3B8] md:inline">{user?.name}</span>
          <button
            type="button"
            onClick={() => setSoundEnabled((v) => !v)}
            aria-label={soundEnabled ? 'Matikan bel dapur' : 'Aktifkan bel dapur'}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#263038] bg-[#171E24] text-[#CBD5E1] hover:text-white cursor-pointer"
          >
            {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => logout()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#263038] bg-[#171E24] px-3 text-xs font-medium text-[#CBD5E1] hover:text-white cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Keluar</span>
          </button>
        </div>
      </header>

      <main className="flex-1 p-5">
        {loading ? (
          <LoadingState dark label="Memuat tiket dapur..." />
        ) : error ? (
          <ErrorState dark message={error} onRetry={fetchOrders} />
        ) : orders.length === 0 ? (
          <EmptyState
            dark
            icon={<ChefHat className="h-5 w-5" />}
            title="Tidak ada antrean dapur saat ini"
            description="Pesanan QR terkonfirmasi maupun order POS kasir akan muncul otomatis di sini."
          />
        ) : (
          <div className="grid gap-5 lg:grid-cols-3">
            {/* Column 1: Pending */}
            <section className="space-y-4">
              <div className="flex items-center justify-between border-b border-[#263038] pb-3">
                <h1 className="text-base font-semibold text-[#FCD34D]">Antrean Baru</h1>
                <span className="font-mono text-sm font-semibold tabular-nums text-[#94A3B8]">
                  {pendingOrders.length}
                </span>
              </div>
              {pendingOrders.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[#263038] py-10 text-center text-xs text-[#64748B]">
                  Tidak ada pesanan baru.
                </p>
              ) : (
                <div className="space-y-3">{pendingOrders.map(renderTicket)}</div>
              )}
            </section>

            {/* Column 2: Processing */}
            <section className="space-y-4">
              <div className="flex items-center justify-between border-b border-[#263038] pb-3">
                <h2 className="text-base font-semibold text-white">Sedang Diproses</h2>
                <span className="font-mono text-sm font-semibold tabular-nums text-[#94A3B8]">
                  {processingOrders.length}
                </span>
              </div>
              {processingOrders.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[#263038] py-10 text-center text-xs text-[#64748B]">
                  Tidak ada hidangan yang sedang dimasak.
                </p>
              ) : (
                <div className="space-y-3">{processingOrders.map(renderTicket)}</div>
              )}
            </section>

            {/* Column 3: Ready */}
            <section className="space-y-4">
              <div className="flex items-center justify-between border-b border-[#263038] pb-3">
                <h2 className="text-base font-semibold text-[#6EE7B7]">Siap Disajikan</h2>
                <span className="font-mono text-sm font-semibold tabular-nums text-[#94A3B8]">
                  {readyOrders.length}
                </span>
              </div>
              {readyOrders.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[#263038] py-10 text-center text-xs text-[#64748B]">
                  Belum ada pesanan menunggu pengantaran.
                </p>
              ) : (
                <div className="space-y-3">{readyOrders.map(renderTicket)}</div>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
};

export const KitchenDisplayPage: React.FC = () => (
  <StaffLoginGate
    requiredRoles={['kitchen', 'admin']}
    moduleTitle="Kitchen Display System"
    moduleSubtitle="Layar antrean dapur realtime untuk menerima dan memproses pesanan."
    dark
  >
    <KitchenBoardContent />
  </StaffLoginGate>
);
