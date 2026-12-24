import { useCallback, useEffect, useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Info,
  LifeBuoy,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { LifeboatPreview } from '../../shared/types';
import { EmptyState } from '../components/ui/EmptyState';
import { PageHeader } from '../components/ui/PageHeader';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import { dueLabel, formatLongDate, formatMediumDate, todayISO } from '../lib/dates';
import { cn, errorMessage, formatMinutes, PRIORITY_META } from '../lib/format';

interface AppliedResult {
  protected: number;
  deferred: number;
}

function LifeboatSkeleton() {
  return (
    <div className="page">
      <div className="mb-7 space-y-3">
        <div className="skeleton h-3 w-36" />
        <div className="skeleton h-9 w-52" />
        <div className="skeleton h-4 w-[460px] max-w-full" />
      </div>
      <div className="grid gap-5 xl:grid-cols-12">
        <div className="space-y-5 xl:col-span-8">
          <div className="skeleton h-[300px] w-full rounded-[20px]" />
          <div className="skeleton h-[300px] w-full rounded-[20px]" />
        </div>
        <div className="space-y-5 xl:col-span-4">
          <div className="skeleton h-[300px] w-full rounded-[20px]" />
          <div className="skeleton h-[280px] w-full rounded-[20px]" />
        </div>
      </div>
    </div>
  );
}

export function LifeboatPage() {
  const { toast } = useToast();
  const today = useMemo(() => todayISO(), []);
  const [preview, setPreview] = useState<LifeboatPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [protectChecked, setProtectChecked] = useState<Set<string>>(new Set());
  const [deferChecked, setDeferChecked] = useState<Set<string>>(new Set());
  const [applying, setApplying] = useState(false);
  const [applied, setApplied] = useState<AppliedResult | null>(null);

  const loadPreview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.post<LifeboatPreview>('/lifeboat/preview', { today });
      setPreview(res);
      setProtectChecked(new Set(res.protect.map((t) => t.id)));
      setDeferChecked(new Set(res.defer.map((t) => t.id)));
      setError('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [today]);

  useEffect(() => {
    void loadPreview();
  }, [loadPreview]);

  const toggle = (setter: Dispatch<SetStateAction<Set<string>>>, id: string) => {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectedProtect = useMemo(() => (preview ? preview.protect.filter((t) => protectChecked.has(t.id)) : []), [preview, protectChecked]);
  const selectedDefer = useMemo(() => (preview ? preview.defer.filter((t) => deferChecked.has(t.id)) : []), [preview, deferChecked]);
  const selectedProtectMinutes = selectedProtect.reduce((s, t) => s + t.estimatedMinutes, 0);
  const selectedDeferMinutes = selectedDefer.reduce((s, t) => s + t.estimatedMinutes, 0);
  const selectionCount = selectedProtect.length + selectedDefer.length;

  const resetChoices = () => {
    if (!preview) return;
    setProtectChecked(new Set(preview.protect.map((t) => t.id)));
    setDeferChecked(new Set(preview.defer.map((t) => t.id)));
  };

  const applyPlan = async () => {
    if (!preview || selectionCount === 0) return;
    setApplying(true);
    try {
      const res = await api.post<AppliedResult & { today: string }>('/lifeboat/apply', {
        today,
        protect: selectedProtect.map((t) => t.id),
        defer: selectedDefer.map((t) => ({ id: t.id, newDueDate: t.suggestedDate })),
      });
      setApplied({ protected: res.protected, deferred: res.deferred });
      toast('Rescue plan applied. Your tasks and Planner are updated.', 'success');
      window.dispatchEvent(new Event('lifeline:notifications-changed'));
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setApplying(false);
    }
  };

  if (loading && !preview) return <LifeboatSkeleton />;

  if (error && !preview) {
    return (
      <div className="page">
        <div className="card mx-auto mt-16 max-w-md p-7 text-center">
          <div className="icon-tile icon-tile-danger mx-auto mb-4">
            <AlertTriangle size={19} />
          </div>
          <h1 className="text-[18px] font-bold text-text">Could not prepare your rescue plan</h1>
          <p className="mt-2 text-[13px] leading-relaxed text-muted">{error}</p>
          <button type="button" className="btn btn-primary mt-5" onClick={() => void loadPreview()}>
            <RefreshCw size={15} /> Try again
          </button>
        </div>
      </div>
    );
  }

  if (!preview) return null;

  if (applied) {
    return (
      <div className="page">
        <PageHeader eyebrow="Lifeboat · Overwhelm triage" title="Lifeboat" />
        <section className="card relative mx-auto max-w-[760px] overflow-hidden p-7 text-center sm:p-12">
          <div
            className="pointer-events-none absolute inset-x-0 top-0 h-56 opacity-70"
            style={{ background: 'radial-gradient(ellipse at 50% 0%, color-mix(in srgb, var(--accent-fill) 22%, transparent), transparent 70%)' }}
          />
          <div className="relative">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-accent-border bg-accent-soft text-accent">
              <LifeBuoy size={28} />
            </div>
            <div className="eyebrow mt-5">Rescue plan applied</div>
            <h1 className="mt-2 text-[clamp(26px,3vw,36px)] font-bold tracking-[-0.035em] text-text">
              Your day has room to <span className="serif-accent font-normal text-accent">breathe</span> again.
            </h1>
            <p className="mx-auto mt-3 max-w-[50ch] text-[13.5px] leading-relaxed text-muted">
              Lifeboat protected {applied.protected} priorit{applied.protected === 1 ? 'y' : 'ies'} for today and moved {applied.deferred} other task{applied.deferred === 1 ? '' : 's'} to lighter days. Your task list and Planner already reflect the change.
            </p>

            <div className="mx-auto mt-7 grid max-w-[360px] grid-cols-2 gap-3">
              <div className="rounded-2xl border border-line bg-surface2 px-4 py-4">
                <div className="text-[28px] font-extrabold leading-none tracking-[-0.04em] text-accent">{applied.protected}</div>
                <div className="mt-1.5 text-[11.5px] font-semibold text-muted">Protected for today</div>
              </div>
              <div className="rounded-2xl border border-line bg-surface2 px-4 py-4">
                <div className="text-[28px] font-extrabold leading-none tracking-[-0.04em] text-text">{applied.deferred}</div>
                <div className="mt-1.5 text-[11.5px] font-semibold text-muted">Moved to later days</div>
              </div>
            </div>

            <div className="mt-8 flex flex-wrap justify-center gap-2">
              <Link to="/planner" className="btn btn-primary">
                <CalendarDays size={15} /> Open today’s plan
              </Link>
              <Link to="/" className="btn btn-secondary">
                Back to dashboard
              </Link>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  setApplied(null);
                  void loadPreview();
                }}
              >
                <RefreshCw size={14} /> Run Lifeboat again
              </button>
            </div>
          </div>
        </section>
      </div>
    );
  }

  const hasCandidates = preview.protect.length > 0 || preview.defer.length > 0;
  const protectedPct = preview.rescueBudgetMinutes > 0 ? Math.min(100, Math.round((selectedProtectMinutes / preview.rescueBudgetMinutes) * 100)) : 0;

  return (
    <div className="page">
      <PageHeader
        eyebrow="Lifeboat · Overwhelm triage"
        title={
          <>
            Lifeboat for <span className="serif-accent font-normal text-accent">{formatLongDate(today).split(',')[0]}</span>
          </>
        }
        description="When everything feels urgent, Lifeboat chooses what to protect today and moves the rest to lighter days. You review every change before anything is applied."
        actions={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => void loadPreview()} disabled={loading}>
              <RefreshCw size={15} className={loading ? 'spin' : ''} /> Refresh
            </button>
            <Link to="/planner" className="btn btn-secondary">
              <CalendarDays size={15} /> Open Planner
            </Link>
          </>
        }
      />

      {!hasCandidates ? (
        <div className="grid gap-5 xl:grid-cols-12">
          <div className="xl:col-span-8">
            <EmptyState
              icon={LifeBuoy}
              title="You don’t need a rescue plan today"
              description="Nothing is overdue or due today. Lifeboat is here when a day gets heavy — for now, enjoy the clear runway."
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <Link to="/planner" className="btn btn-primary">
                    <CalendarDays size={15} /> Open today’s plan
                  </Link>
                  <Link to="/tasks" className="btn btn-secondary">
                    View all tasks
                  </Link>
                </div>
              }
            />
          </div>
          <div className="xl:col-span-4">
            <section className="card p-5">
              <div className="flex items-center gap-2">
                <Info size={15} className="text-muted" />
                <h2 className="section-title">How Lifeboat decides</h2>
              </div>
              <ul className="mt-4 space-y-3">
                {preview.rules.map((rule, index) => (
                  <li key={index} className="flex items-start gap-2.5 text-[11.5px] leading-relaxed text-muted">
                    <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-line bg-surface2 text-[9px] font-bold text-text2">{index + 1}</span>
                    <span>{rule}</span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      ) : (
        <div className="grid gap-5 xl:grid-cols-12">
          <div className="space-y-5 xl:col-span-8">
            {/* Protect */}
            <section className="card overflow-hidden" aria-labelledby="protect-title">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-5 sm:px-6">
                <div className="flex items-start gap-3">
                  <span className="icon-tile icon-tile-accent !h-10 !w-10 !rounded-xl">
                    <ShieldCheck size={19} />
                  </span>
                  <div>
                    <h2 id="protect-title" className="text-[16px] font-bold tracking-[-0.02em] text-text">Protect today</h2>
                    <p className="mt-1 max-w-[58ch] text-[12px] leading-relaxed text-muted">
                      Up to three urgent items. Checked tasks keep today’s date and are planned for today — no more than your rescue budget of {formatMinutes(preview.rescueBudgetMinutes)}.
                    </p>
                  </div>
                </div>
                <span className="badge badge-accent">{preview.protect.length} suggested</span>
              </div>

              {preview.protect.length === 0 ? (
                <div className="px-5 py-6 sm:px-6">
                  <p className="text-[12.5px] leading-relaxed text-muted">Nothing is overdue or due today, so there is nothing to protect. Any other urgent work is listed below to move.</p>
                </div>
              ) : (
                <ul className="divide-y divide-line">
                  {preview.protect.map((t, index) => {
                    const checked = protectChecked.has(t.id);
                    const pm = PRIORITY_META[t.priority];
                    const overdue = t.dueDate !== null && t.dueDate < today;
                    return (
                      <li key={t.id}>
                        <label
                          className={cn(
                            'flex cursor-pointer items-start gap-3 px-5 py-4 transition sm:px-6',
                            checked ? 'bg-accent-soft/35 hover:bg-accent-soft/55' : 'hover:bg-surface2',
                          )}
                        >
                          <input type="checkbox" className="peer sr-only" checked={checked} onChange={() => toggle(setProtectChecked, t.id)} />
                          <span
                            className={cn(
                              'mt-0.5 flex h-[19px] w-[19px] shrink-0 items-center justify-center rounded-md border transition peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--ring)]',
                              checked ? 'border-accent-fill bg-accent-fill text-accent-ink' : 'border-line-strong bg-surface text-transparent',
                            )}
                          >
                            <Check size={13} strokeWidth={3} />
                          </span>
                          <span className={cn('mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border text-[11px] font-extrabold', checked ? 'border-accent-border bg-accent-soft text-accent' : 'border-line bg-surface2 text-muted')}>
                            {index + 1}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className={cn('block text-[13.5px] font-bold leading-snug', checked ? 'text-text' : 'text-muted line-through')}>{t.title}</span>
                            <span className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11.5px] text-muted">
                              <span className={cn('badge !h-[20px] !px-1.5 !text-[10px]', pm.badge)}>{pm.label}</span>
                              {t.dueDate && <span className={cn('font-semibold', overdue ? 'text-danger' : 'text-warning')}>{dueLabel(t.dueDate, today)}</span>}
                              <span className="inline-flex items-center gap-1">
                                <Clock size={11} /> {formatMinutes(t.estimatedMinutes)}
                              </span>
                            </span>
                            <span className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                              {t.reasons.map((reason) => (
                                <span key={reason} className="text-[10.5px] leading-relaxed text-muted">
                                  {reason}
                                </span>
                              ))}
                            </span>
                          </span>
                          <span className="mt-0.5 shrink-0 rounded-lg border border-line bg-surface px-2 py-1 text-[10.5px] font-bold tabular-nums text-text2" title="Urgency score (higher means more urgent)">
                            {t.score} pts
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {/* Defer */}
            <section className="card overflow-hidden" aria-labelledby="defer-title">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-5 sm:px-6">
                <div className="flex items-start gap-3">
                  <span className="icon-tile !h-10 !w-10 !rounded-xl">
                    <ArrowRight size={18} className="rotate-90" />
                  </span>
                  <div>
                    <h2 id="defer-title" className="text-[16px] font-bold tracking-[-0.02em] text-text">Move to a lighter day</h2>
                    <p className="mt-1 max-w-[58ch] text-[12px] leading-relaxed text-muted">
                      The rest of today’s overdue work, spread across your next five working days. Uncheck anything you would rather handle yourself.
                    </p>
                  </div>
                </div>
                <span className="badge badge-neutral">{preview.defer.length} suggested</span>
              </div>

              {preview.defer.length === 0 ? (
                <div className="px-5 py-6 sm:px-6">
                  <p className="text-[12.5px] leading-relaxed text-muted">No other tasks need to move. Everything overdue or due today is already in your protected list.</p>
                </div>
              ) : (
                <ul className="divide-y divide-line">
                  {preview.defer.map((t) => {
                    const checked = deferChecked.has(t.id);
                    const pm = PRIORITY_META[t.priority];
                    return (
                      <li key={t.id}>
                        <label
                          className={cn(
                            'flex cursor-pointer items-start gap-3 px-5 py-4 transition sm:px-6',
                            checked ? 'hover:bg-surface2' : 'opacity-55 hover:opacity-80',
                          )}
                        >
                          <input type="checkbox" className="peer sr-only" checked={checked} onChange={() => toggle(setDeferChecked, t.id)} />
                          <span
                            className={cn(
                              'mt-0.5 flex h-[19px] w-[19px] shrink-0 items-center justify-center rounded-md border transition peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--ring)]',
                              checked ? 'border-accent-fill bg-accent-fill text-accent-ink' : 'border-line-strong bg-surface text-transparent',
                            )}
                          >
                            <Check size={13} strokeWidth={3} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className={cn('block text-[13px] font-semibold leading-snug', checked ? 'text-text' : 'text-muted line-through')}>{t.title}</span>
                            <span className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11.5px] text-muted">
                              <span className={cn('badge !h-[20px] !px-1.5 !text-[10px]', pm.badge)}>{pm.label}</span>
                              {t.dueDate && <span className={cn('font-semibold', t.dueDate < today ? 'text-danger' : 'text-warning')}>{dueLabel(t.dueDate, today)}</span>}
                              <span className="inline-flex items-center gap-1">
                                <Clock size={11} /> {formatMinutes(t.estimatedMinutes)}
                              </span>
                              <span className="text-[10.5px] text-faint">score {t.score}</span>
                            </span>
                          </span>
                          <span className="mt-0.5 flex shrink-0 flex-col items-end gap-1">
                            <span className="rounded-lg border border-line bg-surface2 px-2.5 py-1.5 text-[10.5px] font-bold text-text2">
                              {formatMediumDate(t.suggestedDate)}
                            </span>
                            <span className="text-[9.5px] text-faint">suggested new date</span>
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <div className="flex items-start gap-2.5 rounded-2xl border border-line bg-surface/50 px-4 py-3.5 text-[11.5px] leading-relaxed text-muted">
              <Info size={14} className="mt-0.5 shrink-0" />
              <span>
                <strong className="font-semibold text-text2">Left untouched:</strong> {preview.untouchedCount} future or unscheduled task{preview.untouchedCount === 1 ? '' : 's'}
                {preview.untouchedCount > 0 ? ` (${formatMinutes(preview.untouchedMinutes)} in total)` : ''}. Lifeboat only triages work that is already overdue or due today.
              </span>
            </div>
          </div>

          {/* Right rail */}
          <div className="space-y-5 xl:col-span-4">
            <section className="card relative overflow-hidden p-5" aria-labelledby="rescue-summary-title">
              <div
                className="pointer-events-none absolute -right-16 -top-20 h-52 w-52 rounded-full opacity-50 blur-[70px]"
                style={{ background: 'color-mix(in srgb, var(--coral) 20%, transparent)' }}
              />
              <div className="relative flex items-center justify-between gap-2">
                <div>
                  <h2 id="rescue-summary-title" className="section-title">Your rescue plan</h2>
                  <p className="mt-1 text-[11.5px] text-muted">Nothing changes until you apply it</p>
                </div>
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-coral-soft text-coral">
                  <LifeBuoy size={19} />
                </span>
              </div>

              <div className="relative mt-5">
                <div className="mb-2 flex items-center justify-between text-[11.5px]">
                  <span className="font-semibold text-text2">Today’s protected load</span>
                  <span className="font-bold text-text">
                    {formatMinutes(selectedProtectMinutes)} <span className="font-medium text-muted">/ {formatMinutes(preview.rescueBudgetMinutes)}</span>
                  </span>
                </div>
                <div className="progress-track !h-2">
                  <div className="progress-bar !bg-coral" style={{ width: `${protectedPct}%` }} />
                </div>
                <p className="mt-2 text-[10.5px] leading-relaxed text-muted">
                  {selectedProtectMinutes > preview.rescueBudgetMinutes
                    ? 'This selection is above the rescue budget. Consider protecting fewer items or splitting a large task.'
                    : `${formatMinutes(Math.max(0, preview.rescueBudgetMinutes - selectedProtectMinutes))} of breathing room left in the budget.`}
                </p>
              </div>

              <div className="relative mt-5 grid grid-cols-2 gap-2.5">
                <div className="rounded-xl border border-line bg-surface2 px-3.5 py-3">
                  <div className="text-[20px] font-extrabold leading-none tracking-[-0.03em] text-accent">{selectedProtect.length}</div>
                  <div className="mt-1 text-[10.5px] font-semibold text-muted">Protected today</div>
                </div>
                <div className="rounded-xl border border-line bg-surface2 px-3.5 py-3">
                  <div className="text-[20px] font-extrabold leading-none tracking-[-0.03em] text-text">{selectedDefer.length}</div>
                  <div className="mt-1 text-[10.5px] font-semibold text-muted">Moved later</div>
                </div>
                <div className="rounded-xl border border-line bg-surface2 px-3.5 py-3">
                  <div className="text-[20px] font-extrabold leading-none tracking-[-0.03em] text-text">{formatMinutes(selectedProtectMinutes)}</div>
                  <div className="mt-1 text-[10.5px] font-semibold text-muted">Protected minutes</div>
                </div>
                <div className="rounded-xl border border-line bg-surface2 px-3.5 py-3">
                  <div className="text-[20px] font-extrabold leading-none tracking-[-0.03em] text-text">{formatMinutes(selectedDeferMinutes)}</div>
                  <div className="mt-1 text-[10.5px] font-semibold text-muted">Minutes moved</div>
                </div>
              </div>

              <button type="button" className="btn btn-primary btn-lg relative mt-5 w-full" onClick={() => void applyPlan()} disabled={applying || selectionCount === 0}>
                {applying ? <Loader2 size={17} className="spin" /> : <Sparkles size={16} />}
                {applying ? 'Applying…' : `Apply rescue plan${selectionCount > 0 ? ` (${selectionCount})` : ''}`}
              </button>
              {selectionCount === 0 ? (
                <p className="mt-2.5 text-center text-[11px] text-muted">Select at least one task to protect or move.</p>
              ) : (
                <p className="mt-2.5 text-center text-[11px] leading-relaxed text-muted">
                  Updates due dates and pins for {selectionCount} selected task{selectionCount === 1 ? '' : 's'}.
                </p>
              )}
              <button
                type="button"
                className="btn btn-ghost btn-sm mt-2 w-full"
                onClick={resetChoices}
                disabled={applying}
              >
                Reset choices
              </button>
            </section>

            <section className="card p-5" aria-labelledby="rules-title">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Info size={15} className="text-muted" />
                  <h2 id="rules-title" className="section-title">How Lifeboat decides</h2>
                </div>
                <span className="badge badge-neutral">Transparent</span>
              </div>
              <ul className="mt-4 space-y-3">
                {preview.rules.map((rule, index) => (
                  <li key={index} className="flex items-start gap-2.5 text-[11.5px] leading-relaxed text-muted">
                    <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-line bg-surface2 text-[9px] font-bold text-text2">{index + 1}</span>
                    <span>{rule}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-4 flex items-start gap-2 border-t border-line pt-3.5 text-[11px] leading-relaxed text-muted">
                <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-success" />
                No AI guesswork: scores come only from your deadlines, priorities and task estimates.
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
