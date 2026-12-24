import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Flame,
  Info,
  LifeBuoy,
  ListTodo,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  StickyNote,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import type { Briefing, DashboardData, Task } from '../../shared/types';
import { MiniBars } from '../components/charts/Charts';
import { EmptyState } from '../components/ui/EmptyState';
import { Markdown } from '../components/ui/Markdown';
import { ProgressRing } from '../components/ui/ProgressRing';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import { dueLabel, formatLocalDateTime, formatLongDate, formatShortDate, formatTime, greetingFor, todayISO } from '../lib/dates';
import { cn, errorMessage, firstName, formatMinutes, formatMoney, PRIORITY_META } from '../lib/format';

function LiveClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 10_000);
    return () => window.clearInterval(timer);
  }, []);
  const time = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  return (
    <div className="flex items-center gap-2.5 rounded-xl border border-line bg-surface px-3.5 py-2">
      <Clock size={15} className="text-muted" />
      <div>
        <div className="text-[13px] font-bold tabular-nums leading-tight text-text">{time}</div>
        <div className="mt-0.5 text-[10px] font-medium leading-tight text-muted">Local time</div>
      </div>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="page">
      <div className="mb-7 flex items-end justify-between gap-4">
        <div className="space-y-3">
          <div className="skeleton h-3 w-40" />
          <div className="skeleton h-10 w-[340px] max-w-full" />
          <div className="skeleton h-4 w-64" />
        </div>
        <div className="skeleton hidden h-10 w-28 sm:block" />
      </div>
      <div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="card flex items-center gap-4 p-4 sm:p-5">
            <div className="skeleton h-11 w-11 rounded-xl" />
            <div className="flex-1 space-y-2">
              <div className="skeleton h-5 w-16" />
              <div className="skeleton h-3 w-24" />
            </div>
          </div>
        ))}
      </div>
      <div className="grid gap-5 xl:grid-cols-12">
        <div className="space-y-5 xl:col-span-8">
          <div className="skeleton h-[190px] w-full rounded-[20px]" />
          <div className="skeleton h-[320px] w-full rounded-[20px]" />
        </div>
        <div className="space-y-5 xl:col-span-4">
          <div className="skeleton h-[200px] w-full rounded-[20px]" />
          <div className="skeleton h-[250px] w-full rounded-[20px]" />
        </div>
      </div>
    </div>
  );
}

