import React, { useState } from 'react';
import { UtensilsCrossed } from 'lucide-react';
import { cn } from '../../utils/format';

interface DishVisualProps {
  src: string | null;
  alt: string;
  accent?: string;
  className?: string;
  label?: string;
}

export const DishVisual: React.FC<DishVisualProps> = ({
  src,
  alt,
  accent = '#3D5A45',
  className,
  label,
}) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={cn(
          'relative flex flex-col items-center justify-center overflow-hidden bg-[#EFECE6] text-[#18181B]',
          className
        )}
        style={{
          backgroundImage: `radial-gradient(circle at 20% 20%, ${accent}22 0%, transparent 55%), radial-gradient(circle at 80% 80%, ${accent}1A 0%, transparent 50%)`,
        }}
        role="img"
        aria-label={alt}
      >
        <div
          className="mb-2 flex h-10 w-10 items-center justify-center rounded-full border border-black/10 bg-white/75"
          style={{ color: accent }}
        >
          <UtensilsCrossed className="h-4 w-4" aria-hidden="true" />
        </div>
        <span className="max-w-[82%] truncate px-2 text-center text-xs font-medium text-[#52524E]">
          {label || alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={cn('h-full w-full object-cover', className)}
      loading="lazy"
    />
  );
};
