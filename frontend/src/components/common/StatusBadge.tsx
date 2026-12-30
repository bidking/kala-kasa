import React from 'react';
import { cn } from '../../utils/format';

export type StatusTone = 'neutral' | 'brand' | 'amber' | 'crimson';

interface StatusLabelProps {
  label: string;
  tone?: StatusTone;
  dark?: boolean;
  className?: string;
}

const lightToneMap: Record<StatusTone, string> = {
  neutral: 'text-[#475569] bg-[#F1F5F9]',
  brand: 'text-[#0F5C4A] bg-[#E6F4F0]',
  amber: 'text-[#92400E] bg-[#FEF3C7]',
  crimson: 'text-[#991B1B] bg-[#FEE2E2]',
};

const darkToneMap: Record<StatusTone, string> = {
  neutral: 'text-[#CBD5E1] bg-[#24303B]',
  brand: 'text-[#6EE7B7] bg-[#064E3B]/70',
  amber: 'text-[#FCD34D] bg-[#78350F]/60',
  crimson: 'text-[#FCA5A5] bg-[#7F1D1D]/60',
};

export const StatusLabel: React.FC<StatusLabelProps> = ({
  label,
  tone = 'neutral',
  dark = false,
  className,
}) => {
  return (
    <span
      className={cn(
        'inline-flex items-center whitespace-nowrap rounded px-2 py-0.5 text-xs font-medium tracking-normal',
        dark ? darkToneMap[tone] : lightToneMap[tone],
        className
      )}
    >
      {label}
    </span>
  );
};
