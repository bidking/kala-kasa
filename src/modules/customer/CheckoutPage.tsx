import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, CheckCircle2, QrCode, Smartphone } from 'lucide-react';
import type { Order, Payment, PaymentMethod } from '../../types/domain';
import { extractApiError, restaurantApi } from '../../services/api';
import { useCartStore } from '../../stores/useCartStore';
import { useToastStore } from '../../stores/useToastStore';
import { cn, formatRupiah } from '../../utils/format';
import { Button } from '../../components/common/Button';
import { Input } from '../../components/common/Field';
import { QrCodeCanvas } from '../../components/common/QrCodeCanvas';

export const CustomerCheckoutPage: React.FC = () => {
  const navigate = useNavigate();
  const pushToast = useToastStore((s) => s.push);
  const {
    tableToken,
    tableName,
    items,
    orderNotes,
    customerName,
    setCustomerName,
    clearCart,
    getSubtotal,
  } = useCartStore();

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('qris');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Payment waiting screen state
  const [pendingOrder, setPendingOrder] = useState<Order | null>(null);
  const [pendingPayment, setPendingPayment] = useState<Payment | null>(null);
  const [webhookLoading, setWebhookLoading] = useState(false);
  const [paymentState, setPaymentState] = useState<'idle' | 'waiting' | 'failed' | 'expired'>('idle');
  const [remainingSec, setRemainingSec] = useState(600);

  useEffect(() => {
    if (paymentState !== 'waiting' || !pendingPayment?.expiresAt) return;
    const timer = window.setInterval(() => {
      const diff = Math.max(
        0,
        Math.floor((new Date(pendingPayment.expiresAt!).getTime() - Date.now()) / 1000)
      );
      setRemainingSec(diff);
      if (diff === 0) {
        setPaymentState('expired');
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [paymentState, pendingPayment]);

  const subtotal = getSubtotal();
  const serviceCharge = Math.round(subtotal * 0.05);
  const tax = Math.round((subtotal + serviceCharge) * 0.1);
  const estimatedTotal = subtotal + serviceCharge + tax;

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tableToken || items.length === 0) {
      setError('Keranjang kosong atau meja belum terdeteksi.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const { order, payment } = await restaurantApi.createOrder({
        source: 'qr',
        orderType: 'dine_in',
        tableToken,
        customerName: customerName.trim() || undefined,
        notes: orderNotes,
        paymentMethod,
        items: items.map((i) => ({
          productId: i.productId,
          quantity: i.quantity,
          notes: i.notes,
        })),
      });

      setPendingOrder(order);
      setPendingPayment(payment);
      setPaymentState('waiting');
      setRemainingSec(600);
    } catch (err) {
      setError(extractApiError(err, 'Gagal membuat transaksi pembayaran.'));
    } finally {
      setSubmitting(false);
    }
  };

  // Trigger a signed server-to-server webhook callback for verification
  const triggerWebhook = async (status: 'paid' | 'failed' | 'expired') => {
    if (!pendingPayment || !pendingOrder) return;
    setWebhookLoading(true);
    setError(null);
    try {
      const result = await restaurantApi.simulatePaymentWebhook(pendingPayment.id, status);
      if (status === 'paid' && result.order) {
        clearCart();
        pushToast({
          title: 'Pembayaran tervalidasi!',
          description: `Nomor antrean Anda: ${result.order.queueNumber}`,
          tone: 'success',
        });
        navigate(`/order/${result.order.orderNumber}`, { replace: true });
      } else {
        setPaymentState(status === 'expired' ? 'expired' : 'failed');
      }
    } catch (err) {
      setError(extractApiError(err, 'Gagal memproses konfirmasi pembayaran.'));
    } finally {
      setWebhookLoading(false);
    }
  };

  const handleRetryPayment = async () => {
    if (!pendingOrder) return;
    setWebhookLoading(true);
    setError(null);
    try {
      const { order, payment } = await restaurantApi.retryOrderPayment(pendingOrder.id);
      setPendingOrder(order);
      setPendingPayment(payment);
      setPaymentState('waiting');
      setRemainingSec(600);
    } catch (err) {
      setError(extractApiError(err, 'Gagal memulai ulang pembayaran.'));
    } finally {
      setWebhookLoading(false);
    }
  };

  const handleCancelTransaction = async () => {
    if (!pendingOrder) return;
    setWebhookLoading(true);
    try {
      await restaurantApi.cancelOrderPayment(pendingOrder.id);
      setPendingOrder(null);
      setPendingPayment(null);
      setPaymentState('idle');
      pushToast({
        title: 'Transaksi dibatalkan',
        description: 'Tidak ada pesanan aktif yang dikirim ke dapur.',
        tone: 'neutral',
      });
      navigate(tableToken ? `/menu/${tableToken}` : '/');
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setWebhookLoading(false);
    }
  };

  const mm = String(Math.floor(remainingSec / 60)).padStart(2, '0');
  const ss = String(remainingSec % 60).padStart(2, '0');

  if (!tableToken && !pendingOrder) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F7F5] p-6">
        <div className="max-w-sm rounded-xl border border-[#E6E5E0] bg-white p-6 text-center">
          <p className="text-sm font-medium text-[#18181B]">Sesi meja tidak ditemukan</p>
          <p className="mt-1 text-xs text-[#63635E]">
            Silakan scan QR Code pada meja terlebih dahulu.
          </p>
          <Button className="mt-4" onClick={() => navigate('/')}>
            Kembali ke Beranda
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F7F7F5] pb-16 text-[#18181B]">
      <header className="sticky top-0 z-20 border-b border-[#E6E5E0] bg-white">
        <div className="mx-auto flex h-14 max-w-2xl items-center justify-between px-4 sm:px-6">
          {paymentState === 'idle' ? (
            <Link
              to="/cart"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[#52524E] hover:text-[#18181B]"
            >
              <ArrowLeft className="h-4 w-4" />
              Keranjang
            </Link>
          ) : (
            <span className="text-xs text-[#63635E]">Invoice {pendingPayment?.invoiceNumber}</span>
          )}
          <span className="text-sm font-semibold">Pembayaran</span>
          <span className="text-xs font-medium text-[#0F5C4A]">{tableName}</span>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 pt-6 sm:px-6">
        {/* Waiting for QRIS / E-Wallet webhook verification */}
        {paymentState !== 'idle' && pendingOrder && pendingPayment ? (
          <div className="rounded-2xl border border-[#E6E5E0] bg-white p-6 text-center sm:p-8">
            {paymentState === 'waiting' ? (
              <>
                <p className="text-xs font-medium text-[#B45309]">
                  Menunggu Validasi Pembayaran · Berakhir dalam{' '}
                  <span className="font-mono tabular-nums">
                    {mm}:{ss}
                  </span>
                </p>
                <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#18181B]">
                  Scan Kode {pendingPayment.method === 'qris' ? 'QRIS' : 'E-Wallet'}
                </h1>
                <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#0F5C4A]">
                  {formatRupiah(pendingPayment.amount)}
                </p>

                <div className="mx-auto mt-6 inline-flex flex-col items-center rounded-xl border border-[#E6E5E0] bg-white p-4">
                  <QrCodeCanvas
                    value={pendingPayment.qrisPayload || pendingPayment.invoiceNumber}
                    size={200}
                  />
                  <span className="mt-2 font-mono text-[11px] text-[#63635E]">
                    {pendingPayment.qrisReference}
                  </span>
                </div>

                <p className="mx-auto mt-4 max-w-sm text-xs leading-relaxed text-[#63635E]">
                  Pesanan hanya akan dibuat di antrean dapur setelah backend memvalidasi signature
                  webhook payment gateway secara idempotent.
                </p>

                {error && (
                  <div className="mt-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]">
                    {error}
                  </div>
                )}

                <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
                  <Button
                    loading={webhookLoading}
                    onClick={() => triggerWebhook('paid')}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Konfirmasi Pembayaran (Webhook Valid)
                  </Button>
                  <Button
                    variant="outline"
                    disabled={webhookLoading}
                    onClick={() => triggerWebhook('failed')}
                  >
                    Simulasi Gagal
                  </Button>
                </div>
                <button
                  type="button"
                  disabled={webhookLoading}
                  onClick={handleCancelTransaction}
                  className="mt-4 text-xs font-medium text-[#63635E] hover:text-[#991B1B] cursor-pointer"
                >
                  Batalkan transaksi ini
                </button>
              </>
            ) : (
              <>
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#FEE2E2] text-[#991B1B]">
                  <AlertTriangle className="h-6 w-6" />
                </div>
                <h1 className="text-xl font-bold text-[#18181B]">
                  {paymentState === 'expired' ? 'Pembayaran Kedaluwarsa' : 'Pembayaran Gagal'}
                </h1>
                <p className="mx-auto mt-2 max-w-sm text-sm text-[#63635E]">
                  Tidak ada pesanan aktif yang diteruskan ke dapur. Anda dapat mengulang pembayaran
                  atau membatalkan transaksi ini.
                </p>
                {error && (
                  <div className="mt-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]">
                    {error}
                  </div>
                )}
                <div className="mt-6 flex flex-col justify-center gap-2.5 sm:flex-row">
                  <Button loading={webhookLoading} onClick={handleRetryPayment}>
                    Bayar Ulang ({formatRupiah(pendingPayment.amount)})
                  </Button>
                  <Button
                    variant="outline"
                    disabled={webhookLoading}
                    onClick={handleCancelTransaction}
                  >
                    Batalkan Transaksi
                  </Button>
                </div>
              </>
            )}
          </div>
        ) : (
          <form onSubmit={handleCreateOrder} className="space-y-6">
            <div className="rounded-xl border border-[#E6E5E0] bg-white p-5">
              <h1 className="text-base font-semibold text-[#18181B]">Data Pemesan</h1>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <Input
                  label="Nama Pemesan"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Contoh: Nadia"
                  required
                />
                <Input
                  label="Identitas Meja (QR Terkunci)"
                  value={tableName || ''}
                  disabled
                />
              </div>
            </div>

            <div className="rounded-xl border border-[#E6E5E0] bg-white p-5">
              <h2 className="text-base font-semibold text-[#18181B]">Pilih Metode Pembayaran</h2>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {[
                  {
                    id: 'qris' as PaymentMethod,
                    title: 'QRIS Instan',
                    desc: 'Scan melalui mobile banking atau dompet digital mana saja.',
                    icon: QrCode,
                  },
                  {
                    id: 'ewallet' as PaymentMethod,
                    title: 'E-Wallet / Virtual Account',
                    desc: 'Validasi otomatis melalui webhook payment gateway.',
                    icon: Smartphone,
                  },
                ].map((method) => {
                  const Icon = method.icon;
                  const active = paymentMethod === method.id;
                  return (
                    <button
                      key={method.id}
                      type="button"
                      onClick={() => setPaymentMethod(method.id)}
                      className={cn(
                        'flex items-start gap-3 rounded-xl border p-4 text-left transition-colors cursor-pointer',
                        active
                          ? 'border-[#0F5C4A] bg-[#E6F4F0]/50'
                          : 'border-[#E6E5E0] bg-white hover:border-[#CBC9C1]'
                      )}
                    >
                      <div
                        className={cn(
                          'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
                          active ? 'bg-[#0F5C4A] text-white' : 'bg-[#F7F7F5] text-[#52524E]'
                        )}
                      >
                        <Icon className="h-4 w-4" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-[#18181B]">{method.title}</p>
                        <p className="mt-0.5 text-xs text-[#63635E]">{method.desc}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-[#E6E5E0] bg-white p-5">
              <h2 className="text-base font-semibold text-[#18181B]">Ringkasan Pesanan</h2>
              <ul className="mt-3 divide-y divide-[#F0EFEA] text-sm">
                {items.map((item) => (
                  <li
                    key={`${item.productId}-${item.notes}`}
                    className="flex justify-between gap-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <span className="font-medium text-[#18181B]">
                        {item.quantity}x {item.name}
                      </span>
                      {item.notes && (
                        <p className="text-xs text-[#63635E]">Catatan: {item.notes}</p>
                      )}
                    </div>
                    <span className="shrink-0 font-mono tabular-nums text-[#18181B]">
                      {formatRupiah(item.price * item.quantity)}
                    </span>
                  </li>
                ))}
              </ul>
              <dl className="mt-3 space-y-1.5 border-t border-[#E6E5E0] pt-3 text-sm">
                <div className="flex justify-between text-[#63635E]">
                  <dt>Subtotal</dt>
                  <dd className="font-mono tabular-nums">{formatRupiah(subtotal)}</dd>
                </div>
                <div className="flex justify-between text-[#63635E]">
                  <dt>Biaya Layanan (5%)</dt>
                  <dd className="font-mono tabular-nums">{formatRupiah(serviceCharge)}</dd>
                </div>
                <div className="flex justify-between text-[#63635E]">
                  <dt>PB1 (10%)</dt>
                  <dd className="font-mono tabular-nums">{formatRupiah(tax)}</dd>
                </div>
                <div className="flex justify-between pt-2 text-base font-semibold text-[#18181B]">
                  <dt>Total Tagihan</dt>
                  <dd className="font-mono tabular-nums">{formatRupiah(estimatedTotal)}</dd>
                </div>
              </dl>

              {error && (
                <div className="mt-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]">
                  {error}
                </div>
              )}

              <div className="mt-5">
                <Button type="submit" fullWidth size="lg" loading={submitting}>
                  Bayar {formatRupiah(estimatedTotal)}
                </Button>
              </div>
            </div>
          </form>
        )}
      </main>
    </div>
  );
};
