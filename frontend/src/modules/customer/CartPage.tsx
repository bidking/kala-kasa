import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import { useCartStore } from '../../stores/useCartStore';
import { formatRupiah } from '../../utils/format';
import { Button } from '../../components/common/Button';
import { DishVisual } from '../../components/common/DishVisual';
import { EmptyState } from '../../components/common/Feedback';

export const CustomerCartPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    tableToken,
    tableName,
    items,
    orderNotes,
    setOrderNotes,
    updateQuantity,
    removeItem,
    getSubtotal,
  } = useCartStore();

  const subtotal = getSubtotal();
  const serviceCharge = Math.round(subtotal * 0.05);
  const tax = Math.round((subtotal + serviceCharge) * 0.1);
  const estimatedTotal = subtotal + serviceCharge + tax;

  const backToMenu = tableToken ? `/menu/${tableToken}` : '/';

  return (
    <div className="min-h-screen bg-[#F7F7F5] pb-16 text-[#18181B]">
      <header className="sticky top-0 z-20 border-b border-[#E6E5E0] bg-white">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between px-4 sm:px-6">
          <Link
            to={backToMenu}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#52524E] hover:text-[#18181B]"
          >
            <ArrowLeft className="h-4 w-4" />
            Menu
          </Link>
          <span className="text-sm font-semibold">Keranjang Pesanan</span>
          <span className="text-xs font-medium text-[#0F5C4A]">
            {tableName || 'Belum scan QR'}
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 pt-6 sm:px-6">
        {!tableToken || items.length === 0 ? (
          <EmptyState
            icon={<ShoppingBag className="h-5 w-5" />}
            title="Keranjang Anda masih kosong"
            description={
              tableToken
                ? 'Tambahkan hidangan dari halaman menu untuk melanjutkan pemesanan.'
                : 'Scan QR Code unik pada meja restoran untuk mulai memesan.'
            }
            action={
              <Button onClick={() => navigate(backToMenu)}>
                {tableToken ? 'Kembali ke Menu' : 'Pilih Meja di Beranda'}
              </Button>
            }
          />
        ) : (
          <div className="space-y-6">
            <div className="overflow-hidden rounded-xl border border-[#E6E5E0] bg-white">
              <div className="border-b border-[#E6E5E0] px-5 py-3.5 text-xs font-medium text-[#63635E]">
                Daftar Pesanan · {tableName} (Terkunci dari QR meja)
              </div>
              <div className="divide-y divide-[#F0EFEA]">
                {items.map((item) => (
                  <div
                    key={`${item.productId}-${item.notes}`}
                    className="flex gap-4 p-4 sm:p-5"
                  >
                    <div className="h-20 w-20 shrink-0 overflow-hidden rounded-lg bg-[#EFECE6]">
                      <DishVisual
                        src={item.imageUrl}
                        alt={item.name}
                        accent={item.imageAccent}
                        label={item.name}
                      />
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col justify-between">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h2 className="truncate text-sm font-semibold text-[#18181B]">
                            {item.name}
                          </h2>
                          {item.notes && (
                            <p className="mt-0.5 text-xs text-[#63635E]">
                              Catatan: {item.notes}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => removeItem(item.productId, item.notes)}
                          aria-label={`Hapus ${item.name}`}
                          className="rounded-lg p-1.5 text-[#9A9A92] hover:bg-[#FEE2E2] hover:text-[#991B1B] cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                      <div className="mt-3 flex items-center justify-between gap-3">
                        <span className="font-mono text-sm font-semibold tabular-nums text-[#18181B]">
                          {formatRupiah(item.price * item.quantity)}
                        </span>
                        <div className="inline-flex items-center rounded-lg border border-[#DCDAD3] bg-[#F7F7F5]">
                          <button
                            type="button"
                            aria-label="Kurangi"
                            onClick={() =>
                              updateQuantity(item.productId, item.notes, item.quantity - 1)
                            }
                            className="flex h-8 w-8 items-center justify-center text-[#18181B] hover:bg-[#EFECE6] cursor-pointer"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="w-8 text-center font-mono text-xs font-semibold tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            aria-label="Tambah"
                            onClick={() =>
                              updateQuantity(item.productId, item.notes, item.quantity + 1)
                            }
                            className="flex h-8 w-8 items-center justify-center text-[#18181B] hover:bg-[#EFECE6] cursor-pointer"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-[#E6E5E0] bg-white p-5">
              <label
                htmlFor="order-notes"
                className="block text-xs font-medium text-[#3F3F3A]"
              >
                Catatan untuk dapur / pelayan (opsional)
              </label>
              <textarea
                id="order-notes"
                value={orderNotes}
                onChange={(e) => setOrderNotes(e.target.value)}
                placeholder="Contoh: sajikan minuman terlebih dahulu..."
                className="mt-1.5 min-h-[76px] w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-sm text-[#18181B] placeholder:text-[#9A9A92] focus:border-[#0F5C4A] focus:outline-none focus:ring-2 focus:ring-[#0F5C4A]/15"
              />
            </div>

            <div className="rounded-xl border border-[#E6E5E0] bg-white p-5">
              <h3 className="text-sm font-semibold text-[#18181B]">Estimasi Tagihan</h3>
              <dl className="mt-3 space-y-2 text-sm">
                <div className="flex justify-between text-[#63635E]">
                  <dt>Subtotal</dt>
                  <dd className="font-mono tabular-nums">{formatRupiah(subtotal)}</dd>
                </div>
                <div className="flex justify-between text-[#63635E]">
                  <dt>Biaya Layanan (5%)</dt>
                  <dd className="font-mono tabular-nums">{formatRupiah(serviceCharge)}</dd>
                </div>
                <div className="flex justify-between text-[#63635E]">
                  <dt>Pajak Restoran PB1 (10%)</dt>
                  <dd className="font-mono tabular-nums">{formatRupiah(tax)}</dd>
                </div>
                <div className="flex justify-between border-t border-[#E6E5E0] pt-3 text-base font-semibold text-[#18181B]">
                  <dt>Total Estimasi</dt>
                  <dd className="font-mono tabular-nums">{formatRupiah(estimatedTotal)}</dd>
                </div>
              </dl>
              <p className="mt-2.5 text-xs text-[#63635E]">
                Harga dan stok akhir akan divalidasi ulang oleh backend saat checkout.
              </p>
              <div className="mt-5">
                <Button fullWidth size="lg" onClick={() => navigate('/checkout')}>
                  Lanjut ke Checkout
                </Button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
