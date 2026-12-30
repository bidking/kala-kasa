import React, { useCallback, useEffect, useState } from 'react';
import type { Order, Payment, PaymentWebhookLog } from '../../types/domain';
import { extractApiError, restaurantApi } from '../../services/api';
import {
  formatDateTime,
  formatRupiah,
  ORDER_STATUS_META,
  PAYMENT_METHOD_LABEL,
  PAYMENT_STATUS_META,
} from '../../utils/format';
import { EmptyState, ErrorState, LoadingState, Modal } from '../../components/common/Feedback';
import { StatusLabel } from '../../components/common/StatusBadge';
import { Select } from '../../components/common/Field';
import { Button } from '../../components/common/Button';

interface TransactionRow {
  payment: Payment;
  order: Order | null;
  webhooks: PaymentWebhookLog[];
}

export const AdminTransactionsPage: React.FC = () => {
  const [rows, setRows] = useState<TransactionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [selected, setSelected] = useState<TransactionRow | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await restaurantApi.getTransactions({
        status: statusFilter || undefined,
        from: fromDate || undefined,
        to: toDate || undefined,
      });
      setRows(data);
      setError(null);
    } catch (err) {
      setError(extractApiError(err, 'Gagal memuat riwayat transaksi.'));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, fromDate, toDate]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#18181B]">Riwayat Transaksi</h1>
        <p className="mt-1 text-sm text-[#63635E]">
          Pantau invoice, metode pembayaran, status transaksi terpisah dari status order, dan log
          validasi webhook.
        </p>
      </div>

      {/* Filters */}
      <div className="grid gap-3 rounded-xl border border-[#E6E5E0] bg-white p-4 sm:grid-cols-4">
        <Select
          label="Status Pembayaran"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="">Semua Status</option>
          <option value="paid">Lunas</option>
          <option value="pending">Menunggu Konfirmasi</option>
          <option value="failed">Gagal</option>
          <option value="expired">Kedaluwarsa</option>
          <option value="refunded">Refund</option>
        </Select>
        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-[#3F3F3A]">Dari Tanggal</label>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="h-10 w-full rounded-lg border border-[#DCDAD3] px-3 text-sm"
          />
        </div>
        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-[#3F3F3A]">Sampai Tanggal</label>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="h-10 w-full rounded-lg border border-[#DCDAD3] px-3 text-sm"
          />
        </div>
        <div className="flex items-end">
          <Button
            variant="outline"
            fullWidth
            onClick={() => {
              setStatusFilter('');
              setFromDate('');
              setToDate('');
            }}
          >
            Reset Filter
          </Button>
        </div>
      </div>

      {loading ? (
        <LoadingState label="Memuat transaksi..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadData} />
      ) : rows.length === 0 ? (
        <EmptyState
          title="Tidak ada transaksi ditemukan"
          description="Sesuaikan filter tanggal atau status pembayaran untuk melihat hasil lainnya."
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-[#E6E5E0] bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-sm">
              <thead>
                <tr className="border-b border-[#E6E5E0] bg-[#FAFAF8] text-xs font-medium text-[#63635E]">
                  <th className="px-5 py-3">Invoice</th>
                  <th className="px-4 py-3">Order</th>
                  <th className="px-4 py-3">Metode</th>
                  <th className="px-4 py-3">Status Bayar</th>
                  <th className="px-4 py-3">Status Order</th>
                  <th className="px-4 py-3 text-right">Nominal</th>
                  <th className="px-4 py-3">Waktu</th>
                  <th className="px-5 py-3 text-right">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EFEA]">
                {rows.map((row) => {
                  const pMeta = PAYMENT_STATUS_META[row.payment.status];
                  const oMeta = row.order ? ORDER_STATUS_META[row.order.orderStatus] : null;
                  return (
                    <tr key={row.payment.id} className="hover:bg-[#FAFAF8]">
                      <td className="px-5 py-3 font-mono text-xs font-semibold text-[#18181B]">
                        {row.payment.invoiceNumber}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-[#52524E]">
                        {row.order ? `${row.order.queueNumber} · ${row.order.orderNumber.slice(-4)}` : '-'}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#52524E]">
                        {PAYMENT_METHOD_LABEL[row.payment.method]}
                      </td>
                      <td className="px-4 py-3">
                        <StatusLabel label={pMeta.label} tone={pMeta.tone} />
                      </td>
                      <td className="px-4 py-3">
                        {oMeta ? <StatusLabel label={oMeta.label} tone={oMeta.tone} /> : '-'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums">
                        {formatRupiah(row.payment.amount)}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#63635E]">
                        {formatDateTime(row.payment.createdAt)}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <Button size="sm" variant="ghost" onClick={() => setSelected(row)}>
                          Lihat
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `Invoice ${selected.payment.invoiceNumber}` : ''}
        maxWidthClass="max-w-lg"
      >
        {selected && (
          <div className="space-y-4 text-sm">
            <dl className="grid grid-cols-2 gap-3 rounded-lg bg-[#F7F7F5] p-4 text-xs">
              <div>
                <dt className="text-[#63635E]">Metode</dt>
                <dd className="mt-0.5 font-semibold text-[#18181B]">
                  {PAYMENT_METHOD_LABEL[selected.payment.method]}
                </dd>
              </div>
              <div>
                <dt className="text-[#63635E]">Nominal</dt>
                <dd className="mt-0.5 font-mono font-semibold tabular-nums text-[#18181B]">
                  {formatRupiah(selected.payment.amount)}
                </dd>
              </div>
              <div>
                <dt className="text-[#63635E]">Status Pembayaran</dt>
                <dd className="mt-0.5">
                  <StatusLabel
                    label={PAYMENT_STATUS_META[selected.payment.status].label}
                    tone={PAYMENT_STATUS_META[selected.payment.status].tone}
                  />
                </dd>
              </div>
              <div>
                <dt className="text-[#63635E]">Referensi Gateway</dt>
                <dd className="mt-0.5 font-mono text-[11px] text-[#18181B]">
                  {selected.payment.qrisReference || 'Direct POS'}
                </dd>
              </div>
            </dl>

            <div>
              <h3 className="text-xs font-semibold text-[#18181B]">Log Audit Webhook Pembayaran</h3>
              {selected.webhooks.length === 0 ? (
                <p className="mt-1.5 text-xs text-[#63635E]">
                  Tidak ada log webhook (pembayaran langsung POS kasir atau belum masuk callback).
                </p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {selected.webhooks.map((w) => (
                    <li
                      key={w.id}
                      className="rounded-lg border border-[#E6E5E0] bg-white p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-[#18181B]">
                          {w.eventType}
                        </span>
                        <StatusLabel
                          label={
                            w.duplicateIgnored
                              ? 'Duplikat Diabaikan'
                              : w.signatureValid
                              ? 'Signature Valid'
                              : 'Signature Ditolak'
                          }
                          tone={
                            w.duplicateIgnored
                              ? 'amber'
                              : w.signatureValid
                              ? 'brand'
                              : 'crimson'
                          }
                        />
                      </div>
                      <p className="mt-1 text-[#52524E]">{w.payloadSummary}</p>
                      <p className="mt-0.5 font-mono text-[10px] text-[#9A9A92]">
                        Key: {w.idempotencyKey} · {formatDateTime(w.processedAt)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
