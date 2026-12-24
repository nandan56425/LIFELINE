import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  CalendarClock,
  Check,
  CircleDollarSign,
  Flame,
  Info,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import type { AppNotification } from '../../shared/types';
import { EmptyState } from '../components/ui/EmptyState';
import { PageHeader } from '../components/ui/PageHeader';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import { formatLocalDateTime, formatMediumDate, todayISO, toISODate } from '../lib/dates';
import { cn, errorMessage } from '../lib/format';

const TYPE_FILTERS: Array<{ id: 'all' | AppNotification['type']; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'deadline', label: 'Deadlines' },
  { id: 'habit', label: 'Habits' },
  { id: 'budget', label: 'Budgets' },
  { id: 'system', label: 'System' },
];

function notificationIcon(type: AppNotification['type']) {
  if (type === 'overdue') return <AlertTriangle size={17} />;
  if (type === 'deadline') return <CalendarClock size={17} />;
  if (type === 'habit') return <Flame size={17} />;
  if (type === 'budget') return <CircleDollarSign size={17} />;
  return <Info size={17} />;
}

function notificationTone(type: AppNotification['type']): string {
  if (type === 'overdue') return 'icon-tile-danger';
  if (type === 'deadline') return 'icon-tile-warning';
  if (type === 'budget') return 'icon-tile-coral';
  if (type === 'habit') return 'icon-tile-info';
  return 'icon-tile-accent';
}

function typeLabel(type: AppNotification['type']): string {
  if (type === 'overdue') return 'Overdue';
  if (type === 'deadline') return 'Deadline';
  if (type === 'habit') return 'Habit';
  if (type === 'budget') return 'Budget';
  return 'System';
}

function dayLabel(isoDate: string, today: string): string {
  if (isoDate === today) return 'Today';
  const yesterday = new Date();
  yesterday.setHours(12, 0, 0, 0);
  yesterday.setDate(yesterday.getDate() - 1);
  if (isoDate === toISODate(yesterday)) return 'Yesterday';
  return formatMediumDate(isoDate);
}

function NotificationsSkeleton() {
  return (
    <div className="page">
      <div className="mb-7 space-y-3">
        <div className="skeleton h-3 w-28" />
        <div className="skeleton h-9 w-56" />
        <div className="skeleton h-4 w-[430px] max-w-full" />
      </div>
      <div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="skeleton h-[104px] rounded-[20px]" />
        ))}
      </div>
      <div className="skeleton mb-4 h-8 w-[420px] max-w-full" />
      <div className="skeleton h-[420px] rounded-[20px]" />
    </div>
  );
}

