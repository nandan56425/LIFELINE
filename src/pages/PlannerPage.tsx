import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  BatteryMedium,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Info,
  Loader2,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  Sparkles,
  Zap,
} from 'lucide-react';
import type { PlannerData, PlannerItem, PlannerWeekDay, Task } from '../../shared/types';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import {
  addDays,
  dueLabel,
  formatMediumDate,
  formatShortDate,
  formatTime,
  startOfWeek,
  todayISO,
  weekdayShort,
} from '../lib/dates';
import { cn, ENERGY_META, errorMessage, formatMinutes, PRIORITY_META } from '../lib/format';

interface AdjustTarget {
  taskId: string;
  title: string;
  date: string;
  start: string;
}

function displayClock(time: string): string {
  return time === '24:00' ? '24:00' : formatTime(time);
}

const WEEK_STATUS_META: Record<PlannerWeekDay['status'], { label: string; bar: string; chip: string }> = {
  clear: { label: 'Clear', bar: 'bg-surface3', chip: 'bg-surface3' },
  balanced: { label: 'Balanced', bar: 'bg-success', chip: 'bg-success' },
  heavy: { label: 'Heavy', bar: 'bg-warning', chip: 'bg-warning' },
  overloaded: { label: 'Overloaded', bar: 'bg-danger', chip: 'bg-danger' },
};

function PlannerSkeleton() {
  return (
    <div className="page">
      <div className="mb-7 space-y-3">
        <div className="skeleton h-3 w-32" />
        <div className="skeleton h-9 w-48" />
        <div className="skeleton h-4 w-[420px] max-w-full" />
      </div>
      <div className="skeleton mb-5 h-[176px] w-full rounded-[20px]" />
      <div className="grid gap-5 xl:grid-cols-12">
        <div className="space-y-5 xl:col-span-8">
          <div className="skeleton h-[420px] w-full rounded-[20px]" />
          <div className="grid gap-5 md:grid-cols-2">
            <div className="skeleton h-[220px] w-full rounded-[20px]" />
            <div className="skeleton h-[220px] w-full rounded-[20px]" />
          </div>
        </div>
        <div className="space-y-5 xl:col-span-4">
          <div className="skeleton h-[240px] w-full rounded-[20px]" />
          <div className="skeleton h-[280px] w-full rounded-[20px]" />
        </div>
      </div>
    </div>
  );
}

