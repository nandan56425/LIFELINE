import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { FinanceData, Habit } from '../../shared/types';
import { addDays, addMonths, diffDays, isValidDateString, isoNow, monthKey, monthLabel, todayISO } from '../dates';
import { all, get, getSettings, mapHabit, mapTransaction, run } from '../db';
import { ApiError, parseWith } from '../errors';
import { budgetSchema, habitCreateSchema, habitUpdateSchema, transactionSchema, transactionUpdateSchema } from '../validation';

export const lifeRouter = Router();

function money(cents: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100);
  } catch {
    return `$${(cents / 100).toFixed(2)}`;
  }
}

function parseMonth(value: unknown): string {
  if (value === undefined || value === '') return monthKey(todayISO());
  if (typeof value !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'month must use YYYY-MM format.');
  }
  return value;
}

function buildFinance(userId: string, month: string): FinanceData {
  const settings = getSettings(userId);
  const currency = settings.currency;
  const rows = all('SELECT * FROM transactions WHERE user_id = ? AND date LIKE ?', userId, `${month}%`);
  const incomeCents = rows.filter((r) => r.type === 'income').reduce((s, r) => s + r.amount_cents, 0);
  const expenseCents = rows.filter((r) => r.type === 'expense').reduce((s, r) => s + r.amount_cents, 0);
  const netCents = incomeCents - expenseCents;
  const savingsRate = incomeCents > 0 ? Math.round((netCents / incomeCents) * 100) : 0;

  const catRows = all(
    `SELECT category, SUM(amount_cents) AS total FROM transactions
     WHERE user_id = ? AND type = 'expense' AND date LIKE ? GROUP BY category ORDER BY total DESC`,
    userId,
    `${month}%`,
  );
  const categories = catRows.map((r) => ({
    category: r.category,
    amountCents: r.total as number,
    pct: expenseCents > 0 ? Math.round((r.total / expenseCents) * 100) : 0,
  }));

  const budgetRows = all('SELECT * FROM budgets WHERE user_id = ? ORDER BY category ASC', userId);
  const spentByCategory = new Map(categories.map((c) => [c.category, c.amountCents]));
  const budgets = budgetRows.map((b) => {
    const spentCents = spentByCategory.get(b.category) ?? 0;
    const pct = b.monthly_limit_cents > 0 ? Math.round((spentCents / b.monthly_limit_cents) * 100) : 0;
    const status: 'ok' | 'warning' | 'over' = spentCents > b.monthly_limit_cents ? 'over' : pct >= 80 ? 'warning' : 'ok';
    return { id: b.id, category: b.category, monthlyLimitCents: b.monthly_limit_cents, spentCents, pct, status };
  });
  const budgetCents = budgets.reduce((s, b) => s + b.monthlyLimitCents, 0);
  const budgetUsedPct = budgetCents > 0 ? Math.round((budgets.reduce((s, b) => s + b.spentCents, 0) / budgetCents) * 100) : 0;

  const monthly: FinanceData['monthly'] = [];
  for (let offset = -5; offset <= 0; offset += 1) {
    const mk = addMonths(`${month}-01`, offset).slice(0, 7);
    const sums = get<{ inc: number | null; exp: number | null }>(
      `SELECT SUM(CASE WHEN type = 'income' THEN amount_cents ELSE 0 END) AS inc,
              SUM(CASE WHEN type = 'expense' THEN amount_cents ELSE 0 END) AS exp
       FROM transactions WHERE user_id = ? AND date LIKE ?`,
      userId,
      `${mk}%`,
    );
    const [y, m] = mk.split('-').map(Number);
    monthly.push({
      month: mk,
      label: new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'short' }),
      incomeCents: sums?.inc ?? 0,
      expenseCents: sums?.exp ?? 0,
    });
  }

  const warnings: string[] = [];
  for (const b of budgets) {
    if (b.status === 'over') {
      warnings.push(`${b.category} is over budget by ${money(b.spentCents - b.monthlyLimitCents, currency)}.`);
    } else if (b.status === 'warning') {
      warnings.push(`${b.category} is at ${b.pct}% of its monthly budget.`);
    }
  }
  if (incomeCents > 0 && expenseCents > incomeCents) warnings.push('Expenses are higher than income this month.');

  const thisMonthLabel = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });
  let report: string;
  if (rows.length === 0) {
    report = `No transactions are recorded for ${thisMonthLabel} yet. Add income or an expense to see your monthly summary here. This report is a summary of your own entries for information only, not financial advice.`;
  } else {
    const parts: string[] = [];
    parts.push(
      `In ${thisMonthLabel}, you logged ${money(incomeCents, currency)} in income and ${money(expenseCents, currency)} in expenses, leaving ${money(netCents, currency)}${incomeCents > 0 ? ` (${savingsRate}% of income)` : ''}.`,
    );
    if (categories.length > 0) {
      const top = categories[0];
      parts.push(`The largest spending category was ${top.category} at ${money(top.amountCents, currency)} (${top.pct}% of expenses).`);
    }
    const over = budgets.filter((b) => b.status === 'over');
    const warning = budgets.filter((b) => b.status === 'warning');
    if (over.length > 0) {
      parts.push(`Over budget: ${over.map((b) => `${b.category} (${money(b.spentCents - b.monthlyLimitCents, currency)} over)`).join(', ')}.`);
    }
    if (warning.length > 0) {
      parts.push(`Close to the limit: ${warning.map((b) => `${b.category} at ${b.pct}%`).join(', ')}.`);
    }
    const prev = monthly[4];
    if (prev && prev.expenseCents > 0) {
      const change = Math.round(((expenseCents - prev.expenseCents) / prev.expenseCents) * 100);
      if (change === 0) parts.push(`Total expenses are unchanged from the previous month.`);
      else parts.push(`Total expenses are ${change > 0 ? 'up' : 'down'} ${Math.abs(change)}% from the previous month.`);
    }
    parts.push('This report is a summary of your own entries for information only, not financial advice.');
    report = parts.join(' ');
  }

  return {
    month,
    currency,
    summary: { incomeCents, expenseCents, netCents, savingsRate, budgetCents, budgetUsedPct },
    categories,
    budgets,
    monthly,
    warnings,
    report,
  };
}

