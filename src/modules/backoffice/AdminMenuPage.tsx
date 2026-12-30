import React, { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, Trash2, Upload } from 'lucide-react';
import type { Category, Product } from '../../types/domain';
import { extractApiError, restaurantApi } from '../../services/api';
import { useToastStore } from '../../stores/useToastStore';
import { formatRupiah } from '../../utils/format';
import { Button } from '../../components/common/Button';
import { DishVisual } from '../../components/common/DishVisual';
import { Input, Select, Textarea } from '../../components/common/Field';
import { ConfirmDialog, ErrorState, LoadingState, Modal } from '../../components/common/Feedback';
import { StatusLabel } from '../../components/common/StatusBadge';

const PRESET_IMAGES = [
  { label: 'Nasi Goreng', url: '/src/assets/images/dish_nasi_goreng_1798596026780.jpg' },
  { label: 'Rendang Bowl', url: '/src/assets/images/dish_rendang_bowl_1798596029830.jpg' },
  { label: 'Mie Tek-Tek', url: '/src/assets/images/dish_mie_tektek_1798596030346.jpg' },
  { label: 'Es Kopi Susu', url: '/src/assets/images/dish_es_kopi_susu_1798596029116.jpg' },
  { label: 'Pisang Goreng', url: '/src/assets/images/dish_pisang_goreng_1798596029725.jpg' },
];

