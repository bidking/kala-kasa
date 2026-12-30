import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Minus, Plus, Search, ShoppingBag, X } from 'lucide-react';
import type { Category, Product, RestaurantTable } from '../../types/domain';
import { extractApiError, restaurantApi } from '../../services/api';
import { realtimeService } from '../../services/realtime';
import { useCartStore } from '../../stores/useCartStore';
import { useToastStore } from '../../stores/useToastStore';
import { cn, formatRupiah } from '../../utils/format';
import { Button } from '../../components/common/Button';
import { DishVisual } from '../../components/common/DishVisual';
import { EmptyState, ErrorState, LoadingState } from '../../components/common/Feedback';

export const CustomerMenuPage: React.FC = () => {
  const { tableToken } = useParams<{ tableToken: string }>();
  const navigate = useNavigate();
  const pushToast = useToastStore((s) => s.push);

  const { setTableContext, addItem, items, getCount, getSubtotal } = useCartStore();

  const [table, setTable] = useState<RestaurantTable | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [detailQty, setDetailQty] = useState(1);
  const [detailNotes, setDetailNotes] = useState('');

  const loadData = useCallback(async () => {
    if (!tableToken) {
      setError('Token QR meja tidak ditemukan. Silakan scan ulang QR di meja Anda.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [tbl, menu] = await Promise.all([
        restaurantApi.getTableByToken(tableToken),
        restaurantApi.getMenu(),
      ]);
      setTable(tbl);
      setCategories(menu.categories);
      setProducts(menu.products);
      setTableContext({
        tableToken: tbl.qrToken,
        tableNumber: tbl.number,
        tableName: tbl.name,
      });
    } catch (err) {
      setError(extractApiError(err, 'QR Code meja tidak dikenali atau sudah diperbarui.'));
    } finally {
      setLoading(false);
    }
  }, [tableToken, setTableContext]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Keep menu stock/availability synced in real time
  useEffect(() => {
    return realtimeService.subscribe((evt) => {
      if (evt.event === 'MenuUpdated' || evt.event === 'PaymentConfirmed') {
        restaurantApi
          .getMenu()
          .then((menu) => {
            setCategories(menu.categories);
            setProducts(menu.products);
          })
          .catch(() => {});
      }
    });
  }, []);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const matchCat = activeCategory === 'all' || p.categoryId === activeCategory;
      const matchSearch =
        !q || p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q);
      return matchCat && matchSearch;
    });
  }, [products, activeCategory, search]);

  const categoryNameById = useMemo(() => {
    const map = new Map<string, string>();
    categories.forEach((c) => map.set(c.id, c.name));
    return map;
  }, [categories]);

  const cartCount = getCount();
  const cartSubtotal = getSubtotal();

  const openDetail = (product: Product) => {
    setSelectedProduct(product);
    setDetailQty(1);
    setDetailNotes('');
  };

  const handleConfirmAdd = () => {
    if (!selectedProduct) return;
    addItem(selectedProduct, detailQty, detailNotes);
    pushToast({
      title: `${detailQty}x ${selectedProduct.name} ditambahkan`,
      description: 'Tersimpan di keranjang pesanan Anda.',
      tone: 'success',
    });
    setSelectedProduct(null);
  };

  const quickAdd = (e: React.MouseEvent, product: Product) => {
    e.stopPropagation();
    if (!product.isAvailable || (product.stock !== null && product.stock <= 0)) return;
    addItem(product, 1, '');
    pushToast({
      title: `${product.name} masuk keranjang`,
      tone: 'success',
    });
  };

  const qtyInCart = (productId: string) =>
    items.filter((i) => i.productId === productId).reduce((s, i) => s + i.quantity, 0);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F7F7F5]">
        <LoadingState label="Memverifikasi QR meja & memuat menu..." className="min-h-screen" />
      </div>
    );
  }

  if (error || !table) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F7F5] p-6">
        <div className="w-full max-w-md space-y-4">
          <ErrorState
            message={error || 'QR Code meja tidak valid.'}
            onRetry={loadData}
          />
          <div className="text-center">
            <Link to="/" className="text-sm font-medium text-[#0F5C4A] hover:underline">
              Kembali ke beranda restoran
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F7F7F5] pb-24 text-[#18181B]">
      {/* Compact sticky header (respects mobile sticky cap) */}
      <header className="sticky top-0 z-30 border-b border-[#E6E5E0] bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link to="/" className="text-base font-bold tracking-tight text-[#18181B] whitespace-nowrap">
            Kala Rasa
          </Link>
          <div className="flex items-center gap-2 text-xs text-[#63635E] min-w-0">
            <span className="truncate font-semibold text-[#0F5C4A]">{table.name}</span>
            <span aria-hidden="true">·</span>
            <span className="hidden sm:inline truncate">{table.zone}</span>
          </div>
          <Link
            to="/cart"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E6E5E0] bg-[#F7F7F5] px-3 text-xs font-semibold text-[#18181B] hover:border-[#0F5C4A] whitespace-nowrap shrink-0"
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            <span className="tabular-nums">{cartCount}</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 pt-6 sm:px-6">
        {/* Locked table notice + intro */}
        <div className="flex flex-col gap-4 border-b border-[#E6E5E0] pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-medium text-[#0F5C4A]">
              Pemesanan QR Meja · Terkunci pada {table.name} ({table.capacity} kursi)
            </p>
            <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-[#18181B] sm:text-3xl">
              Menu Hari Ini
            </h1>
            <p className="mt-1 text-sm text-[#63635E]">
              Pilih hidangan favorit Anda. Pembayaran terkonfirmasi langsung diteruskan ke dapur.
            </p>
          </div>
          <div className="relative w-full sm:w-72">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9A9A92]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari makanan atau minuman..."
              className="h-10 w-full rounded-lg border border-[#DCDAD3] bg-white pl-9 pr-3 text-sm text-[#18181B] placeholder:text-[#9A9A92] focus:border-[#0F5C4A] focus:outline-none focus:ring-2 focus:ring-[#0F5C4A]/15"
            />
          </div>
        </div>

        {/* Category segmented filter bar */}
        <div className="mt-5 flex items-center gap-2 overflow-x-auto pb-2">
          <button
            type="button"
            onClick={() => setActiveCategory('all')}
            className={cn(
              'h-9 whitespace-nowrap shrink-0 rounded-lg px-3.5 text-xs font-medium transition-colors cursor-pointer',
              activeCategory === 'all'
                ? 'bg-[#18181B] text-white'
                : 'border border-[#E6E5E0] bg-white text-[#52524E] hover:text-[#18181B]'
            )}
          >
            Semua Menu
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setActiveCategory(cat.id)}
              className={cn(
                'h-9 whitespace-nowrap shrink-0 rounded-lg px-3.5 text-xs font-medium transition-colors cursor-pointer',
                activeCategory === cat.id
                  ? 'bg-[#18181B] text-white'
                  : 'border border-[#E6E5E0] bg-white text-[#52524E] hover:text-[#18181B]'
              )}
            >
              {cat.name}
            </button>
          ))}
        </div>

        {/* Menu Grid */}
        {filteredProducts.length === 0 ? (
          <div className="mt-8">
            <EmptyState
              title="Menu tidak ditemukan"
              description="Coba kata kunci lain atau pilih kategori menu lainnya."
              action={
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSearch('');
                    setActiveCategory('all');
                  }}
                >
                  Tampilkan Semua Menu
                </Button>
              }
            />
          </div>
        ) : (
          <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {filteredProducts.map((product) => {
              const soldOut =
                !product.isAvailable || (product.stock !== null && product.stock <= 0);
              const inCart = qtyInCart(product.id);
              return (
                <article
                  key={product.id}
                  onClick={() => openDetail(product)}
                  className={cn(
                    'group flex cursor-pointer flex-col overflow-hidden rounded-xl border border-[#E6E5E0] bg-white transition-all hover:border-[#0F5C4A]/70',
                    soldOut && 'opacity-70'
                  )}
                >
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#EFECE6]">
                    <DishVisual
                      src={product.imageUrl}
                      alt={product.name}
                      accent={product.imageAccent}
                      label={product.name}
                      className="h-full w-full transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  </div>
                  <div className="flex flex-1 flex-col justify-between p-4">
                    <div>
                      <p className="text-xs text-[#63635E]">
                        {categoryNameById.get(product.categoryId) || 'Menu'}
                        <span className="mx-1.5" aria-hidden="true">
                          ·
                        </span>
                        {product.prepMinutes} mnt
                        {product.stock !== null && (
                          <>
                            <span className="mx-1.5" aria-hidden="true">
                              ·
                            </span>
                            <span className={product.stock <= 5 ? 'text-[#B45309] font-medium' : ''}>
                              {soldOut ? 'Habis' : `Stok ${product.stock}`}
                            </span>
                          </>
                        )}
                      </p>
                      <h2 className="mt-1 text-base font-semibold leading-snug text-[#18181B]">
                        {product.name}
                      </h2>
                      <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[#63635E]">
                        {product.description}
                      </p>
                    </div>

                    <div className="mt-4 flex items-center justify-between gap-3 pt-3 border-t border-[#F0EFEA]">
                      <span className="font-mono text-sm font-semibold tabular-nums text-[#18181B]">
                        {formatRupiah(product.price)}
                      </span>
                      <Button
                        size="sm"
                        variant={inCart > 0 ? 'secondary' : 'primary'}
                        disabled={soldOut}
                        onClick={(e) => quickAdd(e, product)}
                      >
                        {soldOut ? 'Habis' : inCart > 0 ? `Tambah (${inCart})` : 'Tambah'}
                      </Button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {/* Sticky mobile/desktop cart bar (single compact bar <= 64px height) */}
      {cartCount > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[#E6E5E0] bg-white/95 px-4 py-2.5 backdrop-blur">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs text-[#63635E]">
                {cartCount} item · {table.name}
              </p>
              <p className="font-mono text-sm font-semibold tabular-nums text-[#18181B]">
                {formatRupiah(cartSubtotal)}
              </p>
            </div>
            <Button onClick={() => navigate('/cart')} size="md">
              Lihat Keranjang
            </Button>
          </div>
        </div>
      )}

      {/* Product Detail Modal */}
      {selectedProduct && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedProduct(null);
          }}
        >
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-[#E6E5E0] bg-white sm:rounded-2xl">
            <div className="relative aspect-[4/3] w-full bg-[#EFECE6]">
              <DishVisual
                src={selectedProduct.imageUrl}
                alt={selectedProduct.name}
                accent={selectedProduct.imageAccent}
                label={selectedProduct.name}
              />
              <button
                type="button"
                onClick={() => setSelectedProduct(null)}
                aria-label="Tutup detail menu"
                className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-[#18181B] shadow hover:bg-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 sm:p-6">
              <p className="text-xs text-[#63635E]">
                {categoryNameById.get(selectedProduct.categoryId) || 'Menu'} · Estimasi{' '}
                {selectedProduct.prepMinutes} menit
                {selectedProduct.stock !== null && ` · Stok ${selectedProduct.stock}`}
              </p>
              <h2 className="mt-1 text-xl font-bold text-[#18181B]">{selectedProduct.name}</h2>
              <p className="mt-1 font-mono text-base font-semibold tabular-nums text-[#0F5C4A]">
                {formatRupiah(selectedProduct.price)}
              </p>
              <p className="mt-3 text-sm leading-relaxed text-[#52524E]">
                {selectedProduct.description}
              </p>

              <div className="mt-5">
                <label
                  htmlFor="item-notes"
                  className="mb-1.5 block text-xs font-medium text-[#3F3F3A]"
                >
                  Catatan khusus (opsional)
                </label>
                <textarea
                  id="item-notes"
                  value={detailNotes}
                  onChange={(e) => setDetailNotes(e.target.value)}
                  placeholder="Contoh: tidak pedas, sambal dipisah, es sedikit..."
                  className="min-h-[76px] w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-sm text-[#18181B] placeholder:text-[#9A9A92] focus:border-[#0F5C4A] focus:outline-none focus:ring-2 focus:ring-[#0F5C4A]/15"
                />
              </div>

              <div className="mt-6 flex items-center justify-between gap-4">
                <div className="inline-flex items-center rounded-lg border border-[#DCDAD3] bg-[#F7F7F5]">
                  <button
                    type="button"
                    aria-label="Kurangi jumlah"
                    onClick={() => setDetailQty((q) => Math.max(1, q - 1))}
                    className="flex h-10 w-10 items-center justify-center text-[#18181B] hover:bg-[#EFECE6] cursor-pointer"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="w-9 text-center font-mono text-sm font-semibold tabular-nums">
                    {detailQty}
                  </span>
                  <button
                    type="button"
                    aria-label="Tambah jumlah"
                    onClick={() =>
                      setDetailQty((q) =>
                        selectedProduct.stock !== null
                          ? Math.min(selectedProduct.stock, q + 1)
                          : q + 1
                      )
                    }
                    className="flex h-10 w-10 items-center justify-center text-[#18181B] hover:bg-[#EFECE6] cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>

                <Button
                  className="flex-1"
                  size="lg"
                  disabled={
                    !selectedProduct.isAvailable ||
                    (selectedProduct.stock !== null && selectedProduct.stock <= 0)
                  }
                  onClick={handleConfirmAdd}
                >
                  {!selectedProduct.isAvailable ||
                  (selectedProduct.stock !== null && selectedProduct.stock <= 0)
                    ? 'Stok Habis'
                    : `Tambah · ${formatRupiah(selectedProduct.price * detailQty)}`}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
