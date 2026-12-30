import React, { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import type { Category } from '../../types/domain';
import { extractApiError, restaurantApi } from '../../services/api';
import { useToastStore } from '../../stores/useToastStore';
import { Button } from '../../components/common/Button';
import { Input, Textarea } from '../../components/common/Field';
import { ConfirmDialog, ErrorState, LoadingState, Modal } from '../../components/common/Feedback';
import { StatusLabel } from '../../components/common/StatusBadge';

export const AdminCategoriesPage: React.FC = () => {
  const pushToast = useToastStore((s) => s.push);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [deleting, setDeleting] = useState<Category | null>(null);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [sortOrder, setSortOrder] = useState('1');
  const [isActive, setIsActive] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const list = await restaurantApi.getAdminCategories();
      setCategories(list);
      setError(null);
    } catch (err) {
      setError(extractApiError(err, 'Gagal memuat kategori.'));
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
    setDescription('');
    setSortOrder(String(categories.length + 1));
    setIsActive(true);
    setModalOpen(true);
  };

  const openEdit = (cat: Category) => {
    setEditing(cat);
    setName(cat.name);
    setDescription(cat.description);
    setSortOrder(String(cat.sortOrder));
    setIsActive(cat.isActive);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        description: description.trim(),
        sortOrder: Number(sortOrder) || 1,
        isActive,
      };
      if (editing) {
        await restaurantApi.updateCategory(editing.id, payload);
        pushToast({ title: `Kategori "${payload.name}" diperbarui.`, tone: 'success' });
      } else {
        await restaurantApi.createCategory(payload);
        pushToast({ title: `Kategori "${payload.name}" ditambahkan.`, tone: 'success' });
      }
      setModalOpen(false);
      loadData();
    } catch (err) {
      pushToast({ title: extractApiError(err), tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleting) return;
    setSaving(true);
    try {
      await restaurantApi.deleteCategory(deleting.id);
      pushToast({ title: `Kategori "${deleting.name}" dihapus.`, tone: 'success' });
      setDeleting(null);
      loadData();
    } catch (err) {
      pushToast({ title: extractApiError(err), tone: 'error' });
      setDeleting(null);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingState label="Memuat kategori..." />;
  if (error) return <ErrorState message={error} onRetry={loadData} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#18181B]">Manajemen Kategori</h1>
          <p className="mt-1 text-sm text-[#63635E]">
            Atur pengelompokan dan urutan tampil kategori pada menu pelanggan dan POS.
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4" />
          Tambah Kategori
        </Button>
      </div>

      <div className="overflow-hidden rounded-xl border border-[#E6E5E0] bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] text-left text-sm">
            <thead>
              <tr className="border-b border-[#E6E5E0] bg-[#FAFAF8] text-xs font-medium text-[#63635E]">
                <th className="px-5 py-3">Urutan</th>
                <th className="px-4 py-3">Nama Kategori</th>
                <th className="px-4 py-3">Deskripsi</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-5 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0EFEA]">
              {categories.map((cat) => (
                <tr key={cat.id} className="hover:bg-[#FAFAF8]">
                  <td className="px-5 py-3 font-mono text-xs tabular-nums text-[#63635E]">
                    {cat.sortOrder}
                  </td>
                  <td className="px-4 py-3 font-semibold text-[#18181B]">{cat.name}</td>
                  <td className="px-4 py-3 text-xs text-[#63635E]">{cat.description || '-'}</td>
                  <td className="px-4 py-3">
                    <StatusLabel
                      label={cat.isActive ? 'Aktif' : 'Nonaktif'}
                      tone={cat.isActive ? 'brand' : 'crimson'}
                    />
                  </td>
                  <td className="px-5 py-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEdit(cat)}
                        className="rounded-lg p-2 text-[#63635E] hover:bg-[#F7F7F5] hover:text-[#18181B] cursor-pointer"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleting(cat)}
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
        title={editing ? 'Edit Kategori' : 'Tambah Kategori'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Input
                label="Nama Kategori"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
            <Input
              label="Urutan"
              type="number"
              min={1}
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
            />
          </div>
          <Textarea
            label="Deskripsi"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <label className="inline-flex items-center gap-2 text-xs text-[#18181B] cursor-pointer">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
            />
            Aktifkan kategori ini
          </label>
          <div className="flex justify-end gap-2.5 border-t border-[#E6E5E0] pt-4">
            <Button variant="outline" size="sm" onClick={() => setModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" size="sm" loading={saving}>
              Simpan
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Hapus Kategori"
        message={`Hapus kategori "${deleting?.name}"? Kategori yang masih memiliki produk tidak dapat dihapus.`}
        confirmLabel="Hapus"
        danger
        loading={saving}
        onCancel={() => setDeleting(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
};
