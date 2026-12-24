import type { Briefing } from '../shared/types';
import { callChat, getAiStatus } from './ai';
import { addDays, isoNow, monthKey, monthLabel, todayISO, toISODate } from './dates';
import { all, get, getSettings, getUserById, run } from './db';

const PRIORITY_RANK: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 };

function money(cents: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 0 }).format(cents / 100);
  } catch {
    return `$${(cents / 100).toFixed(0)}`;
  }
}

export function getStoredBriefing(userId: string, date: string): Briefing | null {
  const row = get('SELECT * FROM briefings WHERE user_id = ? AND date = ?', userId, date);
  if (!row) return null;
  return { content: row.content, mode: row.mode === 'ai' ? 'ai' : 'local', generatedAt: row.generated_at, date: row.date };
}

export function localBriefing(userId: string, today: string): { text: string; context: Record<string, unknown> } {
  const user = getUserById(userId);
  const firstName = (user?.name || 'there').split(' ')[0];
  const settings = getSettings(userId);
  const tasks = all('SELECT * FROM tasks WHERE user_id = ?', userId);
  const open = tasks.filter((t) => t.status !== 'done');
  const todayOpen = open.filter((t) => (t.due_date && t.due_date <= today) || t.planned_date === today);
  const overdue = open.filter((t) => t.due_date && t.due_date < today);
  const dueToday = open.filter((t) => t.due_date === today);
  const doneToday = tasks.filter((t) => t.status === 'done' && t.completed_at && toISODate(new Date(t.completed_at)) === today);
  const top = [...todayOpen].sort((a, b) => {
    const pa = PRIORITY_RANK[a.priority] ?? 9;
    const pb = PRIORITY_RANK[b.priority] ?? 9;
    if (pa !== pb) return pa - pb;
    const da = a.due_date ?? '9999-99-99';
    const db = b.due_date ?? '9999-99-99';
    return da.localeCompare(db);
  })[0];

  const habits = all('SELECT id, name FROM habits WHERE user_id = ?', userId);
  const habitsDone = habits.filter((h) => get('SELECT id FROM habit_logs WHERE habit_id = ? AND date = ?', h.id, today)).length;

  const month = monthKey(today);
  const tx = all('SELECT type, amount_cents, category FROM transactions WHERE user_id = ? AND date LIKE ?', userId, `${month}%`);
  const spent = tx.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount_cents, 0);
  const income = tx.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount_cents, 0);

  const budgets = all('SELECT * FROM budgets WHERE user_id = ?', userId);
  const overBudgets: string[] = [];
  for (const b of budgets) {
    const catSpent = tx.filter((t) => t.type === 'expense' && t.category === b.category).reduce((s, t) => s + t.amount_cents, 0);
    if (b.monthly_limit_cents > 0 && catSpent > b.monthly_limit_cents) overBudgets.push(b.category);
  }

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const sentences: string[] = [`${greeting}, ${firstName}.`];

  if (todayOpen.length === 0) {
    sentences.push('Nothing is due or planned for today yet. A good moment to pull one important thing forward.');
  } else {
    sentences.push(
      `${todayOpen.length} open task${todayOpen.length === 1 ? ' is' : 's are'} on today’s list${doneToday.length > 0 ? `, and ${doneToday.length} ${doneToday.length === 1 ? 'task is' : 'tasks are'} already done` : ''}.`,
    );
  }
  if (top) {
    sentences.push(
      `Start with “${top.title}” (${top.priority} priority, ${top.estimated_minutes} min).`,
    );
  }
  if (overdue.length > 0) {
    sentences.push(
      `${overdue.length} overdue task${overdue.length === 1 ? '' : 's'} need${overdue.length === 1 ? 's' : ''} a decision${overdue.length > 1 ? ' — Lifeboat can help you choose what to protect' : ''}.`,
    );
  }
  if (habits.length > 0) {
    sentences.push(`${habitsDone} of ${habits.length} habits ${habitsDone === 1 ? 'is' : 'are'} checked in today.`);
  }
  if (spent > 0 || income > 0) {
    const spentText = money(spent, settings.currency);
    const incomeText = money(income, settings.currency);
    if (income > 0) sentences.push(`You have spent ${spentText} of ${incomeText} income this month.`);
    else sentences.push(`You have logged ${spentText} in expenses this month.`);
  }
  if (overBudgets.length > 0) sentences.push(`${overBudgets.join(' and ')} ${overBudgets.length === 1 ? 'is' : 'are'} over budget.`);
  sentences.push(`Your focus window is ${settings.workStart}–${settings.workEnd} with a ${settings.dailyFocusMinutes}-minute focus cap.`);

  const context = {
    today,
    name: firstName,
    openTasksToday: todayOpen.length,
    dueToday: dueToday.length,
    overdue: overdue.length,
    completedToday: doneToday.length,
    topTask: top ? { title: top.title, priority: top.priority, minutes: top.estimated_minutes, dueDate: top.due_date } : null,
    habitsDone,
    habitsTotal: habits.length,
    monthSpent: spent / 100,
    monthIncome: income / 100,
    currency: settings.currency,
    overBudgetCategories: overBudgets,
    workStart: settings.workStart,
    workEnd: settings.workEnd,
    focusCapMinutes: settings.dailyFocusMinutes,
    week: monthLabel(month),
  };
  return { text: sentences.join(' '), context };
}

export async function generateBriefing(userId: string, todayInput?: string): Promise<Briefing> {
  const today = todayInput || todayISO();
  const local = localBriefing(userId, today);
  const status = getAiStatus();
  let content = local.text;
  let mode: 'ai' | 'local' = 'local';
  let notice: string | undefined;

  if (status.configured) {
    try {
      const raw = await callChat(
        [
          {
            role: 'system',
            content:
              'You write a short daily briefing for LIFELINE, a personal command centre. Use only the supplied data. Write 90 to 130 words in the second person, warm and direct. Mention the most important task, overdue load, habits and money only when the data exists. Do not invent facts. Give one concrete first step. Plain text only: no headings, bullets or markdown symbols. Do not give financial advice.',
          },
          { role: 'user', content: `Daily data (JSON):\n${JSON.stringify(local.context)}` },
        ],
        { maxTokens: 320, temperature: 0.3, timeoutMs: 30_000 },
      );
      content = raw.trim().slice(0, 1600);
      mode = 'ai';
    } catch (error) {
      notice = `${error instanceof Error ? error.message : 'The AI provider failed.'} Showing a local briefing instead.`;
    }
  }

  const generatedAt = isoNow();
  run(
    `INSERT INTO briefings (user_id, date, content, mode, generated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(user_id, date) DO UPDATE SET content = excluded.content, mode = excluded.mode, generated_at = excluded.generated_at`,
    userId,
    today,
    content,
    mode,
    generatedAt,
  );
  return { content, mode, generatedAt, date: today, ...(notice ? { notice } : {}) };
}

export function briefingWeekHint(today: string): string {
  return addDays(today, 1);
}
