import React, { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import type { RoleDefinition, User, UserRole } from '../../types/domain';
import { extractApiError, restaurantApi } from '../../services/api';
import { useAuthStore } from '../../stores/useAuthStore';
import { useToastStore } from '../../stores/useToastStore';
import { formatDate, ROLE_LABEL } from '../../utils/format';
import { Button } from '../../components/common/Button';
import { Input, Select } from '../../components/common/Field';
import { ErrorState, LoadingState, Modal } from '../../components/common/Feedback';
import { StatusLabel } from '../../components/common/StatusBadge';

export const AdminUsersPage: React.FC = () => {
  const currentUser = useAuthStore((s) => s.user);
  const pushToast = useToastStore((s) => s.push);

  const [users, setUsers] = useState<User[]>([]);
  const [roles, setRoles] = useState<RoleDefinition[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('waiter');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await restaurantApi.getUsers();
      setUsers(res.users);
      setRoles(res.roles);
      setError(null);
    } catch (err) {
      setError(extractApiError(err, 'Gagal memuat daftar pengguna.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await restaurantApi.createUser({
        name: name.trim(),
        email: email.trim(),
        password,
        role,
      });
      pushToast({ title: `Akun ${name} berhasil dibuat.`, tone: 'success' });
      setModalOpen(false);
      setName('');
      setEmail('');
      setPassword('');
      loadData();
    } catch (err) {
      pushToast({ title: extractApiError(err), tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (u: User) => {
    try {
      await restaurantApi.updateUser(u.id, { isActive: !u.isActive });
      setUsers((prev) =>
        prev.map((item) => (item.id === u.id ? { ...item, isActive: !u.isActive } : item))
      );
      pushToast({
        title: `${u.name} ${!u.isActive ? 'diaktifkan' : 'dinonaktifkan'}.`,
        tone: 'success',
      });
    } catch (err) {
      pushToast({ title: extractApiError(err), tone: 'error' });
    }
  };

  if (loading) return <LoadingState label="Memuat data pengguna & hak akses..." />;
  if (error) return <ErrorState message={error} onRetry={loadData} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#18181B]">
            Pengguna, Role &amp; Hak Akses
          </h1>
          <p className="mt-1 text-sm text-[#63635E]">
            Atur akun Admin, Pelayan/Kasir, dan Staf Dapur beserta aktivasi akses.
          </p>
        </div>
        <Button onClick={() => setModalOpen(true)}>
          <Plus className="h-4 w-4" />
          Tambah Pengguna
        </Button>
      </div>

      {/* Staff Accounts Table */}
      <section className="overflow-hidden rounded-xl border border-[#E6E5E0] bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead>
              <tr className="border-b border-[#E6E5E0] bg-[#FAFAF8] text-xs font-medium text-[#63635E]">
                <th className="px-5 py-3">Nama</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Terdaftar</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-5 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0EFEA]">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-[#FAFAF8]">
                  <td className="px-5 py-3 font-semibold text-[#18181B]">{u.name}</td>
                  <td className="px-4 py-3 font-mono text-xs text-[#52524E]">{u.email}</td>
                  <td className="px-4 py-3 text-xs text-[#18181B]">{ROLE_LABEL[u.role]}</td>
                  <td className="px-4 py-3 text-xs text-[#63635E]">{formatDate(u.createdAt)}</td>
                  <td className="px-4 py-3">
                    <StatusLabel
                      label={u.isActive ? 'Aktif' : 'Nonaktif'}
                      tone={u.isActive ? 'brand' : 'crimson'}
                    />
                  </td>
                  <td className="px-5 py-3 text-right">
                    {u.id === currentUser?.id ? (
                      <span className="text-xs text-[#9A9A92]">Akun Anda</span>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => toggleActive(u)}
                      >
                        {u.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Roles & Permissions Reference */}
      <section className="grid gap-4 md:grid-cols-3">
        {roles.map((r) => (
          <div key={r.key} className="rounded-xl border border-[#E6E5E0] bg-white p-5">
            <h2 className="text-sm font-semibold text-[#18181B]">{r.name}</h2>
            <p className="mt-1 text-xs leading-relaxed text-[#63635E]">{r.description}</p>
            <div className="mt-4 flex flex-wrap gap-x-2 gap-y-1 text-[11px] font-mono text-[#0F5C4A]">
              {r.permissions.map((perm, idx) => (
                <span key={perm}>
                  {perm}
                  {idx < r.permissions.length - 1 ? ' ·' : ''}
                </span>
              ))}
            </div>
          </div>
        ))}
      </section>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Tambah Akun Staf Baru"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <Input
            label="Nama Lengkap"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
          <Input
            label="Email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <Input
            label="Kata Sandi"
            type="password"
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Minimal 6 karakter"
            required
          />
          <Select
            label="Role Akses"
            value={role}
            onChange={(e) => setRole(e.target.value as UserRole)}
          >
            <option value="waiter">Pelayan / Kasir</option>
            <option value="kitchen">Staf Dapur</option>
            <option value="admin">Administrator</option>
          </Select>
          <div className="flex justify-end gap-2.5 border-t border-[#E6E5E0] pt-4">
            <Button variant="outline" size="sm" onClick={() => setModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" size="sm" loading={saving}>
              Simpan Akun
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