export const AdminMenuPage: React.FC = () => {
  const pushToast = useToastStore((s) => s.push);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [deleting, setDeleting] = useState<Product | null>(null);
  const [saving, setSaving] = useState(false);

  // Form fields
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [price, setPrice] = useState('35000');
  const [description, setDescription] = useState('');
  const [prepMinutes, setPrepMinutes] = useState('10');
  const [unlimitedStock, setUnlimitedStock] = useState(true);
  const [stock, setStock] = useState('20');
  const [isAvailable, setIsAvailable] = useState(true);
  const [isFeatured, setIsFeatured] = useState(false);
  const [imageUrl, setImageUrl] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [menu, cats] = await Promise.all([
        restaurantApi.getMenu(),
        restaurantApi.getAdminCategories(),
      ]);
      setProducts(menu.products);
      setCategories(cats);
      setError(null);
    } catch (err) {
      setError(extractApiError(err, 'Gagal memuat daftar menu.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setCategoryId(categories[0]?.id || '');
    setPrice('35000');
    setDescription('');
    setPrepMinutes('10');
    setUnlimitedStock(true);
    setStock('20');
    setIsAvailable(true);
    setIsFeatured(false);
    setImageUrl(null);
    setModalOpen(true);
  };

  const openEdit = (p: Product) => {
    setEditing(p);
    setName(p.name);
    setCategoryId(p.categoryId);
    setPrice(String(p.price));
    setDescription(p.description);
    setPrepMinutes(String(p.prepMinutes));
    setUnlimitedStock(p.stock === null);
    setStock(p.stock !== null ? String(p.stock) : '20');
    setIsAvailable(p.isAvailable);
    setIsFeatured(p.isFeatured);
    setImageUrl(p.imageUrl);
    setModalOpen(true);
  };

  const handleImageFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      pushToast({ title: 'Ukuran gambar maksimal 2 MB.', tone: 'warning' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setImageUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        categoryId,
        price: Number(price),
        description: description.trim(),
        prepMinutes: Number(prepMinutes) || 10,
        stock: unlimitedStock ? null : Math.max(0, Number(stock) || 0),
        isAvailable,
        isFeatured,
        imageUrl,
      };
      if (editing) {
        await restaurantApi.updateProduct(editing.id, payload);
        pushToast({ title: `Produk "${payload.name}" diperbarui.`, tone: 'success' });
      } else {
        await restaurantApi.createProduct(payload);
        pushToast({ title: `Produk "${payload.name}" ditambahkan.`, tone: 'success' });
      }
      setModalOpen(false);
      loadData();
    } catch (err) {
      pushToast({ title: extractApiError(err, 'Gagal menyimpan produk.'), tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const toggleAvailability = async (p: Product) => {
    try {
      await restaurantApi.updateProduct(p.id, { isAvailable: !p.isAvailable });
      setProducts((prev) =>
        prev.map((item) =>
          item.id === p.id ? { ...item, isAvailable: !p.isAvailable } : item
        )
      );
      pushToast({
        title: `${p.name}: ${!p.isAvailable ? 'Tersedia' : 'Nonaktif'}`,
        tone: 'success',
      });
    } catch (err) {
      pushToast({ title: extractApiError(err), tone: 'error' });
    }
  };

  const handleDelete = async () => {
    if (!deleting) return;
    setSaving(true);
    try {
      await restaurantApi.deleteProduct(deleting.id);
      pushToast({ title: `Produk "${deleting.name}" dihapus.`, tone: 'success' });
      setDeleting(null);
      loadData();
    } catch (err) {
      pushToast({ title: extractApiError(err), tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const catName = (id: string) => categories.find((c) => c.id === id)?.name || '-';

  if (loading) return <LoadingState label="Memuat data produk..." />;
  if (error) return <ErrorState message={error} onRetry={loadData} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#18181B]">Manajemen Menu</h1>
          <p className="mt-1 text-sm text-[#63635E]">
            Kelola produk, harga, foto, stok, dan ketersediaan menu secara realtime.
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4" />
          Tambah Produk
        </Button>
      </div>

      <div className="overflow-hidden rounded-xl border border-[#E6E5E0] bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[740px] text-left text-sm">
            <thead>
              <tr className="border-b border-[#E6E5E0] bg-[#FAFAF8] text-xs font-medium text-[#63635E]">
                <th className="px-5 py-3">Produk</th>
                <th className="px-4 py-3">Kategori</th>
                <th className="px-4 py-3 text-right">Harga</th>
                <th className="px-4 py-3 text-right">Stok</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-5 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0EFEA]">
              {products.map((p) => (
                <tr key={p.id} className="hover:bg-[#FAFAF8]">
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-3">
                      <div className="h-11 w-14 shrink-0 overflow-hidden rounded-lg bg-[#EFECE6]">
                        <DishVisual src={p.imageUrl} alt={p.name} accent={p.imageAccent} label={p.name.slice(0, 10)} />
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-[#18181B]">{p.name}</p>
                        <p className="truncate max-w-xs text-xs text-[#63635E]">{p.description}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs text-[#52524E]">{catName(p.categoryId)}</td>
                  <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums">
                    {formatRupiah(p.price)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-[#52524E]">
                    {p.stock === null ? 'Tanpa batas' : p.stock}
                  </td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => toggleAvailability(p)}
                      className="cursor-pointer"
                      title="Klik untuk ubah ketersediaan"
                    >
                      <StatusLabel
                        label={p.isAvailable ? 'Tersedia' : 'Nonaktif'}
                        tone={p.isAvailable ? 'brand' : 'crimson'}
                      />
                    </button>
                  </td>
                  <td className="px-5 py-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEdit(p)}
                        aria-label={`Edit ${p.name}`}
                        className="rounded-lg p-2 text-[#63635E] hover:bg-[#F7F7F5] hover:text-[#18181B] cursor-pointer"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleting(p)}
                        aria-label={`Hapus ${p.name}`}
                        className="rounded-lg p-2 text-[#63635E] hover:bg-[#FEE2E2] hover:text-[#991B1B] cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Produk Menu' : 'Tambah Produk Baru'}
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Nama Produk"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
            <Select
              label="Kategori"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              required
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Harga (Rp)"
              type="number"
              min={1000}
              step={500}
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              required
            />
            <Input
              label="Estimasi Masak (menit)"
              type="number"
              min={1}
              value={prepMinutes}
              onChange={(e) => setPrepMinutes(e.target.value)}
            />
          </div>

          <Textarea
            label="Deskripsi Menu"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Jelaskan bahan utama dan cita rasa hidangan..."
          />

          <div className="space-y-2">
            <p className="text-xs font-medium text-[#3F3F3A]">Foto Produk</p>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-white px-3 text-xs font-medium text-[#18181B] hover:bg-[#F7F7F5]">
                <Upload className="h-3.5 w-3.5" />
                Upload File
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleImageFile}
                  className="hidden"
                />
              </label>
              {PRESET_IMAGES.map((img) => (
                <button
                  key={img.url}
                  type="button"
                  onClick={() => setImageUrl(img.url)}
                  className={`h-9 rounded-lg border px-2.5 text-xs cursor-pointer ${
                    imageUrl === img.url
                      ? 'border-[#0F5C4A] bg-[#E6F4F0] text-[#0F5C4A] font-medium'
                      : 'border-[#E6E5E0] bg-white text-[#52524E]'
                  }`}
                >
                  {img.label}
                </button>
              ))}
              {imageUrl && (
                <button
                  type="button"
                  onClick={() => setImageUrl(null)}
                  className="text-xs text-[#991B1B] hover:underline cursor-pointer"
                >
                  Hapus Foto
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-5 pt-2">
            <label className="inline-flex items-center gap-2 text-xs text-[#18181B] cursor-pointer">
              <input
                type="checkbox"
                checked={isAvailable}
                onChange={(e) => setIsAvailable(e.target.checked)}
                className="rounded border-[#DCDAD3]"
              />
              Tersedia untuk dipesan
            </label>
            <label className="inline-flex items-center gap-2 text-xs text-[#18181B] cursor-pointer">
              <input
                type="checkbox"
                checked={isFeatured}
                onChange={(e) => setIsFeatured(e.target.checked)}
              />
              Menu unggulan
            </label>
            <label className="inline-flex items-center gap-2 text-xs text-[#18181B] cursor-pointer">
              <input
                type="checkbox"
                checked={unlimitedStock}
                onChange={(e) => setUnlimitedStock(e.target.checked)}
              />
              Stok tanpa batas
            </label>
          </div>

          {!unlimitedStock && (
            <div className="max-w-[180px]">
              <Input
                label="Jumlah Stok Tersisa"
                type="number"
                min={0}
                value={stock}
                onChange={(e) => setStock(e.target.value)}
              />
            </div>
          )}

          <div className="flex justify-end gap-2.5 border-t border-[#E6E5E0] pt-4">
            <Button variant="outline" size="sm" onClick={() => setModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" size="sm" loading={saving}>
              Simpan Produk
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Hapus Produk"
        message={`Hapus "${deleting?.name}" dari daftar menu restoran?`}
        confirmLabel="Hapus"
        danger
        loading={saving}
        onCancel={() => setDeleting(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
};