lifeRouter.get('/finance', (req, res) => {
  const month = parseMonth(req.query.month);
  res.json(buildFinance(req.user!.id, month));
});

lifeRouter.get('/transactions', (req, res) => {
  const userId = req.user!.id;
  let rows;
  if (req.query.month !== undefined && req.query.month !== '') {
    const month = parseMonth(req.query.month);
    rows = all('SELECT * FROM transactions WHERE user_id = ? AND date LIKE ? ORDER BY date DESC, created_at DESC', userId, `${month}%`);
  } else {
    rows = all('SELECT * FROM transactions WHERE user_id = ? ORDER BY date DESC, created_at DESC LIMIT 500', userId);
  }
  res.json({ transactions: rows.map(mapTransaction) });
});

lifeRouter.post('/transactions', (req, res) => {
  const userId = req.user!.id;
  const data = parseWith(transactionSchema, req.body);
  const id = randomUUID();
  run(
    'INSERT INTO transactions (id, user_id, type, amount_cents, category, description, date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    id,
    userId,
    data.type,
    data.amountCents,
    data.category,
    data.description ?? '',
    data.date,
    isoNow(),
  );
  res.status(201).json({ transaction: mapTransaction(get('SELECT * FROM transactions WHERE id = ?', id)!) });
});

lifeRouter.put('/transactions/:id', (req, res) => {
  const userId = req.user!.id;
  const existing = get('SELECT * FROM transactions WHERE id = ? AND user_id = ?', req.params.id, userId);
  if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Transaction not found.');
  const data = parseWith(transactionUpdateSchema, req.body);
  run(
    'UPDATE transactions SET type = ?, amount_cents = ?, category = ?, description = ?, date = ? WHERE id = ? AND user_id = ?',
    data.type ?? existing.type,
    data.amountCents ?? existing.amount_cents,
    data.category ?? existing.category,
    data.description ?? existing.description,
    data.date ?? existing.date,
    req.params.id,
    userId,
  );
  res.json({ transaction: mapTransaction(get('SELECT * FROM transactions WHERE id = ?', req.params.id)!) });
});

lifeRouter.delete('/transactions/:id', (req, res) => {
  const existing = get('SELECT id FROM transactions WHERE id = ? AND user_id = ?', req.params.id, req.user!.id);
  if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Transaction not found.');
  run('DELETE FROM transactions WHERE id = ? AND user_id = ?', req.params.id, req.user!.id);
  res.json({ ok: true });
});

lifeRouter.post('/budgets', (req, res) => {
  const userId = req.user!.id;
  const data = parseWith(budgetSchema, req.body);
  const existing = get('SELECT * FROM budgets WHERE user_id = ? AND category = ?', userId, data.category);
  if (existing) {
    run('UPDATE budgets SET monthly_limit_cents = ? WHERE id = ? AND user_id = ?', data.monthlyLimitCents, existing.id, userId);
    res.json({ budget: { id: existing.id, category: existing.category, monthlyLimitCents: data.monthlyLimitCents } });
    return;
  }
  const id = randomUUID();
  run(
    'INSERT INTO budgets (id, user_id, category, monthly_limit_cents, created_at) VALUES (?, ?, ?, ?, ?)',
    id,
    userId,
    data.category,
    data.monthlyLimitCents,
    isoNow(),
  );
  res.status(201).json({ budget: { id, category: data.category, monthlyLimitCents: data.monthlyLimitCents } });
});

