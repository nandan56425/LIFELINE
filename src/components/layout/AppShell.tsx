import { useCallback, useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';
import type { AppNotification } from '../../../shared/types';
import { api } from '../../lib/api';
import { todayISO } from '../../lib/dates';
import { CommandPalette } from './CommandPalette';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';

export function AppShell() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const refreshNotifications = useCallback(async () => {
    try {
      const data = await api.get<{ notifications: AppNotification[]; unreadCount: number }>(`/notifications?today=${todayISO()}`);
      setNotifications(data.notifications);
      setUnreadCount(data.unreadCount);
    } catch {
      // The topbar stays usable if notifications cannot load.
    }
  }, []);

  useEffect(() => {
    void refreshNotifications();
    const onChange = () => void refreshNotifications();
    window.addEventListener('lifeline:notifications-changed', onChange);
    window.addEventListener('focus', onChange);
    const timer = window.setInterval(onChange, 120_000);
    return () => {
      window.removeEventListener('lifeline:notifications-changed', onChange);
      window.removeEventListener('focus', onChange);
      window.clearInterval(timer);
    };
  }, [refreshNotifications]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen]);

  const markRead = useCallback(async (id: string) => {
    setNotifications((list) => list.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    setUnreadCount((count) => Math.max(0, count - 1));
    try {
      await api.patch(`/notifications/${id}/read`);
    } finally {
      window.dispatchEvent(new Event('lifeline:notifications-changed'));
    }
  }, []);

  const markAllRead = useCallback(async () => {
    setNotifications((list) => list.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);
    try {
      await api.post('/notifications/read-all');
    } finally {
      window.dispatchEvent(new Event('lifeline:notifications-changed'));
    }
  }, []);

  return (
    <div className="min-h-screen">
      <Sidebar mobileOpen={mobileOpen} onCloseMobile={() => setMobileOpen(false)} />
      <div className="flex min-h-screen flex-col lg:pl-[252px]">
        <Topbar
          onOpenMenu={() => setMobileOpen(true)}
          onOpenPalette={() => setPaletteOpen(true)}
          notifications={notifications}
          unreadCount={unreadCount}
          onMarkRead={markRead}
          onMarkAllRead={markAllRead}
        />
        <main className="flex-1">
          <Outlet />
        </main>
      </div>
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
