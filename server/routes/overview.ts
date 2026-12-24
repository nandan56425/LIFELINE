import { Router } from 'express';
import { z } from 'zod';
import type { DashboardData, SearchResults } from '../../shared/types';
import { getAiStatus } from '../ai';
import { getStoredBriefing } from '../briefing';
import {
  addDays,
  diffDays,
  formatShortDate,
  isoNow,
  monthKey,
  parseISODate,
  startOfWeek,
  timeToMinutes,
  toISODate,
  todayISO,
} from '../dates';
import { all, get, getSettings, mapTask, run, transaction } from '../db';
import { ApiError, parseWith } from '../errors';
import { buildLifeboatPreview } from '../lifeboat';
import { getNotifications } from '../notifications';
import { buildPlanner } from '../planner';
import { escapeLike, rateLimit } from '../security';
import { dateString, settingsSchema } from '../validation';

export const overviewRouter = Router();

const PRIORITY_RANK: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 };

function money(cents: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 0 }).format(cents / 100);
  } catch {
    return `$${(cents / 100).toFixed(0)}`;
  }
}

function localCompletedDate(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : toISODate(d);
}

function buildDashboard(userId: string, today: string): DashboardData {
  const settings = getSettings(userId);
  const rows = all('SELECT * FROM tasks WHERE user_id = ?', userId);
  const tasks = rows.map(mapTask);
  const open = tasks.filter((t) => t.status !== 'done');
  const completedTodayAll = tasks.filter((t) => t.status === 'done' && localCompletedDate(t.completedAt) === today);

  const todayMap = new Map<string, (typeof tasks)[number]>();
  for (const t of tasks) {
    if (t.status !== 'done') {
      if ((t.dueDate && t.dueDate <= today) || t.plannedDate === today) todayMap.set(t.id, t);
    } else if (localCompletedDate(t.completedAt) === today) {
      todayMap.set(t.id, t);
    }
  }
  const todayTasks = [...todayMap.values()].sort((a, b) => {
    const doneDiff = Number(a.status === 'done') - Number(b.status === 'done');
    if (doneDiff !== 0) return doneDiff;
    const pa = PRIORITY_RANK[a.priority] ?? 9;
    const pb = PRIORITY_RANK[b.priority] ?? 9;
    if (pa !== pb) return pa - pb;
    const ta = a.dueTime ?? '99:99';
    const tb = b.dueTime ?? '99:99';
    if (ta !== tb) return ta.localeCompare(tb);
    return (a.dueDate ?? '9999-99-99').localeCompare(b.dueDate ?? '9999-99-99') || a.title.localeCompare(b.title);
  });

  const upcoming = open
    .filter((t) => t.dueDate !== null && t.dueDate > today && t.dueDate <= addDays(today, 7))
    .sort((a, b) => {
      const dd = (a.dueDate as string).localeCompare(b.dueDate as string);
      if (dd !== 0) return dd;
      return (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9);
    })
    .slice(0, 8);

  const weekly: DashboardData['weekly'] = [];
  for (let offset = -6; offset <= 0; offset += 1) {
    const date = addDays(today, offset);
    const label = parseISODate(date).toLocaleDateString('en-US', { weekday: 'short' });
    const completed = tasks.filter((t) => t.status === 'done' && localCompletedDate(t.completedAt) === date).length;
    weekly.push({ date, label, completed });
  }
  const completedThisWeek = weekly.reduce((s, d) => s + d.completed, 0);

  const habits = all('SELECT id FROM habits WHERE user_id = ?', userId);
  const habitsDone = habits.filter((h) => get('SELECT id FROM habit_logs WHERE habit_id = ? AND date = ?', h.id, today)).length;

  const month = monthKey(today);
  const tx = all('SELECT type, amount_cents, category FROM transactions WHERE user_id = ? AND date LIKE ?', userId, `${month}%`);
  const spentCents = tx.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount_cents, 0);
  const incomeCents = tx.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount_cents, 0);
  const budgets = all('SELECT * FROM budgets WHERE user_id = ?', userId);
  const budgetCents = budgets.reduce((s, b) => s + b.monthly_limit_cents, 0);
  const notesCount = get<{ c: number }>('SELECT COUNT(*) AS c FROM notes WHERE user_id = ?', userId)?.c ?? 0;
  const openDecisions = get<{ c: number }>("SELECT COUNT(*) AS c FROM decisions WHERE user_id = ? AND status = 'open'", userId)?.c ?? 0;

  const todayTotal = todayTasks.length;
  const completedTodayCount = todayTasks.filter((t) => t.status === 'done').length;
  const overdue = open.filter((t) => t.dueDate && t.dueDate < today);
  const dueToday = open.filter((t) => t.dueDate === today);

  const alerts: DashboardData['alerts'] = [];
  for (const t of [...overdue].sort((a, b) => (a.dueDate as string).localeCompare(b.dueDate as string))) {
    const days = diffDays(today, t.dueDate as string);
    alerts.push({
      id: `overdue-${t.id}`,
      severity: days >= 2 || t.priority === 'urgent' || t.priority === 'high' ? 'high' : 'medium',
      title: `Overdue: ${t.title}`,
      body: `Was due ${formatShortDate(t.dueDate as string)} — ${days} day${days === 1 ? '' : 's'} ago.`,
      link: `/tasks?task=${t.id}`,
    });
  }
  for (const b of budgets) {
    if (b.monthly_limit_cents <= 0) continue;
    const catSpent = tx.filter((t) => t.type === 'expense' && t.category === b.category).reduce((s, t) => s + t.amount_cents, 0);
    const pct = Math.round((catSpent / b.monthly_limit_cents) * 100);
    if (catSpent > b.monthly_limit_cents) {
      alerts.push({
        id: `budget-over-${b.id}`,
        severity: 'high',
        title: `${b.category} budget exceeded`,
        body: `Spent ${money(catSpent, settings.currency)} of ${money(b.monthly_limit_cents, settings.currency)} this month.`,
        link: `/finance?month=${month}`,
      });
    } else if (pct >= 80) {
      alerts.push({
        id: `budget-warn-${b.id}`,
        severity: 'medium',
        title: `${b.category} budget at ${pct}%`,
        body: `${money(b.monthly_limit_cents - catSpent, settings.currency)} left for the rest of this month.`,
        link: `/finance?month=${month}`,
      });
    }
  }
  for (const t of dueToday.filter((t) => t.priority === 'urgent' || t.priority === 'high')) {
    alerts.push({
      id: `due-${t.id}`,
      severity: t.priority === 'urgent' ? 'high' : 'medium',
      title: `Due today: ${t.title}`,
      body: `${t.priority[0].toUpperCase()}${t.priority.slice(1)} priority · ${t.estimatedMinutes} min estimate.`,
      link: `/tasks?task=${t.id}`,
    });
  }

  return {
    today,
    currency: settings.currency,
    todayTasks,
    upcoming,
    weekly,
    stats: {
      completedThisWeek,
      completedToday: completedTodayAll.length,
      activeTasks: open.length,
      overdue: overdue.length,
      dueToday: dueToday.length,
      completedTodayCount,
      todayTotal,
      todayProgress: todayTotal > 0 ? Math.round((completedTodayCount / todayTotal) * 100) : 0,
      habitsDone,
      habitsTotal: habits.length,
      spentCents,
      incomeCents,
      budgetCents,
      notesCount,
      openDecisions,
    },
    alerts: alerts.slice(0, 6),
    briefing: getStoredBriefing(userId, today),
    ai: getAiStatus(),
  };
}

