import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Minus, Plus, Search, Trash2 } from 'lucide-react';
import type {
  Category,
  OrderType,
  PaymentMethod,
  Product,
  RestaurantTable,
} from '../../types/domain';
import { extractApiError, restaurantApi } from '../../services/api';
import { useToastStore } from '../../stores/useToastStore';
import { cn, formatRupiah } from '../../utils/format';
import { Button } from '../../components/common/Button';
import { DishVisual } from '../../components/common/DishVisual';
import { Input, Select } from '../../components/common/Field';
import { ErrorState, LoadingState } from '../../components/common/Feedback';

interface PosCartItem {
  product: Product;
  quantity: number;
  notes: string;
}

export const CashierPosPage: React.FC = () => {
  const navigate = useNavigate();
  const pushToast = useToastStore((s) => s.push);

  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeCategory, setActiveCategory] = useState('all');
  const [search, setSearch] = useState('');

  const [orderType, setOrderType] = useState<OrderType>('dine_in');
  const [tableId, setTableId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [orderNotes, setOrderNotes] = useState('');
  const [cart, setCart] = useState<PosCartItem[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [menu, tbls] = await Promise.all([
        restaurantApi.getMenu(),
        restaurantApi.getTables(),
      ]);
      setCategories(menu.categories);
      setProducts(menu.products);
      const activeTbls = tbls.filter((t) => t.status !== 'inactive');
      setTables(activeTbls);
      if (activeTbls.length > 0) {
        setTableId((prev) => prev || activeTbls[0].id);
      }
    } catch (err) {
      setError(extractApiError(err, 'Gagal memuat data POS kasir.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const matchCat = activeCategory === 'all' || p.categoryId === activeCategory;
      const matchQ = !q || p.name.toLowerCase().includes(q);
      return matchCat && matchQ;
    });
  }, [products, activeCategory, search]);

  const addToCart = (product: Product) => {
    if (!product.isAvailable || (product.stock !== null && product.stock <= 0)) return;
    setCart((prev) => {
      const idx = prev.findIndex((i) => i.product.id === product.id);
      if (idx >= 0) {
        const nextQty = prev[idx].quantity + 1;
        if (product.stock !== null && nextQty > product.stock) return prev;
        return prev.map((item, i) =>
          i === idx ? { ...item, quantity: nextQty } : item
        );
      }
      return [...prev, { product, quantity: 1, notes: '' }];
    });
  };

  const updateQty = (productId: string, qty: number) => {
    if (qty <= 0) {
      setCart((prev) => prev.filter((i) => i.product.id !== productId));
      return;
    }
    setCart((prev) =>
      prev.map((i) => {
        if (i.product.id !== productId) return i;
        const capped = i.product.stock !== null ? Math.min(qty, i.product.stock) : qty;
        return { ...i, quantity: capped };
      })
    );
  };

  const subtotal = cart.reduce((sum, i) => sum + i.product.price * i.quantity, 0);
  const serviceCharge = orderType === 'dine_in' ? Math.round(subtotal * 0.05) : 0;
  const tax = Math.round((subtotal + serviceCharge) * 0.1);
  const total = subtotal + serviceCharge + tax;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) {
      pushToast({ title: 'Tambahkan minimal 1 menu ke pesanan.', tone: 'warning' });
      return;
    }
    if (orderType === 'dine_in' && !tableId) {
      pushToast({ title: 'Pilih meja untuk pesanan Makan di Tempat.', tone: 'warning' });
      return;
    }
    setSubmitting(true);
    try {
      const { order } = await restaurantApi.createOrder({
        source: 'cashier',
        orderType,
        tableId: orderType === 'dine_in' ? tableId : null,
        customerName: customerName.trim() || 'Tamu Walk-in',
        notes: orderNotes,
        paymentMethod,
        items: cart.map((i) => ({
          productId: i.product.id,
          quantity: i.quantity,
          notes: i.notes,
        })),
      });
      pushToast({
        title: `Order Kasir ${order.queueNumber} dikirim ke Dapur`,
        description: `Total ${formatRupiah(order.totalAmount)}`,
        tone: 'success',
      });
      setCart([]);
      setCustomerName('');
      setOrderNotes('');
      navigate(`/waiter/orders/${order.id}`);
    } catch (err) {
      pushToast({ title: extractApiError(err, 'Gagal mengirim order kasir.'), tone: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <LoadingState label="Memuat menu POS kasir..." />;
  if (error) return <ErrorState message={error} onRetry={loadData} />;

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Left: Menu Selection */}
      <div className="space-y-4 lg:col-span-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[#18181B]">
              POS Kasir — Pesanan Walk-in
            </h1>
            <p className="text-xs text-[#63635E]">
              Sumber order tersimpan terpisah sebagai POS Kasir dan langsung masuk antrean dapur.
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9A9A92]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari menu..."
              className="h-10 w-full rounded-lg border border-[#DCDAD3] bg-white pl-9 pr-3 text-sm focus:border-[#0F5C4A] focus:outline-none focus:ring-2 focus:ring-[#0F5C4A]/15"
            />
          </div>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setActiveCategory('all')}
            className={cn(
              'h-8 whitespace-nowrap shrink-0 rounded-lg px-3 text-xs font-medium cursor-pointer',
              activeCategory === 'all'
                ? 'bg-[#18181B] text-white'
                : 'border border-[#E6E5E0] bg-white text-[#52524E]'
            )}
          >
            Semua
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setActiveCategory(cat.id)}
              className={cn(
                'h-8 whitespace-nowrap shrink-0 rounded-lg px-3 text-xs font-medium cursor-pointer',
                activeCategory === cat.id
                  ? 'bg-[#18181B] text-white'
                  : 'border border-[#E6E5E0] bg-white text-[#52524E]'
              )}
            >
              {cat.name}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3">
          {filteredProducts.map((product) => {
            const soldOut = !product.isAvailable || (product.stock !== null && product.stock <= 0);
            const selected = cart.find((i) => i.product.id === product.id)?.quantity || 0;
            return (
              <button
                key={product.id}
                type="button"
                disabled={soldOut}
                onClick={() => addToCart(product)}
                className={cn(
                  'group flex flex-col overflow-hidden rounded-xl border bg-white text-left transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-55',
                  selected > 0
                    ? 'border-[#0F5C4A] ring-1 ring-[#0F5C4A]/20'
                    : 'border-[#E6E5E0] hover:border-[#0F5C4A]'
                )}
              >
                <div className="aspect-[4/3] w-full overflow-hidden bg-[#EFECE6]">
                  <DishVisual
                    src={product.imageUrl}
                    alt={product.name}
                    accent={product.imageAccent}
                    label={product.name}
                  />
                </div>
                <div className="flex flex-1 flex-col justify-between p-3">
                  <p className="line-clamp-2 text-xs font-semibold text-[#18181B]">
                    {product.name}
                  </p>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold tabular-nums text-[#0F5C4A]">
                      {formatRupiah(product.price)}
                    </span>
                    <span className="text-[11px] font-medium text-[#63635E]">
                      {soldOut ? 'Habis' : selected > 0 ? `${selected} dipilih` : '+ Tambah'}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right: Current Order Ticket */}
      <form
        onSubmit={handleSubmit}
        className="flex h-fit flex-col rounded-xl border border-[#E6E5E0] bg-white p-5 lg:sticky lg:top-20 lg:col-span-4"
      >
        <h2 className="text-base font-semibold text-[#18181B]">Ringkasan Order Kasir</h2>

        {/* Order Type toggle */}
        <div className="mt-3 grid grid-cols-2 gap-1 rounded-lg bg-[#F7F7F5] p-1">
          {[
            { id: 'dine_in' as OrderType, label: 'Makan di Tempat' },
            { id: 'takeaway' as OrderType, label: 'Bawa Pulang' },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setOrderType(opt.id)}
              className={cn(
                'h-8 rounded-md text-xs font-medium transition-colors cursor-pointer',
                orderType === opt.id
                  ? 'bg-white text-[#18181B] shadow-sm'
                  : 'text-[#63635E] hover:text-[#18181B]'
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="mt-3 space-y-3">
          {orderType === 'dine_in' && (
            <Select
              label="Pilih Meja"
              value={tableId}
              onChange={(e) => setTableId(e.target.value)}
            >
              {tables.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} — {t.zone} ({t.capacity} kursi)
                </option>
              ))}
            </Select>
          )}
          <Input
            label="Nama Pelanggan"
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            placeholder="Tamu Walk-in"
          />
          <Select
            label="Metode Pembayaran"
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
          >
            <option value="cash">Tunai</option>
            <option value="qris">QRIS</option>
            <option value="card">Kartu Debit / Kredit</option>
            <option value="ewallet">E-Wallet / Transfer</option>
          </Select>
        </div>

        {/* Cart items */}
        <div className="mt-4 max-h-64 space-y-2.5 overflow-y-auto border-y border-[#E6E5E0] py-3">
          {cart.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#9A9A92]">
              Belum ada produk dipilih. Klik menu di sebelah kiri untuk menambahkan.
            </p>
          ) : (
            cart.map((item) => (
              <div key={item.product.id} className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-[#18181B]">
                      {item.product.name}
                    </p>
                    <p className="font-mono text-[11px] tabular-nums text-[#63635E]">
                      {formatRupiah(item.product.price * item.quantity)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => updateQty(item.product.id, item.quantity - 1)}
                      className="flex h-7 w-7 items-center justify-center rounded border border-[#E6E5E0] bg-[#F7F7F5] cursor-pointer"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="w-6 text-center font-mono text-xs tabular-nums font-semibold">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateQty(item.product.id, item.quantity + 1)}
                      className="flex h-7 w-7 items-center justify-center rounded border border-[#E6E5E0] bg-[#F7F7F5] cursor-pointer"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => updateQty(item.product.id, 0)}
                      className="ml-0.5 flex h-7 w-7 items-center justify-center rounded text-[#9A9A92] hover:bg-[#FEE2E2] hover:text-[#991B1B] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  value={item.notes}
                  onChange={(e) =>
                    setCart((prev) =>
                      prev.map((c) =>
                        c.product.id === item.product.id ? { ...c, notes: e.target.value } : c
                      )
                    )
                  }
                  placeholder="Catatan item..."
                  className="h-7 w-full rounded border border-[#EFECE6] bg-[#FAFAF8] px-2 text-[11px] focus:border-[#0F5C4A] focus:outline-none"
                />
              </div>
            ))
          )}
        </div>

        <div className="mt-3">
          <input
            type="text"
            value={orderNotes}
            onChange={(e) => setOrderNotes(e.target.value)}
            placeholder="Catatan pesanan keseluruhan..."
            className="h-9 w-full rounded-lg border border-[#DCDAD3] px-3 text-xs focus:border-[#0F5C4A] focus:outline-none"
          />
        </div>

        <dl className="mt-4 space-y-1.5 text-xs">
          <div className="flex justify-between text-[#63635E]">
            <dt>Subtotal</dt>
            <dd className="font-mono tabular-nums">{formatRupiah(subtotal)}</dd>
          </div>
          {orderType === 'dine_in' && (
            <div className="flex justify-between text-[#63635E]">
              <dt>Biaya Layanan (5%)</dt>
              <dd className="font-mono tabular-nums">{formatRupiah(serviceCharge)}</dd>
            </div>
          )}
          <div className="flex justify-between text-[#63635E]">
            <dt>PB1 (10%)</dt>
            <dd className="font-mono tabular-nums">{formatRupiah(tax)}</dd>
          </div>
          <div className="flex justify-between border-t border-[#E6E5E0] pt-2 text-base font-bold text-[#18181B]">
            <dt>Total</dt>
            <dd className="font-mono tabular-nums">{formatRupiah(total)}</dd>
          </div>
        </dl>

        <Button
          type="submit"
          fullWidth
          size="lg"
          loading={submitting}
          disabled={cart.length === 0}
          className="mt-4"
        >
          Kirim Order ke Dapur
        </Button>
      </form>
    </div>
  );
};
