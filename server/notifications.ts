import { randomUUID } from 'node:crypto';
import type { AppNotification } from '../shared/types';
import { addDays, formatShortDate, isoNow, monthKey, monthLabel, todayISO } from './dates';
import { all, get, getSettings, run } from './db';

function money(cents: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 0 }).format(cents / 100);
  } catch {
    return `$${(cents / 100).toFixed(0)}`;
  }
}

export function mapNotification(r: Record<string, any>): AppNotification {
  return {
    id: r.id,
    type: r.type,
    title: r.title,
    body: r.body,
    link: r.link ?? null,
    isRead: Boolean(r.is_read),
    createdAt: r.created_at,
  };
}

export function insertNotification(
  userId: string,
  type: AppNotification['type'],
  title: string,
  body: string,
  link: string | null,
  dedupeKey: string,
): void {
  run(
    `INSERT OR IGNORE INTO notifications (id, user_id, type, title, body, link, is_read, dedupe_key, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    randomUUID(),
    userId,
    type,
    title,
    body,
    link,
    dedupeKey,
    isoNow(),
  );
}

export function generateNotifications(userId: string, todayInput?: string): void {
  const today = todayInput || todayISO();
  const tasks = all('SELECT * FROM tasks WHERE user_id = ?', userId);
  const settings = getSettings(userId);

  for (const t of tasks) {
    if (t.status === 'done' || !t.due_date) continue;
    if (t.due_date < today) {
      insertNotification(
        userId,
        'overdue',
        `Overdue: ${t.title}`,
        `Was due ${formatShortDate(t.due_date)}. It is still open.`,
        `/tasks?task=${t.id}`,
        `overdue:${t.id}:${t.due_date}`,
      );
    } else if (t.due_date === today) {
      insertNotification(
        userId,
        'deadline',
        `Due today: ${t.title}`,
        `${t.due_time ? `Due at ${t.due_time}. ` : ''}${t.priority[0].toUpperCase()}${t.priority.slice(1)} priority · ${t.estimated_minutes} min estimate.`,
        `/tasks?task=${t.id}`,
        `due:${t.id}:${t.due_date}`,
      );
    } else if (t.due_date === addDays(today, 1)) {
      insertNotification(
        userId,
        'deadline',
        `Due tomorrow: ${t.title}`,
        `${t.due_time ? `Due at ${t.due_time}. ` : ''}${t.estimated_minutes} min estimate.`,
        `/tasks?task=${t.id}`,
        `due:${t.id}:${t.due_date}`,
      );
    }
  }

  const habits = all('SELECT id, name FROM habits WHERE user_id = ?', userId);
  for (const h of habits) {
    const done = get('SELECT id FROM habit_logs WHERE habit_id = ? AND date = ?', h.id, today);
    if (!done) {
      insertNotification(
        userId,
        'habit',
        `Habit check-in: ${h.name}`,
        'No check-in yet today. A small step keeps your routine moving.',
        '/habits',
        `habit:${h.id}:${today}`,
      );
    }
  }

  const month = monthKey(today);
  const budgets = all('SELECT * FROM budgets WHERE user_id = ?', userId);
  for (const b of budgets) {
    if (b.monthly_limit_cents <= 0) continue;
    const spentRow = get<{ total: number | null }>(
      `SELECT SUM(amount_cents) AS total FROM transactions WHERE user_id = ? AND type = 'expense' AND category = ? AND date LIKE ?`,
      userId,
      b.category,
      `${month}%`,
    );
    const spent = spentRow?.total ?? 0;
    const pct = Math.round((spent / b.monthly_limit_cents) * 100);
    if (spent > b.monthly_limit_cents) {
      insertNotification(
        userId,
        'budget',
        `Over budget: ${b.category}`,
        `Spent ${money(spent, settings.currency)} of ${money(b.monthly_limit_cents, settings.currency)} in ${monthLabel(month)}.`,
        `/finance?month=${month}`,
        `budget:${b.id}:${month}:over`,
      );
    } else if (pct >= 80) {
      insertNotification(
        userId,
        'budget',
        `${b.category} budget at ${pct}%`,
        `${money(b.monthly_limit_cents - spent, settings.currency)} left of ${money(b.monthly_limit_cents, settings.currency)} for ${monthLabel(month)}.`,
        `/finance?month=${month}`,
        `budget:${b.id}:${month}:warning`,
      );
    }
  }
}

export function getNotifications(userId: string, todayInput?: string): { notifications: AppNotification[]; unreadCount: number } {
  generateNotifications(userId, todayInput);
  const rows = all('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 100', userId);
  const notifications = rows.map(mapNotification);
  return { notifications, unreadCount: notifications.filter((n) => !n.isRead).length };
}

export function countUnread(userId: string): number {
  const row = get<{ c: number }>('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND is_read = 0', userId);
  return row?.c ?? 0;
}
