import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Brain,
  Check,
  CheckCircle2,
  CircleCheck,
  Coffee,
  Droplets,
  Dumbbell,
  Flame,
  HeartPulse,
  ListChecks,
  Loader2,
  Lock,
  Medal,
  Pencil,
  Plus,
  RefreshCw,
  Rocket,
  Sparkles,
  Target,
  Trash2,
  Trophy,
  type LucideIcon,
} from 'lucide-react';
import type { Habit } from '../../shared/types';
import { MiniBars } from '../components/charts/Charts';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { ProgressRing } from '../components/ui/ProgressRing';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import { addDays, formatMediumDate, startOfWeek, todayISO, weekdayNarrow, weekdayShort } from '../lib/dates';
import {
  cn,
  colorSoftVar,
  colorVar,
  errorMessage,
  HABIT_COLORS,
} from '../lib/format';

const HABIT_ICONS: Array<{ name: string; icon: LucideIcon }> = [
  { name: 'Dumbbell', icon: Dumbbell },
  { name: 'BookOpen', icon: BookOpen },
  { name: 'Droplets', icon: Droplets },
  { name: 'Brain', icon: Brain },
  { name: 'ListChecks', icon: ListChecks },
  { name: 'HeartPulse', icon: HeartPulse },
  { name: 'Coffee', icon: Coffee },
  { name: 'Sparkles', icon: Sparkles },
];

function habitIcon(name: string): LucideIcon {
  return HABIT_ICONS.find((i) => i.name === name)?.icon ?? CircleCheck;
}

