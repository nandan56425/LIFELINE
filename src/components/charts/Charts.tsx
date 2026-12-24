import { cn, formatMinutes } from '../../lib/format';

export const CHART_COLORS = [
  'var(--accent-fill)',
  'var(--coral)',
  'var(--info)',
  'var(--violet)',
  'var(--warning)',
  'var(--success)',
  '#ef7ba7',
  'var(--faint)',
];

interface MiniBarsProps {
  data: { label: string; value: number; highlight?: boolean }[];
  height?: number;
  unit?: string;
}

/** A compact, real bar chart. Every bar is derived from the supplied values. */
export function MiniBars({ data, height = 110, unit = '' }: MiniBarsProps) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="flex w-full items-end gap-2" style={{ height: height + 28 }} role="img" aria-label={`Bar chart: ${data.map((d) => `${d.label} ${d.value}${unit}`).join(', ')}`}>
      {data.map((d) => (
        <div key={d.label} className="flex min-w-0 flex-1 flex-col items-center justify-end gap-1.5">
          <span className={cn('text-[10.5px] font-bold tabular-nums', d.highlight ? 'text-accent' : 'text-muted')}>{d.value}</span>
          <div className="flex w-full items-end justify-center" style={{ height }}>
            <div
              className={cn('w-full max-w-[26px] rounded-t-[6px] transition-all duration-500', d.highlight ? 'bg-accent-fill' : 'bg-surface3')}
              style={{ height: `${Math.max(4, (d.value / max) * 100)}%`, opacity: d.value === 0 ? 0.55 : 1 }}
              title={`${d.label}: ${d.value}${unit}`}
            />
          </div>
          <span className={cn('truncate text-[10.5px] font-semibold', d.highlight ? 'text-text' : 'text-muted')}>{d.label}</span>
        </div>
      ))}
    </div>
  );
}

interface GroupedBarsProps {
  data: { label: string; incomeCents: number; expenseCents: number }[];
  height?: number;
}

export function GroupedBars({ data, height = 150 }: GroupedBarsProps) {
  const max = Math.max(1, ...data.flatMap((d) => [d.incomeCents, d.expenseCents]));
  return (
    <div className="flex w-full items-end gap-2" style={{ height: height + 26 }} role="img" aria-label="Income and expenses by month">
      {data.map((d) => (
        <div key={d.label} className="flex min-w-0 flex-1 flex-col items-center justify-end gap-2">
          <div className="flex h-full w-full items-end justify-center gap-1" style={{ height }}>
            <div
              className="w-[34%] max-w-[14px] rounded-t-[4px] bg-accent-fill transition-all duration-500"
              style={{ height: `${Math.max(d.incomeCents > 0 ? 3 : 0, (d.incomeCents / max) * 100)}%` }}
              title={`Income: ${(d.incomeCents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })}`}
            />
            <div
              className="w-[34%] max-w-[14px] rounded-t-[4px] bg-coral transition-all duration-500"
              style={{ height: `${Math.max(d.expenseCents > 0 ? 3 : 0, (d.expenseCents / max) * 100)}%` }}
              title={`Expenses: ${(d.expenseCents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })}`}
            />
          </div>
          <span className="text-[10.5px] font-semibold text-muted">{d.label}</span>
        </div>
      ))}
    </div>
  );
}

interface DonutProps {
  data: { label: string; value: number }[];
  size?: number;
  thickness?: number;
  centerValue?: string;
  centerLabel?: string;
}

export function Donut({ data, size = 176, thickness = 20, centerValue, centerLabel }: DonutProps) {
  const total = data.reduce((s, d) => s + d.value, 0);
  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  const segments = data
    .filter((d) => d.value > 0)
    .map((d, index) => {
      const fraction = total > 0 ? d.value / total : 0;
      const length = fraction * circumference;
      const segment = { ...d, color: CHART_COLORS[index % CHART_COLORS.length], length, offset: -offset };
      offset += length;
      return segment;
    });

  return (
    <div className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }} role="img" aria-label={centerValue ? `${centerLabel || 'Total'}: ${centerValue}` : 'Spending breakdown'}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="var(--surface-3)" strokeWidth={thickness} />
        {segments.map((s) => (
          <circle
            key={s.label}
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={s.color}
            strokeWidth={thickness}
            strokeDasharray={`${Math.max(0, s.length - 3)} ${circumference - Math.max(0, s.length - 3)}`}
            strokeDashoffset={s.offset}
            className="transition-all duration-500"
          />
        ))}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        {centerValue && <span className="text-[17px] font-extrabold tracking-[-0.03em] text-text">{centerValue}</span>}
        {centerLabel && <span className="mt-0.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">{centerLabel}</span>}
      </div>
    </div>
  );
}

export function formatAxisMinutes(minutes: number): string {
  return formatMinutes(minutes);
}