overviewRouter.get('/dashboard', (req, res) => {
  const today = requireDate(req.query.today, todayISO(), 'today');
  res.json(buildDashboard(req.user!.id, today));
});

function requireDate(value: unknown, fallback: string, name: string): string {
  if (value === undefined || value === '') return fallback;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new ApiError(400, 'VALIDATION_ERROR', `${name} must use YYYY-MM-DD format.`);
  }
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) {
    throw new ApiError(400, 'VALIDATION_ERROR', `${name} is not a real date.`);
  }
  return value;
}

overviewRouter.get('/settings', (req, res) => {
  res.json({ settings: getSettings(req.user!.id) });
});

overviewRouter.put('/settings', (req, res) => {
  const userId = req.user!.id;
  const data = parseWith(settingsSchema, req.body);
  const current = getSettings(userId);
  const next = { ...current, ...data };
  if (timeToMinutes(next.workEnd) <= timeToMinutes(next.workStart)) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Work end time must be after work start time.');
  }
  run(
    `UPDATE settings SET work_start = ?, work_end = ?, energy_morning = ?, energy_afternoon = ?, energy_evening = ?, daily_focus_minutes = ?, currency = ? WHERE user_id = ?`,
    next.workStart,
    next.workEnd,
    next.energyMorning,
    next.energyAfternoon,
    next.energyEvening,
    next.dailyFocusMinutes,
    next.currency,
    userId,
  );
  res.json({ settings: getSettings(userId) });
});

