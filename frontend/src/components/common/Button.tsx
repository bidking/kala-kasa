import React from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '../../utils/format';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'opsPrimary' | 'opsGhost';
  size?: 'sm' | 'md' | 'lg' | 'icon';
  loading?: boolean;
  fullWidth?: boolean;
}

const variantClasses: Record<NonNullable<ButtonProps['variant']>, string> = {
  primary: 'bg-[#0F5C4A] text-white hover:bg-[#0B4739] border border-transparent',
  secondary: 'bg-[#18181B] text-white hover:bg-[#27272A] border border-transparent',
  outline: 'bg-white text-[#18181B] hover:bg-[#F7F7F5] border border-[#E6E5E0]',
  ghost: 'bg-transparent text-[#63635E] hover:text-[#18181B] hover:bg-[#EFECE6] border border-transparent',
  danger: 'bg-[#B91C1C] text-white hover:bg-[#991B1B] border border-transparent',
  opsPrimary: 'bg-[#10B981] text-[#052E16] hover:bg-[#34D399] border border-transparent',
  opsGhost: 'bg-[#1E2730] text-[#E5E7EB] hover:bg-[#293542] border border-[#2F3C49]',
};

const sizeClasses: Record<NonNullable<ButtonProps['size']>, string> = {
  sm: 'h-9 px-3 text-xs font-medium rounded-lg gap-1.5',
  md: 'h-10 px-4 text-sm font-medium rounded-lg gap-2',
  lg: 'h-12 px-5 text-sm font-semibold rounded-lg gap-2',
  icon: 'h-10 w-10 rounded-lg justify-center',
};

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'md',
  loading = false,
  fullWidth = false,
  className,
  children,
  disabled,
  type = 'button',
  ...rest
}) => {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5C4A] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer',
        variantClasses[variant],
        sizeClasses[size],
        fullWidth && 'w-full',
        className
      )}
      {...rest}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />}
      {children}
    </button>
  );
};
