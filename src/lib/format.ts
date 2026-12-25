import type { Priority, Task, TaskEnergy, TaskStatus } from '../../shared/types';

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

/** INR uses the Indian locale so amounts read ₹1,23,456.78. */
export function currencyLocale(currency: string): string {
  return currency === 'INR' ? 'en-IN' : 'en-US';
}

export function formatMoney(cents: number, currency = 'INR', options: { decimals?: boolean } = {}): string {
  // Whole amounts show no decimals (₹14,500); amounts with paise/cents always show two (₹20,755.10).
  const digits = options.decimals || cents % 100 !== 0 ? 2 : 0;
  try {
    return new Intl.NumberFormat(currencyLocale(currency), {
      style: 'currency',
      currency,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(cents / 100);
  } catch {
    const symbol = currency === 'INR' ? '₹' : `${currency} `;
    return `${symbol}${(cents / 100).toFixed(digits)}`;
  }
}

export function formatMoneyExact(cents: number, currency = 'INR'): string {
  try {
    return new Intl.NumberFormat(currencyLocale(currency), { style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(cents / 100);
  } catch {
    const symbol = currency === 'INR' ? '₹' : `${currency} `;
    return `${symbol}${(cents / 100).toFixed(2)}`;
  }
}

export function formatMinutes(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest === 0 ? `${h}h` : `${h}h ${rest}m`;
}

export function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || name;
}

export function uid(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

export const PRIORITY_META: Record<Priority, { label: string; tone: string; badge: string; dot: string; text: string }> = {
  urgent: { label: 'Urgent', tone: 'danger', badge: 'badge-danger', dot: 'bg-danger', text: 'text-danger' },
  high: { label: 'High', tone: 'warning', badge: 'badge-warning', dot: 'bg-warning', text: 'text-warning' },
  medium: { label: 'Medium', tone: 'info', badge: 'badge-info', dot: 'bg-info', text: 'text-info' },
  low: { label: 'Low', tone: 'neutral', badge: 'badge-neutral', dot: 'bg-faint', text: 'text-muted' },
};

export const STATUS_META: Record<TaskStatus, { label: string; tone: string; badge: string }> = {
  todo: { label: 'To do', tone: 'neutral', badge: 'badge-neutral' },
  in_progress: { label: 'In progress', tone: 'info', badge: 'badge-info' },
  done: { label: 'Done', tone: 'success', badge: 'badge-success' },
};

export const ENERGY_META: Record<TaskEnergy, { label: string; short: string; description: string; badge: string }> = {
  deep: { label: 'Deep work', short: 'Deep', description: 'Focused thinking: writing, coding, analysis, design.', badge: 'badge-violet' },
  light: { label: 'Light work', short: 'Light', description: 'Easier tasks: reading, planning, research, errands.', badge: 'badge-info' },
  admin: { label: 'Admin', short: 'Admin', description: 'Quick logistics: email, booking, paying, organising.', badge: 'badge-neutral' },
};

export const RECURRENCE_LABELS: Record<Task['recurrence'], string> = {
  none: 'Does not repeat',
  daily: 'Every day',
  weekly: 'Every week',
  monthly: 'Every month',
};

export const TASK_CATEGORIES = ['Work', 'Study', 'Personal', 'Admin', 'Health', 'Finance', 'Career', 'Decisions', 'General'];
export const NOTE_CATEGORIES = ['General', 'Work', 'Study', 'Personal', 'Career', 'Ideas', 'Decisions'];
export const EXPENSE_CATEGORIES = ['Housing', 'Food', 'Transport', 'Utilities', 'Entertainment', 'Shopping', 'Health', 'Education', 'Other'];
export const INCOME_CATEGORIES = ['Salary', 'Freelance', 'Investments', 'Gifts', 'Other'];
export const HABIT_COLORS: Array<{ id: string; label: string }> = [
  { id: 'accent', label: 'Lime' },
  { id: 'coral', label: 'Coral' },
  { id: 'info', label: 'Blue' },
  { id: 'violet', label: 'Violet' },
  { id: 'warning', label: 'Amber' },
  { id: 'success', label: 'Green' },
];

export function colorVar(color: string): string {
  if (color === 'accent') return 'var(--accent)';
  if (color === 'coral') return 'var(--coral)';
  if (color === 'info') return 'var(--info)';
  if (color === 'violet') return 'var(--violet)';
  if (color === 'warning') return 'var(--warning)';
  if (color === 'success') return 'var(--success)';
  return 'var(--accent)';
}

export function colorSoftVar(color: string): string {
  return `var(--${color === 'accent' ? 'accent-soft' : `${color}-soft`})`;
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return 'Something went wrong. Please try again.';
}