overviewRouter.get('/planner', (req, res) => {
  const today = todayISO();
  const date = requireDate(req.query.date, today, 'date');
  const weekStart = requireDate(req.query.weekStart, startOfWeek(date), 'weekStart');
  const tasks = all('SELECT * FROM tasks WHERE user_id = ?', req.user!.id).map(mapTask);
  const settings = getSettings(req.user!.id);
  res.json(buildPlanner(tasks, settings, date, weekStart));
});

const lifeboatPreviewSchema = z.object({ today: dateString.optional() });

overviewRouter.post('/lifeboat/preview', (req, res) => {
  const userId = req.user!.id;
  const data = parseWith(lifeboatPreviewSchema, req.body ?? {});
  const today = data.today ?? todayISO();
  const tasks = all('SELECT * FROM tasks WHERE user_id = ?', userId).map(mapTask);
  res.json(buildLifeboatPreview(tasks, getSettings(userId), today));
});

const lifeboatApplySchema = z.object({
  today: dateString,
  protect: z.array(z.string()).max(50).default([]),
  defer: z.array(z.object({ id: z.string().min(1), newDueDate: dateString })).max(100).default([]),
});

overviewRouter.post('/lifeboat/apply', (req, res) => {
  const userId = req.user!.id;
  const data = parseWith(lifeboatApplySchema, req.body);
  if (data.protect.length === 0 && data.defer.length === 0) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Choose at least one task to protect or defer.');
  }
  const protectIds = new Set(data.protect);
  const deferIds = new Set(data.defer.map((d) => d.id));
  if (protectIds.size !== data.protect.length) throw new ApiError(400, 'VALIDATION_ERROR', 'A protected task was listed twice.');
  if (deferIds.size !== data.defer.length) throw new ApiError(400, 'VALIDATION_ERROR', 'A deferred task was listed twice.');
  for (const id of protectIds) {
    if (deferIds.has(id)) throw new ApiError(400, 'VALIDATION_ERROR', 'A task cannot be both protected and deferred.');
  }
  for (const d of data.defer) {
    if (d.newDueDate <= data.today) throw new ApiError(400, 'VALIDATION_ERROR', 'Deferred tasks must move to a later date.');
  }
  const now = isoNow();
  const result = transaction(() => {
    let protectedCount = 0;
    let deferredCount = 0;
    for (const id of data.protect) {
      const task = get('SELECT * FROM tasks WHERE id = ? AND user_id = ? AND status != ?', id, userId, 'done');
      if (!task) throw new ApiError(404, 'NOT_FOUND', 'One of the selected tasks is no longer open.');
      run(
        `UPDATE tasks SET due_date = ?, planned_date = ?, planned_start = CASE WHEN planned_date = ? THEN planned_start ELSE NULL END, updated_at = ? WHERE id = ? AND user_id = ?`,
        data.today,
        data.today,
        data.today,
        now,
        id,
        userId,
      );
      protectedCount += 1;
    }
    for (const d of data.defer) {
      const task = get('SELECT * FROM tasks WHERE id = ? AND user_id = ? AND status != ?', d.id, userId, 'done');
      if (!task) throw new ApiError(404, 'NOT_FOUND', 'One of the selected tasks is no longer open.');
      run(
        'UPDATE tasks SET due_date = ?, planned_date = NULL, planned_start = NULL, updated_at = ? WHERE id = ? AND user_id = ?',
        d.newDueDate,
        now,
        d.id,
        userId,
      );
      deferredCount += 1;
    }
    return { protected: protectedCount, deferred: deferredCount };
  });
  res.json({ ...result, today: data.today });
});

overviewRouter.get('/notifications', (req, res) => {
  const today = requireDate(req.query.today, todayISO(), 'today');
  res.json(getNotifications(req.user!.id, today));
});

overviewRouter.patch('/notifications/:id/read', (req, res) => {
  const existing = get('SELECT id FROM notifications WHERE id = ? AND user_id = ?', req.params.id, req.user!.id);
  if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Notification not found.');
  run('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?', req.params.id, req.user!.id);
  res.json({ ok: true });
});

overviewRouter.post('/notifications/read-all', (req, res) => {
  run('UPDATE notifications SET is_read = 1 WHERE user_id = ?', req.user!.id);
  res.json({ ok: true });
});