export function PlannerPage() {
  const { toast } = useToast();
  const today = useMemo(() => todayISO(), []);
  const [date, setDate] = useState(today);
  const [weekStart, setWeekStart] = useState(() => startOfWeek(today));
  const [data, setData] = useState<PlannerData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [adjustTarget, setAdjustTarget] = useState<AdjustTarget | null>(null);
  const [adjustDate, setAdjustDate] = useState('');
  const [adjustStart, setAdjustStart] = useState('');
  const [adjustError, setAdjustError] = useState('');
  const [adjustSaving, setAdjustSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<PlannerData>(`/planner?date=${date}&weekStart=${weekStart}`);
      setData(res);
      setError('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [date, weekStart]);

  useEffect(() => {
    void load();
  }, [load]);

  const selectedWeekDay = useMemo(() => data?.week.find((d) => d.date === date) ?? null, [data, date]);

  const moveWeek = (offsetDays: number) => {
    const nextWeek = addDays(weekStart, offsetDays);
    setWeekStart(nextWeek);
    setDate(nextWeek);
  };

  const goToday = () => {
    setWeekStart(startOfWeek(today));
    setDate(today);
  };

  const openAdjust = (target: AdjustTarget) => {
    setAdjustTarget(target);
    setAdjustDate(target.date);
    setAdjustStart(target.start);
    setAdjustError('');
  };

  const invalidate = async () => {
    await load();
    window.dispatchEvent(new Event('lifeline:notifications-changed'));
  };

  const quickSchedule = async (item: PlannerItem, mode: 'pin' | 'unpin') => {
    const key = `${item.taskId}:${item.segment}`;
    if (busyKey) return;
    setBusyKey(key);
    try {
      if (mode === 'pin') {
        await api.put<Task>(`/tasks/${item.taskId}`, { plannedDate: date, plannedStart: item.start });
        toast(`Pinned “${item.title}” at ${displayClock(item.start)}.`, 'success');
      } else {
        await api.put<Task>(`/tasks/${item.taskId}`, { plannedDate: null, plannedStart: null });
        toast(`Removed the pin from “${item.title}”. It can be auto-scheduled again.`, 'info');
      }
      await invalidate();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const submitAdjust = async (event: FormEvent) => {
    event.preventDefault();
    if (!adjustTarget) return;
    setAdjustError('');
    if (adjustStart && !adjustDate) {
      setAdjustError('Choose a date before setting a start time.');
      return;
    }
    setAdjustSaving(true);
    try {
      await api.put<Task>(`/tasks/${adjustTarget.taskId}`, {
        plannedDate: adjustDate || null,
        plannedStart: adjustStart || null,
      });
      toast(
        adjustDate
          ? adjustStart
            ? `Pinned “${adjustTarget.title}” to ${formatMediumDate(adjustDate)} at ${formatTime(adjustStart)}.`
            : `“${adjustTarget.title}” is planned for ${formatMediumDate(adjustDate)}. The planner will choose a time.`
          : `“${adjustTarget.title}” is back in the auto-scheduling pool.`,
        'success',
      );
      setAdjustTarget(null);
      await invalidate();
    } catch (err) {
      setAdjustError(errorMessage(err));
    } finally {
      setAdjustSaving(false);
    }
  };

  if (loading && !data) return <PlannerSkeleton />;

  if (error && !data) {
    return (
      <div className="page">
        <div className="card mx-auto mt-16 max-w-md p-7 text-center">
          <div className="icon-tile icon-tile-danger mx-auto mb-4">
            <AlertTriangle size={19} />
          </div>
          <h1 className="text-[18px] font-bold text-text">Could not load your plan</h1>
          <p className="mt-2 text-[13px] leading-relaxed text-muted">{error}</p>
          <button type="button" className="btn btn-primary mt-5" onClick={() => void load()}>
            <RefreshCw size={15} /> Try again
          </button>
        </div>
      </div>
    );
  }

  if (!data) return null;
  const { day, week, settings } = data;
  const peakLabels = day.energyProfile.filter((p) => p.isPeak).map((p) => p.label);
  const isTodaySelected = date === today;

  return (
    <div className="page">
      <PageHeader
        eyebrow="Rhythm planner"
        title="Planner"
        description="A realistic day plan built from deadlines, priorities, your work window and your energy rhythm. It is a transparent rule-based suggestion, not an optimal schedule — you stay in control."
        actions={
          <>
            <button type="button" className="btn btn-secondary" onClick={goToday}>
              <CalendarDays size={15} /> Jump to today
            </button>
            <Link to="/tasks?new=1" className="btn btn-primary">
              <Plus size={16} /> New task
            </Link>
          </>
        }
      />

      {/* Week strip */}
      <section className="card mb-5 p-4 sm:p-5" aria-labelledby="week-plan-title">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="eyebrow">Weekly workload by deadline</div>
            <h2 id="week-plan-title" className="mt-1 text-[17px] font-bold tracking-[-0.025em] text-text">
              {formatShortDate(weekStart)} – {formatShortDate(addDays(weekStart, 6))}
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            <button type="button" className="btn btn-secondary btn-icon" onClick={() => moveWeek(-7)} aria-label="Previous week">
              <ChevronLeft size={16} />
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={goToday}>
              This week
            </button>
            <button type="button" className="btn btn-secondary btn-icon" onClick={() => moveWeek(7)} aria-label="Next week">
              <ChevronRight size={16} />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
          {week.map((d) => {
            const meta = WEEK_STATUS_META[d.status];
            const selected = d.date === date;
            const dayNum = Number(d.date.slice(8, 10));
            return (
              <button
                key={d.date}
                type="button"
                onClick={() => setDate(d.date)}
                aria-pressed={selected}
                className={cn(
                  'rounded-xl border p-3 text-left transition',
                  selected ? 'border-accent-border bg-accent-soft/60 shadow-[inset_0_0_0_1px_var(--accent-border)]' : 'border-line bg-surface2/50 hover:border-line-strong hover:bg-surface2',
                )}
              >
                <div className="flex items-center justify-between">
                  <span className={cn('text-[10.5px] font-bold uppercase tracking-[0.1em]', selected ? 'text-accent' : 'text-muted')}>{weekdayShort(d.date)}</span>
                  {d.date === today && <span className="rounded-md bg-accent-soft px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.06em] text-accent">Today</span>}
                </div>
                <div className="mt-1 text-[22px] font-extrabold leading-tight tracking-[-0.04em] text-text">{dayNum}</div>
                <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-surface3">
                  <div className={cn('h-full rounded-full transition-all duration-500', meta.bar)} style={{ width: `${d.dueMinutes > 0 ? Math.min(100, Math.max(8, d.ratio * 100)) : 0}%` }} />
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-1 text-[10.5px]">
                  <span className="truncate font-semibold text-text2">{d.dueCount === 0 ? 'Clear' : formatMinutes(d.dueMinutes)}</span>
                  <span className={cn('truncate', d.status === 'overloaded' ? 'font-bold text-danger' : d.status === 'heavy' ? 'font-semibold text-warning' : 'text-muted')}>{d.dueCount > 0 ? meta.label : ''}</span>
                </div>
              </button>
            );
          })}
        </div>
        <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-relaxed text-muted">
          <Info size={12} className="mt-0.5 shrink-0" />
          Bars compare estimated minutes due each day with your daily focus capacity ({formatMinutes(day.stats.capacityMinutes)}). Overdue work is listed separately below; it is not rolled forward automatically.
        </p>
      </section>

      <div className="grid gap-5 xl:grid-cols-12">
        {/* Main column */}
        <div className="space-y-5 xl:col-span-8">
          <section className="card overflow-hidden" aria-labelledby="day-plan-title">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line px-5 py-5 sm:px-6">
              <div>
                <div className="eyebrow flex items-center gap-2">
                  <span className={cn('dot', isTodaySelected ? 'bg-accent-fill' : 'bg-muted')} />
                  {isTodaySelected ? 'Today’s plan' : 'Selected day'}
                </div>
                <h2 id="day-plan-title" className="mt-1.5 text-[20px] font-bold tracking-[-0.03em] text-text">
                  {formatMediumDate(date)}
                </h2>
                <p className="mt-1 text-[12px] text-muted">
                  {settings.workStart}–{settings.workEnd} work window · focus cap {formatMinutes(day.stats.focusCapMinutes)}
                  {peakLabels.length > 0 ? ` · peak energy in the ${peakLabels.join(' and ').toLowerCase()}` : ''}
                </p>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl border border-line bg-surface2 px-3 py-2">
                  <div className="text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">Auto</div>
                  <div className="mt-0.5 text-[14px] font-extrabold tabular-nums text-text">{formatMinutes(day.stats.plannedMinutes)}</div>
                </div>
                <div className="rounded-xl border border-line bg-surface2 px-3 py-2">
                  <div className="text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">Pinned</div>
                  <div className="mt-0.5 text-[14px] font-extrabold tabular-nums text-text">{formatMinutes(day.stats.pinnedMinutes)}</div>
                </div>
                <div className="rounded-xl border border-accent-border bg-accent-soft px-3 py-2">
                  <div className="text-[10px] font-semibold uppercase tracking-[0.08em] text-accent">Free</div>
                  <div className="mt-0.5 text-[14px] font-extrabold tabular-nums text-accent">{formatMinutes(day.stats.freeMinutes)}</div>
                </div>
              </div>
            </div>

            {day.conflicts.length > 0 && (
              <div className="space-y-2 border-b border-line px-5 py-4 sm:px-6">
                {day.conflicts.map((conflict, index) => (
                  <div
                    key={index}
                    className={cn(
                      'flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-[12px] leading-relaxed',
                      conflict.severity === 'high' ? 'border-danger/25 bg-danger-soft text-danger' : 'border-warning/25 bg-warning-soft text-warning',
                    )}
                  >
                    <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                    <span>{conflict.message}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="px-5 py-5 sm:px-6">
              {day.items.length === 0 ? (
                <EmptyState
                  compact
                  icon={Sparkles}
                  title="Nothing scheduled for this day yet"
                  description="No open tasks are due on or before this day, planned for it, or high-priority within the next three days. Add a task or schedule one from below."
                  action={
                    <Link to="/tasks?new=1" className="btn btn-primary btn-sm">
                      <Plus size={14} /> Add a task
                    </Link>
                  }
                />
              ) : (
                <ol className="space-y-0.5">
                  {day.items.map((item, index) => {
                    const busy = busyKey === `${item.taskId}:${item.segment}`;
                    const energy = ENERGY_META[item.energy];
                    const priority = PRIORITY_META[item.priority];
                    const canPin = !item.pinned && item.segment === 1;
                    return (
                      <li key={`${item.taskId}-${item.segment}`} className="flex gap-3 sm:gap-4">
                        <div className="w-[58px] shrink-0 pt-3.5 text-right sm:w-[66px]">
                          <div className="text-[12px] font-bold tabular-nums leading-tight text-text">{displayClock(item.start)}</div>
                          <div className="mt-0.5 text-[10.5px] tabular-nums leading-tight text-faint">{displayClock(item.end)}</div>
                        </div>
                        <div className="flex flex-col items-center pt-4">
                          <span
                            className={cn(
                              'h-2.5 w-2.5 shrink-0 rounded-full border-2',
                              item.pinned ? 'border-accent-fill bg-accent-fill' : 'border-surface3 bg-surface',
                            )}
                          />
                          {index < day.items.length - 1 && <div className="mt-1.5 w-px flex-1 bg-line" />}
                        </div>
                        <div
                          className={cn(
                            'mb-2.5 min-w-0 flex-1 rounded-xl border p-3.5 transition',
                            item.pinned ? 'border-accent-border bg-accent-soft/40' : 'border-line bg-surface2/55',
                          )}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                {item.pinned && (
                                  <span className="badge badge-accent !h-5 !px-1.5 !text-[10px]">
                                    <Pin size={10} /> Pinned
                                  </span>
                                )}
                                {item.totalSegments > 1 && (
                                  <span className="badge badge-neutral !h-5 !px-1.5 !text-[10px]">
                                    Part {item.segment} of {item.totalSegments}
                                  </span>
                                )}
                                {item.dueDate && (
                                  <span className={cn('text-[10.5px] font-semibold', item.dueDate < date ? 'text-danger' : 'text-muted')}>
                                    Due {dueLabel(item.dueDate, date)}
                                  </span>
                                )}
                              </div>
                              <Link
                                to={`/tasks?task=${item.taskId}`}
                                className="mt-1.5 block text-[13.5px] font-bold leading-snug text-text transition hover:text-accent"
                              >
                                {item.title}
                              </Link>
                              <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-muted">
                                <span className={cn('badge !h-[20px] !px-1.5 !text-[10px]', priority.badge)}>{priority.label}</span>
                                <span className={cn('badge !h-[20px] !px-1.5 !text-[10px]', energy.badge)}>{energy.short}</span>
                                <span>{item.category}</span>
                                <span className="inline-flex items-center gap-1">
                                  <Clock size={11} /> {formatMinutes(item.minutes)}
                                </span>
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-1">
                              {canPin && (
                                <button type="button" className="btn btn-secondary btn-sm" onClick={() => void quickSchedule(item, 'pin')} disabled={busy}>
                                  {busy ? <Loader2 size={12} className="spin" /> : <Pin size={12} />} Lock in
                                </button>
                              )}
                              {item.pinned && item.segment === 1 && (
                                <>
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-icon btn-sm"
                                    onClick={() => openAdjust({ taskId: item.taskId, title: item.title, date: item.start, start: item.start })}
                                    aria-label={`Adjust time for ${item.title}`}
                                    title="Adjust pinned time"
                                  >
                                    <Pencil size={13} />
                                  </button>
                                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => void quickSchedule(item, 'unpin')} disabled={busy}>
                                    {busy ? <Loader2 size={12} className="spin" /> : null} Unpin
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line bg-surface2/35 px-5 py-3.5 text-[11px] text-muted sm:px-6">
              <span className="inline-flex items-center gap-1.5">
                <span className="dot bg-accent-fill" /> Pinned to a time unless you unpin it
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="dot bg-surface3" /> Auto-scheduled with 10-minute buffers
              </span>
              <span className="ml-auto">
                {formatMinutes(day.stats.plannedMinutes + day.stats.pinnedMinutes)} planned of {formatMinutes(day.stats.capacityMinutes)} capacity
              </span>
            </div>
          </section>

          <div className="grid gap-5 md:grid-cols-2">
            {/* Unscheduled */}
            <section className="card p-5" aria-labelledby="unscheduled-title">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 id="unscheduled-title" className="section-title">Needs a home</h2>
                  <p className="mt-1 text-[11.5px] text-muted">Open tasks that did not fit today’s plan</p>
                </div>
                <span className="badge badge-neutral">{day.unscheduled.length}</span>
              </div>
              {day.unscheduled.length === 0 ? (
                <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-line bg-surface2 px-3.5 py-3">
                  <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-success" />
                  <p className="text-[12px] leading-relaxed text-muted">Everything eligible fits inside your focus cap and work window.</p>
                </div>
              ) : (
                <ul className="mt-3 space-y-2">
                  {day.unscheduled.slice(0, 8).map((t) => (
                    <li key={t.id} className="flex items-start gap-2.5 rounded-xl border border-line bg-surface2/60 px-3 py-2.5">
                      <span className={cn('dot mt-1.5', PRIORITY_META[t.priority].dot)} />
                      <div className="min-w-0 flex-1">
                        <Link to={`/tasks?task=${t.id}`} className="block truncate text-[12.5px] font-semibold text-text transition hover:text-accent">
                          {t.title}
                        </Link>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10.5px] text-muted">
                          <span>{formatMinutes(t.estimatedMinutes)}</span>
                          {t.dueDate && <span className={cn(t.dueDate < date && 'font-semibold text-danger')}>Due {dueLabel(t.dueDate, date)}</span>}
                          <span className={cn('badge !h-[18px] !px-1.5 !text-[9.5px]', t.reason === 'capacity' ? 'badge-warning' : 'badge-info')}>
                            {t.reason === 'capacity' ? 'Over focus cap' : 'No open gap'}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm shrink-0"
                        onClick={() => openAdjust({ taskId: t.id, title: t.title, date, start: '' })}
                      >
                        Schedule
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {day.unscheduled.length > 0 && (
                <p className="mt-3 text-[11px] leading-relaxed text-muted">
                  Schedule one for this day, pin a specific time, or let{' '}
                  <Link to="/lifeboat" className="font-semibold text-accent hover:underline">Lifeboat</Link> move it to a lighter day.
                </p>
              )}
            </section>

            {/* Overdue */}
            <section className="card p-5" aria-labelledby="overdue-title">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 id="overdue-title" className="section-title">Overdue</h2>
                  <p className="mt-1 text-[11.5px] text-muted">Past due and still open</p>
                </div>
                <span className={cn('badge', day.overdue.length > 0 ? 'badge-danger' : 'badge-neutral')}>{day.overdue.length}</span>
              </div>
              {day.overdue.length === 0 ? (
                <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-line bg-surface2 px-3.5 py-3">
                  <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-success" />
                  <p className="text-[12px] leading-relaxed text-muted">No overdue tasks. You are current.</p>
                </div>
              ) : (
                <>
                  <ul className="mt-3 space-y-1">
                    {day.overdue.slice(0, 5).map((t) => (
                      <li key={t.id}>
                        <Link to={`/tasks?task=${t.id}`} className="flex items-center gap-2.5 rounded-xl px-2 py-2 transition hover:bg-surface2">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-danger-soft text-danger">
                            <AlertTriangle size={13} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[12.5px] font-semibold text-text">{t.title}</span>
                            <span className="text-[10.5px] text-muted">Was due {formatShortDate(t.dueDate)}</span>
                          </span>
                          <span className="shrink-0 text-[10.5px] font-bold text-danger">{t.daysOverdue}d late</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                  {day.overdue.length > 0 && (
                    <Link to="/lifeboat" className="btn btn-secondary btn-sm mt-3 w-full">
                      <Sparkles size={13} /> Triage overdue work in Lifeboat
                    </Link>
                  )}
                </>
              )}
            </section>
          </div>
        </div>

        {/* Right column */}
        <div className="space-y-5 xl:col-span-4">
          <section className="card p-5" aria-labelledby="energy-title">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 id="energy-title" className="section-title">Your energy rhythm</h2>
                <p className="mt-1 text-[11.5px] text-muted">Used to match task demand to your day</p>
              </div>
              <span className="icon-tile icon-tile-accent !h-9 !w-9 !rounded-[10px]">
                <BatteryMedium size={17} />
              </span>
            </div>
            <div className="mt-5 space-y-4">
              {day.energyProfile.map((p) => {
                const windowLabel = p.period === 'morning' ? '5 AM – 12 PM' : p.period === 'afternoon' ? '12 – 5 PM' : '5 – 10 PM';
                return (
                  <div key={p.period}>
                    <div className="mb-1.5 flex items-center justify-between gap-2 text-[12px]">
                      <span className="flex items-center gap-2 font-semibold text-text">
                        {p.label}
                        {p.isPeak && (
                          <span className="inline-flex items-center gap-1 rounded-md border border-accent-border bg-accent-soft px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.06em] text-accent">
                            <Zap size={9} /> Peak
                          </span>
                        )}
                      </span>
                      <span className="text-[10.5px] text-muted">{windowLabel}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="flex flex-1 gap-1" aria-hidden="true">
                        {[1, 2, 3, 4, 5].map((level) => (
                          <span
                            key={level}
                            className={cn('h-2 flex-1 rounded-full', level <= p.energy ? (p.isPeak ? 'bg-accent-fill' : 'bg-surface3') : 'bg-surface2')}
                          />
                        ))}
                      </div>
                      <span className="w-9 text-right text-[11px] font-bold tabular-nums text-text2">{p.energy}/5</span>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="mt-5 rounded-xl border border-line bg-surface2 px-3.5 py-3 text-[11.5px] leading-relaxed text-muted">
              <strong className="font-semibold text-text2">Deep work</strong> goes to your highest-energy period first. <strong className="font-semibold text-text2">Light and admin</strong> tasks fill the dips, so focus is saved for what needs it.
            </div>
            <Link to="/settings#planning" className="btn btn-secondary btn-sm mt-3 w-full">
              Adjust work window &amp; rhythm
            </Link>
          </section>

          <section className="card p-5" aria-labelledby="assumptions-title">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 id="assumptions-title" className="section-title">How this plan is built</h2>
                <p className="mt-1 text-[11.5px] text-muted">Every assumption, made visible</p>
              </div>
              <span className="badge badge-neutral">Rule-based</span>
            </div>
            <ul className="mt-4 space-y-3">
              {day.assumptions.map((line, index) => (
                <li key={index} className="flex items-start gap-2.5 text-[11.5px] leading-relaxed text-muted">
                  <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-line bg-surface2 text-[9px] font-bold text-text2">
                    {index + 1}
                  </span>
                  <span>{line}</span>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex items-start gap-2 border-t border-line pt-3.5 text-[11px] leading-relaxed text-muted">
              <Info size={13} className="mt-0.5 shrink-0" />
              No algorithm can know your full context. The plan is a starting point; lock in blocks that work and move the rest.
            </div>
          </section>

          {selectedWeekDay && selectedWeekDay.status === 'overloaded' && (
            <div className="flex items-start gap-3 rounded-2xl border border-danger/25 bg-danger-soft p-4">
              <AlertTriangle size={17} className="mt-0.5 shrink-0 text-danger" />
              <div>
                <p className="text-[12.5px] font-bold text-text">This day is over capacity by deadline</p>
                <p className="mt-1 text-[11.5px] leading-relaxed text-muted">
                  {formatMinutes(selectedWeekDay.dueMinutes)} of estimated work is due against {formatMinutes(selectedWeekDay.capacityMinutes)} of focus capacity. Not all of it will fit today. Lifeboat can protect the top three items.
                </p>
                <Link to="/lifeboat" className="btn btn-danger btn-sm mt-2.5">
                  Open Lifeboat
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>

      <Modal
        open={adjustTarget !== null}
        onClose={() => {
          if (!adjustSaving) setAdjustTarget(null);
        }}
        title="Schedule task"
        description={adjustTarget ? `Choose when “${adjustTarget.title}” should sit in your plan.` : ''}
        size="sm"
      >
        <form onSubmit={submitAdjust} className="space-y-4">
          {adjustError && (
            <div className="rounded-xl border border-danger/25 bg-danger-soft px-3.5 py-2.5 text-[12px] text-danger" role="alert">
              {adjustError}
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="adjust-date" className="label">Planned date</label>
              <input id="adjust-date" type="date" value={adjustDate} onChange={(event) => setAdjustDate(event.target.value)} className="input" disabled={adjustSaving} />
            </div>
            <div>
              <label htmlFor="adjust-start" className="label">Pinned start time</label>
              <input id="adjust-start" type="time" value={adjustStart} onChange={(event) => setAdjustStart(event.target.value)} className="input" disabled={adjustSaving || !adjustDate} />
            </div>
          </div>
          <p className="rounded-xl border border-line bg-surface2 px-3.5 py-3 text-[11.5px] leading-relaxed text-muted">
            Add a start time to <strong className="font-semibold text-text2">pin</strong> the task at that exact time. Leave the time blank to make the task <strong className="font-semibold text-text2">planned for the day</strong> and let the planner pick a slot. Clear the date to return it to the auto-scheduling pool.
          </p>
          <div className="flex justify-end gap-2 border-t border-line pt-4">
            <button type="button" className="btn btn-secondary" onClick={() => setAdjustTarget(null)} disabled={adjustSaving}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={adjustSaving}>
              {adjustSaving && <Loader2 size={15} className="spin" />}
              Save schedule
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
