import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DashboardSummary } from '../../types/domain';
import { extractApiError, restaurantApi } from '../../services/api';
import { realtimeService } from '../../services/realtime';
import {
  formatDateTime,
  formatRupiah,
  ORDER_SOURCE_LABEL,
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
} from '../../utils/format';
import { ErrorState, LoadingState } from '../../components/common/Feedback';
import { StatusLabel } from '../../components/common/StatusBadge';

export const AdminDashboardPage: React.FC = () => {
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    try {
      const summary = await restaurantApi.getDashboard();
      setData(summary);
      setError(null);
    } catch (err) {
      setError(extractApiError(err, 'Gagal memuat ringkasan dashboard.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
    return realtimeService.subscribe((evt) => {
      if (evt.event !== 'Connected' && evt.event !== 'MenuUpdated') {
        loadDashboard();
      }
    });
  }, [loadDashboard]);

  if (loading) return <LoadingState label="Memuat performa restoran..." />;
  if (error || !data) return <ErrorState message={error || 'Data tidak tersedia.'} onRetry={loadDashboard} />;

  const kpis = [
    { label: 'Total Pendapatan (7 Hari)', value: formatRupiah(data.totalRevenue) },
    { label: 'Total Transaksi Lunas', value: String(data.totalTransactions) },
    { label: 'Jumlah Pesanan', value: String(data.totalOrders) },
    { label: 'Pesanan Aktif', value: String(data.activeOrders) },
    { label: 'Pesanan Selesai', value: String(data.completedOrders) },
  ];

  const totalSource = data.qrOrderCount + data.cashierOrderCount;
  const qrPercent = totalSource > 0 ? Math.round((data.qrOrderCount / totalSource) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#18181B]">Dashboard Restoran</h1>
          <p className="mt-1 text-sm text-[#63635E]">
            Ringkasan performa transaksi, pendapatan, dan pesanan aktif dalam 7 hari terakhir.
          </p>
        </div>
        <Link
          to="/admin/reports"
          className="inline-flex h-9 items-center rounded-lg border border-[#DCDAD3] bg-white px-3.5 text-xs font-medium text-[#18181B] hover:bg-[#F7F7F5]"
        >
          Buka Laporan Lengkap
        </Link>
      </div>

      {/* KPI Row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {kpis.map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-xl border border-[#E6E5E0] bg-white px-4 py-4"
          >
            <p className="text-xs text-[#63635E]">{kpi.label}</p>
            <p className="mt-1.5 font-mono text-xl font-bold tabular-nums text-[#18181B]">
              {kpi.value}
            </p>
          </div>
        ))}
      </div>

      {/* Chart + Channel Split */}
      <div className="grid gap-6 lg:grid-cols-12">
        <section className="rounded-xl border border-[#E6E5E0] bg-white p-5 lg:col-span-8">
          <div className="flex items-baseline justify-between gap-2 pb-4">
            <h2 className="text-sm font-semibold text-[#18181B]">Grafik Pendapatan Harian</h2>
            <span className="text-xs text-[#63635E]">
              Rata-rata / order: {formatRupiah(data.averageOrderValue)}
            </span>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.revenueByDay}>
                <CartesianGrid stroke="#EFECE6" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: '#63635E', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: '#63635E', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `${Math.round(v / 1000)}rb`}
                />
                <Tooltip
                  formatter={(value: unknown) => [formatRupiah(Number(value)), 'Pendapatan']}
                  contentStyle={{
                    borderRadius: 8,
                    border: '1px solid #E6E5E0',
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="revenue" fill="#0F5C4A" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="flex flex-col justify-between rounded-xl border border-[#E6E5E0] bg-white p-5 lg:col-span-4">
          <div>
            <h2 className="text-sm font-semibold text-[#18181B]">Sumber Pemesanan</h2>
            <p className="mt-1 text-xs text-[#63635E]">
              Perbandingan transaksi QR Meja vs POS Kasir.
            </p>
            <div className="mt-5 h-3 w-full overflow-hidden rounded-full bg-[#EFECE6]">
              <div
                className="h-full bg-[#0F5C4A] transition-all"
                style={{ width: `${qrPercent}%` }}
              />
            </div>
            <dl className="mt-4 space-y-2.5 text-sm">
              <div className="flex justify-between">
                <dt className="text-[#52524E]">QR Meja</dt>
                <dd className="font-mono font-semibold tabular-nums text-[#0F5C4A]">
                  {data.qrOrderCount} ({qrPercent}%)
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#52524E]">POS Kasir (Walk-in)</dt>
                <dd className="font-mono font-semibold tabular-nums text-[#18181B]">
                  {data.cashierOrderCount} ({100 - qrPercent}%)
                </dd>
              </div>
            </dl>
          </div>

          <div className="mt-6 border-t border-[#E6E5E0] pt-4">
            <h3 className="text-xs font-semibold text-[#18181B]">Produk Terlaris</h3>
            <ul className="mt-2.5 space-y-2 text-xs">
              {data.topProducts.slice(0, 4).map((p) => (
                <li key={p.productId} className="flex justify-between gap-2">
                  <span className="truncate text-[#52524E]">{p.productName}</span>
                  <span className="shrink-0 font-mono font-semibold tabular-nums text-[#18181B]">
                    {p.quantitySold}x
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>

      {/* Recent Orders Table */}
      <section className="overflow-hidden rounded-xl border border-[#E6E5E0] bg-white">
        <div className="flex items-center justify-between border-b border-[#E6E5E0] px-5 py-4">
          <h2 className="text-sm font-semibold text-[#18181B]">Pesanan Terbaru</h2>
          <Link to="/admin/transactions" className="text-xs font-medium text-[#0F5C4A] hover:underline">
            Lihat Semua Transaksi
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead>
              <tr className="border-b border-[#E6E5E0] bg-[#FAFAF8] text-xs font-medium text-[#63635E]">
                <th className="px-5 py-3">Antrean / Order</th>
                <th className="px-4 py-3">Sumber</th>
                <th className="px-4 py-3">Meja</th>
                <th className="px-4 py-3">Pembayaran</th>
                <th className="px-4 py-3">Status Order</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-5 py-3 text-right">Waktu</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0EFEA]">
              {data.recentOrders.map((order) => {
                const oMeta = ORDER_STATUS_META[order.orderStatus];
                const pMeta = PAYMENT_STATUS_META[order.paymentStatus];
                return (
                  <tr key={order.id} className="hover:bg-[#FAFAF8]">
                    <td className="px-5 py-3">
                      <span className="font-mono font-semibold tabular-nums text-[#18181B]">
                        {order.queueNumber}
                      </span>
                      <span className="ml-2 font-mono text-xs text-[#63635E]">
                        {order.orderNumber}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-[#52524E]">
                      {ORDER_SOURCE_LABEL[order.source]}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#52524E]">
                      {order.tableNumber ? `Meja ${order.tableNumber}` : 'Takeaway'}
                    </td>
                    <td className="px-4 py-3">
                      <StatusLabel label={pMeta.label} tone={pMeta.tone} />
                    </td>
                    <td className="px-4 py-3">
                      <StatusLabel label={oMeta.label} tone={oMeta.tone} />
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums text-[#18181B]">
                      {formatRupiah(order.totalAmount)}
                    </td>
                    <td className="px-5 py-3 text-right text-xs text-[#63635E]">
                      {formatDateTime(order.createdAt)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
