import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Lock } from 'lucide-react';
import type { UserRole } from '../../types/domain';
import { useAuthStore } from '../../stores/useAuthStore';
import { extractApiError } from '../../services/api';
import { ROLE_LABEL } from '../../utils/format';
import { Button } from './Button';
import { Input } from './Field';

interface StaffLoginGateProps {
  requiredRoles: UserRole[];
  moduleTitle: string;
  moduleSubtitle: string;
  dark?: boolean;
  children: React.ReactNode;
}

const DEMO_ACCOUNTS: { role: UserRole; email: string; password: string }[] = [
  { role: 'admin', email: 'admin@kalarasa.id', password: 'admin123' },
  { role: 'waiter', email: 'waiter@kalarasa.id', password: 'waiter123' },
  { role: 'kitchen', email: 'kitchen@kalarasa.id', password: 'kitchen123' },
];

export const StaffLoginGate: React.FC<StaffLoginGateProps> = ({
  requiredRoles,
  moduleTitle,
  moduleSubtitle,
  dark = false,
  children,
}) => {
  const { user, login, logout } = useAuthStore();
  const [email, setEmail] = useState(
    DEMO_ACCOUNTS.find((a) => requiredRoles.includes(a.role))?.email || ''
  );
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const authorized = Boolean(user && requiredRoles.includes(user.role));

  if (authorized) {
    return <>{children}</>;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const signedIn = await login(email, password);
      if (!requiredRoles.includes(signedIn.role)) {
        setError(
          `Akun ${ROLE_LABEL[signedIn.role]} tidak memiliki akses ke ${moduleTitle}.`
        );
      }
    } catch (err) {
      setError(extractApiError(err, 'Gagal masuk. Periksa email dan kata sandi Anda.'));
    } finally {
      setLoading(false);
    }
  };

  const quickFill = (acc: (typeof DEMO_ACCOUNTS)[number]) => {
    setEmail(acc.email);
    setPassword(acc.password);
    setError(null);
  };

  return (
    <div
      className={
        dark
          ? 'min-h-screen bg-[#0F1418] text-[#F4F6F8] flex flex-col items-center justify-center p-6'
          : 'min-h-screen bg-[#F7F7F5] text-[#18181B] flex flex-col items-center justify-center p-6'
      }
    >
      <div className="w-full max-w-md">
        <Link
          to="/"
          className={
            dark
              ? 'mb-6 inline-flex items-center gap-1.5 text-sm text-[#94A3B8] hover:text-white'
              : 'mb-6 inline-flex items-center gap-1.5 text-sm text-[#63635E] hover:text-[#18181B]'
          }
        >
          <ArrowLeft className="h-4 w-4" />
          Kembali ke Beranda
        </Link>

        <div
          className={
            dark
              ? 'rounded-xl border border-[#263038] bg-[#171E24] p-7'
              : 'rounded-xl border border-[#E6E5E0] bg-white p-7'
          }
        >
          <div className="mb-5 flex items-center gap-3">
            <div
              className={
                dark
                  ? 'flex h-10 w-10 items-center justify-center rounded-lg bg-[#10B981]/15 text-[#34D399]'
                  : 'flex h-10 w-10 items-center justify-center rounded-lg bg-[#E6F4F0] text-[#0F5C4A]'
              }
            >
              <Lock className="h-4 w-4" />
            </div>
            <div>
              <h1 className="text-lg font-semibold tracking-tight">{moduleTitle}</h1>
              <p className={dark ? 'text-xs text-[#94A3B8]' : 'text-xs text-[#63635E]'}>
                {moduleSubtitle}
              </p>
            </div>
          </div>

          {user && !requiredRoles.includes(user.role) && (
            <div className="mb-4 rounded-lg border border-[#FCD34D]/50 bg-[#FEF3C7] px-3.5 py-2.5 text-xs text-[#92400E]">
              Anda masuk sebagai <strong>{user.name}</strong> ({ROLE_LABEL[user.role]}). Modul ini
              memerlukan akses {requiredRoles.map((r) => ROLE_LABEL[r]).join(' / ')}.{' '}
              <button
                type="button"
                onClick={() => logout()}
                className="underline font-semibold ml-1 cursor-pointer"
              >
                Keluar
              </button>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              label="Email Staf"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nama@kalarasa.id"
              required
              className={dark ? 'border-[#2E3A44] bg-[#0F1418] text-white placeholder:text-[#64748B]' : ''}
            />
            <Input
              label="Kata Sandi"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Masukkan kata sandi"
              required
              className={dark ? 'border-[#2E3A44] bg-[#0F1418] text-white placeholder:text-[#64748B]' : ''}
            />

            {error && (
              <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]">
                {error}
              </div>
            )}

            <Button
              type="submit"
              variant={dark ? 'opsPrimary' : 'primary'}
              loading={loading}
              fullWidth
            >
              Masuk ke {moduleTitle}
            </Button>
          </form>

          <div
            className={
              dark
                ? 'mt-6 border-t border-[#263038] pt-4'
                : 'mt-6 border-t border-[#E6E5E0] pt-4'
            }
          >
            <p className={dark ? 'mb-2.5 text-xs text-[#94A3B8]' : 'mb-2.5 text-xs text-[#63635E]'}>
              Akun uji coba yang diizinkan untuk modul ini:
            </p>
            <div className="space-y-2">
              {DEMO_ACCOUNTS.filter((a) => requiredRoles.includes(a.role)).map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => quickFill(acc)}
                  className={
                    dark
                      ? 'flex w-full items-center justify-between rounded-lg border border-[#263038] bg-[#0F1418] px-3 py-2 text-left text-xs hover:border-[#34D399] cursor-pointer'
                      : 'flex w-full items-center justify-between rounded-lg border border-[#E6E5E0] bg-[#F7F7F5] px-3 py-2 text-left text-xs hover:border-[#0F5C4A] cursor-pointer'
                  }
                >
                  <span className="font-medium">{ROLE_LABEL[acc.role]}</span>
                  <span className="font-mono text-[11px] opacity-75">
                    {acc.email} · {acc.password}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
