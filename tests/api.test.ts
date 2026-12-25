import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { formatMoney, formatMoneyExact } from '../src/lib/format';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lifeline-test-'));
process.env.NODE_ENV = 'test';
process.env.LIFELINE_DATA_DIR = tmpDir;
process.env.LIFELINE_DB_PATH = path.join(tmpDir, 'test.db');
process.env.LIFELINE_UPLOADS_DIR = path.join(tmpDir, 'uploads');
// Prevent a local .env file from switching the test server into real AI mode.
process.env.AI_PROVIDER = '';
process.env.AI_API_KEY = '';
process.env.AI_MODEL = '';
process.env.AI_BASE_URL = '';
process.env.COOKIE_SECURE = '';

let baseUrl = '';
let server: Server;
let closeDb: (() => void) | null = null;

const today = isoDate(new Date());
let demoCookie = '';
let userCookie = '';
let userEmail = '';

function isoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + n);
  return isoDate(date);
}

function startOfWeek(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const offset = (date.getDay() + 6) % 7;
  return addDays(iso, -offset);
}

interface ApiResult {
  status: number;
  data: any;
  cookie: string | null;
}

async function api(
  method: string,
  route: string,
  options: { cookie?: string; body?: unknown; form?: FormData } = {},
): Promise<ApiResult> {
  const headers: Record<string, string> = {};
  if (options.cookie) headers.Cookie = options.cookie;
  let body: string | FormData | undefined;
  if (options.form !== undefined) {
    body = options.form;
  } else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }
  const response = await fetch(`${baseUrl}${route}`, { method, headers, body });
  const text = await response.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  const cookies = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
  const session = cookies.map((c) => c.split(';')[0]).find((c) => c.startsWith('lifeline_session=')) ?? null;
  return { status: response.status, data, cookie: session };
}

async function createTask(payload: Record<string, unknown>): Promise<any> {
  const res = await api('POST', '/api/tasks', { cookie: userCookie, body: payload });
  assert.equal(res.status, 201, `createTask failed: ${JSON.stringify(res.data)}`);
  return res.data.task;
}

before(async () => {
  const { createApp, db } = await import('../server/app');
  closeDb = () => {
    try {
      db.close();
    } catch {
      // Ignore close errors during test cleanup.
    }
  };
  const app = createApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => resolve());
  });
  const address = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  if (server) {
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
      server.closeAllConnections();
    });
  }
  closeDb?.();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('health check, registration, sessions and protected routes', async () => {
  const health = await api('GET', '/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.ok, true);
  assert.equal(health.data.database, true);

  const anonymous = await api('GET', '/api/tasks');
  assert.equal(anonymous.status, 401);
  assert.equal(anonymous.data.error.code, 'UNAUTHENTICATED');

  const weak = await api('POST', '/api/auth/register', {
    body: { name: 'Test User', email: 'weak@example.com', password: 'short' },
  });
  assert.equal(weak.status, 400);
  assert.equal(weak.data.error.code, 'VALIDATION_ERROR');

  userEmail = `test-${Date.now()}@example.com`;
  const registered = await api('POST', '/api/auth/register', {
    body: { name: 'Test User', email: userEmail, password: 'TestPass123' },
  });
  assert.equal(registered.status, 201);
  assert.equal(registered.data.user.email, userEmail);
  assert.equal(registered.data.user.isDemo, false);
  assert.ok(registered.cookie && registered.cookie.startsWith('lifeline_session='));
  assert.ok(!registered.data.user.password_hash, 'password hash must never be returned');

  const me = await api('GET', '/api/auth/me', { cookie: registered.cookie! });
  assert.equal(me.status, 200);
  assert.equal(me.data.user.email, userEmail);

  const duplicate = await api('POST', '/api/auth/register', {
    body: { name: 'Copy Cat', email: userEmail, password: 'TestPass123' },
  });
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.data.error.code, 'EMAIL_IN_USE');

  const wrong = await api('POST', '/api/auth/login', { body: { email: userEmail, password: 'WrongPass123' } });
  assert.equal(wrong.status, 401);
  assert.equal(wrong.data.error.code, 'INVALID_CREDENTIALS');

  const login = await api('POST', '/api/auth/login', { body: { email: userEmail, password: 'TestPass123' } });
  assert.equal(login.status, 200);
  assert.ok(login.cookie);
  userCookie = login.cookie!;

  const logout = await api('POST', '/api/auth/logout', { cookie: userCookie });
  assert.equal(logout.status, 200);
  const afterLogout = await api('GET', '/api/tasks', { cookie: userCookie });
  assert.equal(afterLogout.status, 401);

  const loginAgain = await api('POST', '/api/auth/login', { body: { email: userEmail, password: 'TestPass123' } });
  assert.equal(loginAgain.status, 200);
  userCookie = loginAgain.cookie!;

  const demo = await api('POST', '/api/auth/demo', { body: {} });
  assert.equal(demo.status, 200);
  assert.equal(demo.data.user.isDemo, true);
  assert.ok(demo.cookie);
  demoCookie = demo.cookie!;
});

test('demo workspace is seeded with realistic dashboard data', async () => {
  const res = await api('GET', `/api/dashboard?today=${today}`, { cookie: demoCookie });
  assert.equal(res.status, 200);
  const data = res.data;
  assert.equal(data.today, today);
  assert.ok(data.todayTasks.length > 0, 'demo should have tasks for today');
  assert.ok(data.upcoming.length > 0, 'demo should have upcoming deadlines');
  assert.equal(data.weekly.length, 7);
  assert.ok(data.stats.activeTasks > 0);
  assert.ok(data.stats.budgetCents > 0);
  assert.ok(data.stats.habitsTotal >= 5);
  assert.ok(data.stats.notesCount >= 1);
  assert.equal(data.ai.configured, false);
  assert.equal(data.ai.demo, true);
  assert.equal(data.briefing, null, 'no briefing exists until it is generated');
  assert.ok(Array.isArray(data.alerts));

  // The dashboard auto-requests the briefing on first load; it must be a labelled local briefing in demo mode.
  const briefing = await api('POST', '/api/briefing', { cookie: demoCookie, body: { today } });
  assert.equal(briefing.status, 200);
  assert.equal(briefing.data.briefing.mode, 'local');
  assert.equal(briefing.data.briefing.demo, undefined);
  assert.ok(briefing.data.briefing.content.length > 40);
  const after = await api('GET', `/api/dashboard?today=${today}`, { cookie: demoCookie });
  assert.equal(after.data.briefing.mode, 'local');
  assert.equal(after.data.briefing.content, briefing.data.briefing.content);
});

