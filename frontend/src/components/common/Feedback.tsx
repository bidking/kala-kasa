import React, { useEffect } from 'react';
import { AlertCircle, CheckCircle2, Info, Loader2, X, AlertTriangle } from 'lucide-react';
import { useToastStore } from '../../stores/useToastStore';
import { cn } from '../../utils/format';
import { Button } from './Button';

export const LoadingState: React.FC<{ label?: string; dark?: boolean; className?: string }> = ({
  label = 'Memuat data...',
  dark = false,
  className,
}) => (
  <div
    className={cn(
      'flex flex-col items-center justify-center gap-3 py-16 text-center',
      dark ? 'text-[#94A3B8]' : 'text-[#63635E]',
      className
    )}
  >
    <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
    <p className="text-sm">{label}</p>
  </div>
);

export const SkeletonRow: React.FC<{ cols?: number }> = ({ cols = 5 }) => (
  <tr className="border-b border-[#E6E5E0]">
    {Array.from({ length: cols }).map((_, idx) => (
      <td key={idx} className="px-4 py-3.5">
        <div className="h-4 w-full max-w-[140px] animate-pulse rounded bg-[#ECEAE4]" />
      </td>
    ))}
  </tr>
);

export const EmptyState: React.FC<{
  title: string;
  description: string;
  action?: React.ReactNode;
  icon?: React.ReactNode;
  dark?: boolean;
}> = ({ title, description, action, icon, dark = false }) => (
  <div
    className={cn(
      'flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-14 text-center',
      dark
        ? 'border-[#263038] bg-[#141A20] text-[#CBD5E1]'
        : 'border-[#DCDAD3] bg-white text-[#18181B]'
    )}
  >
    {icon && (
      <div
        className={cn(
          'mb-3 flex h-11 w-11 items-center justify-center rounded-full',
          dark ? 'bg-[#1E2730] text-[#94A3B8]' : 'bg-[#F7F7F5] text-[#63635E]'
        )}
      >
        {icon}
      </div>
    )}
    <h3 className="text-sm font-semibold">{title}</h3>
    <p
      className={cn(
        'mt-1 max-w-sm text-sm',
        dark ? 'text-[#94A3B8]' : 'text-[#63635E]'
      )}
    >
      {description}
    </p>
    {action && <div className="mt-5">{action}</div>}
  </div>
);

export const ErrorState: React.FC<{
  message: string;
  onRetry?: () => void;
  dark?: boolean;
}> = ({ message, onRetry, dark = false }) => (
  <div
    className={cn(
      'flex flex-col items-center justify-center rounded-xl border px-6 py-12 text-center',
      dark
        ? 'border-[#7F1D1D] bg-[#2B1215] text-[#FCA5A5]'
        : 'border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]'
    )}
  >
    <AlertCircle className="mb-2.5 h-6 w-6" aria-hidden="true" />
    <p className="text-sm font-medium">{message}</p>
    {onRetry && (
      <div className="mt-4">
        <Button variant={dark ? 'opsGhost' : 'outline'} size="sm" onClick={onRetry}>
          Coba Lagi
        </Button>
      </div>
    )}
  </div>
);

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  maxWidthClass?: string;
}

export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  title,
  description,
  children,
  maxWidthClass = 'max-w-lg',
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={cn(
          'max-h-[90vh] w-full overflow-y-auto rounded-xl border border-[#E6E5E0] bg-white shadow-xl',
          maxWidthClass
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#E6E5E0] px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-[#18181B]">{title}</h2>
            {description && <p className="mt-0.5 text-xs text-[#63635E]">{description}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#63635E] hover:bg-[#F7F7F5] hover:text-[#18181B] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
};

interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}

export const Drawer: React.FC<DrawerProps> = ({ open, onClose, title, children }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-md flex-col border-l border-[#E6E5E0] bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-[#E6E5E0] px-5 py-4">
          <h2 className="text-base font-semibold text-[#18181B]">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#63635E] hover:bg-[#F7F7F5] hover:text-[#18181B] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
};

export const ConfirmDialog: React.FC<{
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  loading?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}> = ({
  open,
  title,
  message,
  confirmLabel = 'Konfirmasi',
  danger = false,
  loading = false,
  onCancel,
  onConfirm,
}) => (
  <Modal open={open} onClose={onCancel} title={title} maxWidthClass="max-w-md">
    <p className="text-sm leading-relaxed text-[#52524E]">{message}</p>
    <div className="mt-6 flex items-center justify-end gap-2.5">
      <Button variant="outline" size="sm" onClick={onCancel} disabled={loading}>
        Batal
      </Button>
      <Button
        variant={danger ? 'danger' : 'primary'}
        size="sm"
        loading={loading}
        onClick={onConfirm}
      >
        {confirmLabel}
      </Button>
    </div>
  </Modal>
);

export const ToastContainer: React.FC = () => {
  const { toasts, dismiss } = useToastStore();
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-[60] flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0">
      {toasts.map((t) => {
        const icon =
          t.tone === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0F5C4A]" />
          ) : t.tone === 'error' ? (
            <AlertCircle className="h-4 w-4 shrink-0 text-[#B91C1C]" />
          ) : t.tone === 'warning' ? (
            <AlertTriangle className="h-4 w-4 shrink-0 text-[#B45309]" />
          ) : (
            <Info className="h-4 w-4 shrink-0 text-[#475569]" />
          );
        return (
          <div
            key={t.id}
            role="status"
            className="animate-queue-in flex items-start gap-3 rounded-xl border border-[#E6E5E0] bg-white px-4 py-3 shadow-lg"
          >
            <div className="mt-0.5">{icon}</div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-[#18181B]">{t.title}</p>
              {t.description && (
                <p className="mt-0.5 text-xs text-[#63635E]">{t.description}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismiss(t.id)}
              aria-label="Tutup notifikasi"
              className="text-[#9A9A92] hover:text-[#18181B] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
