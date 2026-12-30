import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Maximize2, Minimize2, Volume2, VolumeX } from 'lucide-react';
import type { Order } from '../../types/domain';
import { restaurantApi } from '../../services/api';
import { realtimeService } from '../../services/realtime';
import { cn } from '../../utils/format';

function playReadyChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const tones = [523.25, 659.25, 783.99];
    tones.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.001, ctx.currentTime + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + idx * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.14 + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + idx * 0.14);
      osc.stop(ctx.currentTime + idx * 0.14 + 0.48);
    });
  } catch {
    // ignore autoplay restriction
  }
}

export const TvQueueDisplayPage: React.FC = () => {
  const [processing, setProcessing] = useState<Order[]>([]);
  const [ready, setReady] = useState<Order[]>([]);
  const [completed, setCompleted] = useState<Order[]>([]);
  const [connected, setConnected] = useState(realtimeService.getStatus());
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [clock, setClock] = useState(() => new Date());
  const [highlightedQueue, setHighlightedQueue] = useState<string | null>(null);

  const soundRef = useRef(soundEnabled);
  soundRef.current = soundEnabled;

  const fetchQueue = useCallback(async () => {
    try {
      const data = await restaurantApi.getDisplayQueue();
      setProcessing(data.processing);
      setReady(data.ready);
      setCompleted(data.completed);
    } catch {
      // keep previous display state during brief network drop
    }
  }, []);

  useEffect(() => {
    fetchQueue();
    const offStatus = realtimeService.onStatusChange(setConnected);
    const offEvt = realtimeService.subscribe((evt) => {
      if (
        evt.event === 'OrderReady' ||
        evt.event === 'OrderCalled'
      ) {
        if (evt.payload.queueNumber) {
          setHighlightedQueue(evt.payload.queueNumber);
          window.setTimeout(() => setHighlightedQueue(null), 6000);
        }
        if (soundRef.current) {
          playReadyChime();
        }
        fetchQueue();
      } else if (
        evt.event === 'OrderSentToKitchen' ||
        evt.event === 'OrderProcessing' ||
        evt.event === 'OrderDelivering' ||
        evt.event === 'OrderCompleted' ||
        evt.event === 'OrderCancelled' ||
        evt.event === 'PaymentConfirmed'
      ) {
        fetchQueue();
      }
    });
    const timer = window.setInterval(() => setClock(new Date()), 1000);
    return () => {
      offStatus();
      offEvt();
      window.clearInterval(timer);
    };
  }, [fetchQueue]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // ignore if unsupported in sandboxed iframe
    }
  };

  const featuredReady = ready[0] || null;
  const otherReady = ready.slice(1);

  return (
    <div className="flex min-h-screen flex-col bg-[#0F1418] text-[#F4F6F8]">
      {/* Header Bar */}
      <header className="flex items-center justify-between gap-4 border-b border-[#263038] bg-[#13191F] px-6 py-4 lg:px-10">
        <div className="flex items-center gap-4">
          <Link to="/" className="text-xl font-bold tracking-tight text-white lg:text-2xl">
            Kala Rasa
          </Link>
          <span className="hidden text-sm text-[#94A3B8] sm:inline">
            Papan Antrean Pesanan
          </span>
        </div>

        <div className="flex items-center gap-3">
          <span
            className={cn(
              'hidden rounded px-2.5 py-1 text-xs font-medium md:inline-flex',
              connected
                ? 'bg-[#064E3B]/70 text-[#6EE7B7]'
                : 'bg-[#78350F]/60 text-[#FCD34D]'
            )}
          >
            {connected ? 'Realtime tersambung' : 'Menyambung ulang...'}
          </span>

          <span className="font-mono text-lg font-semibold tabular-nums text-white lg:text-2xl">
            {clock.toLocaleTimeString('id-ID', {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            })}
          </span>

          <button
            type="button"
            onClick={() => setSoundEnabled((v) => !v)}
            aria-label={soundEnabled ? 'Matikan suara panggilan' : 'Aktifkan suara panggilan'}
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#2A3540] bg-[#171E24] text-[#CBD5E1] hover:text-white cursor-pointer"
          >
            {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label="Layar penuh"
            className="hidden h-10 w-10 items-center justify-center rounded-lg border border-[#2A3540] bg-[#171E24] text-[#CBD5E1] hover:text-white sm:flex cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {/* Main TV Split Columns */}
      <main className="grid flex-1 gap-6 p-6 lg:grid-cols-12 lg:p-8">
        {/* LEFT: Sedang Diproses */}
        <section className="flex flex-col rounded-2xl border border-[#263038] bg-[#151C22] p-6 lg:col-span-5">
          <div className="flex items-baseline justify-between border-b border-[#263038] pb-4">
            <h1 className="text-xl font-bold tracking-tight text-[#FCD34D] lg:text-2xl">
              Sedang Diproses
            </h1>
            <span className="font-mono text-lg font-semibold tabular-nums text-[#94A3B8]">
              {processing.length}
            </span>
          </div>

          {processing.length === 0 ? (
            <div className="flex flex-1 items-center justify-center py-16 text-center text-lg text-[#64748B]">
              Belum ada antrean yang sedang dimasak.
            </div>
          ) : (
            <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3">
              {processing.map((order) => (
                <div
                  key={order.id}
                  className="animate-queue-in flex flex-col items-center justify-center rounded-xl border border-[#2E3B46] bg-[#1B242C] px-4 py-6 text-center"
                >
                  <span className="font-mono text-4xl font-bold tracking-tight tabular-nums text-white xl:text-5xl">
                    {order.queueNumber}
                  </span>
                  <span className="mt-2 text-xs font-medium text-[#94A3B8]">
                    {order.tableNumber ? `Meja ${order.tableNumber}` : 'Takeaway'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* RIGHT: Siap Diambil / Sedang Dipanggil */}
        <section className="flex flex-col rounded-2xl border border-[#065F46] bg-[#0B221D] p-6 lg:col-span-7">
          <div className="flex items-baseline justify-between border-b border-[#115E59]/60 pb-4">
            <h2 className="text-xl font-bold tracking-tight text-[#6EE7B7] lg:text-2xl">
              Siap Disajikan / Dipanggil
            </h2>
            <span className="font-mono text-lg font-semibold tabular-nums text-[#A7F3D0]">
              {ready.length}
            </span>
          </div>

          {!featuredReady ? (
            <div className="flex flex-1 items-center justify-center py-16 text-center text-lg text-[#6EE7B7]/60">
              Menunggu pesanan selesai dari dapur.
            </div>
          ) : (
            <div className="mt-6 flex flex-1 flex-col gap-5">
              {/* Featured Now Calling Card */}
              <div
                className={cn(
                  'animate-queue-in flex flex-col items-center justify-center rounded-2xl border px-6 py-10 text-center transition-colors',
                  highlightedQueue === featuredReady.queueNumber
                    ? 'border-[#34D399] bg-[#065F46]/60'
                    : 'border-[#10B981]/50 bg-[#0F3129]'
                )}
              >
                <span className="text-sm font-medium text-[#A7F3D0]">
                  {featuredReady.orderStatus === 'delivering'
                    ? 'Sedang Diantar ke Meja'
                    : 'Sekarang Dipanggil'}
                </span>
                <span className="mt-2 font-mono text-7xl font-bold tracking-tight tabular-nums text-white sm:text-8xl lg:text-[108px] lg:leading-none">
                  {featuredReady.queueNumber}
                </span>
                <span className="mt-4 text-lg font-semibold text-[#D1FAE5] lg:text-2xl">
                  {featuredReady.tableNumber
                    ? `Meja ${featuredReady.tableNumber}`
                    : `Takeaway · ${featuredReady.customerName}`}
                </span>
              </div>

              {otherReady.length > 0 && (
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                  {otherReady.map((order) => (
                    <div
                      key={order.id}
                      className="animate-queue-in flex flex-col items-center justify-center rounded-xl border border-[#115E59] bg-[#102A24] px-4 py-5 text-center"
                    >
                      <span className="font-mono text-4xl font-bold tabular-nums text-[#D1FAE5]">
                        {order.queueNumber}
                      </span>
                      <span className="mt-1.5 text-xs font-medium text-[#6EE7B7]">
                        {order.tableNumber ? `Meja ${order.tableNumber}` : 'Takeaway'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      </main>

      {/* Bottom Recently Completed Strip */}
      <footer className="border-t border-[#263038] bg-[#13191F] px-6 py-4 lg:px-10">
        <div className="flex flex-wrap items-center gap-4">
          <span className="text-sm font-medium text-[#94A3B8] whitespace-nowrap">
            Baru Selesai:
          </span>
          {completed.length === 0 ? (
            <span className="text-sm text-[#64748B]">Belum ada pesanan selesai hari ini.</span>
          ) : (
            <div className="flex flex-wrap items-center gap-4">
              {completed.map((order) => (
                <span
                  key={order.id}
                  className="font-mono text-lg font-semibold tabular-nums text-[#CBD5E1]"
                >
                  {order.queueNumber}
                </span>
              ))}
            </div>
          )}
        </div>
      </footer>
    </div>
  );
};
