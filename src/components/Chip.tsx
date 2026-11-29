import React from 'react';

interface ChipProps {
  hex: string;
  children: React.ReactNode;
  className?: string;
  size?: 'sm' | 'md';
}

export const Chip: React.FC<ChipProps> = ({ hex, children, className = '', size = 'md' }) => (
  <span
    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border font-semibold whitespace-nowrap ${
      size === 'sm' ? 'h-5 px-2 text-[11px]' : 'h-7 px-2.5 text-[12px]'
    } ${className}`}
    style={{ color: hex, backgroundColor: `${hex}17`, borderColor: `${hex}30` }}
  >
    {children}
  </span>
);
