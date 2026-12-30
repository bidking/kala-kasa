import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ChefHat,
  ClipboardList,
  LayoutDashboard,
  Monitor,
  QrCode,
} from 'lucide-react';
import type { RestaurantTable } from '../../types/domain';
import { restaurantApi } from '../../services/api';
import { TABLE_STATUS_META } from '../../utils/format';
import { StatusLabel } from '../../components/common/StatusBadge';

const HERO_IMAGE = '/src/assets/images/hero_kala_rasa_1798596029444.jpg';

export const HubPage: React.FC = () => {
  const [tables, setTables] = useState<RestaurantTable[]>([]);

  useEffect(() => {
    restaurantApi
      .getTables()
      .then((list) => setTables(list.filter((t) => t.status !== 'inactive')))
      .catch(() => {});
  }, []);

  const defaultToken = tables[0]?.qrToken || 'KR-01-A91F2C';

  const modules = [
    {
      title: 'Customer QR Ordering',
      description: 'Menu mobile terkunci pada token QR meja, keranjang, checkout QRIS, dan pelacakan antrean.',
      to: `/menu/${defaultToken}`,
      cta: 'Buka Menu Meja 01',
      icon: QrCode,
    },
    {
      title: 'Pelayan & Kasir POS',
      description: 'Kelola pesanan masuk QR, ambil tanggung jawab order, input pesanan walk-in, dan antar ke meja.',
      to: '/waiter',
      cta: 'Masuk Modul Pelayan',
      icon: ClipboardList,
    },
    {
      title: 'Kitchen Display System',
      description: 'Papan dapur kontras tinggi dengan timer antrean, indikator keterlambatan, dan pembaruan instan.',
      to: '/kitchen',
      cta: 'Buka Layar Dapur',
      icon: ChefHat,
    },
    {
      title: 'Layar Antrean TV Restoran',
      description: 'Tampilan publik jarak jauh berisi nomor antrean yang sedang diproses, siap dipanggil, dan selesai.',
      to: '/display',
      cta: 'Buka Layar TV',
      icon: Monitor,
    },
    {
      title: 'Backoffice Admin',
      description: 'Kelola menu, kategori, meja & download QR, staf & role, transaksi webhook, serta laporan CSV.',
      to: '/admin',
      cta: 'Masuk Backoffice',
      icon: LayoutDashboard,
    },
  ];

  return (
    <div className="min-h-screen bg-[#F7F7F5] text-[#18181B]">
      {/* Strict 3-zone top bar contract */}
      <header className="sticky top-0 z-30 border-b border-[#E6E5E0] bg-[#F7F7F5]/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-6">
          <Link
            to="/"
            className="whitespace-nowrap shrink-0 text-lg font-bold tracking-tight text-[#18181B]"
          >
            Kala Rasa
          </Link>

          <nav className="hidden items-center gap-6 text-sm font-medium text-[#63635E] md:flex">
            <Link
              to={`/menu/${defaultToken}`}
              className="whitespace-nowrap shrink-0 transition-colors hover:text-[#18181B]"
            >
              Menu QR
            </Link>
            <Link
              to="/waiter"
              className="whitespace-nowrap shrink-0 transition-colors hover:text-[#18181B]"
            >
              Pelayan
            </Link>
            <Link
              to="/kitchen"
              className="whitespace-nowrap shrink-0 transition-colors hover:text-[#18181B]"
            >
              Dapur
            </Link>
            <Link
              to="/display"
              className="whitespace-nowrap shrink-0 transition-colors hover:text-[#18181B]"
            >
              Layar TV
            </Link>
          </nav>

          <Link
            to="/admin"
            className="whitespace-nowrap shrink-0 inline-flex h-9 items-center rounded-lg bg-[#0F5C4A] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#0B4739]"
          >
            Backoffice
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-10 md:py-14">
        {/* Split editorial hero */}
        <section className="grid items-stretch gap-8 lg:grid-cols-12">
          <div className="flex flex-col justify-center lg:col-span-5">
            <p className="text-xs font-medium text-[#0F5C4A]">
              Kala Rasa Bistro &amp; Roastery · Satu Outlet
            </p>
            <h1 className="mt-3 text-balance text-3xl font-bold tracking-tight text-[#18181B] sm:text-4xl lg:text-[42px] lg:leading-[1.12]">
              Sistem Pemesanan QR &amp; POS Terpadu
            </h1>
            <p className="mt-4 max-w-md text-[15px] leading-relaxed text-[#63635E]">
              Lima antarmuka operasional yang terhubung secara realtime ke satu backend otoritatif:
              pemesanan meja melalui QR, kasir pelayan, KDS dapur, layar antrean TV, dan Backoffice
              manajemen restoran.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link
                to={`/menu/${defaultToken}`}
                className="inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-lg bg-[#0F5C4A] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#0B4739]"
              >
                Simulasi Scan QR Meja
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/display"
                className="inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-lg border border-[#DCDAD3] bg-white px-5 text-sm font-medium text-[#18181B] transition-colors hover:bg-[#EFECE6]"
              >
                Lihat Layar Antrean TV
              </Link>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-[#E6E5E0] bg-[#EFECE6] lg:col-span-7">
            <img
              src={HERO_IMAGE}
              alt="Ruang makan restoran modern Kala Rasa"
              referrerPolicy="no-referrer"
              className="h-64 w-full object-cover sm:h-80 lg:h-full lg:min-h-[340px]"
            />
          </div>
        </section>

        {/* Five core UI modules */}
        <section className="mt-14">
          <div className="flex items-end justify-between border-b border-[#E6E5E0] pb-4">
            <div>
              <h2 className="text-xl font-semibold tracking-tight text-[#18181B]">
                Lima Antarmuka Operasional
              </h2>
              <p className="mt-1 text-sm text-[#63635E]">
                Buka modul di tab berbeda untuk menguji sinkronisasi pesanan secara langsung.
              </p>
            </div>
          </div>

          <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {modules.map((mod) => {
              const Icon = mod.icon;
              return (
                <Link
                  key={mod.to}
                  to={mod.to}
                  className="group flex flex-col justify-between rounded-xl border border-[#E6E5E0] bg-white p-6 transition-colors hover:border-[#0F5C4A]"
                >
                  <div>
                    <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-lg bg-[#E6F4F0] text-[#0F5C4A]">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <h3 className="text-base font-semibold text-[#18181B]">{mod.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-[#63635E]">
                      {mod.description}
                    </p>
                  </div>
                  <div className="mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-[#0F5C4A] group-hover:translate-x-0.5 transition-transform">
                    {mod.cta}
                    <ArrowRight className="h-4 w-4" />
                  </div>
                </Link>
              );
            })}
          </div>
        </section>

        {/* Direct Table QR shortcuts for quick testing */}
        {tables.length > 0 && (
          <section className="mt-14">
            <div className="border-b border-[#E6E5E0] pb-4">
              <h2 className="text-xl font-semibold tracking-tight text-[#18181B]">
                Pintasan QR Meja
              </h2>
              <p className="mt-1 text-sm text-[#63635E]">
                Setiap meja memiliki token unik yang mengunci identitas pemesanan pelanggan.
              </p>
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-2 md:grid-cols-4">
              {tables.map((table) => {
                const meta = TABLE_STATUS_META[table.status];
                return (
                  <Link
                    key={table.id}
                    to={`/menu/${table.qrToken}`}
                    className="flex items-center justify-between rounded-xl border border-[#E6E5E0] bg-white px-4 py-3.5 transition-colors hover:border-[#0F5C4A]"
                  >
                    <div>
                      <p className="text-sm font-semibold text-[#18181B]">{table.name}</p>
                      <p className="mt-0.5 text-xs text-[#63635E]">
                        {table.zone} · {table.capacity} kursi
                      </p>
                    </div>
                    <StatusLabel label={meta.label} tone={meta.tone} />
                  </Link>
                );
              })}
            </div>
          </section>
        )}
      </main>

      <footer className="mt-16 border-t border-[#E6E5E0] py-6">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 text-xs text-[#63635E]">
          <span>© 2026 Kala Rasa Bistro &amp; Roastery</span>
          <span>Arsitektur Modular Monolith · REST API &amp; WebSocket Realtime</span>
        </div>
      </footer>
    </div>
  );
};