export function NotificationsPage() {
  const { toast } = useToast();
  const navigate = useNavigate();
  const today = useMemo(() => todayISO(), []);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | AppNotification['type']>('all');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<{ notifications: AppNotification[]; unreadCount: number }>(`/notifications?today=${today}`);
      setNotifications(res.notifications);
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

  const stats = useMemo(() => {
    const unread = notifications.filter((n) => !n.isRead).length;
    const overdue = notifications.filter((n) => n.type === 'overdue').length;
    const deadline = notifications.filter((n) => n.type === 'deadline').length;
    const routine = notifications.filter((n) => n.type === 'habit' || n.type === 'budget').length;
    const byType = (type: 'all' | AppNotification['type']) => (type === 'all' ? notifications.length : notifications.filter((n) => n.type === type).length);
    return { unread, overdue, deadline, routine, byType };
  }, [notifications]);

  const filtered = useMemo(() => {
    return notifications.filter((n) => {
      if (typeFilter !== 'all' && n.type !== typeFilter) return false;
      if (unreadOnly && n.isRead) return false;
      return true;
    });
  }, [notifications, typeFilter, unreadOnly]);

  const groups = useMemo(() => {
    const list: Array<{ date: string; label: string; items: AppNotification[] }> = [];
    for (const n of filtered) {
      const d = new Date(n.createdAt);
      const key = Number.isNaN(d.getTime()) ? today : toISODate(d);
      let group = list.find((g) => g.date === key);
      if (!group) {
        group = { date: key, label: dayLabel(key, today), items: [] };
        list.push(group);
      }
      group.items.push(n);
    }
    return list;
  }, [filtered, today]);

  const markReadLocal = (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
  };

  const handleOpen = async (n: AppNotification) => {
    if (busyId) return;
    if (!n.isRead) {
      setBusyId(n.id);
      markReadLocal(n.id);
      try {
        await api.patch(`/notifications/${n.id}/read`);
        window.dispatchEvent(new Event('lifeline:notifications-changed'));
      } catch (err) {
        toast(errorMessage(err), 'error');
        void load();
      } finally {
        setBusyId(null);
      }
    }
    if (n.link) navigate(n.link);
  };

  const handleMarkRead = async (n: AppNotification) => {
    if (busyId || n.isRead) return;
    setBusyId(n.id);
    markReadLocal(n.id);
    try {
      await api.patch(`/notifications/${n.id}/read`);
      window.dispatchEvent(new Event('lifeline:notifications-changed'));
    } catch (err) {
      toast(errorMessage(err), 'error');
      void load();
    } finally {
      setBusyId(null);
    }
  };

  const markAllRead = async () => {
    if (markingAll || stats.unread === 0) return;
    setMarkingAll(true);
    try {
      await api.post('/notifications/read-all');
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      window.dispatchEvent(new Event('lifeline:notifications-changed'));
      toast('All notifications marked as read.', 'success');
    } catch (err) {
      toast(errorMessage(err), 'error');
      void load();
    } finally {
      setMarkingAll(false);
    }
  };

  if (loading) return <NotificationsSkeleton />;

  if (error) {
    return (
      <div className="page">
        <div className="card mx-auto mt-16 max-w-md p-7 text-center">
          <div className="icon-tile icon-tile-danger mx-auto mb-4">
            <AlertTriangle size={19} />
          </div>
          <h1 className="text-[18px] font-bold text-text">Could not load notifications</h1>
          <p className="mt-2 text-[13px] leading-relaxed text-muted">{error}</p>
          <button type="button" className="btn btn-primary mt-5" onClick={() => void load()}>
            <RefreshCw size={15} /> Try again
          </button>
        </div>
      </div>
    );
  }

  const tiles = [
    { label: 'Unread', value: stats.unread, hint: stats.unread === 0 ? 'You are caught up' : 'Waiting for a look', icon: Bell, tile: 'icon-tile-accent' },
    { label: 'Overdue tasks', value: stats.overdue, hint: stats.overdue === 0 ? 'Nothing past due' : 'Needs a decision', icon: AlertTriangle, tile: 'icon-tile-danger' },
    { label: 'Deadline alerts', value: stats.deadline, hint: 'Due today or tomorrow', icon: CalendarClock, tile: 'icon-tile-warning' },
    { label: 'Routine alerts', value: stats.routine, hint: 'Habits and budgets', icon: Flame, tile: 'icon-tile-info' },
  ];

  const filtersActive = typeFilter !== 'all' || unreadOnly;

  return (
    <div className="page">
      <PageHeader
        eyebrow="Inbox · Signals"
        title="Notifications"
        description="Deadline, habit, budget and system alerts built from your real workspace. Each alert is stored once per day so it does not repeat."
        actions={
          <button type="button" className="btn btn-secondary" onClick={() => void markAllRead()} disabled={markingAll || stats.unread === 0}>
            {markingAll ? <Loader2 size={15} className="spin" /> : <Check size={15} />}
            {markingAll ? 'Marking…' : stats.unread > 0 ? `Mark all read (${stats.unread})` : 'All caught up'}
          </button>
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
        {tiles.map((tile) => {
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

      {notifications.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="No notifications yet"
          description="When a task becomes overdue or due soon, a habit is still open for today, or a budget gets close to its limit, the signal will appear here. Notifications refresh when you open a page or return to LIFELINE."
          action={
            <button type="button" className="btn btn-secondary" onClick={() => void load()}>
              <RefreshCw size={15} /> Check again
            </button>
          }
        />
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            {TYPE_FILTERS.map((filter) => {
              const count = stats.byType(filter.id);
              const active = typeFilter === filter.id;
              return (
                <button
                  key={filter.id}
                  type="button"
                  onClick={() => setTypeFilter(filter.id)}
                  aria-pressed={active}
                  className={cn('chip', active && 'chip-active')}
                >
                  {filter.label}
                  <span className={cn('rounded px-1 text-[10px] font-bold tabular-nums', active ? 'bg-accent-soft text-accent' : 'bg-surface3 text-muted')}>{count}</span>
                </button>
              );
            })}
            <span className="mx-1 hidden h-5 w-px bg-line sm:block" aria-hidden="true" />
            <button
              type="button"
              onClick={() => setUnreadOnly((v) => !v)}
              aria-pressed={unreadOnly}
              className={cn('chip', unreadOnly && 'chip-active')}
            >
              {unreadOnly && <Check size={12} />}
              Unread only
              <span className={cn('rounded px-1 text-[10px] font-bold tabular-nums', unreadOnly ? 'bg-accent-soft text-accent' : 'bg-surface3 text-muted')}>{stats.unread}</span>
            </button>
            {filtersActive && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setTypeFilter('all');
                  setUnreadOnly(false);
                }}
              >
                Clear filters
              </button>
            )}
          </div>

          {filtered.length === 0 ? (
            <div className="card px-6 py-12 text-center">
              <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-surface2 text-muted">
                <Bell size={18} />
              </div>
              <p className="text-[14px] font-bold text-text">No notifications match these filters</p>
              <p className="mt-1 text-[12.5px] text-muted">Try a different type, or turn off “Unread only”.</p>
              <button
                type="button"
                className="btn btn-secondary btn-sm mt-4"
                onClick={() => {
                  setTypeFilter('all');
                  setUnreadOnly(false);
                }}
              >
                Show all notifications
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              {groups.map((group) => (
                <section key={group.date} aria-label={`Notifications from ${group.label}`}>
                  <div className="mb-2 flex items-center gap-2 px-1">
                    <h2 className="text-[11px] font-bold uppercase tracking-[0.12em] text-faint">{group.label}</h2>
                    <span className="h-px flex-1 bg-line" aria-hidden="true" />
                    <span className="text-[10.5px] font-semibold text-faint">{group.items.length}</span>
                  </div>
                  <div className="card overflow-hidden">
                    <ul className="divide-y divide-line">
                      {group.items.map((n) => {
                        const busy = busyId === n.id;
                        return (
                          <li key={n.id} className={cn('flex items-start gap-2 px-2 transition sm:gap-3 sm:px-3', !n.isRead && 'bg-accent-soft/30')}>
                            <button
                              type="button"
                              onClick={() => void handleOpen(n)}
                              disabled={busy}
                              className="flex min-w-0 flex-1 items-start gap-3 rounded-xl px-2 py-4 text-left transition hover:bg-surface2/60 sm:px-3"
                              aria-label={`${n.isRead ? '' : 'Unread: '}${n.title}${n.link ? '. Open related item' : ''}`}
                            >
                              <span className={cn('icon-tile mt-0.5 !h-9 !w-9 !rounded-[10px]', notificationTone(n.type))}>{notificationIcon(n.type)}</span>
                              <span className="min-w-0 flex-1">
                                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                  <span className="text-[10px] font-bold uppercase tracking-[0.09em] text-faint">{typeLabel(n.type)}</span>
                                  {!n.isRead && (
                                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-accent">
                                      <span className="dot bg-accent" /> New
                                    </span>
                                  )}
                                </span>
                                <span className={cn('mt-1 block text-[13.5px] leading-snug', n.isRead ? 'font-semibold text-text2' : 'font-bold text-text')}>{n.title}</span>
                                <span className="mt-1 block text-[12.5px] leading-relaxed text-muted">{n.body}</span>
                                <span className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10.5px] text-faint">
                                  <span>{formatLocalDateTime(n.createdAt)}</span>
                                  {n.link && (
                                    <span className="inline-flex items-center gap-1 font-bold text-accent">
                                      Open <ArrowRight size={11} />
                                    </span>
                                  )}
                                </span>
                              </span>
                            </button>
                            {!n.isRead && (
                              <button
                                type="button"
                                onClick={() => void handleMarkRead(n)}
                                disabled={busyId !== null}
                                className="btn btn-ghost btn-icon btn-sm mr-1 mt-3 shrink-0 sm:mr-2"
                                aria-label={`Mark “${n.title}” as read`}
                                title="Mark as read"
                              >
                                {busy ? <Loader2 size={14} className="spin" /> : <Check size={15} />}
                              </button>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </section>
              ))}
            </div>
          )}

          <p className="mt-6 flex items-start gap-2 px-1 text-[11px] leading-relaxed text-muted">
            <Info size={13} className="mt-0.5 shrink-0" />
            <span>
              Alerts come from your own data: tasks past due or due within a day, habits with no check-in yet today, and budgets at 80% or over their monthly limit. The same alert is never stored twice for the same day. Task alerts disappear from the topbar once read; completion updates them the next time you open a page.
            </span>
          </p>
        </>
      )}
    </div>
  );
}