export function DashboardPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const today = useMemo(() => todayISO(), []);
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [briefingBusy, setBriefingBusy] = useState(false);
  const briefingRequested = useRef(false);

  const load = useCallback(
    async (showLoader = true) => {
      if (showLoader) setLoading(true);
      try {
        const next = await api.get<DashboardData>(`/dashboard?today=${today}`);
        setData(next);
        setError('');
      } catch (err) {
        if (showLoader) setError(errorMessage(err));
        else toast(errorMessage(err), 'error');
      } finally {
        if (showLoader) setLoading(false);
      }
    },
    [today, toast],
  );

  useEffect(() => {
    void load(true);
  }, [load]);

  const generateBriefing = useCallback(
    async (auto = false) => {
      setBriefingBusy(true);
      try {
        const res = await api.post<{ briefing: Briefing }>('/briefing', { today });
        setData((prev) => (prev ? { ...prev, briefing: res.briefing } : prev));
        if (res.briefing.notice) toast(res.briefing.notice, 'info');
        else if (!auto) toast(res.briefing.mode === 'ai' ? 'AI briefing refreshed.' : 'Local briefing refreshed.', 'success');
      } catch (err) {
        if (!auto) toast(errorMessage(err), 'error');
      } finally {
        setBriefingBusy(false);
      }
    },
    [today, toast],
  );

  useEffect(() => {
    if (data && !data.briefing && !briefingRequested.current) {
      briefingRequested.current = true;
      void generateBriefing(true);
    }
  }, [data, generateBriefing]);

  const toggleTask = async (task: Task) => {
    if (togglingId) return;
    setTogglingId(task.id);
    try {
      const completing = task.status !== 'done';
      const res = await api.put<{ task: Task; nextTask: Task | null }>(`/tasks/${task.id}`, { status: completing ? 'done' : 'todo' });
      if (completing && res.nextTask) {
        toast(`Recurring task scheduled again for ${formatShortDate(res.nextTask.dueDate || today)}.`, 'success');
      } else {
        toast(completing ? 'Task completed. Nice work.' : 'Task moved back to to do.', 'success');
      }
      await load(false);
      window.dispatchEvent(new Event('lifeline:notifications-changed'));
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setTogglingId(null);
    }
  };

  if (loading && !data) return <DashboardSkeleton />;

  if (error && !data) {
    return (
      <div className="page">
        <div className="card mx-auto mt-16 max-w-md p-7 text-center">
          <div className="icon-tile icon-tile-danger mx-auto mb-4">
            <AlertTriangle size={19} />
          </div>
          <h1 className="text-[18px] font-bold text-text">Could not load your dashboard</h1>
          <p className="mt-2 text-[13px] leading-relaxed text-muted">{error}</p>
          <button type="button" className="btn btn-primary mt-5" onClick={() => void load(true)}>
            <RefreshCw size={15} /> Try again
          </button>
        </div>
      </div>
    );
  }

  if (!data) return null;
  const { stats, briefing, ai } = data;
  const name = user?.name || 'there';

  const statTiles: Array<{ label: string; value: string; hint: string; icon: LucideIcon; tile: string; to: string }> = [
    { label: 'Active tasks', value: String(stats.activeTasks), hint: `${stats.dueToday} due today`, icon: ListTodo, tile: 'icon-tile-info', to: '/tasks' },
    { label: 'Done this week', value: String(stats.completedThisWeek), hint: `${stats.completedToday} completed today`, icon: CheckCircle2, tile: 'icon-tile-success', to: '/tasks?status=done' },
    { label: 'Habits today', value: `${stats.habitsDone}/${stats.habitsTotal}`, hint: stats.habitsTotal === 0 ? 'No habits yet' : stats.habitsDone === stats.habitsTotal ? 'All checked in' : `${stats.habitsTotal - stats.habitsDone} still open`, icon: Flame, tile: 'icon-tile-coral', to: '/habits' },
    { label: 'Spent this month', value: formatMoney(stats.spentCents, data.currency), hint: stats.incomeCents > 0 ? `of ${formatMoney(stats.incomeCents, data.currency)} income` : 'No income logged', icon: Wallet, tile: 'icon-tile-warning', to: '/finance' },
  ];

  return (
    <div className="page">
      <header className="mb-6 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <div className="page-eyebrow mb-2.5">
            <span>{formatLongDate(today)}</span>
          </div>
          <h1 className="text-[clamp(30px,3.4vw,44px)] font-bold leading-[1.05] tracking-[-0.04em] text-text">
            {greetingFor()}, <span className="serif-accent font-normal text-accent">{firstName(name)}</span>.
          </h1>
          <p className="mt-2 max-w-[56ch] text-[14px] leading-relaxed text-muted">
            {stats.todayTotal === 0
              ? 'Your day is a blank page. Here is what is moving across LIFELINE.'
              : `You have ${stats.todayTotal} item${stats.todayTotal === 1 ? '' : 's'} on today’s list. Here is what deserves your attention.`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <LiveClock />
          <Link to="/tasks?new=1" className="btn btn-primary">
            <Plus size={16} /> New task
          </Link>
          <Link to="/assistant" className="btn btn-secondary">
            <Sparkles size={15} /> Ask assistant
          </Link>
        </div>
      </header>

      {/* Stat strip */}
      <div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
        {statTiles.map((tile) => {
          const Icon = tile.icon;
          return (
            <Link key={tile.label} to={tile.to} className="card card-interactive group flex items-center gap-3.5 p-4 sm:gap-4 sm:p-5">
              <span className={cn('icon-tile !h-11 !w-11 !rounded-xl', tile.tile)}>
                <Icon size={19} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[22px] font-extrabold leading-tight tracking-[-0.04em] text-text">{tile.value}</div>
                <div className="mt-0.5 truncate text-[12px] font-semibold text-text2">{tile.label}</div>
                <div className="mt-0.5 truncate text-[11px] text-muted">{tile.hint}</div>
              </div>
              <ArrowUpRight size={15} className="hidden shrink-0 text-faint transition group-hover:text-text sm:block" />
            </Link>
          );
        })}
      </div>

      <div className="grid gap-5 xl:grid-cols-12">
        <div className="space-y-5 xl:col-span-8">
          {/* AI briefing */}
          <section
            className="card relative overflow-hidden p-5 sm:p-6"
            style={{
              background:
                'linear-gradient(135deg, var(--surface) 0%, color-mix(in srgb, var(--accent-soft) 62%, var(--surface)) 100%)',
            }}
            aria-labelledby="briefing-title"
          >
            <div
              className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full opacity-50 blur-[70px]"
              style={{ background: 'color-mix(in srgb, var(--accent-fill) 22%, transparent)' }}
            />
            <div className="relative flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-accent-soft text-accent ring-1 ring-accent-border">
                  <Sparkles size={15} />
                </span>
                <div>
                  <h2 id="briefing-title" className="text-[14px] font-bold text-text">Daily briefing</h2>
                  <p className="text-[11px] text-muted">
                    {briefing ? `Updated ${formatLocalDateTime(briefing.generatedAt)}` : 'Your day, distilled'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {briefing && (
                  <span className={cn('badge', briefing.mode === 'ai' ? 'badge-accent' : 'badge-neutral')}>
                    {briefing.mode === 'ai' ? 'AI-generated' : ai.configured ? 'Local fallback' : 'Local rules · AI off'}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => void generateBriefing(false)}
                  disabled={briefingBusy}
                  className="btn btn-ghost btn-sm"
                  title="Regenerate briefing"
                >
                  <RefreshCw size={13} className={briefingBusy ? 'spin' : ''} />
                  {briefingBusy ? 'Writing…' : briefing ? 'Refresh' : 'Generate'}
                </button>
              </div>
            </div>

            <div className="relative mt-4 min-h-[64px]">
              {briefingBusy && !briefing ? (
                <div className="space-y-2.5 py-1">
                  <div className="skeleton h-3.5 w-[92%]" />
                  <div className="skeleton h-3.5 w-[78%]" />
                  <div className="skeleton h-3.5 w-[60%]" />
                </div>
              ) : briefing ? (
                <Markdown content={briefing.content} className="text-[14.5px] leading-[1.72] text-text" />
              ) : (
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="max-w-[58ch] text-[13.5px] leading-relaxed text-muted">
                    No briefing yet for today. Generate one from your live tasks, habits and spending.
                  </p>
                  <button type="button" className="btn btn-primary btn-sm shrink-0" onClick={() => void generateBriefing(false)}>
                    <Sparkles size={14} /> Generate briefing
                  </button>
                </div>
              )}
            </div>

            <div className="relative mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-line/80 pt-3 text-[11px] text-muted">
              {ai.configured ? (
                <span className="inline-flex items-center gap-1.5">
                  <span className="dot bg-success" /> AI provider ready · {ai.model}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5" title={ai.reason}>
                  <Info size={12} /> Built from your data with local rules. No AI model is configured.
                </span>
              )}
              {briefing?.mode === 'ai' && <span>Uses only your LIFELINE data.</span>}
              {!ai.configured && (
                <Link to="/settings#ai" className="font-semibold text-accent hover:underline">
                  Connect a model
                </Link>
              )}
            </div>
          </section>

          {/* Today's tasks */}
          <section className="card overflow-hidden" aria-labelledby="today-tasks-title">
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 pb-3 pt-5 sm:px-6">
              <div className="flex items-center gap-2.5">
                <h2 id="today-tasks-title" className="section-title">Today’s tasks</h2>
                <span className="badge badge-neutral">{data.todayTasks.length}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Link to="/tasks?new=1" className="btn btn-ghost btn-sm">
                  <Plus size={14} /> Add
                </Link>
                <Link to="/tasks" className="btn btn-ghost btn-sm">
                  All tasks <ArrowRight size={13} />
                </Link>
              </div>
            </div>

            {data.todayTasks.length === 0 ? (
              <div className="px-5 pb-5 sm:px-6 sm:pb-6">
                <EmptyState
                  compact
                  icon={ListTodo}
                  title="Nothing on today’s list"
                  description="Add a task with today’s due date, or ask the Assistant to help you shape the day."
                  action={
                    <Link to="/tasks?new=1" className="btn btn-primary btn-sm">
                      <Plus size={14} /> Create a task
                    </Link>
                  }
                />
              </div>
            ) : (
              <ul className="max-h-[420px] overflow-y-auto px-2 pb-2 sm:px-3 sm:pb-3">
                {data.todayTasks.map((task) => {
                  const done = task.status === 'done';
                  const overdue = !done && task.dueDate !== null && task.dueDate < today;
                  const priority = PRIORITY_META[task.priority];
                  const busy = togglingId === task.id;
                  return (
                    <li key={task.id} className="group flex items-start gap-3 rounded-xl px-3 py-3 transition hover:bg-surface2">
                      <button
                        type="button"
                        onClick={() => void toggleTask(task)}
                        disabled={busy}
                        aria-label={done ? `Mark "${task.title}" as to do` : `Complete "${task.title}"`}
                        className={cn(
                          'mt-0.5 flex h-[19px] w-[19px] shrink-0 items-center justify-center rounded-[6px] border transition',
                          done
                            ? 'border-accent-fill bg-accent-fill text-accent-ink'
                            : 'border-line-strong bg-surface hover:border-accent hover:bg-accent-soft',
                        )}
                      >
                        {busy ? <Loader2 size={12} className="spin text-muted" /> : done ? <Check size={13} strokeWidth={3} /> : null}
                      </button>
                      <div className="min-w-0 flex-1">
                        <Link
                          to={`/tasks?task=${task.id}`}
                          className={cn(
                            'block text-[13.5px] font-semibold leading-snug transition hover:text-accent',
                            done ? 'text-muted line-through decoration-line-strong' : 'text-text',
                          )}
                        >
                          {task.title}
                        </Link>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11.5px] text-muted">
                          <span className={cn('inline-flex items-center gap-1.5 font-semibold', priority.text)}>
                            <span className={cn('dot', priority.dot)} /> {priority.label}
                          </span>
                          {(overdue || task.dueDate === today) && (
                            <span className={cn(overdue && 'font-semibold text-danger')}>{overdue ? dueLabel(task.dueDate, today) : 'Due today'}</span>
                          )}
                          {task.dueTime && <span>{formatTime(task.dueTime)}</span>}
                          <span>{task.category}</span>
                          <span>{formatMinutes(task.estimatedMinutes)}</span>
                          {task.status === 'in_progress' && !done && <span className="badge badge-info !h-5 !px-1.5 !text-[10px]">In progress</span>}
                        </div>
                      </div>
                      {task.plannedStart && !done && task.plannedDate === today && (
                        <span className="hidden shrink-0 items-center gap-1 rounded-lg border border-line bg-surface2 px-2 py-1 text-[10.5px] font-semibold text-muted sm:inline-flex">
                          <Clock size={11} /> {formatTime(task.plannedStart)}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Weekly + upcoming */}
          <div className="grid gap-5 md:grid-cols-2">
            <section className="card p-5" aria-labelledby="weekly-title">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 id="weekly-title" className="section-title">Weekly productivity</h2>
                  <p className="mt-1 text-[11.5px] text-muted">Tasks completed in the last 7 days</p>
                </div>
                <div className="text-right">
                  <div className="text-[24px] font-extrabold leading-none tracking-[-0.04em] text-text">{stats.completedThisWeek}</div>
                  <div className="mt-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">completed</div>
                </div>
              </div>
              <div className="mt-4">
                <MiniBars
                  data={data.weekly.map((d) => ({ label: d.label, value: d.completed, highlight: d.date === today }))}
                  height={92}
                  unit=" tasks"
                />
              </div>
              <div className="mt-2 flex items-center gap-2 text-[11px] text-muted">
                <span className="dot bg-accent-fill" /> Today
                <span className="ml-2 dot bg-surface3" /> Previous days
              </div>
            </section>

            <section className="card p-5" aria-labelledby="upcoming-title">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 id="upcoming-title" className="section-title">Upcoming deadlines</h2>
                  <p className="mt-1 text-[11.5px] text-muted">Next 7 days</p>
                </div>
                <Link to="/planner" className="btn btn-ghost btn-sm -mr-2 -mt-1">
                  Plan <ArrowRight size={13} />
                </Link>
              </div>
              {data.upcoming.length === 0 ? (
                <div className="mt-5 flex flex-col items-center justify-center rounded-xl border border-dashed border-line px-4 py-7 text-center">
                  <CheckCircle2 size={20} className="mb-2 text-success" />
                  <p className="text-[12.5px] font-semibold text-text">The next 7 days are clear</p>
                  <p className="mt-1 text-[11.5px] text-muted">No upcoming deadlines are waiting.</p>
                </div>
              ) : (
                <ul className="mt-3.5 space-y-0.5">
                  {data.upcoming.slice(0, 4).map((task) => {
                    const d = task.dueDate as string;
                    const dayNum = d.slice(8, 10);
                    const mon = new Date(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, 1).toLocaleDateString('en-US', { month: 'short' });
                    return (
                      <li key={task.id}>
                        <Link to={`/tasks?task=${task.id}`} className="flex items-center gap-3 rounded-xl px-2 py-2 transition hover:bg-surface2">
                          <span className="flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-[10px] border border-line bg-surface2">
                            <span className="text-[9px] font-bold uppercase leading-none tracking-[0.08em] text-muted">{mon}</span>
                            <span className="mt-0.5 text-[14px] font-extrabold leading-none text-text">{dayNum}</span>
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[12.5px] font-semibold text-text">{task.title}</span>
                            <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted">
                              <span className={cn('dot', PRIORITY_META[task.priority].dot)} />
                              {task.category} · {formatMinutes(task.estimatedMinutes)}
                            </span>
                          </span>
                          <span className="shrink-0 text-[11px] font-semibold text-muted">{dueLabel(d, today)}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        </div>

        {/* Right rail */}
        <div className="space-y-5 xl:col-span-4">
          <section className="card p-5" aria-labelledby="progress-title">
            <div className="flex items-center justify-between">
              <div>
                <h2 id="progress-title" className="section-title">Daily progress</h2>
                <p className="mt-1 text-[11.5px] text-muted">Tasks due, planned or completed today</p>
              </div>
              <Link to="/planner" className="btn btn-ghost btn-sm -mr-2">
                <CalendarDays size={14} /> Plan day
              </Link>
            </div>
            <div className="mt-5 flex items-center gap-5">
              <ProgressRing value={stats.todayProgress} size={112} stroke={9} ariaLabel={`${stats.todayProgress}% of today's tasks complete`}>
                <span className="text-[24px] font-extrabold leading-none tracking-[-0.04em] text-text">{stats.todayProgress}%</span>
                <span className="mt-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-muted">complete</span>
              </ProgressRing>
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-bold text-text">
                  {stats.todayTotal === 0
                    ? 'Nothing scheduled yet'
                    : stats.completedTodayCount === stats.todayTotal
                      ? 'Today’s list is complete'
                      : `${stats.completedTodayCount} of ${stats.todayTotal} tasks done`}
                </p>
                <p className="mt-1.5 text-[12px] leading-relaxed text-muted">
                  {stats.todayTotal === 0
                    ? 'Add a task for today or let the Planner suggest a realistic schedule.'
                    : stats.completedTodayCount === stats.todayTotal
                      ? 'Everything on today’s list is checked off. Protect the rest of the day.'
                      : `${stats.todayTotal - stats.completedTodayCount} item${stats.todayTotal - stats.completedTodayCount === 1 ? '' : 's'} still open. Start with the most important one.`}
                </p>
                {stats.overdue > 0 && (
                  <div className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-danger/20 bg-danger-soft px-2.5 py-1.5 text-[11px] font-semibold text-danger">
                    <AlertTriangle size={12} /> {stats.overdue} overdue
                  </div>
                )}
              </div>
            </div>
            <div className="mt-5 border-t border-line pt-4">
              <div className="mb-2 flex items-center justify-between text-[11.5px]">
                <span className="font-semibold text-text2">Habits checked in</span>
                <span className="font-bold text-text">{stats.habitsDone} / {stats.habitsTotal}</span>
              </div>
              <div className="progress-track">
                <div className="progress-bar !bg-coral" style={{ width: `${stats.habitsTotal > 0 ? Math.round((stats.habitsDone / stats.habitsTotal) * 100) : 0}%` }} />
              </div>
            </div>
          </section>

          <section className="card p-5" aria-labelledby="alerts-title">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <h2 id="alerts-title" className="section-title">Priority alerts</h2>
                {data.alerts.length > 0 && <span className="badge badge-danger">{data.alerts.length}</span>}
              </div>
              <Link to="/notifications" className="text-[11.5px] font-semibold text-muted transition hover:text-text">
                View all
              </Link>
            </div>

            {data.alerts.length === 0 ? (
              <div className="mt-4 flex items-start gap-3 rounded-xl border border-line bg-surface2 px-3.5 py-3.5">
                <span className="icon-tile icon-tile-success !h-8 !w-8 !rounded-lg">
                  <CheckCircle2 size={15} />
                </span>
                <div>
                  <p className="text-[12.5px] font-semibold text-text">All clear</p>
                  <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted">No overdue tasks, budget warnings or urgent deadlines.</p>
                </div>
              </div>
            ) : (
              <ul className="mt-3 space-y-1">
                {data.alerts.slice(0, 4).map((alert) => (
                  <li key={alert.id}>
                    <Link to={alert.link} className="flex items-start gap-3 rounded-xl px-2 py-2.5 transition hover:bg-surface2">
                      <span
                        className={cn(
                          'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg',
                          alert.severity === 'high' ? 'bg-danger-soft text-danger' : 'bg-warning-soft text-warning',
                        )}
                      >
                        <AlertTriangle size={13} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[12.5px] font-semibold leading-snug text-text">{alert.title}</span>
                        <span className="mt-0.5 block text-[11.5px] leading-relaxed text-muted">{alert.body}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}

            {(stats.overdue > 0 || data.alerts.length > 1) && (
              <Link
                to="/lifeboat"
                className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-coral/20 bg-coral-soft px-3.5 py-3 transition hover:border-coral/40"
              >
                <span className="flex items-center gap-2.5">
                  <LifeBuoy size={16} className="text-coral" />
                  <span>
                    <span className="block text-[12px] font-bold text-text">Feeling behind?</span>
                    <span className="block text-[11px] text-muted">Let Lifeboat pick three priorities and reschedule the rest.</span>
                  </span>
                </span>
                <ArrowRight size={14} className="shrink-0 text-coral" />
              </Link>
            )}
          </section>

          <section className="card p-5" aria-labelledby="loops-title">
            <h2 id="loops-title" className="section-title">Pending activities</h2>
            <div className="mt-3 divide-y divide-line">
              <Link to="/habits" className="flex items-center gap-3 py-3 first:pt-1 transition hover:opacity-80">
                <span className="icon-tile icon-tile-coral !h-8 !w-8 !rounded-lg"><Flame size={15} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[12.5px] font-semibold text-text">Habit check-ins left today</span>
                  <span className="text-[11px] text-muted">{stats.habitsTotal === 0 ? 'Create your first habit' : stats.habitsDone === stats.habitsTotal ? 'All done for today' : 'Small actions, repeated'}</span>
                </span>
                <span className="text-[14px] font-extrabold tabular-nums text-text">{Math.max(0, stats.habitsTotal - stats.habitsDone)}</span>
              </Link>
              <Link to="/decisions" className="flex items-center gap-3 py-3 transition hover:opacity-80">
                <span className="icon-tile icon-tile-violet !h-8 !w-8 !rounded-lg"><Sparkles size={15} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[12.5px] font-semibold text-text">Decisions still open</span>
                  <span className="text-[11px] text-muted">Weigh options or record a review</span>
                </span>
                <span className="text-[14px] font-extrabold tabular-nums text-text">{stats.openDecisions}</span>
              </Link>
              <Link to="/notes" className="flex items-center gap-3 py-3 transition hover:opacity-80">
                <span className="icon-tile icon-tile-info !h-8 !w-8 !rounded-lg"><StickyNote size={15} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[12.5px] font-semibold text-text">Notes in your knowledge hub</span>
                  <span className="text-[11px] text-muted">Ideas, meeting notes and references</span>
                </span>
                <span className="text-[14px] font-extrabold tabular-nums text-text">{stats.notesCount}</span>
              </Link>
              <Link to="/planner" className="flex items-center gap-3 py-3 last:pb-1 transition hover:opacity-80">
                <span className="icon-tile icon-tile-accent !h-8 !w-8 !rounded-lg"><CalendarDays size={15} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[12.5px] font-semibold text-text">Upcoming deadlines</span>
                  <span className="text-[11px] text-muted">Due in the next 7 days</span>
                </span>
                <span className="text-[14px] font-extrabold tabular-nums text-text">{data.upcoming.length}</span>
              </Link>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
