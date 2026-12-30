import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import { Download, ExternalLink, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import type { RestaurantTable, TableStatus } from '../../types/domain';
import { extractApiError, restaurantApi } from '../../services/api';
import { useToastStore } from '../../stores/useToastStore';
import { TABLE_STATUS_META } from '../../utils/format';
import { Button } from '../../components/common/Button';
import { Input, Select } from '../../components/common/Field';
import { ConfirmDialog, ErrorState, LoadingState, Modal } from '../../components/common/Feedback';
import { QrCodeCanvas } from '../../components/common/QrCodeCanvas';
import { StatusLabel } from '../../components/common/StatusBadge';

export const AdminTablesPage: React.FC = () => {
  const pushToast = useToastStore((s) => s.push);
  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<RestaurantTable | null>(null);
  const [qrPreview, setQrPreview] = useState<RestaurantTable | null>(null);
  const [regenTarget, setRegenTarget] = useState<RestaurantTable | null>(null);
  const [deleting, setDeleting] = useState<RestaurantTable | null>(null);
  const [saving, setSaving] = useState(false);

  const [number, setNumber] = useState('');
  const [name, setName] = useState('');
  const [zone, setZone] = useState('Indoor Utama');
  const [capacity, setCapacity] = useState('4');
  const [status, setStatus] = useState<TableStatus>('available');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const list = await restaurantApi.getTables();
      setTables(list);
      setError(null);
    } catch (err) {
      setError(extractApiError(err, 'Gagal memuat daftar meja.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const buildMenuUrl = (token: string) => `${window.location.origin}/menu/${token}`;

  const handleDownloadQr = async (table: RestaurantTable) => {
    try {
      const url = buildMenuUrl(table.qrToken);
      const dataUrl = await QRCode.toDataURL(url, {
        width: 600,
        margin: 2,
        color: { dark: '#18181B', light: '#FFFFFF' },
      });
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `QR-KalaRasa-Meja-${table.number}.png`;
      a.click();
      pushToast({ title: `QR ${table.name} berhasil diunduh.`, tone: 'success' });
    } catch {
      pushToast({ title: 'Gagal membuat file QR PNG.', tone: 'error' });
    }
  };

  const openCreate = () => {
    setEditing(null);
    setNumber('');
    setName('');
    setZone('Indoor Utama');
    setCapacity('4');
    setStatus('available');
    setModalOpen(true);
  };

  const openEdit = (t: RestaurantTable) => {
    setEditing(t);
    setNumber(t.number);
    setName(t.name);
    setZone(t.zone);
    setCapacity(String(t.capacity));
    setStatus(t.status);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        number: number.trim(),
        name: name.trim() || `Meja ${number.trim()}`,
        zone: zone.trim(),
        capacity: Number(capacity) || 4,
        status,
      };
      if (editing) {
        await restaurantApi.updateTable(editing.id, payload);
        pushToast({ title: `${payload.name} diperbarui.`, tone: 'success' });
      } else {
        await restaurantApi.createTable(payload);
        pushToast({ title: `${payload.name} dan QR unik berhasil dibuat.`, tone: 'success' });
      }
      setModalOpen(false);
      loadData();
    } catch (err) {
      pushToast({ title: extractApiError(err), tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleRegenerate = async () => {
    if (!regenTarget) return;
    setSaving(true);
    try {
      const updated = await restaurantApi.regenerateTableQr(regenTarget.id);
      setTables((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      if (qrPreview?.id === updated.id) setQrPreview(updated);
      setRegenTarget(null);
      pushToast({
        title: `QR ${updated.name} berhasil diperbarui`,
        description: 'Token QR lama tidak lagi berlaku.',
        tone: 'success',
      });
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
      await restaurantApi.deleteTable(deleting.id);
      pushToast({ title: `${deleting.name} dihapus.`, tone: 'success' });
      setDeleting(null);
      loadData();
    } catch (err) {
      pushToast({ title: extractApiError(err), tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingState label="Memuat data meja & QR..." />;
  if (error) return <ErrorState message={error} onRetry={loadData} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#18181B]">
            Manajemen Meja &amp; QR Code
          </h1>
          <p className="mt-1 text-sm text-[#63635E]">
            Buat, unduh, dan perbarui token QR Code unik untuk setiap meja restoran.
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4" />
          Tambah Meja
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {tables.map((table) => {
          const meta = TABLE_STATUS_META[table.status];
          return (
            <article
              key={table.id}
              className="flex flex-col justify-between rounded-xl border border-[#E6E5E0] bg-white p-5"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-[#18181B]">{table.name}</h2>
                  <p className="mt-0.5 text-xs text-[#63635E]">
                    {table.zone} · {table.capacity} kursi
                  </p>
                </div>
                <StatusLabel label={meta.label} tone={meta.tone} />
              </div>

              <div className="my-4 flex items-center gap-4 rounded-lg border border-[#F0EFEA] bg-[#FAFAF8] p-3">
                <button
                  type="button"
                  onClick={() => setQrPreview(table)}
                  className="shrink-0 overflow-hidden rounded bg-white p-1 border border-[#E6E5E0] cursor-pointer"
                  title="Perbesar QR Code"
                >
                  <QrCodeCanvas value={buildMenuUrl(table.qrToken)} size={72} />
                </button>
                <div className="min-w-0">
                  <p className="text-[11px] text-[#63635E]">Token QR</p>
                  <p className="truncate font-mono text-xs font-semibold text-[#18181B]">
                    {table.qrToken}
                  </p>
                  <Link
                    to={`/menu/${table.qrToken}`}
                    target="_blank"
                    className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-[#0F5C4A] hover:underline"
                  >
                    Buka Menu
                    <ExternalLink className="h-3 w-3" />
                  </Link>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#F0EFEA]">
                <Button size="sm" variant="outline" onClick={() => handleDownloadQr(table)}>
                  <Download className="h-3.5 w-3.5" />
                  Unduh PNG
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setRegenTarget(table)}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  Reset QR
                </Button>
                <div className="ml-auto flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => openEdit(table)}
                    aria-label={`Edit ${table.name}`}
                    className="rounded-lg p-2 text-[#63635E] hover:bg-[#F7F7F5] hover:text-[#18181B] cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleting(table)}
                    aria-label={`Hapus ${table.name}`}
                    className="rounded-lg p-2 text-[#63635E] hover:bg-[#FEE2E2] hover:text-[#991B1B] cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit ${editing.name}` : 'Tambah Meja Baru'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Nomor Meja"
              value={number}
              onChange={(e) => setNumber(e.target.value)}
              placeholder="09"
              required
            />
            <Input
              label="Nama Meja"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Meja 09"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Area / Zona"
              value={zone}
              onChange={(e) => setZone(e.target.value)}
              required
            />
            <Input
              label="Kapasitas (kursi)"
              type="number"
              min={1}
              max={30}
              value={capacity}
              onChange={(e) => setCapacity(e.target.value)}
              required
            />
          </div>
          <Select
            label="Status Meja"
            value={status}
            onChange={(e) => setStatus(e.target.value as TableStatus)}
          >
            <option value="available">Tersedia</option>
            <option value="occupied">Terisi</option>
            <option value="reserved">Reservasi</option>
            <option value="inactive">Nonaktif</option>
          </Select>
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

      {/* Enlarged QR Preview Modal */}
      <Modal
        open={Boolean(qrPreview)}
        onClose={() => setQrPreview(null)}
        title={qrPreview ? `QR Code ${qrPreview.name}` : ''}
        description={qrPreview ? `${qrPreview.zone} · ${qrPreview.capacity} kursi` : ''}
        maxWidthClass="max-w-sm"
      >
        {qrPreview && (
          <div className="flex flex-col items-center text-center">
            <div className="rounded-xl border border-[#E6E5E0] bg-white p-4">
              <QrCodeCanvas value={buildMenuUrl(qrPreview.qrToken)} size={220} />
            </div>
            <p className="mt-3 font-mono text-xs font-semibold text-[#18181B]">
              {qrPreview.qrToken}
            </p>
            <p className="mt-1 break-all text-[11px] text-[#63635E]">
              {buildMenuUrl(qrPreview.qrToken)}
            </p>
            <div className="mt-5 flex w-full gap-2">
              <Button fullWidth size="sm" onClick={() => handleDownloadQr(qrPreview)}>
                <Download className="h-3.5 w-3.5" />
                Unduh PNG
              </Button>
              <Button
                fullWidth
                size="sm"
                variant="outline"
                onClick={() => setRegenTarget(qrPreview)}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Regenerate
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(regenTarget)}
        title="Regenerate QR Code"
        message={`Membuat ulang token QR untuk ${regenTarget?.name} akan menonaktifkan QR Code lama yang sudah tercetak. Lanjutkan?`}
        confirmLabel="Ya, Reset QR"
        danger
        loading={saving}
        onCancel={() => setRegenTarget(null)}
        onConfirm={handleRegenerate}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Hapus Meja"
        message={`Hapus ${deleting?.name} dari daftar meja restoran?`}
        confirmLabel="Hapus"
        danger
        loading={saving}
        onCancel={() => setDeleting(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
};
