import React, { useEffect, useRef, useState } from 'react';

interface PriceFlashCellProps {
  value: number;
  formatted: string;
  className?: string;
}

export const PriceFlashCell: React.FC<PriceFlashCellProps> = ({
  value,
  formatted,
  className = '',
}) => {
  const prevRef = useRef<number>(value);
  const [flash, setFlash] = useState<'bull' | 'bear' | null>(null);

  useEffect(() => {
    const prev = prevRef.current;
    if (value !== prev) {
      setFlash(value > prev ? 'bull' : 'bear');
      prevRef.current = value;
      const t = window.setTimeout(() => setFlash(null), 180);
      return () => window.clearTimeout(t);
    }
  }, [value]);

  const flashClass =
    flash === 'bull'
      ? 'animate-flash-bull text-bull'
      : flash === 'bear'
        ? 'animate-flash-bear text-on-bear-container'
        : '';

  return (
    <span
      className={`inline-block rounded-sm px-0.5 transition-colors duration-state-change tabular-nums ${flashClass} ${className}`}
    >
      {formatted}
    </span>
  );
};
