import React, { useEffect, useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { ClipboardList, LogOut, Monitor, PlusCircle } from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';
import { useToastStore } from '../../stores/useToastStore';
import { realtimeService } from '../../services/realtime';
import { ROLE_LABEL, cn } from '../../utils/format';
import { StaffLoginGate } from '../../components/common/StaffLoginGate';

export const WaiterLayout: React.FC = () => {
  const { user, logout } = useAuthStore();
  const pushToast = useToastStore((s) => s.push);
  const [connected, setConnected] = useState(realtimeService.getStatus());

  useEffect(() => {
    const offStatus = realtimeService.onStatusChange(setConnected);
    const offEvt = realtimeService.subscribe((evt) => {
      if (evt.event === 'OrderReady') {
        pushToast({
          title: `Pesanan siap: ${evt.payload.queueNumber || evt.payload.orderNumber}`,
          description: evt.payload.order?.tableNumber
            ? `Antar ke Meja ${evt.payload.order.tableNumber}.`
            : 'Pesanan Takeaway siap diserahkan.',
          tone: 'success',
        });
      }
      if (evt.event === 'OrderSentToKitchen' && evt.payload.order?.source === 'qr') {
        pushToast({
          title: `Pesanan QR baru: ${evt.payload.queueNumber}`,
          description: evt.payload.order.tableNumber
            ? `Dari Meja ${evt.payload.order.tableNumber}`
            : undefined,
          tone: 'neutral',
        });
      }
    });
    return () => {
      offStatus();
      offEvt();
    };
  }, [pushToast]);

  return (
    <StaffLoginGate
      requiredRoles={['waiter', 'admin']}
      moduleTitle="Pelayan & Kasir POS"
      moduleSubtitle="Kelola pesanan QR masuk, antar hidangan, dan input pesanan walk-in."
    >
      <div className="min-h-screen bg-[#F7F7F5] text-[#18181B]">
        <header className="sticky top-0 z-30 border-b border-[#E6E5E0] bg-white">
          <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
            <div className="flex items-center gap-6 min-w-0">
              <Link
                to="/"
                className="text-base font-bold tracking-tight text-[#18181B] whitespace-nowrap shrink-0"
              >
                Kala Rasa
              </Link>
              <nav className="flex items-center gap-1">
                <NavLink
                  to="/waiter/orders"
                  className={({ isActive }) =>
                    cn(
                      'inline-flex h-9 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg px-3 text-sm font-medium transition-colors',
                      isActive
                        ? 'bg-[#E6F4F0] text-[#0F5C4A]'
                        : 'text-[#63635E] hover:bg-[#F7F7F5] hover:text-[#18181B]'
                    )
                  }
                >
                  <ClipboardList className="h-4 w-4" />
                  Pesanan
                </NavLink>
                <NavLink
                  to="/waiter/cashier"
                  className={({ isActive }) =>
                    cn(
                      'inline-flex h-9 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg px-3 text-sm font-medium transition-colors',
                      isActive
                        ? 'bg-[#E6F4F0] text-[#0F5C4A]'
                        : 'text-[#63635E] hover:bg-[#F7F7F5] hover:text-[#18181B]'
                    )
                  }
                >
                  <PlusCircle className="h-4 w-4" />
                  Kasir Walk-in
                </NavLink>
                <Link
                  to="/display"
                  target="_blank"
                  className="hidden h-9 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg px-3 text-sm font-medium text-[#63635E] hover:bg-[#F7F7F5] hover:text-[#18181B] md:inline-flex"
                >
                  <Monitor className="h-4 w-4" />
                  Layar TV
                </Link>
              </nav>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <span
                className={cn(
                  'hidden rounded px-2 py-0.5 text-xs font-medium sm:inline-flex',
                  connected
                    ? 'bg-[#E6F4F0] text-[#0F5C4A]'
                    : 'bg-[#FEF3C7] text-[#92400E]'
                )}
              >
                {connected ? 'Realtime aktif' : 'Menghubungkan...'}
              </span>
              <span className="hidden text-xs text-[#63635E] lg:inline">
                {user?.name} · {user ? ROLE_LABEL[user.role] : ''}
              </span>
              <button
                type="button"
                onClick={() => logout()}
                aria-label="Keluar"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E6E5E0] bg-white px-3 text-xs font-medium text-[#52524E] hover:bg-[#F7F7F5] hover:text-[#18181B] cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Keluar</span>
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
          <Outlet />
        </main>
      </div>
    </StaffLoginGate>
  );
};