function textSnippet(raw: string, length = 130): string {
  const clean = raw
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#>*_`~\-\[\]()!]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return clean.length > length ? `${clean.slice(0, length - 1).trimEnd()}…` : clean;
}

const EMPTY_RESULTS = (query: string): SearchResults => ({ query, tasks: [], notes: [], documents: [], transactions: [], habits: [] });

overviewRouter.get('/search', (req, res) => {
  const userId = req.user!.id;
  const raw = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
  if (raw.length < 1) {
    res.json(EMPTY_RESULTS(''));
    return;
  }
  const limit = rateLimit(`search:${userId}`, 120, 60 * 1000);
  if (!limit.allowed) throw new ApiError(429, 'RATE_LIMITED', 'Too many searches. Wait a moment.');
  const pattern = `%${escapeLike(raw)}%`;
  const settings = getSettings(userId);

  const tasks = all(
    `SELECT id, title, status, priority, due_date, category FROM tasks
     WHERE user_id = ? AND (title LIKE ? ESCAPE '\\' OR description LIKE ? ESCAPE '\\' OR category LIKE ? ESCAPE '\\')
     ORDER BY CASE WHEN title LIKE ? ESCAPE '\\' THEN 0 ELSE 1 END, updated_at DESC LIMIT 8`,
    userId,
    pattern,
    pattern,
    pattern,
    pattern,
  ).map((t) => ({
    id: t.id,
    title: t.title,
    meta: `${t.priority[0].toUpperCase()}${t.priority.slice(1)} priority · ${t.status.replace('_', ' ')}${t.due_date ? ` · due ${formatShortDate(t.due_date)}` : ''}`,
    href: `/tasks?task=${t.id}`,
  }));

  const notes = all(
    `SELECT id, title, content, category FROM notes
     WHERE user_id = ? AND (title LIKE ? ESCAPE '\\' OR content LIKE ? ESCAPE '\\' OR tags LIKE ? ESCAPE '\\' OR category LIKE ? ESCAPE '\\')
     ORDER BY CASE WHEN title LIKE ? ESCAPE '\\' THEN 0 ELSE 1 END, updated_at DESC LIMIT 8`,
    userId,
    pattern,
    pattern,
    pattern,
    pattern,
    pattern,
  ).map((n) => ({
    id: n.id,
    title: n.title,
    snippet: textSnippet(`${n.category} · ${n.content}`),
    href: `/notes?note=${n.id}`,
  }));

  const documents = all(
    `SELECT id, original_name, summary, text_content FROM documents
     WHERE user_id = ? AND (original_name LIKE ? ESCAPE '\\' OR summary LIKE ? ESCAPE '\\' OR text_content LIKE ? ESCAPE '\\')
     ORDER BY created_at DESC LIMIT 6`,
    userId,
    pattern,
    pattern,
    pattern,
  ).map((d) => ({
    id: d.id,
    title: d.original_name,
    snippet: textSnippet(d.summary || d.text_content || ''),
    href: `/documents?doc=${d.id}`,
  }));

  const transactions = all(
    `SELECT id, type, amount_cents, category, description, date FROM transactions
     WHERE user_id = ? AND (description LIKE ? ESCAPE '\\' OR category LIKE ? ESCAPE '\\')
     ORDER BY date DESC LIMIT 6`,
    userId,
    pattern,
    pattern,
  ).map((t) => ({
    id: t.id,
    title: t.description || t.category,
    meta: `${t.type === 'income' ? '+' : '−'}${money(t.amount_cents, settings.currency)} · ${t.category} · ${formatShortDate(t.date)}`,
    href: `/finance?month=${String(t.date).slice(0, 7)}&tx=${t.id}`,
  }));

  const habits = all(
    `SELECT h.id, h.name, h.target_per_week,
            (SELECT COUNT(*) FROM habit_logs l WHERE l.habit_id = h.id) AS checkins
     FROM habits h WHERE h.user_id = ? AND h.name LIKE ? ESCAPE '\\' ORDER BY h.created_at ASC LIMIT 6`,
    userId,
    pattern,
  ).map((h) => ({
    id: h.id,
    title: h.name,
    meta: `${h.checkins} check-in${h.checkins === 1 ? '' : 's'} · target ${h.target_per_week}/week`,
    href: '/habits',
  }));

  const result: SearchResults = { query: raw, tasks, notes, documents, transactions, habits };
  res.json(result);
});
