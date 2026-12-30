import React, { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import {
  BarChart3,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Menu,
  QrCode,
  Receipt,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';
import { cn } from '../../utils/format';
import { StaffLoginGate } from '../../components/common/StaffLoginGate';

const NAV_ITEMS = [
  { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/admin/menu', label: 'Manajemen Menu', icon: UtensilsCrossed },
  { to: '/admin/categories', label: 'Kategori', icon: FolderKanban },
  { to: '/admin/tables', label: 'Meja & QR', icon: QrCode },
  { to: '/admin/users', label: 'Pengguna & Role', icon: Users },
  { to: '/admin/transactions', label: 'Transaksi', icon: Receipt },
  { to: '/admin/reports', label: 'Laporan', icon: BarChart3 },
];

export const AdminLayout: React.FC = () => {
  const { user, logout } = useAuthStore();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const renderLinks = (onSelect?: () => void) => (
    <nav className="space-y-1">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onSelect}
            className={({ isActive }) =>
              cn(
                'flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors whitespace-nowrap',
                isActive
                  ? 'bg-[#E6F4F0] text-[#0F5C4A]'
                  : 'text-[#52524E] hover:bg-[#F7F7F5] hover:text-[#18181B]'
              )
            }
          >
            <Icon className="h-4 w-4 shrink-0" />
            {item.label}
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <StaffLoginGate
      requiredRoles={['admin']}
      moduleTitle="Backoffice Admin"
      moduleSubtitle="Panel pengelolaan restoran Kala Rasa untuk menu, meja QR, staf, transaksi, dan laporan."
    >
      <div className="flex min-h-screen bg-[#F7F7F5] text-[#18181B]">
        {/* Desktop Sidebar */}
        <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col justify-between border-r border-[#E6E5E0] bg-white p-4 lg:flex">
          <div>
            <div className="mb-6 flex items-center justify-between px-2 pt-1">
              <Link to="/" className="text-lg font-bold tracking-tight text-[#18181B]">
                Kala Rasa
              </Link>
              <span className="text-[11px] font-medium text-[#63635E]">Admin</span>
            </div>
            {renderLinks()}
          </div>

          <div className="space-y-2 border-t border-[#E6E5E0] pt-4">
            <div className="px-2">
              <p className="truncate text-xs font-semibold text-[#18181B]">{user?.name}</p>
              <p className="truncate text-[11px] text-[#63635E]">{user?.email}</p>
            </div>
            <div className="flex gap-1.5">
              <Link
                to="/"
                className="flex h-9 flex-1 items-center justify-center rounded-lg border border-[#E6E5E0] text-xs font-medium text-[#52524E] hover:bg-[#F7F7F5]"
              >
                Beranda
              </Link>
              <button
                type="button"
                onClick={() => logout()}
                aria-label="Keluar"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E6E5E0] text-[#52524E] hover:bg-[#FEE2E2] hover:text-[#991B1B] cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </aside>

        {/* Mobile Drawer */}
        {drawerOpen && (
          <div
            className="fixed inset-0 z-50 flex bg-black/40 lg:hidden"
            onClick={(e) => {
              if (e.target === e.currentTarget) setDrawerOpen(false);
            }}
          >
            <div className="flex h-full w-64 flex-col justify-between bg-white p-4 shadow-xl">
              <div>
                <div className="mb-6 flex items-center justify-between px-2">
                  <span className="text-lg font-bold tracking-tight">Kala Rasa</span>
                  <button
                    type="button"
                    onClick={() => setDrawerOpen(false)}
                    aria-label="Tutup menu"
                    className="rounded-lg p-1.5 text-[#63635E] hover:bg-[#F7F7F5]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                {renderLinks(() => setDrawerOpen(false))}
              </div>
              <button
                type="button"
                onClick={() => logout()}
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-[#E6E5E0] text-xs font-medium text-[#52524E]"
              >
                <LogOut className="h-3.5 w-3.5" />
                Keluar ({user?.name})
              </button>
            </div>
          </div>
        )}

        {/* Main Content */}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-[#E6E5E0] bg-white px-4 lg:hidden">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Buka navigasi"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E6E5E0]"
            >
              <Menu className="h-4 w-4" />
            </button>
            <span className="text-sm font-bold tracking-tight">Kala Rasa Backoffice</span>
            <Link to="/" className="text-xs font-medium text-[#0F5C4A]">
              Beranda
            </Link>
          </header>

          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
            <Outlet />
          </main>
        </div>
      </div>
    </StaffLoginGate>
  );
};
