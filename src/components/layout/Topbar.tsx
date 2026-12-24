import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  CalendarClock,
  Check,
  CircleDollarSign,
  Flame,
  Info,
  Menu,
  Moon,
  Search,
  Sun,
} from 'lucide-react';
import type { AppNotification } from '../../../shared/types';
import { useTheme } from '../../context/ThemeContext';
import { formatLocalDateTime } from '../../lib/dates';
import { cn } from '../../lib/format';

interface TopbarProps {
  onOpenMenu: () => void;
  onOpenPalette: () => void;
  notifications: AppNotification[];
  unreadCount: number;
  onMarkRead: (id: string) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
}

function notificationIcon(type: AppNotification['type']) {
  if (type === 'overdue') return <AlertTriangle size={15} />;
  if (type === 'deadline') return <CalendarClock size={15} />;
  if (type === 'habit') return <Flame size={15} />;
  if (type === 'budget') return <CircleDollarSign size={15} />;
  return <Info size={15} />;
}

function notificationTone(type: AppNotification['type']): string {
  if (type === 'overdue') return 'icon-tile-danger';
  if (type === 'deadline') return 'icon-tile-warning';
  if (type === 'budget') return 'icon-tile-coral';
  if (type === 'habit') return 'icon-tile-info';
  return 'icon-tile-accent';
}

export function Topbar({ onOpenMenu, onOpenPalette, notifications, unreadCount, onMarkRead, onMarkAllRead }: TopbarProps) {
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const handleOpenNotification = async (n: AppNotification) => {
    if (!n.isRead) await onMarkRead(n.id);
    setOpen(false);
    if (n.link) navigate(n.link);
  };

  const handleMarkAll = async () => {
    setMarkingAll(true);
    try {
      await onMarkAllRead();
    } finally {
      setMarkingAll(false);
    }
  };

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-2.5 border-b border-line bg-bg/80 px-4 backdrop-blur-xl sm:gap-3 sm:px-6 lg:px-7">
      <button
        type="button"
        onClick={onOpenMenu}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted transition hover:bg-surface2 hover:text-text lg:hidden"
        aria-label="Open navigation"
      >
        <Menu size={19} />
      </button>

      <button
        type="button"
        onClick={onOpenPalette}
        className="group flex h-10 min-w-0 flex-1 items-center gap-2.5 rounded-xl border border-line bg-surface2/70 px-3 text-left text-[13px] text-muted transition hover:border-line-strong hover:bg-surface2 sm:max-w-[380px]"
        aria-label="Open global search"
      >
        <Search size={15} className="shrink-0 text-muted transition group-hover:text-text" />
        <span className="flex-1 truncate">Search tasks, notes, documents…</span>
        <span className="hidden items-center gap-0.5 sm:inline-flex">
          <span className="kbd">⌘</span>
          <span className="kbd">K</span>
        </span>
      </button>

      <div className="ml-auto flex items-center gap-1 sm:gap-1.5">
        <button
          type="button"
          onClick={toggleTheme}
          className="flex h-9 w-9 items-center justify-center rounded-lg text-muted transition hover:bg-surface2 hover:text-text"
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
        >
          {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
        </button>

        <div className="relative" ref={popoverRef}>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className={cn(
              'relative flex h-9 w-9 items-center justify-center rounded-lg text-muted transition hover:bg-surface2 hover:text-text',
              open && 'bg-surface2 text-text',
            )}
            aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
            aria-expanded={open}
          >
            <Bell size={17} />
            {unreadCount > 0 && (
              <span className="absolute right-1 top-0.5 flex min-w-[16px] items-center justify-center rounded-full bg-coral px-1 text-[9.5px] font-extrabold leading-[16px] text-[#190b06]">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>

          {open && (
            <div className="absolute right-0 top-12 z-50 w-[min(370px,calc(100vw-32px))] overflow-hidden rounded-2xl border border-line-strong bg-elevated shadow-[var(--shadow-pop)]">
              <div className="flex items-center justify-between border-b border-line px-4 py-3">
                <div className="flex items-center gap-2">
                  <span className="text-[13.5px] font-bold text-text">Notifications</span>
                  {unreadCount > 0 && <span className="badge badge-accent">{unreadCount} new</span>}
                </div>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAll}
                    disabled={markingAll}
                    className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-muted transition hover:text-text disabled:opacity-50"
                  >
                    <Check size={13} />
                    Mark all read
                  </button>
                )}
              </div>

              <div className="max-h-[380px] overflow-y-auto">
                {notifications.length === 0 ? (
                  <div className="flex flex-col items-center px-6 py-10 text-center">
                    <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full border border-line bg-surface2 text-muted">
                      <Bell size={18} />
                    </div>
                    <p className="text-[13px] font-semibold text-text">You are all caught up</p>
                    <p className="mt-1 text-[12px] text-muted">Deadline, habit and budget alerts will appear here.</p>
                  </div>
                ) : (
                  notifications.slice(0, 8).map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => handleOpenNotification(n)}
                      className={cn(
                        'flex w-full items-start gap-3 border-b border-line px-4 py-3 text-left transition last:border-b-0 hover:bg-surface2',
                        !n.isRead && 'bg-accent-soft/40',
                      )}
                    >
                      <span className={cn('icon-tile mt-0.5 !h-8 !w-8 !rounded-lg', notificationTone(n.type))}>{notificationIcon(n.type)}</span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-start gap-2">
                          <span className={cn('flex-1 text-[12.5px] leading-snug', n.isRead ? 'font-medium text-text2' : 'font-bold text-text')}>
                            {n.title}
                          </span>
                          {!n.isRead && <span className="dot mt-1.5 bg-accent" />}
                        </span>
                        <span className="mt-1 block text-[11.5px] leading-relaxed text-muted">{n.body}</span>
                        <span className="mt-1 block text-[10.5px] text-faint">{formatLocalDateTime(n.createdAt)}</span>
                      </span>
                    </button>
                  ))
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  navigate('/notifications');
                }}
                className="flex w-full items-center justify-center border-t border-line px-4 py-3 text-[12px] font-bold text-accent transition hover:bg-surface2"
              >
                Open notification centre
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
