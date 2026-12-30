import React from 'react';
import { cn } from '../../utils/format';

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
}

export const Input: React.FC<InputProps> = ({
  label,
  error,
  hint,
  className,
  id,
  ...rest
}) => {
  const inputId = id || rest.name;
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={inputId} className="block text-xs font-medium text-[#3F3F3A]">
          {label}
        </label>
      )}
      <input
        id={inputId}
        className={cn(
          'h-10 w-full rounded-lg border border-[#DCDAD3] bg-white px-3 text-sm text-[#18181B] placeholder:text-[#9A9A92] transition-colors focus:border-[#0F5C4A] focus:outline-none focus:ring-2 focus:ring-[#0F5C4A]/15 disabled:bg-[#F7F7F5] disabled:text-[#71717A]',
          error && 'border-[#B91C1C] focus:border-[#B91C1C] focus:ring-[#B91C1C]/15',
          className
        )}
        {...rest}
      />
      {error && <p className="text-xs text-[#B91C1C]">{error}</p>}
      {!error && hint && <p className="text-xs text-[#63635E]">{hint}</p>}
    </div>
  );
};

interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
}

export const Select: React.FC<SelectProps> = ({
  label,
  error,
  className,
  id,
  children,
  ...rest
}) => {
  const selectId = id || rest.name;
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={selectId} className="block text-xs font-medium text-[#3F3F3A]">
          {label}
        </label>
      )}
      <select
        id={selectId}
        className={cn(
          'h-10 w-full rounded-lg border border-[#DCDAD3] bg-white px-3 text-sm text-[#18181B] transition-colors focus:border-[#0F5C4A] focus:outline-none focus:ring-2 focus:ring-[#0F5C4A]/15',
          error && 'border-[#B91C1C]',
          className
        )}
        {...rest}
      >
        {children}
      </select>
      {error && <p className="text-xs text-[#B91C1C]">{error}</p>}
    </div>
  );
};

interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
}

export const Textarea: React.FC<TextareaProps> = ({
  label,
  error,
  className,
  id,
  ...rest
}) => {
  const textareaId = id || rest.name;
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={textareaId} className="block text-xs font-medium text-[#3F3F3A]">
          {label}
        </label>
      )}
      <textarea
        id={textareaId}
        className={cn(
          'min-h-[84px] w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2.5 text-sm text-[#18181B] placeholder:text-[#9A9A92] transition-colors focus:border-[#0F5C4A] focus:outline-none focus:ring-2 focus:ring-[#0F5C4A]/15',
          error && 'border-[#B91C1C]',
          className
        )}
        {...rest}
      />
      {error && <p className="text-xs text-[#B91C1C]">{error}</p>}
    </div>
  );
};