test('tasks: CRUD, validation, recurring completion and ownership isolation', async () => {
  const emptyTitle = await api('POST', '/api/tasks', { cookie: userCookie, body: { title: '   ' } });
  assert.equal(emptyTitle.status, 400);
  assert.equal(emptyTitle.data.error.code, 'VALIDATION_ERROR');

  const badDate = await api('POST', '/api/tasks', { cookie: userCookie, body: { title: 'Bad date', dueDate: '2026-02-31' } });
  assert.equal(badDate.status, 400);

  const badPlan = await api('POST', '/api/tasks', {
    cookie: userCookie,
    body: { title: 'Plan without date', plannedStart: '09:00' },
  });
  assert.equal(badPlan.status, 400);
  assert.match(badPlan.data.error.message, /planned date/i);

  const created = await createTask({
    title: 'Finish project brief',
    description: 'Write the summary and share it.',
    priority: 'high',
    dueDate: today,
    dueTime: '14:00',
    category: 'Work',
    estimatedMinutes: 45,
    energy: 'deep',
    recurrence: 'none',
  });
  assert.equal(created.title, 'Finish project brief');
  assert.equal(created.status, 'todo');
  assert.equal(created.priority, 'high');
  assert.equal(created.dueDate, today);
  assert.equal(created.estimatedMinutes, 45);
  assert.equal(created.energy, 'deep');
  assert.equal(created.source, 'manual');

  const list = await api('GET', '/api/tasks', { cookie: userCookie });
  assert.equal(list.status, 200);
  assert.ok(list.data.tasks.some((t: any) => t.id === created.id));
  assert.ok(!list.data.tasks.some((t: any) => t.title === 'Prepare slides for Client Pitch'), 'personal workspace must not contain demo data');

  // Another user cannot read, change or delete this task.
  const stolen = await api('GET', `/api/tasks/${created.id}`, { cookie: demoCookie });
  assert.equal(stolen.status, 404);
  const stolenPut = await api('PUT', `/api/tasks/${created.id}`, { cookie: demoCookie, body: { title: 'Hijacked' } });
  assert.equal(stolenPut.status, 404);
  const stolenDelete = await api('DELETE', `/api/tasks/${created.id}`, { cookie: demoCookie });
  assert.equal(stolenDelete.status, 404);

  const updated = await api('PUT', `/api/tasks/${created.id}`, {
    cookie: userCookie,
    body: { title: 'Finish project brief v2', status: 'in_progress', priority: 'urgent' },
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.data.task.title, 'Finish project brief v2');
  assert.equal(updated.data.task.status, 'in_progress');
  assert.equal(updated.data.task.priority, 'urgent');
  assert.equal(updated.data.task.completedAt, null);

  const done = await api('PUT', `/api/tasks/${created.id}`, { cookie: userCookie, body: { status: 'done' } });
  assert.equal(done.status, 200);
  assert.equal(done.data.task.status, 'done');
  assert.ok(done.data.task.completedAt);
  assert.equal(done.data.nextTask, null);

  const deleted = await api('DELETE', `/api/tasks/${created.id}`, { cookie: userCookie });
  assert.equal(deleted.status, 200);
  const gone = await api('GET', `/api/tasks/${created.id}`, { cookie: userCookie });
  assert.equal(gone.status, 404);

  const recurring = await createTask({
    title: 'Weekly review test',
    priority: 'medium',
    dueDate: today,
    estimatedMinutes: 30,
    energy: 'admin',
    recurrence: 'weekly',
  });
  const completeRecurring = await api('PUT', `/api/tasks/${recurring.id}`, {
    cookie: userCookie,
    body: { status: 'done' },
  });
  assert.equal(completeRecurring.status, 200);
  assert.equal(completeRecurring.data.task.status, 'done');
  assert.ok(completeRecurring.data.nextTask, 'completing a recurring task should create the next one');
  const next = completeRecurring.data.nextTask;
  assert.notEqual(next.id, recurring.id);
  assert.equal(next.status, 'todo');
  assert.equal(next.recurrence, 'weekly');
  assert.equal(next.dueDate, addDays(today, 7));
  assert.equal(next.completedAt, null);

  const badUpdate = await api('PUT', `/api/tasks/${recurring.id}`, { cookie: userCookie, body: { dueDate: 'not-a-date' } });
  assert.equal(badUpdate.status, 400);
});

test('notes: CRUD, tags, pinning, task links and honest no-AI summary failure', async () => {
  const linkedTask = await createTask({ title: 'Task for note link', dueDate: addDays(today, 2), estimatedMinutes: 25 });
  const badLink = await api('POST', '/api/notes', {
    cookie: userCookie,
    body: { title: 'Bad link note', taskId: 'does-not-exist' },
  });
  assert.equal(badLink.status, 400);

  const created = await api('POST', '/api/notes', {
    cookie: userCookie,
    body: {
      title: 'Research notes',
      content: '# Findings\n\nThe client prefers a phased launch. Keep the first phase small.',
      category: 'Work',
      tags: ['research', 'launch'],
      pinned: true,
      taskId: linkedTask.id,
    },
  });
  assert.equal(created.status, 201);
  const note = created.data.note;
  assert.equal(note.title, 'Research notes');
  assert.deepEqual(note.tags, ['research', 'launch']);
  assert.equal(note.pinned, true);
  assert.equal(note.taskId, linkedTask.id);
  assert.equal(note.summary, null);

  const badSummarize = await api('POST', `/api/notes/${note.id}/summarize`, { cookie: userCookie });
  assert.equal(badSummarize.status, 503);
  assert.equal(badSummarize.data.error.code, 'AI_NOT_CONFIGURED');

  const updated = await api('PUT', `/api/notes/${note.id}`, {
    cookie: userCookie,
    body: { content: '# Findings\n\nUpdated content with a clear next step.', pinned: false, tags: ['research'] },
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.data.note.pinned, false);
  assert.deepEqual(updated.data.note.tags, ['research']);
  assert.match(updated.data.note.content, /Updated content/);

  const list = await api('GET', '/api/notes', { cookie: userCookie });
  assert.equal(list.status, 200);
  assert.ok(list.data.notes.some((n: any) => n.id === note.id));

  // Demo user cannot read or delete it.
  const stolen = await api('DELETE', `/api/notes/${note.id}`, { cookie: demoCookie });
  assert.equal(stolen.status, 404);

  const removed = await api('DELETE', `/api/notes/${note.id}`, { cookie: userCookie });
  assert.equal(removed.status, 200);
});

test('settings and energy-aware planner: preferences, scheduling, unscheduled work and conflicts', async () => {
  const initial = await api('GET', '/api/settings', { cookie: userCookie });
  assert.equal(initial.status, 200);
  assert.equal(initial.data.settings.currency, 'INR');

  const invalidWindow = await api('PUT', '/api/settings', {
    cookie: userCookie,
    body: { workStart: '12:00', workEnd: '11:00' },
  });
  assert.equal(invalidWindow.status, 400);
  assert.match(invalidWindow.data.error.message, /after work start/i);

  const invalidCurrency = await api('PUT', '/api/settings', { cookie: userCookie, body: { currency: 'EURO' } });
  assert.equal(invalidCurrency.status, 400);

  const saved = await api('PUT', '/api/settings', {
    cookie: userCookie,
    body: {
      workStart: '09:00',
      workEnd: '12:00',
      energyMorning: 5,
      energyAfternoon: 2,
      energyEvening: 1,
      dailyFocusMinutes: 60,
      currency: 'EUR',
    },
  });
  assert.equal(saved.status, 200);
  assert.equal(saved.data.settings.workStart, '09:00');
  assert.equal(saved.data.settings.workEnd, '12:00');
  assert.equal(saved.data.settings.energyMorning, 5);
  assert.equal(saved.data.settings.dailyFocusMinutes, 60);
  assert.equal(saved.data.settings.currency, 'EUR');

  const deep = await createTask({
    title: 'Write deep report',
    priority: 'high',
    dueDate: today,
    estimatedMinutes: 45,
    energy: 'deep',
    category: 'Work',
  });
  const admin = await createTask({
    title: 'Pay invoice',
    priority: 'low',
    dueDate: today,
    estimatedMinutes: 30,
    energy: 'admin',
    category: 'Admin',
  });

  const plan = await api('GET', `/api/planner?date=${today}`, { cookie: userCookie });
  assert.equal(plan.status, 200);
  const day = plan.data.day;
  assert.equal(plan.data.date, today);
  assert.equal(plan.data.week.length, 7);
  assert.equal(plan.data.week[0].date, startOfWeek(today));
  assert.equal(day.stats.capacityMinutes, 60);
  assert.equal(day.stats.plannedMinutes, 45);
  assert.equal(day.stats.freeMinutes, 15);

  const deepItem = day.items.find((i: any) => i.taskId === deep.id);
  assert.ok(deepItem, 'deep task due today should be scheduled');
  assert.equal(deepItem.start, '09:00');
  assert.equal(deepItem.end, '09:45');
  assert.equal(deepItem.pinned, false);
  assert.equal(deepItem.energy, 'deep');

  const unscheduledAdmin = day.unscheduled.find((u: any) => u.id === admin.id);
  assert.ok(unscheduledAdmin, 'admin task should not fit in the remaining 15 minutes');
  assert.equal(unscheduledAdmin.reason, 'capacity');

  assert.ok(day.assumptions.length >= 5);
  assert.match(day.assumptions[0], /09:00–12:00/);
  const morning = day.energyProfile.find((p: any) => p.period === 'morning');
  assert.equal(morning.energy, 5);
  assert.equal(morning.isPeak, true);

  // Pinned tasks and overlap conflicts.
  const pinnedOne = await createTask({
    title: 'Pinned call',
    priority: 'medium',
    dueDate: today,
    plannedDate: today,
    plannedStart: '11:00',
    estimatedMinutes: 30,
    energy: 'light',
  });
  const pinnedTwo = await createTask({
    title: 'Overlapping call',
    priority: 'medium',
    dueDate: today,
    plannedDate: today,
    plannedStart: '11:15',
    estimatedMinutes: 30,
    energy: 'light',
  });

  const planWithPins = await api('GET', `/api/planner?date=${today}`, { cookie: userCookie });
  assert.equal(planWithPins.status, 200);
  const items = planWithPins.data.day.items;
  assert.ok(items.some((i: any) => i.taskId === pinnedOne.id && i.pinned === true && i.start === '11:00'));
  assert.ok(items.some((i: any) => i.taskId === pinnedTwo.id && i.pinned === true && i.start === '11:15'));
  const overlap = planWithPins.data.day.conflicts.find((c: any) => c.severity === 'high' && /overlaps/.test(c.message));
  assert.ok(overlap, 'overlapping pinned tasks should create a high-severity conflict');
  assert.ok(overlap.taskIds.includes(pinnedOne.id));
  assert.ok(overlap.taskIds.includes(pinnedTwo.id));
  assert.ok(planWithPins.data.day.stats.pinnedMinutes > 0);

  const badPlannerDate = await api('GET', '/api/planner?date=2026-13-40', { cookie: userCookie });
  assert.equal(badPlannerDate.status, 400);
});

test('finance: manual transactions, budgets, warnings, reports and no bank connections', async () => {
  const month = today.slice(0, 7);
  const invalidAmount = await api('POST', '/api/transactions', {
    cookie: userCookie,
    body: { type: 'expense', amountCents: 0, category: 'Food', date: today },
  });
  assert.equal(invalidAmount.status, 400);
  const invalidBudget = await api('POST', '/api/budgets', { cookie: userCookie, body: { category: 'Food', monthlyLimitCents: 0 } });
  assert.equal(invalidBudget.status, 400);

  const income = await api('POST', '/api/transactions', {
    cookie: userCookie,
    body: { type: 'income', amountCents: 500000, category: 'Salary', description: 'Monthly salary', date: today },
  });
  assert.equal(income.status, 201);
  const expenseOne = await api('POST', '/api/transactions', {
    cookie: userCookie,
    body: { type: 'expense', amountCents: 40000, category: 'Food', description: 'Groceries', date: today },
  });
  assert.equal(expenseOne.status, 201);
  const budget = await api('POST', '/api/budgets', {
    cookie: userCookie,
    body: { category: 'Food', monthlyLimitCents: 50000 },
  });
  assert.equal(budget.status, 201);
  assert.equal(budget.data.budget.monthlyLimitCents, 50000);

  const finance = await api('GET', `/api/finance?month=${month}`, { cookie: userCookie });
  assert.equal(finance.status, 200);
  const data = finance.data;
  assert.equal(data.month, month);
  assert.equal(data.currency, 'EUR');
  assert.equal(data.summary.incomeCents, 500000);
  assert.equal(data.summary.expenseCents, 40000);
  assert.equal(data.summary.netCents, 460000);
  assert.equal(data.summary.savingsRate, 92);
  assert.equal(data.summary.budgetUsedPct, 80);
  assert.equal(data.categories[0].category, 'Food');
  assert.equal(data.categories[0].amountCents, 40000);
  assert.equal(data.budgets.length, 1);
  assert.equal(data.budgets[0].pct, 80);
  assert.equal(data.budgets[0].status, 'warning');
  assert.ok(data.warnings.some((w: string) => /Food is at 80%/.test(w)));
  assert.match(data.report, /not financial advice/i);
  assert.equal(data.monthly.length, 6);

  const expenseTwo = await api('POST', '/api/transactions', {
    cookie: userCookie,
    body: { type: 'expense', amountCents: 20000, category: 'Food', description: 'Restaurant', date: today },
  });
  assert.equal(expenseTwo.status, 201);

  const over = await api('GET', `/api/finance?month=${month}`, { cookie: userCookie });
  assert.equal(over.data.summary.expenseCents, 60000);
  assert.equal(over.data.budgets[0].pct, 120);
  assert.equal(over.data.budgets[0].status, 'over');
  assert.ok(over.data.warnings.some((w: string) => /over budget/i.test(w)));
  assert.match(over.data.report, /Over budget/i);

  const dashboard = await api('GET', `/api/dashboard?today=${today}`, { cookie: userCookie });
  assert.equal(dashboard.status, 200);
  assert.equal(dashboard.data.stats.spentCents, 60000);
  assert.ok(dashboard.data.alerts.some((a: any) => a.title === 'Food budget exceeded'));
  assert.equal(dashboard.data.currency, 'EUR');

  const updatedTx = await api('PUT', `/api/transactions/${expenseTwo.data.transaction.id}`, {
    cookie: userCookie,
    body: { amountCents: 25000, description: 'Restaurant and coffee' },
  });
  assert.equal(updatedTx.status, 200);
  assert.equal(updatedTx.data.transaction.amountCents, 25000);
  const afterUpdate = await api('GET', `/api/finance?month=${month}`, { cookie: userCookie });
  assert.equal(afterUpdate.data.summary.expenseCents, 65000);
  assert.equal(afterUpdate.data.budgets[0].pct, 130);

  const upsertBudget = await api('POST', '/api/budgets', { cookie: userCookie, body: { category: 'Food', monthlyLimitCents: 70000 } });
  assert.equal(upsertBudget.status, 200);
  assert.equal(upsertBudget.data.budget.id, budget.data.budget.id);
  assert.equal(upsertBudget.data.budget.monthlyLimitCents, 70000);

  // Demo user cannot alter these records.
  const stolenTx = await api('DELETE', `/api/transactions/${expenseOne.data.transaction.id}`, { cookie: demoCookie });
  assert.equal(stolenTx.status, 404);

  const deletedTx = await api('DELETE', `/api/transactions/${expenseTwo.data.transaction.id}`, { cookie: userCookie });
  assert.equal(deletedTx.status, 200);
  const afterDelete = await api('GET', `/api/finance?month=${month}`, { cookie: userCookie });
  assert.equal(afterDelete.data.summary.expenseCents, 40000);

  const deletedBudget = await api('DELETE', `/api/budgets/${budget.data.budget.id}`, { cookie: userCookie });
  assert.equal(deletedBudget.status, 200);
  const noBudgets = await api('GET', `/api/finance?month=${month}`, { cookie: userCookie });
  assert.equal(noBudgets.data.budgets.length, 0);

  // Rupee format: warnings and the written report use ₹ and Indian digit grouping.
  const toRupees = await api('PUT', '/api/settings', { cookie: userCookie, body: { currency: 'INR' } });
  assert.equal(toRupees.status, 200);
  assert.equal(toRupees.data.settings.currency, 'INR');
  const bigExpense = await api('POST', '/api/transactions', {
    cookie: userCookie,
    body: { type: 'expense', amountCents: 12345678, category: 'Food', description: 'Big grocery run', date: today },
  });
  assert.equal(bigExpense.status, 201);
  const bigBudget = await api('POST', '/api/budgets', { cookie: userCookie, body: { category: 'Food', monthlyLimitCents: 10000000 } });
  assert.equal(bigBudget.status, 201);
  const inr = await api('GET', `/api/finance?month=${month}`, { cookie: userCookie });
  assert.equal(inr.status, 200);
  assert.equal(inr.data.currency, 'INR');
  assert.ok(
    inr.data.warnings.some((w: string) => w.includes('₹23,856.78')),
    `expected a rupee amount in the warnings, got: ${JSON.stringify(inr.data.warnings)}`,
  );
  assert.ok(inr.data.report.includes('₹1,23,856.78'), `expected Indian digit grouping in the report: ${inr.data.report}`);
  assert.match(inr.data.report, /not financial advice/i);
});

test('money formatting: Indian rupees use ₹ and Indian digit grouping', () => {
  assert.equal(formatMoney(0), '₹0');
  assert.equal(formatMoney(5000000), '₹50,000');
  assert.equal(formatMoney(12345678, 'INR'), '₹1,23,456.78');
  assert.equal(formatMoney(2075510, 'INR'), '₹20,755.10');
  assert.equal(formatMoneyExact(12345600, 'INR'), '₹1,23,456.00');
  assert.equal(formatMoney(123456, 'USD'), '$1,234.56');
});

test('habits: CRUD, daily check-ins, streaks and input validation', async () => {
  const created = await api('POST', '/api/habits', {
    cookie: userCookie,
    body: { name: 'Read 20 minutes', icon: 'BookOpen', color: 'info', targetPerWeek: 5 },
  });
  assert.equal(created.status, 201);
  const habit = created.data.habit;
  assert.equal(habit.targetPerWeek, 5);
  assert.deepEqual(habit.logs, []);
  assert.equal(habit.currentStreak, 0);

  const future = await api('POST', `/api/habits/${habit.id}/toggle`, { cookie: userCookie, body: { date: addDays(today, 1) } });
  assert.equal(future.status, 400);
  assert.match(future.data.error.message, /future/i);

  const badDate = await api('POST', `/api/habits/${habit.id}/toggle`, { cookie: userCookie, body: { date: '2026-02-31' } });
  assert.equal(badDate.status, 400);

  const todayCheck = await api('POST', `/api/habits/${habit.id}/toggle`, { cookie: userCookie, body: { date: today } });
  assert.equal(todayCheck.status, 200);
  assert.ok(todayCheck.data.habit.logs.includes(today));
  assert.equal(todayCheck.data.habit.currentStreak, 1);

  const yesterdayCheck = await api('POST', `/api/habits/${habit.id}/toggle`, {
    cookie: userCookie,
    body: { date: addDays(today, -1) },
  });
  assert.equal(yesterdayCheck.status, 200);
  assert.equal(yesterdayCheck.data.habit.currentStreak, 2);
  assert.equal(yesterdayCheck.data.habit.longestStreak, 2);

  const uncheckToday = await api('POST', `/api/habits/${habit.id}/toggle`, { cookie: userCookie, body: { date: today } });
  assert.equal(uncheckToday.status, 200);
  assert.ok(!uncheckToday.data.habit.logs.includes(today));
  assert.equal(uncheckToday.data.habit.currentStreak, 1, 'yesterday still keeps the streak alive before today ends');
  assert.equal(uncheckToday.data.habit.longestStreak, 1, 'unchecking today removes that log, so only yesterday remains');

  const updated = await api('PUT', `/api/habits/${habit.id}`, {
    cookie: userCookie,
    body: { name: 'Read every day', targetPerWeek: 3 },
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.data.habit.name, 'Read every day');
  assert.equal(updated.data.habit.targetPerWeek, 3);
  assert.equal(updated.data.habit.icon, 'BookOpen');

  const list = await api('GET', `/api/habits?today=${today}`, { cookie: userCookie });
  assert.equal(list.status, 200);
  const listed = list.data.habits.find((h: any) => h.id === habit.id);
  assert.ok(listed);
  assert.equal(listed.currentStreak, 1);

  const stolen = await api('DELETE', `/api/habits/${habit.id}`, { cookie: demoCookie });
  assert.equal(stolen.status, 404);

  const deleted = await api('DELETE', `/api/habits/${habit.id}`, { cookie: userCookie });
  assert.equal(deleted.status, 200);
  const after = await api('GET', `/api/habits?today=${today}`, { cookie: userCookie });
  assert.ok(!after.data.habits.some((h: any) => h.id === habit.id));
});

test('lifeboat: transparent triage preview and checkbox-confirmed apply', async () => {
  const overdue = await createTask({
    title: 'Renew passport',
    priority: 'high',
    dueDate: addDays(today, -3),
    estimatedMinutes: 60,
    energy: 'admin',
  });
  const urgentToday = await createTask({
    title: 'Submit tax form',
    priority: 'urgent',
    dueDate: today,
    estimatedMinutes: 45,
    energy: 'admin',
  });
  const future = await createTask({
    title: 'Future planning task',
    priority: 'low',
    dueDate: addDays(today, 5),
    estimatedMinutes: 20,
    energy: 'light',
  });

  const preview = await api('POST', '/api/lifeboat/preview', { cookie: userCookie, body: { today } });
  assert.equal(preview.status, 200);
  const p = preview.data;
  assert.equal(p.today, today);
  assert.equal(p.rescueBudgetMinutes, 60);
  assert.ok(p.protect.some((t: any) => t.id === overdue.id), 'overdue high-priority task should be protected');
  assert.ok(!p.protect.some((t: any) => t.id === urgentToday.id), 'second task should not fit the 60 minute rescue budget');
  assert.ok(p.protect.length <= 3);
  assert.equal(p.protectedMinutes, 60);
  assert.equal(p.remainingCapacityMinutes, 0);

  const deferred = p.defer.find((t: any) => t.id === urgentToday.id);
  assert.ok(deferred, 'urgent task that does not fit should be suggested for deferral');
  assert.ok(deferred.suggestedDate > today);
  assert.ok(deferred.reasons.some((r: string) => /Due today/.test(r)));
  assert.ok(deferred.reasons.some((r: string) => /Urgent priority/.test(r)));
  assert.ok(p.defer.every((t: any) => t.suggestedDate > today));
  assert.ok(p.untouchedCount >= 1, 'future tasks stay untouched');
  assert.ok(p.untouchedMinutes >= 20);
  assert.ok(Array.isArray(p.rules) && p.rules.length >= 3);

  // Validation: nothing selected, or moving a task to a non-later date.
  const none = await api('POST', '/api/lifeboat/apply', { cookie: userCookie, body: { today, protect: [], defer: [] } });
  assert.equal(none.status, 400);
  const badDate = await api('POST', '/api/lifeboat/apply', {
    cookie: userCookie,
    body: { today, protect: [], defer: [{ id: urgentToday.id, newDueDate: today }] },
  });
  assert.equal(badDate.status, 400);
  const duplicate = await api('POST', '/api/lifeboat/apply', {
    cookie: userCookie,
    body: {
      today,
      protect: [],
      defer: [
        { id: urgentToday.id, newDueDate: addDays(today, 2) },
        { id: urgentToday.id, newDueDate: addDays(today, 3) },
      ],
    },
  });
  assert.equal(duplicate.status, 400);
  const both = await api('POST', '/api/lifeboat/apply', {
    cookie: userCookie,
    body: { today, protect: [urgentToday.id], defer: [{ id: urgentToday.id, newDueDate: addDays(today, 2) }] },
  });
  assert.equal(both.status, 400);

  // Preview does not modify anything.
  const beforeApply = await api('GET', `/api/tasks/${urgentToday.id}`, { cookie: userCookie });
  assert.equal(beforeApply.data.task.dueDate, today);
  assert.equal(beforeApply.data.task.plannedDate, null);

  const newDate = addDays(today, 4);
  const applied = await api('POST', '/api/lifeboat/apply', {
    cookie: userCookie,
    body: {
      today,
      protect: [overdue.id],
      defer: [{ id: urgentToday.id, newDueDate: newDate }],
    },
  });
  assert.equal(applied.status, 200);
  assert.equal(applied.data.protected, 1);
  assert.equal(applied.data.deferred, 1);

  const protectedTask = await api('GET', `/api/tasks/${overdue.id}`, { cookie: userCookie });
  assert.equal(protectedTask.data.task.dueDate, today);
  assert.equal(protectedTask.data.task.plannedDate, today);
  assert.equal(protectedTask.data.task.status, 'todo');

  const deferredTask = await api('GET', `/api/tasks/${urgentToday.id}`, { cookie: userCookie });
  assert.equal(deferredTask.data.task.dueDate, newDate);
  assert.equal(deferredTask.data.task.plannedDate, null);
  assert.equal(deferredTask.data.task.plannedStart, null);

  const untouchedTask = await api('GET', `/api/tasks/${future.id}`, { cookie: userCookie });
  assert.equal(untouchedTask.data.task.dueDate, addDays(today, 5));
  assert.equal(untouchedTask.data.task.plannedDate, null);
});

test('decisions: weighted scoring, sensitivity, decide, reflection and exports', async () => {
  const invalid = await api('POST', '/api/decisions', {
    cookie: userCookie,
    body: {
      title: 'Too few options',
      options: [{ id: 'a', name: 'Only one' }],
      criteria: [{ id: 'c1', name: 'Growth', weight: 3 }],
    },
  });
  assert.equal(invalid.status, 400);

  const payload = {
    title: 'Which specialization should I choose?',
    context: 'I want a mix of depth and optionality.',
    options: [
      { id: 'o1', name: 'Option A', notes: 'Steadier path' },
      { id: 'o2', name: 'Option B', notes: 'Faster growth' },
    ],
    criteria: [
      { id: 'c1', name: 'Growth', weight: 3 },
      { id: 'c2', name: 'Cost', weight: 1 },
    ],
    scores: {
      o1: { c1: 9, c2: 3 },
      o2: { c1: 6, c2: 9 },
    },
    reviewDate: addDays(today, 30),
  };
  const created = await api('POST', '/api/decisions', { cookie: userCookie, body: payload });
  assert.equal(created.status, 201);
  const decision = created.data.decision;
  assert.equal(decision.status, 'open');
  assert.equal(decision.reviewDate, addDays(today, 30));

  const openReview = await api('POST', `/api/decisions/${decision.id}/review`, {
    cookie: userCookie,
    body: { outcomeNotes: 'Too early' },
  });
  assert.equal(openReview.status, 400);

  // Re-score so Option B leads: A = (5*3 + 5*1)/4 = 5.0, B = (8*3 + 7*1)/4 = 7.75.
  const updated = await api('PUT', `/api/decisions/${decision.id}`, {
    cookie: userCookie,
    body: {
      ...payload,
      scores: {
        o1: { c1: 5, c2: 5 },
        o2: { c1: 8, c2: 7 },
      },
    },
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.data.decision.scores.o2.c1, 8);

  const badChoice = await api('POST', `/api/decisions/${decision.id}/decide`, {
    cookie: userCookie,
    body: { chosenOptionId: 'not-an-option' },
  });
  assert.equal(badChoice.status, 400);

  const decided = await api('POST', `/api/decisions/${decision.id}/decide`, {
    cookie: userCookie,
    body: { chosenOptionId: 'o2', outcomeNotes: 'Growth matters more to me right now.', reviewDate: addDays(today, 30) },
  });
  assert.equal(decided.status, 200);
  assert.equal(decided.data.decision.status, 'decided');
  assert.equal(decided.data.decision.chosenOptionId, 'o2');
  assert.ok(decided.data.decision.decidedAt);
  assert.match(decided.data.decision.outcomeNotes, /Growth matters more/);

  const reviewed = await api('POST', `/api/decisions/${decision.id}/review`, {
    cookie: userCookie,
    body: { outcomeNotes: 'Three months in: the workload is heavy but I am learning fast.' },
  });
  assert.equal(reviewed.status, 200);
  assert.match(reviewed.data.decision.outcomeNotes, /learning fast/);

  const exportedNote = await api('POST', `/api/decisions/${decision.id}/export/note`, { cookie: userCookie });
  assert.equal(exportedNote.status, 201);
  const note = exportedNote.data.note;
  assert.equal(note.category, 'Decisions');
  assert.match(note.title, /Decision: Which specialization/);
  assert.match(note.content, /Weighted scorecard/);
  assert.match(note.content, /Option B/);
  assert.match(note.content, /Sensitivity:/);
  assert.match(note.content, /Three months in/);
  assert.deepEqual(note.tags, ['decision', 'decision-journal']);

  const exportedTask = await api('POST', `/api/decisions/${decision.id}/export/task`, { cookie: userCookie, body: {} });
  assert.equal(exportedTask.status, 201);
  assert.equal(exportedTask.data.task.category, 'Decisions');
  assert.equal(exportedTask.data.task.source, 'decision');
  assert.match(exportedTask.data.task.title, /Act on: .*Option B/);
  assert.equal(exportedTask.data.task.energy, 'deep');

  const second = await api('POST', '/api/decisions', {
    cookie: userCookie,
    body: {
      title: 'Temporary decision',
      options: [
        { id: 'x', name: 'X' },
        { id: 'y', name: 'Y' },
      ],
      criteria: [{ id: 'c', name: 'Impact', weight: 2 }],
      scores: { x: { c: 4 }, y: { c: 7 } },
    },
  });
  assert.equal(second.status, 201);
  const stolen = await api('DELETE', `/api/decisions/${second.data.decision.id}`, { cookie: demoCookie });
  assert.equal(stolen.status, 404);
  const removed = await api('DELETE', `/api/decisions/${decision.id}`, { cookie: userCookie });
  assert.equal(removed.status, 200);
  const gone = await api('GET', `/api/decisions/${decision.id}`, { cookie: userCookie });
  assert.equal(gone.status, 404);
  // Exported artifacts remain after deleting the decision.
  const noteStillThere = await api('GET', '/api/notes', { cookie: userCookie });
  assert.ok(noteStillThere.data.notes.some((n: any) => n.id === note.id));
});

test('documents: safe upload, extraction, local analysis, task conversion, errors and cleanup', async () => {
  const noFile = await api('POST', '/api/documents', { cookie: userCookie, form: new FormData() });
  assert.equal(noFile.status, 400);
  assert.equal(noFile.data.error.code, 'NO_FILE');

  const badTypeForm = new FormData();
  badTypeForm.append('file', new Blob(['MZ fake binary'], { type: 'application/octet-stream' }), 'virus.exe');
  const badType = await api('POST', '/api/documents', { cookie: userCookie, form: badTypeForm });
  assert.equal(badType.status, 415);
  assert.equal(badType.data.error.code, 'UNSUPPORTED_FILE');

  const emptyForm = new FormData();
  emptyForm.append('file', new Blob([''], { type: 'text/plain' }), 'empty.txt');
  const emptyFile = await api('POST', '/api/documents', { cookie: userCookie, form: emptyForm });
  assert.equal(emptyFile.status, 422);
  assert.equal(emptyFile.data.error.code, 'EXTRACTION_FAILED');

  const brief = [
    '# Project Atlas brief',
    '',
    'The client needs a clear launch plan by Friday. The budget is $12,000 and the final deadline is March 15.',
    '',
    '## Action items',
    '- Send the revised proposal to the client',
    '- Confirm the kickoff meeting',
    '- Review the design mockups',
  ].join('\n');
  const form = new FormData();
  form.append('file', new Blob([brief], { type: 'text/markdown' }), 'Project Atlas brief.md');
  const uploaded = await api('POST', '/api/documents', { cookie: userCookie, form });
  assert.equal(uploaded.status, 201, `upload failed: ${JSON.stringify(uploaded.data)}`);
  const doc = uploaded.data.document;
  assert.equal(doc.originalName, 'Project Atlas brief.md');
  assert.equal(doc.status, 'processed');
  assert.equal(doc.analysisMode, 'local');
  assert.equal(doc.extractionNote, null);
  assert.match(doc.textContent, /clear launch plan/);
  assert.ok(doc.summary && doc.summary.length > 20, 'local summary should be extracted');
  assert.ok(doc.keyPoints.length >= 1, 'budget/deadline facts should become key points');
  assert.ok(doc.keyPoints.some((k: string) => /12,000|deadline/i.test(k)));
  assert.ok(doc.actionItems.length >= 3, 'action headings should produce action items');
  assert.ok(doc.actionItems.some((a: string) => /Send the revised proposal/.test(a)));

  const list = await api('GET', '/api/documents', { cookie: userCookie });
  assert.equal(list.status, 200);
  const listed = list.data.documents.find((d: any) => d.id === doc.id);
  assert.ok(listed);
  assert.equal(listed.textContent, '', 'list view should not ship full document text');

  const full = await api('GET', `/api/documents/${doc.id}`, { cookie: userCookie });
  assert.equal(full.status, 200);
  assert.match(full.data.document.textContent, /kickoff meeting/);

  const stolen = await api('GET', `/api/documents/${doc.id}`, { cookie: demoCookie });
  assert.equal(stolen.status, 404);

  const noAiAnalyze = await api('POST', `/api/documents/${doc.id}/analyze`, { cookie: userCookie });
  assert.equal(noAiAnalyze.status, 503);
  assert.equal(noAiAnalyze.data.error.code, 'AI_NOT_CONFIGURED');

  // Convert an action item into a task, idempotently.
  const firstAction = doc.actionItems[0];
  const taskRes = await api('POST', `/api/documents/${doc.id}/actions/0/task`, { cookie: userCookie });
  assert.equal(taskRes.status, 201);
  assert.equal(taskRes.data.alreadyCreated, false);
  const createdTask = taskRes.data.task;
  assert.equal(createdTask.title, firstAction.slice(0, 160));
  assert.equal(createdTask.category, 'Documents');
  assert.equal(createdTask.status, 'todo');
  assert.equal(createdTask.priority, 'medium');
  assert.equal(createdTask.source, `document:${doc.id}:0`);
  assert.match(createdTask.description, /Project Atlas brief\.md/);

  const duplicateTask = await api('POST', `/api/documents/${doc.id}/actions/0/task`, { cookie: userCookie });
  assert.equal(duplicateTask.status, 200);
  assert.equal(duplicateTask.data.alreadyCreated, true);
  assert.equal(duplicateTask.data.task.id, createdTask.id);

  const badIndex = await api('POST', `/api/documents/${doc.id}/actions/99/task`, { cookie: userCookie });
  assert.equal(badIndex.status, 404);

  const deleted = await api('DELETE', `/api/documents/${doc.id}`, { cookie: userCookie });
  assert.equal(deleted.status, 200);
  const gone = await api('GET', `/api/documents/${doc.id}`, { cookie: userCookie });
  assert.equal(gone.status, 404);
  // The uploaded file is removed from disk as well.
  const uploadsDir = process.env.LIFELINE_UPLOADS_DIR as string;
  const remaining = fs.readdirSync(uploadsDir).filter((f) => f.startsWith(doc.id));
  assert.equal(remaining.length, 0);
  // A task created from the document stays after deleting the document.
  const taskStillThere = await api('GET', `/api/tasks/${createdTask.id}`, { cookie: userCookie });
  assert.equal(taskStillThere.status, 200);
});

test('global search: unified results across modules, empty query and wildcard escaping', async () => {
  const zebraTask = await createTask({ title: 'Zebra planning task', description: 'Unique search marker', dueDate: addDays(today, 1), estimatedMinutes: 15 });
  const zebraNote = await api('POST', '/api/notes', {
    cookie: userCookie,
    body: { title: 'Zebra notes', content: 'Notes about a zebra-themed launch.', tags: ['zebra'] },
  });
  assert.equal(zebraNote.status, 201);
  const zebraTx = await api('POST', '/api/transactions', {
    cookie: userCookie,
    body: { type: 'expense', amountCents: 750, category: 'Food', description: 'Zebra cafe lunch', date: today },
  });
  assert.equal(zebraTx.status, 201);
  const zebraHabit = await api('POST', '/api/habits', { cookie: userCookie, body: { name: 'Zebra walk', targetPerWeek: 4 } });
  assert.equal(zebraHabit.status, 201);
  const zebraForm = new FormData();
  zebraForm.append('file', new Blob(['Zebra project brief with launch notes.'], { type: 'text/plain' }), 'Zebra brief.txt');
  const zebraDoc = await api('POST', '/api/documents', { cookie: userCookie, form: zebraForm });
  assert.equal(zebraDoc.status, 201);

  const res = await api('GET', '/api/search?q=zebra', { cookie: userCookie });
  assert.equal(res.status, 200);
  const data = res.data;
  assert.equal(data.query, 'zebra');
  assert.ok(data.tasks.some((t: any) => t.id === zebraTask.id));
  assert.ok(data.notes.some((n: any) => n.id === zebraNote.data.note.id));
  assert.ok(data.documents.some((d: any) => d.id === zebraDoc.data.document.id));
  assert.ok(data.transactions.some((t: any) => t.id === zebraTx.data.transaction.id));
  assert.ok(data.habits.some((h: any) => h.id === zebraHabit.data.habit.id));
  assert.match(data.tasks.find((t: any) => t.id === zebraTask.id).href, /^\/tasks\?task=/);
  assert.match(data.notes.find((n: any) => n.id === zebraNote.data.note.id).href, /^\/notes\?note=/);
  assert.match(data.documents.find((d: any) => d.id === zebraDoc.data.document.id).href, /^\/documents\?doc=/);

  const empty = await api('GET', '/api/search?q=', { cookie: userCookie });
  assert.equal(empty.status, 200);
  assert.deepEqual(empty.data.tasks, []);
  assert.deepEqual(empty.data.notes, []);
  assert.deepEqual(empty.data.documents, []);
  assert.deepEqual(empty.data.transactions, []);
  assert.deepEqual(empty.data.habits, []);

  // A bare % must be escaped, not act as a match-everything wildcard.
  const wildcard = await api('GET', `/api/search?q=${encodeURIComponent('%')}`, { cookie: userCookie });
  assert.equal(wildcard.status, 200);
  assert.deepEqual(wildcard.data.tasks, []);
  assert.deepEqual(wildcard.data.notes, []);
  assert.deepEqual(wildcard.data.habits, []);

  // Demo data is never returned to another user's search.
  const other = await api('GET', '/api/search?q=zebra', { cookie: demoCookie });
  assert.equal(other.status, 200);
  assert.ok(!other.data.tasks.some((t: any) => t.id === zebraTask.id));
});

test('assistant: honest demo mode, no fake actions, local briefing and message privacy', async () => {
  const status = await api('GET', '/api/ai/status', { cookie: userCookie });
  assert.equal(status.status, 200);
  assert.equal(status.data.ai.configured, false);
  assert.equal(status.data.ai.demo, true);
  assert.equal(status.data.ai.keyConfigured, false);

  const testCall = await api('POST', '/api/ai/test', { cookie: userCookie });
  assert.equal(testCall.status, 503);
  assert.equal(testCall.data.error.code, 'AI_NOT_CONFIGURED');

  const emptyList = await api('GET', '/api/assistant/messages', { cookie: userCookie });
  assert.equal(emptyList.status, 200);
  assert.equal(emptyList.data.ai.configured, false);
  assert.deepEqual(emptyList.data.messages, []);

  const badMessage = await api('POST', '/api/assistant/messages', { cookie: userCookie, body: { content: '   ' } });
  assert.equal(badMessage.status, 400);
  assert.equal(badMessage.data.error.code, 'VALIDATION_ERROR');

  const sent = await api('POST', '/api/assistant/messages', {
    cookie: userCookie,
    body: { content: 'Plan my week around my open tasks.' },
  });
  assert.equal(sent.status, 201);
  const { userMessage, assistantMessage } = sent.data;
  assert.equal(userMessage.role, 'user');
  assert.equal(assistantMessage.role, 'assistant');
  assert.equal(assistantMessage.demo, true);
  assert.deepEqual(assistantMessage.actions, []);
  assert.equal(assistantMessage.actionsApplied, false);
  assert.match(assistantMessage.content, /Demo mode/i);
  assert.match(assistantMessage.content, /scripted preview/i);
  assert.match(assistantMessage.content, /not an AI answer/i);

  const applyDemo = await api('POST', `/api/assistant/messages/${assistantMessage.id}/apply`, { cookie: userCookie });
  assert.equal(applyDemo.status, 400);
  assert.equal(applyDemo.data.error.code, 'NOTHING_TO_APPLY');

  // Another user cannot read, apply or clear these messages.
  const stolenApply = await api('POST', `/api/assistant/messages/${assistantMessage.id}/apply`, { cookie: demoCookie });
  assert.equal(stolenApply.status, 404);
  const demoHistory = await api('GET', '/api/assistant/messages', { cookie: demoCookie });
  assert.equal(demoHistory.status, 200);
  assert.ok(!demoHistory.data.messages.some((m: any) => m.id === userMessage.id));

  const history = await api('GET', '/api/assistant/messages', { cookie: userCookie });
  assert.equal(history.status, 200);
  assert.equal(history.data.messages.length, 2);
  assert.equal(history.data.messages[0].id, userMessage.id);

  const cleared = await api('DELETE', '/api/assistant/messages', { cookie: userCookie });
  assert.equal(cleared.status, 200);
  const afterClear = await api('GET', '/api/assistant/messages', { cookie: userCookie });
  assert.equal(afterClear.data.messages.length, 0);

  const briefing = await api('POST', '/api/briefing', { cookie: userCookie, body: { today } });
  assert.equal(briefing.status, 200);
  assert.ok(briefing.data.briefing);
  assert.equal(briefing.data.briefing.mode, 'local');
  assert.equal(briefing.data.briefing.date, today);
  assert.ok(briefing.data.briefing.content.length > 40);

  const dashboard = await api('GET', `/api/dashboard?today=${today}`, { cookie: userCookie });
  assert.ok(dashboard.data.briefing, 'briefing should be stored for today');
  assert.equal(dashboard.data.briefing.mode, 'local');
  // The briefings table is per-user: the demo user has its own, different briefing.
  const demoDashboard = await api('GET', `/api/dashboard?today=${today}`, { cookie: demoCookie });
  assert.ok(demoDashboard.data.briefing);
});

test('notifications: dedupe, unread count, mark read, mark all read and per-user isolation', async () => {
  const first = await api('GET', `/api/notifications?today=${today}`, { cookie: demoCookie });
  assert.equal(first.status, 200);
  const notifications = first.data.notifications;
  assert.ok(notifications.length > 0, 'seeded demo workspace should produce notifications');
  assert.equal(first.data.unreadCount, notifications.filter((n: any) => !n.isRead).length);
  assert.ok(first.data.unreadCount > 0);
  assert.ok(notifications.some((n: any) => n.type === 'overdue'));
  assert.ok(notifications.some((n: any) => n.type === 'budget' || n.type === 'habit'));
  const firstIds = notifications.map((n: any) => n.id).sort();

  // Calling again on the same day must not duplicate any alert.
  const second = await api('GET', `/api/notifications?today=${today}`, { cookie: demoCookie });
  assert.equal(second.status, 200);
  assert.equal(second.data.notifications.length, notifications.length);
  assert.deepEqual(second.data.notifications.map((n: any) => n.id).sort(), firstIds);
  assert.equal(second.data.unreadCount, first.data.unreadCount);

  const target = notifications.find((n: any) => !n.isRead);
  const beforeUnread = first.data.unreadCount;
  const markOne = await api('PATCH', `/api/notifications/${target.id}/read`, { cookie: demoCookie });
  assert.equal(markOne.status, 200);
  const third = await api('GET', `/api/notifications?today=${today}`, { cookie: demoCookie });
  assert.equal(third.data.unreadCount, beforeUnread - 1);
  assert.equal(third.data.notifications.find((n: any) => n.id === target.id).isRead, true);

  // Another user's notification cannot be marked read by the demo user, and demo alerts are not visible to them.
  const userNotifications = await api('GET', `/api/notifications?today=${today}`, { cookie: userCookie });
  assert.equal(userNotifications.status, 200);
  assert.ok(!userNotifications.data.notifications.some((n: any) => n.id === target.id));
  const stolen = await api('PATCH', `/api/notifications/${userNotifications.data.notifications[0]?.id ?? target.id}/read`, {
    cookie: demoCookie,
  });
  if (userNotifications.data.notifications.length > 0) {
    assert.equal(stolen.status, 404);
  }

  const readAll = await api('POST', '/api/notifications/read-all', { cookie: demoCookie });
  assert.equal(readAll.status, 200);
  const fourth = await api('GET', `/api/notifications?today=${today}`, { cookie: demoCookie });
  assert.equal(fourth.data.unreadCount, 0);
  assert.equal(fourth.data.notifications.length, notifications.length);
  assert.ok(fourth.data.notifications.every((n: any) => n.isRead));

  const badDate = await api('GET', '/api/notifications?today=2026-99-99', { cookie: demoCookie });
  assert.equal(badDate.status, 400);
});

test('AI mode: mock OpenAI-compatible provider, proposals and apply, summaries, analysis, briefing, fallback and key redaction', async () => {
  const MOCK_KEY = 'test-secret-ai-key-123';
  let mockMode: 'ok' | 'auth' | 'rate' | 'reject-json-mode' = 'ok';
  const calls: Array<{ headers: Record<string, any>; body: any }> = [];

  const mockServer = createServer((req, res) => {
    if (req.method !== 'POST' || req.url !== '/v1/chat/completions') {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'Not found' } }));
      return;
    }
    const chunks: Buffer[] = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      let body: any = {};
      try {
        body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'Invalid JSON' } }));
        return;
      }
      calls.push({ headers: req.headers, body });
      const send = (status: number, payload: unknown) => {
        res.writeHead(status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(payload));
      };
      if (mockMode === 'auth') {
        send(401, { error: { message: `Invalid API key ${MOCK_KEY}` } });
        return;
      }
      if (mockMode === 'rate') {
        send(429, { error: { message: 'Rate limit reached' } });
        return;
      }
      if (mockMode === 'reject-json-mode' && body.response_format) {
        send(400, { error: { message: 'response_format is not supported by this model' } });
        return;
      }
      const messages = Array.isArray(body.messages) ? body.messages : [];
      const system = String(messages.find((m: any) => m.role === 'system')?.content ?? '');
      const lastUser = [...messages].reverse().find((m: any) => m.role === 'user');
      const userText = typeof lastUser?.content === 'string' ? lastUser.content : '';
      const reply = (content: unknown) =>
        send(200, {
          id: 'mock-completion',
          object: 'chat.completion',
          choices: [{ index: 0, message: { role: 'assistant', content } }],
        });

      if (system.includes('connection test')) {
        reply('OK');
      } else if (system.includes("You are LIFELINE's personal assistant")) {
        reply(
          JSON.stringify({
            reply: '**Plan ready.** I proposed two tasks and one note for your launch. Apply the cards to save them.',
            actions: [
              {
                type: 'create_task',
                title: 'Draft launch plan',
                description: 'Sketch phases and owners.',
                priority: 'urgent',
                due_date: today,
                due_time: '09:30',
                category: 'Work',
                estimated_minutes: 45,
                energy: 'deep',
                recurrence: 'weekly',
              },
              {
                type: 'create_task',
                title: 'Clamp invalid fields',
                priority: 'bogus',
                due_date: '2026-02-31',
                due_time: '25:99',
                category: '  ',
                estimated_minutes: 9999,
                energy: 'bogus',
                recurrence: 'yearly',
              },
              {
                type: 'create_note',
                title: 'Launch checklist',
                content: '- Draft plan\n- Send email',
                category: 'Work',
                tags: ['launch', '', 'x'.repeat(40)],
              },
              { type: 'create_task', title: '   ' },
              { type: 'delete_everything' },
            ],
          }),
        );
      } else if (system.includes('Summarize the user')) {
        reply([
          {
            type: 'text',
            text: `The note "${userText.split('\n')[0].replace(/^Title: /, '')}" records a phased launch and a next step to keep phase one small.`,
          },
        ]);
      } else if (system.includes('You analyze documents')) {
        reply(
          'Here is the analysis:\n```json\n' +
            JSON.stringify({
              summary: 'The brief asks for a clear launch plan with a fixed budget and deadline.',
              key_points: ['Budget is $12,000', 'Deadline is March 15'],
              action_items: ['Send the revised proposal to the client', 'Confirm the kickoff meeting'],
            }) +
            '\n```',
        );
      } else if (system.includes('short daily briefing')) {
        reply(
          'Good day. Your mock AI briefing highlights the most important task and gives one clear first step. Open the top task and finish its first section before lunch.',
        );
      } else {
        reply('MOCK_REPLY');
      }
    });
  });

  await new Promise<void>((resolve) => mockServer.listen(0, '127.0.0.1', () => resolve()));
  const mockPort = (mockServer.address() as AddressInfo).port;
  process.env.AI_PROVIDER = 'custom';
  process.env.AI_BASE_URL = `http://127.0.0.1:${mockPort}/v1/`;
  process.env.AI_MODEL = 'mock-model';
  process.env.AI_API_KEY = MOCK_KEY;

  try {
    const historyBefore = (await api('GET', '/api/assistant/messages', { cookie: userCookie })).data.messages.length;

    // Configured status is visible, but the API key is never returned.
    const status = await api('GET', '/api/ai/status', { cookie: userCookie });
    assert.equal(status.status, 200);
    assert.equal(status.data.ai.configured, true);
    assert.equal(status.data.ai.demo, false);
    assert.equal(status.data.ai.provider, 'custom');
    assert.equal(status.data.ai.model, 'mock-model');
    assert.equal(status.data.ai.keyConfigured, true);
    assert.ok(!JSON.stringify(status.data).includes(MOCK_KEY), 'AI key must never reach the client');

    // Connection test sends the bearer key and model to the OpenAI-compatible endpoint.
    const testCall = await api('POST', '/api/ai/test', { cookie: userCookie });
    assert.equal(testCall.status, 200, `AI test failed: ${JSON.stringify(testCall.data)}`);
    assert.equal(testCall.data.ok, true);
    assert.match(testCall.data.message, /Connected to custom with model mock-model/);
    const testReq = calls.at(-1)!;
    assert.equal(testReq.headers.authorization, `Bearer ${MOCK_KEY}`);
    assert.equal(testReq.body.model, 'mock-model');
    assert.equal(testReq.body.response_format, undefined);

    // Assistant: real-mode reply with sanitized proposals. Nothing is saved before Apply.
    const beforeTasks = (await api('GET', '/api/tasks', { cookie: userCookie })).data.tasks.length;
    const beforeNotes = (await api('GET', '/api/notes', { cookie: userCookie })).data.notes.length;
    const sent = await api('POST', '/api/assistant/messages', {
      cookie: userCookie,
      body: { content: `Plan the launch. Today is ${today}.` },
    });
    assert.equal(sent.status, 201, `assistant AI failed: ${JSON.stringify(sent.data)}`);
    const { userMessage, assistantMessage } = sent.data;
    assert.equal(userMessage.role, 'user');
    assert.equal(assistantMessage.demo, false);
    assert.match(assistantMessage.content, /Plan ready/);
    assert.equal(assistantMessage.actions.length, 3, 'invalid and unknown actions must be dropped');
    assert.equal(assistantMessage.actionsApplied, false);
    const [first, second, third] = assistantMessage.actions;
    assert.equal(first.type, 'create_task');
    assert.equal(first.title, 'Draft launch plan');
    assert.equal(first.priority, 'urgent');
    assert.equal(first.due_date, today);
    assert.equal(first.due_time, '09:30');
    assert.equal(first.estimated_minutes, 45);
    assert.equal(first.energy, 'deep');
    assert.equal(first.recurrence, 'weekly');
    assert.equal(second.title, 'Clamp invalid fields');
    assert.equal(second.priority, 'medium');
    assert.equal(second.due_date, null);
    assert.equal(second.due_time, null);
    assert.equal(second.category, 'General');
    assert.equal(second.estimated_minutes, 240);
    assert.equal(second.energy, 'light');
    assert.equal(second.recurrence, 'none');
    assert.equal(third.type, 'create_note');
    assert.deepEqual(third.tags, ['launch', 'x'.repeat(24)]);
    const assistantReq = calls.at(-1)!;
    assert.equal(assistantReq.body.response_format.type, 'json_object');
    assert.match(assistantReq.body.messages[0].content, /Current user context/);
    assert.ok(assistantReq.body.messages.some((m: any) => m.role === 'user' && /Plan the launch/.test(m.content)));

    let tasksNow = (await api('GET', '/api/tasks', { cookie: userCookie })).data.tasks;
    assert.ok(!tasksNow.some((t: any) => t.title === 'Draft launch plan'), 'proposals must not be saved before Apply');
    const applied = await api('POST', `/api/assistant/messages/${assistantMessage.id}/apply`, { cookie: userCookie });
    assert.equal(applied.status, 200, `apply failed: ${JSON.stringify(applied.data)}`);
    assert.equal(applied.data.message.id, assistantMessage.id);
    assert.equal(applied.data.message.actionsApplied, true);
    assert.equal(applied.data.createdTasks.length, 2);
    assert.equal(applied.data.createdNotes.length, 1);
    const appliedTask = applied.data.createdTasks.find((t: any) => t.title === 'Draft launch plan');
    assert.ok(appliedTask);
    assert.equal(appliedTask.source, 'ai');
    assert.equal(appliedTask.status, 'todo');
    assert.equal(appliedTask.priority, 'urgent');
    const appliedNote = applied.data.createdNotes[0];
    assert.equal(appliedNote.title, 'Launch checklist');
    assert.deepEqual(appliedNote.tags, ['launch', 'x'.repeat(24)]);
    tasksNow = (await api('GET', '/api/tasks', { cookie: userCookie })).data.tasks;
    assert.equal(tasksNow.length, beforeTasks + 2);
    assert.equal((await api('GET', '/api/notes', { cookie: userCookie })).data.notes.length, beforeNotes + 1);
    const reapply = await api('POST', `/api/assistant/messages/${assistantMessage.id}/apply`, { cookie: userCookie });
    assert.equal(reapply.status, 409);
    assert.equal(reapply.data.error.code, 'ALREADY_APPLIED');
    assert.equal(
      (await api('GET', '/api/assistant/messages', { cookie: userCookie })).data.messages.length,
      historyBefore + 2,
    );

    // Note summary uses the configured model and accepts structured content parts.
    const noteRes = await api('POST', '/api/notes', {
      cookie: userCookie,
      body: {
        title: 'Launch summary note',
        content: '## Launch\n\nKeep phase one small. Confirm the kickoff date with the client.',
      },
    });
    assert.equal(noteRes.status, 201);
    const note = noteRes.data.note;
    assert.equal(note.summary, null);
    const summarized = await api('POST', `/api/notes/${note.id}/summarize`, { cookie: userCookie });
    assert.equal(summarized.status, 200, `summarize failed: ${JSON.stringify(summarized.data)}`);
    assert.match(summarized.data.note.summary, /phased launch/);
    const notesList = await api('GET', '/api/notes', { cookie: userCookie });
    assert.equal(notesList.data.notes.find((n: any) => n.id === note.id).summary, summarized.data.note.summary);

    // Document analysis handles fenced JSON and retries without response_format when the model rejects JSON mode.
    const docForm = new FormData();
    docForm.append(
      'file',
      new Blob(['# Nimbus brief\n\nLaunch plan due March 15. Budget is $12,000.\n\n- Send the revised proposal to the client\n'], {
        type: 'text/plain',
      }),
      'Nimbus brief.txt',
    );
    const uploaded = await api('POST', '/api/documents', { cookie: userCookie, form: docForm });
    assert.equal(uploaded.status, 201, `upload failed: ${JSON.stringify(uploaded.data)}`);
    const doc = uploaded.data.document;
    assert.equal(doc.analysisMode, 'local');
    mockMode = 'reject-json-mode';
    const callsBefore = calls.length;
    const analyzed = await api('POST', `/api/documents/${doc.id}/analyze`, { cookie: userCookie });
    assert.equal(analyzed.status, 200, `analyze failed: ${JSON.stringify(analyzed.data)}`);
    assert.equal(analyzed.data.document.analysisMode, 'ai');
    assert.equal(analyzed.data.document.summary, 'The brief asks for a clear launch plan with a fixed budget and deadline.');
    assert.deepEqual(analyzed.data.document.keyPoints, ['Budget is $12,000', 'Deadline is March 15']);
    assert.deepEqual(analyzed.data.document.actionItems, [
      'Send the revised proposal to the client',
      'Confirm the kickoff meeting',
    ]);
    assert.equal(calls.length, callsBefore + 2, 'JSON mode rejection should trigger one retry without response_format');
    assert.ok(calls[callsBefore].body.response_format, 'first attempt should request JSON mode');
    assert.equal(calls[callsBefore + 1].body.response_format, undefined, 'retry should omit response_format');
    mockMode = 'ok';
    const aiActionTask = await api('POST', `/api/documents/${doc.id}/actions/0/task`, { cookie: userCookie });
    assert.equal(aiActionTask.status, 201);
    assert.equal(aiActionTask.data.task.title, 'Send the revised proposal to the client');

    // Daily briefing uses the model and is stored as AI mode.
    const aiBriefing = await api('POST', '/api/briefing', { cookie: userCookie, body: { today } });
    assert.equal(aiBriefing.status, 200, `AI briefing failed: ${JSON.stringify(aiBriefing.data)}`);
    assert.equal(aiBriefing.data.briefing.mode, 'ai');
    assert.equal(aiBriefing.data.briefing.date, today);
    assert.match(aiBriefing.data.briefing.content, /mock AI briefing/);
    const dashboard = await api('GET', `/api/dashboard?today=${today}`, { cookie: userCookie });
    assert.equal(dashboard.data.briefing.mode, 'ai');

    // Provider auth errors show a clear error, redact the key and store nothing.
    mockMode = 'auth';
    const failedMessage = await api('POST', '/api/assistant/messages', {
      cookie: userCookie,
      body: { content: 'This request should fail.' },
    });
    assert.equal(failedMessage.status, 502);
    assert.equal(failedMessage.data.error.code, 'AI_AUTH_FAILED');
    assert.match(failedMessage.data.error.message, /\[redacted\]/);
    assert.ok(!JSON.stringify(failedMessage.data).includes(MOCK_KEY), 'provider error must not leak the API key');
    assert.equal(
      (await api('GET', '/api/assistant/messages', { cookie: userCookie })).data.messages.length,
      historyBefore + 2,
    );
    const failedSummary = await api('POST', `/api/notes/${note.id}/summarize`, { cookie: userCookie });
    assert.equal(failedSummary.status, 502);
    assert.equal(failedSummary.data.error.code, 'AI_AUTH_FAILED');
    const failedAnalyze = await api('POST', `/api/documents/${doc.id}/analyze`, { cookie: userCookie });
    assert.equal(failedAnalyze.status, 502);
    assert.equal(failedAnalyze.data.error.code, 'AI_AUTH_FAILED');
    const currentDoc = await api('GET', `/api/documents/${doc.id}`, { cookie: userCookie });
    assert.equal(currentDoc.data.document.analysisMode, 'ai', 'failed re-analysis must keep the previous analysis');
    assert.equal(currentDoc.data.document.summary, 'The brief asks for a clear launch plan with a fixed budget and deadline.');

    // Briefing falls back to local rules with a visible notice when the provider fails.
    const fallbackBriefing = await api('POST', '/api/briefing', { cookie: userCookie, body: { today } });
    assert.equal(fallbackBriefing.status, 200);
    assert.equal(fallbackBriefing.data.briefing.mode, 'local');
    assert.match(fallbackBriefing.data.briefing.notice, /Showing a local briefing instead/);
    assert.ok(!JSON.stringify(fallbackBriefing.data).includes(MOCK_KEY));

    // Provider rate limits map to a clear error.
    mockMode = 'rate';
    const rateLimited = await api('POST', '/api/assistant/messages', {
      cookie: userCookie,
      body: { content: 'This request should hit the provider rate limit.' },
    });
    assert.equal(rateLimited.status, 502);
    assert.equal(rateLimited.data.error.code, 'AI_RATE_LIMIT');

    await api('DELETE', `/api/documents/${doc.id}`, { cookie: userCookie });
  } finally {
    process.env.AI_PROVIDER = '';
    process.env.AI_API_KEY = '';
    process.env.AI_MODEL = '';
    process.env.AI_BASE_URL = '';
    await new Promise<void>((resolve) => {
      mockServer.close(() => resolve());
      mockServer.closeAllConnections();
    });
  }
});