function HabitModal({
  open,
  habit,
  onClose,
  onSaved,
}: {
  open: boolean;
  habit: Habit | null;
  onClose: () => void;
  onSaved: (habit: Habit, created: boolean) => void;
}) {
  const { toast } = useToast();
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('CircleCheck');
  const [color, setColor] = useState('accent');
  const [target, setTarget] = useState(5);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setName(habit?.name ?? '');
    setIcon(habit?.icon ?? 'Dumbbell');
    setColor(habit?.color ?? 'accent');
    setTarget(habit?.targetPerWeek ?? 5);
    setError('');
    setSaving(false);
  }, [open, habit]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    if (!name.trim()) return setError('Give the habit a short, clear name.');
    setSaving(true);
    try {
      const payload = { name: name.trim(), icon, color, targetPerWeek: target };
      if (habit) {
        const res = await api.put<{ habit: Habit }>(`/habits/${habit.id}`, payload);
        onSaved(res.habit, false);
        toast('Habit updated.', 'success');
      } else {
        const res = await api.post<{ habit: Habit }>('/habits', payload);
        onSaved(res.habit, true);
        toast('Habit created. One check-in is all it takes to start.', 'success');
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const PreviewIcon = habitIcon(icon);

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!saving) onClose();
      }}
      title={habit ? 'Edit habit' : 'New habit'}
      description="Choose something small enough to repeat on a busy day. You can check in once per day."
      size="md"
    >
      <form onSubmit={submit} noValidate className="space-y-4">
        {error && (
          <div className="flex items-start gap-2.5 rounded-xl border border-danger/25 bg-danger-soft px-3.5 py-3 text-[12.5px] leading-relaxed text-danger" role="alert">
            <AlertTriangle size={15} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex items-center gap-3 rounded-xl border border-line bg-surface2 px-3.5 py-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line" style={{ background: colorSoftVar(color), color: colorVar(color) }}>
            <PreviewIcon size={20} />
          </span>
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-[0.1em] text-faint">Preview</div>
            <div className="truncate text-[13.5px] font-bold text-text">{name.trim() || 'Your new habit'}</div>
            <div className="text-[11px] text-muted">{target} day{target === 1 ? '' : 's'} per week</div>
          </div>
        </div>

        <div>
          <label htmlFor="habit-name" className="label">Habit name</label>
          <input
            id="habit-name"
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. Read 20 minutes"
            className="input"
            maxLength={80}
            autoFocus
            disabled={saving}
          />
        </div>

        <div>
          <span className="label">Icon</span>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-8" role="group" aria-label="Habit icon">
            {HABIT_ICONS.map((item) => {
              const Icon = item.icon;
              const active = icon === item.name;
              return (
                <button
                  key={item.name}
                  type="button"
                  onClick={() => setIcon(item.name)}
                  aria-pressed={active}
                  aria-label={item.name}
                  title={item.name}
                  className={cn(
                    'flex h-10 items-center justify-center rounded-xl border transition',
                    active ? 'border-accent-border bg-accent-soft text-accent' : 'border-line bg-surface2 text-muted hover:border-line-strong hover:text-text',
                  )}
                >
                  <Icon size={17} />
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <span className="label">Colour</span>
          <div className="flex flex-wrap gap-2.5" role="group" aria-label="Habit colour">
            {HABIT_COLORS.map((c) => {
              const active = color === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setColor(c.id)}
                  aria-pressed={active}
                  aria-label={c.label}
                  title={c.label}
                  className={cn(
                    'flex h-8 w-8 items-center justify-center rounded-full border-2 transition',
                    active ? 'scale-110 border-text' : 'border-transparent hover:scale-105',
                  )}
                >
                  <span className="h-5 w-5 rounded-full" style={{ background: colorVar(c.id) }} />
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label htmlFor="habit-target" className="label !mb-0">Weekly target</label>
            <span className="text-[12px] font-bold text-text">{target} day{target === 1 ? '' : 's'} per week</span>
          </div>
          <input
            id="habit-target"
            type="range"
            min={1}
            max={7}
            step={1}
            value={target}
            onChange={(event) => setTarget(Number(event.target.value))}
            className="range"
            disabled={saving}
          />
          <div className="mt-1.5 flex justify-between text-[10.5px] text-faint">
            <span>1</span>
            <span>Every day</span>
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-line pt-4">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving && <Loader2 size={15} className="spin" />}
            {habit ? 'Save habit' : 'Create habit'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function HabitsSkeleton() {
  return (
    <div className="page">
      <div className="mb-7 space-y-3">
        <div className="skeleton h-3 w-24" />
        <div className="skeleton h-9 w-36" />
        <div className="skeleton h-4 w-80 max-w-full" />
      </div>
      <div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="skeleton h-[104px] rounded-[20px]" />
        ))}
      </div>
      <div className="grid gap-5 xl:grid-cols-12">
        <div className="space-y-5 xl:col-span-8">
          <div className="skeleton h-[430px] rounded-[20px]" />
          <div className="skeleton h-[260px] rounded-[20px]" />
        </div>
        <div className="xl:col-span-4">
          <div className="skeleton h-[430px] rounded-[20px]" />
        </div>
      </div>
    </div>
  );
}

export function HabitsPage() {
  const { toast } = useToast();
  const today = useMemo(() => todayISO(), []);
  const [habits, setHabits] = useState<Habit[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Habit | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Habit | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<{ habits: Habit[] }>(`/habits?today=${today}`);
      setHabits(res.habits);
      setError('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [today]);

  useEffect(() => {
    void load();
  }, [load]);

  const lastSeven = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(today, i - 6)), [today]);
  const weekStart = useMemo(() => startOfWeek(today), [today]);

  const stats = useMemo(() => {
    const doneToday = habits.filter((h) => h.logs.includes(today)).length;
    const weeklyDoneByHabit = habits.map((h) => h.logs.filter((d) => d >= weekStart && d <= addDays(weekStart, 6)).length);
    const weeklyDone = weeklyDoneByHabit.reduce((s, n) => s + n, 0);
    const targetTotal = habits.reduce((s, h) => s + h.targetPerWeek, 0);
    const totalLogs = habits.reduce((s, h) => s + h.logs.length, 0);
    const bestCurrent = habits.reduce((m, h) => Math.max(m, h.currentStreak), 0);
    const bestLongest = habits.reduce((m, h) => Math.max(m, h.longestStreak), 0);
    const weeklyAnyHit = habits.some((h, i) => weeklyDoneByHabit[i] >= h.targetPerWeek);
    const bestWeeklyPct = habits.reduce((m, h, i) => Math.max(m, h.targetPerWeek > 0 ? Math.round((weeklyDoneByHabit[i] / h.targetPerWeek) * 100) : 0), 0);
    const dailyCounts = lastSeven.map((date) => habits.filter((h) => h.logs.includes(date)).length);
    return { doneToday, weeklyDoneByHabit, weeklyDone, targetTotal, totalLogs, bestCurrent, bestLongest, weeklyAnyHit, bestWeeklyPct, dailyCounts };
  }, [habits, today, weekStart, lastSeven]);

  const weeklyPct = stats.targetTotal > 0 ? Math.min(100, Math.round((stats.weeklyDone / stats.targetTotal) * 100)) : 0;

  const achievements = useMemo(() => {
    return [
      { id: 'first', title: 'First step', description: 'Complete your first check-in', icon: Rocket, unlocked: stats.totalLogs > 0, progress: `${Math.min(1, stats.totalLogs)}/1 check-in`, pct: stats.totalLogs > 0 ? 100 : 0 },
      { id: 'week', title: 'Seven in a row', description: 'Reach a 7-day streak on any habit', icon: Flame, unlocked: stats.bestLongest >= 7, progress: `${Math.min(7, stats.bestLongest)}/7 days`, pct: Math.min(100, Math.round((stats.bestLongest / 7) * 100)) },
      { id: 'month', title: 'Thirty-day streak', description: 'Reach a 30-day streak on any habit', icon: Trophy, unlocked: stats.bestLongest >= 30, progress: `${Math.min(30, stats.bestLongest)}/30 days`, pct: Math.min(100, Math.round((stats.bestLongest / 30) * 100)) },
      { id: 'hundred', title: 'Century club', description: 'Log 100 total check-ins', icon: Medal, unlocked: stats.totalLogs >= 100, progress: `${Math.min(100, stats.totalLogs)}/100 check-ins`, pct: Math.min(100, stats.totalLogs) },
      { id: 'five', title: 'Routine builder', description: 'Track 5 habits at the same time', icon: Target, unlocked: habits.length >= 5, progress: `${Math.min(5, habits.length)}/5 habits`, pct: Math.min(100, habits.length * 20) },
      { id: 'weekly', title: 'Weekly winner', description: 'Hit a weekly target on any habit', icon: CheckCircle2, unlocked: stats.weeklyAnyHit, progress: `${Math.min(100, stats.bestWeeklyPct)}% best progress`, pct: Math.min(100, stats.bestWeeklyPct) },
    ];
  }, [stats, habits.length]);
  const unlockedCount = achievements.filter((a) => a.unlocked).length;

  const toggleHabit = async (habit: Habit, date: string) => {
    const key = `${habit.id}:${date}`;
    if (busyKey) return;
    setBusyKey(key);
    try {
      const wasDone = habit.logs.includes(date);
      const res = await api.post<{ habit: Habit }>(`/habits/${habit.id}/toggle`, { date });
      setHabits((prev) => prev.map((h) => (h.id === res.habit.id ? res.habit : h)));
      if (date === today) {
        toast(wasDone ? `Unchecked ${habit.name}.` : `Checked in: ${habit.name}. Keep the streak alive.`, wasDone ? 'info' : 'success');
      } else {
        toast(`${formatMediumDate(date)} updated for ${habit.name}.`, 'success');
      }
      window.dispatchEvent(new Event('lifeline:notifications-changed'));
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const openCreate = () => {
    setEditing(null);
    setModalOpen(true);
  };

  const openEdit = (habit: Habit) => {
    setEditing(habit);
    setModalOpen(true);
  };

  const handleSaved = (habit: Habit, created: boolean) => {
    setHabits((prev) => (created ? [...prev, habit] : prev.map((h) => (h.id === habit.id ? habit : h))));
    setModalOpen(false);
    setEditing(null);
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/habits/${deleteTarget.id}`);
      setHabits((prev) => prev.filter((h) => h.id !== deleteTarget.id));
      setDeleteTarget(null);
      toast('Habit deleted.', 'success');
      window.dispatchEvent(new Event('lifeline:notifications-changed'));
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setDeleting(false);
    }
  };

  if (loading) return <HabitsSkeleton />;

  if (error) {
    return (
      <div className="page">
        <div className="card mx-auto mt-16 max-w-md p-7 text-center">
          <div className="icon-tile icon-tile-danger mx-auto mb-4">
            <AlertTriangle size={19} />
          </div>
          <h1 className="text-[18px] font-bold text-text">Could not load your habits</h1>
          <p className="mt-2 text-[13px] leading-relaxed text-muted">{error}</p>
          <button type="button" className="btn btn-primary mt-5" onClick={() => void load()}>
            <RefreshCw size={15} /> Try again
          </button>
        </div>
      </div>
    );
  }

  const topTiles = [
    { label: 'Today’s check-ins', value: `${stats.doneToday}/${habits.length}`, hint: habits.length === 0 ? 'No habits yet' : stats.doneToday === habits.length ? 'All checked in' : `${habits.length - stats.doneToday} still open`, icon: CheckCircle2, tile: 'icon-tile-accent' },
    { label: 'This week', value: `${stats.weeklyDone}/${stats.targetTotal}`, hint: stats.targetTotal > 0 ? `${weeklyPct}% of weekly targets` : 'No weekly targets yet', icon: Target, tile: 'icon-tile-info' },
    { label: 'Best active streak', value: `${stats.bestCurrent} day${stats.bestCurrent === 1 ? '' : 's'}`, hint: 'Across all habits', icon: Flame, tile: 'icon-tile-coral' },
    { label: 'All-time check-ins', value: String(stats.totalLogs), hint: 'Every small step counts', icon: Trophy, tile: 'icon-tile-warning' },
  ];

  return (
    <div className="page">
      <PageHeader
        eyebrow="Life · Rituals"
        title="Habits"
        description="Small actions, repeated. Check in daily, protect your streaks and watch consistency add up — one honest day at a time."
        actions={
          <button type="button" className="btn btn-primary" onClick={openCreate}>
            <Plus size={16} /> New habit
          </button>
        }
      />

      {habits.length === 0 ? (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
            {topTiles.map((tile) => {
              const Icon = tile.icon;
              return (
                <div key={tile.label} className="card flex items-center gap-3.5 p-4 sm:p-5">
                  <span className={cn('icon-tile !h-11 !w-11 !rounded-xl', tile.tile)}>
                    <Icon size={19} />
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-[22px] font-extrabold leading-tight tracking-[-0.04em] text-text">{tile.value}</div>
                    <div className="mt-0.5 truncate text-[12px] font-semibold text-text2">{tile.label}</div>
                    <div className="mt-0.5 truncate text-[11px] text-muted">{tile.hint}</div>
                  </div>
                </div>
              );
            })}
          </div>
          <EmptyState
            icon={Flame}
            title="Start with one small habit"
            description="Pick something you can do even on a busy day — a five-minute walk, a glass of water, reading two pages. Check in here and let the streak build."
            action={
              <button type="button" className="btn btn-primary" onClick={openCreate}>
                <Plus size={16} /> Create your first habit
              </button>
            }
          />
        </>
      ) : (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
            {topTiles.map((tile) => {
              const Icon = tile.icon;
              return (
                <div key={tile.label} className="card flex items-center gap-3.5 p-4 sm:p-5">
                  <span className={cn('icon-tile !h-11 !w-11 !rounded-xl', tile.tile)}>
                    <Icon size={19} />
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-[22px] font-extrabold leading-tight tracking-[-0.04em] text-text">{tile.value}</div>
                    <div className="mt-0.5 truncate text-[12px] font-semibold text-text2">{tile.label}</div>
                    <div className="mt-0.5 truncate text-[11px] text-muted">{tile.hint}</div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid gap-5 xl:grid-cols-12">
            <div className="space-y-5 xl:col-span-8">
              {/* Habit list */}
              <section className="card overflow-hidden" aria-labelledby="habit-list-title">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
                  <div>
                    <h2 id="habit-list-title" className="section-title">Daily check-ins</h2>
                    <p className="mt-1 text-[11.5px] text-muted">Tap a day to update it. The last seven days are shown for each habit.</p>
                  </div>
                  <span className="badge badge-neutral">{formatMediumDate(today)}</span>
                </div>

                <ul className="divide-y divide-line">
                  {habits.map((habit) => {
                    const Icon = habitIcon(habit.icon);
                    const doneToday = habit.logs.includes(today);
                    const habitIndex = habits.findIndex((h) => h.id === habit.id);
                    const weekDone = stats.weeklyDoneByHabit[habitIndex] ?? 0;
                    const weekPct = habit.targetPerWeek > 0 ? Math.min(100, Math.round((weekDone / habit.targetPerWeek) * 100)) : 0;
                    return (
                      <li key={habit.id} className="px-4 py-4 transition hover:bg-surface2/40 sm:px-6">
                        <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
                          <div className="flex min-w-0 flex-1 items-start gap-3">
                            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line" style={{ background: colorSoftVar(habit.color), color: colorVar(habit.color) }}>
                              <Icon size={20} />
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                <h3 className="text-[13.5px] font-bold text-text">{habit.name}</h3>
                                {habit.currentStreak > 0 && (
                                  <span className="inline-flex items-center gap-1 rounded-md border border-coral/20 bg-coral-soft px-1.5 py-0.5 text-[10px] font-bold text-coral">
                                    <Flame size={10} /> {habit.currentStreak}-day streak
                                  </span>
                                )}
                              </div>
                              <p className="mt-1 text-[11.5px] text-muted">
                                Target {habit.targetPerWeek} day{habit.targetPerWeek === 1 ? '' : 's'}/week · Longest streak {habit.longestStreak} day{habit.longestStreak === 1 ? '' : 's'} · {habit.logs.length} total check-in{habit.logs.length === 1 ? '' : 's'}
                              </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-0.5">
                              <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => openEdit(habit)} aria-label={`Edit ${habit.name}`} title="Edit habit">
                                <Pencil size={13} />
                              </button>
                              <button type="button" className="btn btn-ghost btn-icon btn-sm hover:!bg-danger-soft hover:!text-danger" onClick={() => setDeleteTarget(habit)} aria-label={`Delete ${habit.name}`} title="Delete habit">
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </div>

                          <div className="flex items-center gap-3 lg:shrink-0">
                            <div className="flex items-end gap-1" role="group" aria-label={`Last seven days for ${habit.name}`}>
                              {lastSeven.map((date) => {
                                const logged = habit.logs.includes(date);
                                const isToday = date === today;
                                const key = `${habit.id}:${date}`;
                                const busy = busyKey === key;
                                return (
                                  <button
                                    key={date}
                                    type="button"
                                    onClick={() => void toggleHabit(habit, date)}
                                    disabled={busyKey !== null}
                                    aria-pressed={logged}
                                    aria-label={`${logged ? 'Uncheck' : 'Check in for'} ${habit.name} on ${formatMediumDate(date)}`}
                                    title={`${weekdayShort(date)}, ${formatMediumDate(date)}${logged ? ' — done' : ''}`}
                                    className="group/day flex flex-col items-center gap-1"
                                  >
                                    <span className={cn('text-[9.5px] font-bold uppercase', isToday ? 'text-accent' : 'text-faint')}>{weekdayNarrow(date)}</span>
                                    <span
                                      className={cn(
                                        'flex h-7 w-7 items-center justify-center rounded-full border transition',
                                        logged ? 'border-transparent text-[var(--accent-ink)]' : 'border-line bg-surface2 text-transparent hover:border-line-strong',
                                        isToday && 'ring-2 ring-accent-border ring-offset-2 ring-offset-[var(--surface)]',
                                      )}
                                      style={logged ? { background: colorVar(habit.color) } : undefined}
                                    >
                                      {busy ? <Loader2 size={12} className="spin text-muted" /> : <Check size={13} strokeWidth={3} />}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>

                            <button
                              type="button"
                              onClick={() => void toggleHabit(habit, today)}
                              disabled={busyKey !== null}
                              className={cn('btn btn-sm shrink-0', doneToday ? 'btn-secondary' : 'btn-primary')}
                            >
                              {busyKey === `${habit.id}:${today}` ? <Loader2 size={13} className="spin" /> : doneToday ? <Check size={14} /> : <Plus size={14} />}
                              {doneToday ? 'Checked in' : 'Check in'}
                            </button>
                          </div>
                        </div>

                        <div className="mt-3 flex items-center gap-3 pl-0 lg:pl-14">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface3">
                            <div className="h-full rounded-full transition-all duration-500" style={{ width: `${weekPct}%`, background: colorVar(habit.color) }} />
                          </div>
                          <span className="shrink-0 text-[10.5px] font-semibold text-muted">
                            {weekDone}/{habit.targetPerWeek} this week
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>

              {/* Achievements */}
              <section className="card p-5" aria-labelledby="achievements-title">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 id="achievements-title" className="section-title">Milestones</h2>
                    <p className="mt-1 text-[11.5px] text-muted">Earned from real check-in history, not participation points</p>
                  </div>
                  <span className="badge badge-accent">{unlockedCount} of {achievements.length} unlocked</span>
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {achievements.map((achievement) => {
                    const Icon = achievement.icon;
                    return (
                      <div
                        key={achievement.id}
                        className={cn(
                          'relative rounded-xl border p-3.5 transition',
                          achievement.unlocked ? 'border-accent-border bg-accent-soft/40' : 'border-line bg-surface2/50',
                        )}
                      >
                        <div className="flex items-start gap-3">
                          <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border', achievement.unlocked ? 'border-accent-border bg-accent-soft text-accent' : 'border-line bg-surface text-faint')}>
                            <Icon size={17} />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <h3 className={cn('text-[12.5px] font-bold', achievement.unlocked ? 'text-text' : 'text-muted')}>{achievement.title}</h3>
                              {!achievement.unlocked && <Lock size={10} className="text-faint" />}
                            </div>
                            <p className="mt-0.5 text-[11px] leading-relaxed text-muted">{achievement.description}</p>
                            <div className="mt-2 flex items-center gap-2">
                              <div className="h-1 flex-1 overflow-hidden rounded-full bg-surface3">
                                <div className={cn('h-full rounded-full', achievement.unlocked ? 'bg-accent-fill' : 'bg-faint/50')} style={{ width: achievement.unlocked ? '100%' : `${Math.min(100, Math.max(achievement.pct > 0 ? 8 : 0, achievement.pct))}%` }} />
                              </div>
                              <span className={cn('shrink-0 text-[10px] font-semibold', achievement.unlocked ? 'text-accent' : 'text-faint')}>{achievement.unlocked ? 'Unlocked' : achievement.progress}</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>

            {/* Right rail */}
            <div className="space-y-5 xl:col-span-4">
              <section className="card p-5" aria-labelledby="week-progress-title">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 id="week-progress-title" className="section-title">This week’s rhythm</h2>
                    <p className="mt-1 text-[11.5px] text-muted">Weekly targets across all habits</p>
                  </div>
                  <span className="badge badge-neutral">{weekStart.slice(5)} → {addDays(weekStart, 6).slice(5)}</span>
                </div>

                <div className="mt-5 flex items-center gap-5">
                  <ProgressRing value={weeklyPct} size={112} stroke={9} ariaLabel={`${weeklyPct}% of weekly habit targets complete`}>
                    <span className="text-[24px] font-extrabold leading-none tracking-[-0.04em] text-text">{weeklyPct}%</span>
                    <span className="mt-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-muted">of target</span>
                  </ProgressRing>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13.5px] font-bold text-text">
                      {stats.weeklyDone} of {stats.targetTotal} check-ins
                    </p>
                    <p className="mt-1.5 text-[12px] leading-relaxed text-muted">
                      {stats.weeklyDone >= stats.targetTotal && stats.targetTotal > 0
                        ? 'Every weekly target is met. Anything extra is a bonus.'
                        : 'Targets are counted from Monday to Sunday. A missed day is information, not a failure.'}
                    </p>
                  </div>
                </div>

                <div className="mt-5 space-y-3 border-t border-line pt-4">
                  {habits.map((habit, index) => {
                    const weekDone = stats.weeklyDoneByHabit[index] ?? 0;
                    const pct = habit.targetPerWeek > 0 ? Math.min(100, Math.round((weekDone / habit.targetPerWeek) * 100)) : 0;
                    return (
                      <div key={habit.id}>
                        <div className="mb-1 flex items-center justify-between text-[11px]">
                          <span className="truncate font-semibold text-text2">{habit.name}</span>
                          <span className="ml-2 shrink-0 tabular-nums text-muted">{weekDone}/{habit.targetPerWeek}</span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-surface3">
                          <div className="h-full rounded-full transition-all duration-500" style={{ width: `${pct}%`, background: colorVar(habit.color) }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="card p-5" aria-labelledby="seven-days-title">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 id="seven-days-title" className="section-title">Last 7 days</h2>
                    <p className="mt-1 text-[11.5px] text-muted">Total check-ins per day</p>
                  </div>
                  <span className="text-[24px] font-extrabold leading-none tracking-[-0.04em] text-text">
                    {stats.dailyCounts.reduce((s, n) => s + n, 0)}
                  </span>
                </div>
                <div className="mt-4">
                  <MiniBars
                    data={lastSeven.map((date, i) => ({ label: weekdayShort(date), value: stats.dailyCounts[i], highlight: date === today }))}
                    height={104}
                    unit=" check-ins"
                  />
                </div>
                <div className="mt-4 space-y-2 border-t border-line pt-4 text-[11.5px] leading-relaxed text-muted">
                  <p className="flex items-start gap-2">
                    <Flame size={13} className="mt-0.5 shrink-0 text-coral" />
                    <span><strong className="font-semibold text-text2">Current streak</strong> counts today if you checked in, or continues through yesterday while today is still open.</span>
                  </p>
                  <p className="flex items-start gap-2">
                    <Trophy size={13} className="mt-0.5 shrink-0 text-warning" />
                    <span><strong className="font-semibold text-text2">Longest streak</strong> uses your complete check-in history for that habit.</span>
                  </p>
                </div>
              </section>
            </div>
          </div>
        </>
      )}

      <HabitModal
        open={modalOpen}
        habit={editing}
        onClose={() => {
          setModalOpen(false);
          setEditing(null);
        }}
        onSaved={handleSaved}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete this habit?"
        description={`“${deleteTarget?.name ?? ''}” and all of its check-in history will be removed permanently. This cannot be undone.`}
        confirmLabel="Delete habit"
        loading={deleting}
        onConfirm={() => void handleDelete()}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
