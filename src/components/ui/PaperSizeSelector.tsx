'use client';

import React from 'react';
import { PaperSize, PAPER_SIZE_OPTIONS } from '@/lib/print-utils';

interface PaperSizeSelectorProps {
  value: PaperSize;
  onChange: (size: PaperSize) => void;
  compact?: boolean;
  className?: string;
}

/**
 * Shared 58mm / 80mm / A4 paper size selector for all POS & Hotel print modals.
 */
export function PaperSizeSelector({
  value,
  onChange,
  compact = false,
  className = '',
}: PaperSizeSelectorProps) {
  return (
    <div className={`inline-flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 p-1 ${className}`}>
      {PAPER_SIZE_OPTIONS.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            title={opt.label}
            className={`${
              compact ? 'px-2.5 py-1 text-[10px]' : 'px-3 py-1.5 text-[11px]'
            } rounded-lg font-bold uppercase tracking-wider transition-all ${
              active
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {opt.shortLabel}
          </button>
        );
      })}
    </div>
  );
}
