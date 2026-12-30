import React, { useCallback, useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DashboardSummary } from '../../types/domain';
import { extractApiError, restaurantApi } from '../../services/api';
import { useToastStore } from '../../stores/useToastStore';
import { cn, formatRupiah } from '../../utils/format';
import { Button } from '../../components/common/Button';
import { ErrorState, LoadingState } from '../../components/common/Feedback';

const PERIOD_OPTIONS = [
  { days: 7, label: '7 Hari' },
  { days: 14, label: '14 Hari' },
  { days: 30, label: '30 Hari' },
  { days: 90, label: '90 Hari' },
];

export const AdminReportsPage: React.FC = () => {
  const pushToast = useToastStore((s) => s.push);
  const [days, setDays] = useState(7);
  const [report, setReport] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const data = await restaurantApi.getReports(days);
      setReport(data);
      setError(null);
    } catch (err) {
      setError(extractApiError(err, 'Gagal memuat laporan penjualan.'));
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const handleExportCsv = () => {
    if (!report) return;
    const header = ['Tanggal', 'Jumlah Pesanan', 'Pendapatan (Rp)'];
    const bodyRows = report.revenueByDay.map((d) => [d.date, String(d.orders), String(d.revenue)]);
    const topHeader = ['', '', ''];
    const prodHeader = ['Produk Terlaris', 'Qty Terjual', 'Pendapatan Produk (Rp)'];
    const prodRows = report.topProducts.map((p) => [
      `"${p.productName.replace(/"/g, '""')}"`,
      String(p.quantitySold),
      String(p.revenue),
    ]);

    const csv = [header, ...bodyRows, topHeader, prodHeader, ...prodRows]
      .map((r) => r.join(','))
      .join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Laporan-Penjualan-KalaRasa-${days}Hari.csv`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast({ title: 'Laporan CSV berhasil diunduh.', tone: 'success' });
  };

  if (loading) return <LoadingState label="Menyusun laporan penjualan..." />;
  if (error || !report) return <ErrorState message={error || 'Data laporan tidak tersedia.'} onRetry={loadReport} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#18181B]">
            Laporan Penjualan &amp; Rekap Pendapatan
          </h1>
          <p className="mt-1 text-sm text-[#63635E]">
            Analisis pendapatan, transaksi lunas, dan produk terlaris sesuai periode terpilih.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-[#EFECE6] p-1">
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.days}
                type="button"
                onClick={() => setDays(opt.days)}
                className={cn(
                  'h-8 rounded-md px-3 text-xs font-medium cursor-pointer transition-colors',
                  days === opt.days
                    ? 'bg-white text-[#18181B] shadow-sm'
                    : 'text-[#52524E] hover:text-[#18181B]'
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <Button size="sm" onClick={handleExportCsv}>
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </Button>
        </div>
      </div>

      {/* Recap KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Total Pendapatan', value: formatRupiah(report.totalRevenue) },
          { label: 'Transaksi Lunas', value: String(report.totalTransactions) },
          { label: 'Rata-rata Transaksi', value: formatRupiah(report.averageOrderValue) },
          { label: 'Dibatalkan', value: String(report.cancelledOrders) },
        ].map((item) => (
          <div key={item.label} className="rounded-xl border border-[#E6E5E0] bg-white p-5">
            <p className="text-xs text-[#63635E]">{item.label}</p>
            <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-[#18181B]">
              {item.value}
            </p>
          </div>
        ))}
      </div>

      {/* Trend Chart */}
      <section className="rounded-xl border border-[#E6E5E0] bg-white p-5">
        <h2 className="text-sm font-semibold text-[#18181B]">
          Tren Pendapatan ({days} Hari Terakhir)
        </h2>
        <div className="mt-4 h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={report.revenueByDay}>
              <CartesianGrid stroke="#EFECE6" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: '#63635E', fontSize: 11 }}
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
                formatter={(val: unknown) => [formatRupiah(Number(val)), 'Pendapatan']}
                contentStyle={{ borderRadius: 8, border: '1px solid #E6E5E0', fontSize: 12 }}
              />
              <Area
                type="monotone"
                dataKey="revenue"
                stroke="#0F5C4A"
                strokeWidth={2}
                fill="#0F5C4A"
                fillOpacity={0.12}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Best Selling Products */}
      <section className="overflow-hidden rounded-xl border border-[#E6E5E0] bg-white">
        <div className="border-b border-[#E6E5E0] px-5 py-4">
          <h2 className="text-sm font-semibold text-[#18181B]">Produk Terlaris</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[500px] text-left text-sm">
            <thead>
              <tr className="border-b border-[#E6E5E0] bg-[#FAFAF8] text-xs font-medium text-[#63635E]">
                <th className="px-5 py-3">Peringkat</th>
                <th className="px-4 py-3">Nama Produk</th>
                <th className="px-4 py-3 text-right">Terjual</th>
                <th className="px-5 py-3 text-right">Total Pendapatan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0EFEA]">
              {report.topProducts.map((p, idx) => (
                <tr key={p.productId} className="hover:bg-[#FAFAF8]">
                  <td className="px-5 py-3 font-mono text-xs tabular-nums text-[#63635E]">
                    {idx + 1}
                  </td>
                  <td className="px-4 py-3 font-semibold text-[#18181B]">{p.productName}</td>
                  <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-[#18181B]">
                    {p.quantitySold} porsi
                  </td>
                  <td className="px-5 py-3 text-right font-mono text-xs font-semibold tabular-nums text-[#0F5C4A]">
                    {formatRupiah(p.revenue)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