lifeRouter.delete('/budgets/:id', (req, res) => {
  const existing = get('SELECT id FROM budgets WHERE id = ? AND user_id = ?', req.params.id, req.user!.id);
  if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Budget not found.');
  run('DELETE FROM budgets WHERE id = ? AND user_id = ?', req.params.id, req.user!.id);
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Habits
// ---------------------------------------------------------------------------

function computeStreaks(logs: string[], today: string): { currentStreak: number; longestStreak: number } {
  const set = new Set(logs);
  let current = 0;
  let cursor = set.has(today) ? today : addDays(today, -1);
  while (set.has(cursor)) {
    current += 1;
    cursor = addDays(cursor, -1);
  }
  const sorted = [...set].sort();
  let longest = 0;
  let runLength = 0;
  let prev: string | null = null;
  for (const date of sorted) {
    if (prev && diffDays(date, prev) === 1) runLength += 1;
    else runLength = 1;
    longest = Math.max(longest, runLength);
    prev = date;
  }
  return { currentStreak: current, longestStreak: longest };
}

function buildHabit(row: Record<string, any>, today: string): Habit {
  const logs = all<{ date: string }>('SELECT date FROM habit_logs WHERE habit_id = ? ORDER BY date ASC', row.id).map((r) => r.date);
  const { currentStreak, longestStreak } = computeStreaks(logs, today);
  return mapHabit(row, logs, currentStreak, longestStreak);
}

const habitDateSchema = z.object({ date: z.string().refine(isValidDateString, 'Use YYYY-MM-DD format.') });

lifeRouter.get('/habits', (req, res) => {
  const today = typeof req.query.today === 'string' && isValidDateString(req.query.today) ? req.query.today : todayISO();
  const rows = all('SELECT * FROM habits WHERE user_id = ? ORDER BY created_at ASC', req.user!.id);
  res.json({ habits: rows.map((r) => buildHabit(r, today)) });
});

lifeRouter.post('/habits', (req, res) => {
  const userId = req.user!.id;
  const data = parseWith(habitCreateSchema, req.body);
  const id = randomUUID();
  run(
    'INSERT INTO habits (id, user_id, name, icon, color, target_per_week, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    id,
    userId,
    data.name,
    data.icon ?? 'CircleCheck',
    data.color ?? 'accent',
    data.targetPerWeek ?? 7,
    isoNow(),
  );
  res.status(201).json({ habit: buildHabit(get('SELECT * FROM habits WHERE id = ?', id)!, todayISO()) });
});

lifeRouter.put('/habits/:id', (req, res) => {
  const userId = req.user!.id;
  const existing = get('SELECT * FROM habits WHERE id = ? AND user_id = ?', req.params.id, userId);
  if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Habit not found.');
  const data = parseWith(habitUpdateSchema, req.body);
  run(
    'UPDATE habits SET name = ?, icon = ?, color = ?, target_per_week = ? WHERE id = ? AND user_id = ?',
    data.name ?? existing.name,
    data.icon ?? existing.icon,
    data.color ?? existing.color,
    data.targetPerWeek ?? existing.target_per_week,
    req.params.id,
    userId,
  );
  res.json({ habit: buildHabit(get('SELECT * FROM habits WHERE id = ?', req.params.id)!, todayISO()) });
});

lifeRouter.delete('/habits/:id', (req, res) => {
  const existing = get('SELECT id FROM habits WHERE id = ? AND user_id = ?', req.params.id, req.user!.id);
  if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Habit not found.');
  run('DELETE FROM habits WHERE id = ? AND user_id = ?', req.params.id, req.user!.id);
  res.json({ ok: true });
});

lifeRouter.post('/habits/:id/toggle', (req, res) => {
  const userId = req.user!.id;
  const habit = get('SELECT * FROM habits WHERE id = ? AND user_id = ?', req.params.id, userId);
  if (!habit) throw new ApiError(404, 'NOT_FOUND', 'Habit not found.');
  const { date } = parseWith(habitDateSchema, req.body);
  if (date > todayISO()) throw new ApiError(400, 'VALIDATION_ERROR', 'You cannot check in for a future date.');
  const existing = get('SELECT id FROM habit_logs WHERE habit_id = ? AND date = ?', habit.id, date);
  if (existing) {
    run('DELETE FROM habit_logs WHERE id = ?', existing.id);
  } else {
    run(
      'INSERT INTO habit_logs (id, user_id, habit_id, date, created_at) VALUES (?, ?, ?, ?, ?)',
      randomUUID(),
      userId,
      habit.id,
      date,
      isoNow(),
    );
  }
  res.json({ habit: buildHabit(habit, todayISO()) });
});
