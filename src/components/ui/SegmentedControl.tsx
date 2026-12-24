import type { LucideIcon } from 'lucide-react';
import { cn } from '../../lib/format';

export interface SegmentOption {
  value: string;
  label: string;
  icon?: LucideIcon;
  count?: number;
}

interface SegmentedControlProps {
  options: SegmentOption[];
  value: string;
  onChange: (value: string) => void;
  ariaLabel?: string;
  className?: string;
  fill?: boolean;
}

export function SegmentedControl({ options, value, onChange, ariaLabel, className, fill }: SegmentedControlProps) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn('inline-flex items-center gap-1 rounded-xl border border-line bg-surface2 p-1', fill && 'flex w-full', className)}
    >
      {options.map((option) => {
        const Icon = option.icon;
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={cn(
              'inline-flex h-8 items-center justify-center gap-1.5 rounded-[9px] px-3 text-[12.5px] font-semibold transition-all duration-150',
              fill && 'flex-1',
              active
                ? 'bg-accent-soft text-accent shadow-[inset_0_0_0_1px_var(--accent-border)]'
                : 'text-muted hover:bg-surface3/60 hover:text-text',
            )}
          >
            {Icon && <Icon size={14} strokeWidth={2.1} />}
            {option.label}
            {option.count !== undefined && <span className="ml-0.5 text-[11px] opacity-70">{option.count}</span>}
          </button>
        );
      })}
    </div>
  );
}
