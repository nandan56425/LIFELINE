import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { AiAction, ChatMessage, Note, Task } from '../../shared/types';
import { callChat, extractJson, getAiStatus } from '../ai';
import { generateBriefing } from '../briefing';
import { isValidDateString, isValidTimeString, isoNow, todayISO } from '../dates';
import { all, get, getSettings, mapNote, mapTask, run, transaction } from '../db';
import { ApiError, parseWith } from '../errors';
import { rateLimit, safeJsonParse } from '../security';
import { dateString } from '../validation';

export const assistantRouter = Router();

const PRIORITY = new Set(['low', 'medium', 'high', 'urgent']);
const ENERGY = new Set(['deep', 'light', 'admin']);
const RECURRENCE = new Set(['none', 'daily', 'weekly', 'monthly']);
const PRIORITY_RANK: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 };

function sanitizeActions(raw: unknown): AiAction[] {
  if (!Array.isArray(raw)) return [];
  const out: AiAction[] = [];
  for (const item of raw.slice(0, 16)) {
    if (!item || typeof item !== 'object') continue;
    const a = item as Record<string, unknown>;
    if (a.type === 'create_task') {
      const title = typeof a.title === 'string' ? a.title.trim().slice(0, 160) : '';
      if (!title) continue;
      const minutesRaw = typeof a.estimated_minutes === 'number' ? a.estimated_minutes : 30;
      out.push({
        type: 'create_task',
        title,
        description: typeof a.description === 'string' ? a.description.trim().slice(0, 2000) : '',
        priority: typeof a.priority === 'string' && PRIORITY.has(a.priority) ? (a.priority as 'low' | 'medium' | 'high' | 'urgent') : 'medium',
        due_date: typeof a.due_date === 'string' && isValidDateString(a.due_date) ? a.due_date : null,
        due_time: typeof a.due_time === 'string' && isValidTimeString(a.due_time) ? a.due_time : null,
        category: typeof a.category === 'string' && a.category.trim() ? a.category.trim().slice(0, 40) : 'General',
        estimated_minutes: Math.max(5, Math.min(240, Math.round(minutesRaw))),
        energy: typeof a.energy === 'string' && ENERGY.has(a.energy) ? (a.energy as 'deep' | 'light' | 'admin') : 'light',
        recurrence: typeof a.recurrence === 'string' && RECURRENCE.has(a.recurrence) ? (a.recurrence as 'none' | 'daily' | 'weekly' | 'monthly') : 'none',
      });
    } else if (a.type === 'create_note') {
      const title = typeof a.title === 'string' ? a.title.trim().slice(0, 160) : '';
      if (!title) continue;
      const tags = Array.isArray(a.tags)
        ? a.tags.filter((t): t is string => typeof t === 'string').map((t) => t.trim().slice(0, 24)).filter(Boolean).slice(0, 8)
        : [];
      out.push({
        type: 'create_note',
        title,
        content: typeof a.content === 'string' ? a.content.slice(0, 20_000) : '',
        category: typeof a.category === 'string' && a.category.trim() ? a.category.trim().slice(0, 40) : 'General',
        tags,
      });
    }
    if (out.length >= 12) break;
  }
  return out;
}

function mapMessage(row: Record<string, any>): ChatMessage {
  const meta = safeJsonParse<{ actions?: unknown }>(row.meta, {});
  return {
    id: row.id,
    role: row.role === 'assistant' ? 'assistant' : 'user',
    content: row.content,
    demo: Boolean(row.demo),
    actions: sanitizeActions(meta.actions),
    actionsApplied: Boolean(row.actions_applied),
    createdAt: row.created_at,
  };
}

function getOwnedMessageRow(userId: string, id: string): Record<string, any> {
  const row = get('SELECT * FROM ai_messages WHERE id = ? AND user_id = ?', id, userId);
  if (!row) throw new ApiError(404, 'NOT_FOUND', 'Message not found.');
  return row;
}

function assistantContext(userId: string, today: string): Record<string, unknown> {
  const settings = getSettings(userId);
  const tasks = all('SELECT * FROM tasks WHERE user_id = ? AND status != ?', userId, 'done');
  const openTasks = tasks
    .sort((a, b) => {
      const pa = PRIORITY_RANK[a.priority] ?? 9;
      const pb = PRIORITY_RANK[b.priority] ?? 9;
      if (pa !== pb) return pa - pb;
      return (a.due_date ?? '9999-99-99').localeCompare(b.due_date ?? '9999-99-99');
    })
    .slice(0, 25)
    .map((t) => ({
      title: t.title,
      priority: t.priority,
      due_date: t.due_date,
      planned_date: t.planned_date,
      category: t.category,
      estimated_minutes: t.estimated_minutes,
      energy: t.energy,
      status: t.status,
    }));
  const notes = all('SELECT title, category FROM notes WHERE user_id = ? ORDER BY updated_at DESC LIMIT 8', userId);
  return {
    today,
    openTaskCount: tasks.length,
    overduCount: tasks.filter((t) => t.due_date && t.due_date < today).length,
    dueTodayCount: tasks.filter((t) => t.due_date === today).length,
    openTasks,
    recentNotes: notes.map((n) => ({ title: n.title, category: n.category })),
    workStart: settings.workStart,
    workEnd: settings.workEnd,
    energy: { morning: settings.energyMorning, afternoon: settings.energyAfternoon, evening: settings.energyEvening },
    categories: [...new Set(tasks.map((t) => t.category))].slice(0, 20),
  };
}

function demoReply(content: string): string {
  const preview = content.replace(/\s+/g, ' ').trim().slice(0, 160);
  return [
    '**Demo mode — no AI model is configured.**',
    '',
    'This reply is a scripted preview from LIFELINE, not an AI answer. I cannot plan, summarize or create tasks until a model is connected.',
    '',
    `**Your message:** “${preview}${content.length > 160 ? '…' : ''}”`,
    '',
    '**What real AI mode can do:** break a goal into estimated tasks, draft a short plan, summarize notes or documents, and suggest priorities. Proposed tasks appear as cards that you confirm before anything is saved.',
    '',
    '**To turn it on:** open **Settings → AI setup**, add your provider details to the server `.env` file, then restart LIFELINE.',
  ].join('\n');
}

function applyAiActions(userId: string, actions: AiAction[]): { tasks: Task[]; notes: Note[] } {
  return transaction(() => {
    const tasks: Task[] = [];
    const notes: Note[] = [];
    const now = isoNow();
    for (const action of actions) {
      if (action.type === 'create_task') {
        const id = randomUUID();
        run(
          `INSERT INTO tasks (id, user_id, title, description, status, priority, due_date, due_time, category, estimated_minutes, energy, recurrence, planned_date, planned_start, source, completed_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, 'todo', ?, ?, ?, ?, ?, ?, ?, NULL, NULL, 'ai', NULL, ?, ?)`,
          id,
          userId,
          action.title,
          action.description ?? '',
          action.priority ?? 'medium',
          action.due_date ?? null,
          action.due_time ?? null,
          action.category ?? 'General',
          action.estimated_minutes ?? 30,
          action.energy ?? 'light',
          action.recurrence ?? 'none',
          now,
          now,
        );
        tasks.push(mapTask(get('SELECT * FROM tasks WHERE id = ?', id)!));
      } else {
        const id = randomUUID();
        run(
          `INSERT INTO notes (id, user_id, title, content, category, tags, pinned, task_id, summary, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 0, NULL, NULL, ?, ?)`,
          id,
          userId,
          action.title,
          action.content ?? '',
          action.category ?? 'General',
          JSON.stringify(action.tags ?? []),
          now,
          now,
        );
        notes.push(mapNote(get('SELECT * FROM notes WHERE id = ?', id)!));
      }
    }
    return { tasks, notes };
  });
}

assistantRouter.get('/ai/status', (_req, res) => {
  res.json({ ai: getAiStatus() });
});

assistantRouter.post('/ai/test', async (req, res) => {
  const limit = rateLimit(`ai-test:${req.user!.id}`, 6, 60 * 1000);
  if (!limit.allowed) throw new ApiError(429, 'RATE_LIMITED', 'Too many connection tests. Wait a minute and try again.');
  const status = getAiStatus();
  if (!status.configured) throw new ApiError(503, 'AI_NOT_CONFIGURED', status.reason || 'No AI model is configured.');
  await callChat(
    [
      { role: 'system', content: 'You are a connection test. Follow the user instruction exactly.' },
      { role: 'user', content: 'Reply with OK only.' },
    ],
    { maxTokens: 8, temperature: 0, timeoutMs: 20_000 },
  );
  res.json({ ok: true, message: `Connected to ${status.provider} with model ${status.model}.` });
});

assistantRouter.get('/assistant/messages', (req, res) => {
  const rows = all(
    `SELECT * FROM (
       SELECT *, rowid AS seq FROM ai_messages WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 100
     ) ORDER BY created_at ASC, seq ASC`,
    req.user!.id,
  );
  res.json({ messages: rows.map(mapMessage), ai: getAiStatus() });
});

const messageSchema = z.object({
  content: z.string().trim().min(1, 'Write a message first.').max(4000, 'Keep messages under 4,000 characters.'),
});

assistantRouter.post('/assistant/messages', async (req, res) => {
  const userId = req.user!.id;
  const limit = rateLimit(`assistant:${userId}`, 30, 60 * 1000);
  if (!limit.allowed) throw new ApiError(429, 'RATE_LIMITED', 'Too many assistant messages. Wait a minute and try again.');
  const data = parseWith(messageSchema, req.body);
  const today = todayISO();
  const status = getAiStatus();
  const userRow = get('SELECT name FROM users WHERE id = ?', userId);
  const firstName = String(userRow?.name || 'there').split(' ')[0];

  let assistantContent: string;
  let actions: AiAction[] = [];
  let demo = false;

  if (!status.configured) {
    demo = true;
    assistantContent = demoReply(data.content);
  } else {
    const historyRows = all(
      `SELECT role, content FROM ai_messages WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 12`,
      userId,
    ).reverse();
    const context = assistantContext(userId, today);
    const system = [
      "You are LIFELINE's personal assistant: a sharp, warm productivity partner inside a personal command centre.",
      `Today is ${today}. The user's first name is ${firstName}.`,
      'Return ONLY a valid JSON object with exactly two keys: "reply" (a markdown string) and "actions" (an array of zero to 12 action objects). Do not use markdown code fences.',
      'Allowed action shapes:',
      '{"type":"create_task","title":"...","description":"...","priority":"low|medium|high|urgent","due_date":"YYYY-MM-DD"|null,"due_time":"HH:MM"|null,"category":"...","estimated_minutes":30,"energy":"deep|light|admin","recurrence":"none|daily|weekly|monthly"}',
      '{"type":"create_note","title":"...","content":"markdown","category":"...","tags":["..."]}',
      'Rules:',
      '- Propose actions only when the user asks to create, plan, schedule, capture or track something. Otherwise return an empty actions array.',
      '- When the user gives a complex goal, break it into 3 to 7 concrete, realistically estimated tasks. Resolve relative dates against today.',
      '- For schedules, respect the work window and energy profile. Deep work means focused cognitive work; light means easier work; admin means quick logistics.',
      '- Never claim that actions are already saved. LIFELINE shows proposals as cards and saves them only after the user confirms.',
      '- Do not invent facts, existing tasks, deadlines, or personal details that are not in the context.',
      '- In "reply", be concise (usually under 220 words), direct and useful. For explanations or brainstorming, you may use clear markdown sections or short lists.',
      '- If the user asks something unrelated to their data, answer normally. Do not force task creation.',
      `Current user context (JSON): ${JSON.stringify(context)}`,
    ].join('\n');
    const messages = [
      { role: 'system' as const, content: system },
      ...historyRows.map((r) => ({ role: r.role === 'assistant' ? ('assistant' as const) : ('user' as const), content: String(r.content) })),
      { role: 'user' as const, content: data.content },
    ];
    const raw = await callChat(messages, { json: true, maxTokens: 1500, temperature: 0.5, timeoutMs: 60_000 });
    const parsed = extractJson<Record<string, unknown>>(raw);
    if (typeof parsed.reply !== 'string' || !parsed.reply.trim()) {
      throw new ApiError(502, 'AI_BAD_RESPONSE', 'The AI response did not include a reply. Try again.');
    }
    assistantContent = parsed.reply.trim().slice(0, 12_000);
    actions = sanitizeActions(parsed.actions);
  }

  const userIdMsg = randomUUID();
  const assistantId = randomUUID();
  const t1 = isoNow();
  const t2 = new Date(Date.now() + 1).toISOString();
  transaction(() => {
    run(
      `INSERT INTO ai_messages (id, user_id, role, content, demo, meta, actions_applied, created_at) VALUES (?, ?, 'user', ?, 0, '{}', 0, ?)`,
      userIdMsg,
      userId,
      data.content,
      t1,
    );
    run(
      `INSERT INTO ai_messages (id, user_id, role, content, demo, meta, actions_applied, created_at) VALUES (?, ?, 'assistant', ?, ?, ?, 0, ?)`,
      assistantId,
      userId,
      assistantContent,
      demo ? 1 : 0,
      JSON.stringify({ actions }),
      t2,
    );
  });
  res.status(201).json({
    userMessage: mapMessage(getOwnedMessageRow(userId, userIdMsg)),
    assistantMessage: mapMessage(getOwnedMessageRow(userId, assistantId)),
  });
});

assistantRouter.post('/assistant/messages/:id/apply', (req, res) => {
  const userId = req.user!.id;
  const row = getOwnedMessageRow(userId, req.params.id);
  if (row.role !== 'assistant') throw new ApiError(400, 'VALIDATION_ERROR', 'Only assistant proposals can be applied.');
  if (row.actions_applied) throw new ApiError(409, 'ALREADY_APPLIED', 'These proposals were already applied.');
  const meta = safeJsonParse<{ actions?: unknown }>(row.meta, {});
  const actions = sanitizeActions(meta.actions);
  if (actions.length === 0) throw new ApiError(400, 'NOTHING_TO_APPLY', 'This message has no proposed actions.');
  const created = applyAiActions(userId, actions);
  run('UPDATE ai_messages SET actions_applied = 1 WHERE id = ? AND user_id = ?', req.params.id, userId);
  res.json({
    message: mapMessage(getOwnedMessageRow(userId, req.params.id)),
    createdTasks: created.tasks,
    createdNotes: created.notes,
  });
});

assistantRouter.delete('/assistant/messages', (req, res) => {
  run('DELETE FROM ai_messages WHERE user_id = ?', req.user!.id);
  res.json({ ok: true });
});

const briefingSchema = z.object({ today: dateString.optional() });

assistantRouter.post('/briefing', async (req, res) => {
  const userId = req.user!.id;
  const limit = rateLimit(`briefing:${userId}`, 12, 60 * 1000);
  if (!limit.allowed) throw new ApiError(429, 'RATE_LIMITED', 'Too many briefing requests. Wait a minute and try again.');
  const data = parseWith(briefingSchema, req.body ?? {});
  const briefing = await generateBriefing(userId, data.today);
  res.json({ briefing });
});

assistantRouter.post('/notes/:id/summarize', async (req, res) => {
  const userId = req.user!.id;
  const limit = rateLimit(`note-ai:${userId}`, 20, 60 * 1000);
  if (!limit.allowed) throw new ApiError(429, 'RATE_LIMITED', 'Too many AI requests. Wait a minute and try again.');
  const existing = get('SELECT * FROM notes WHERE id = ? AND user_id = ?', req.params.id, userId);
  if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Note not found.');
  if (!String(existing.content || '').trim()) throw new ApiError(400, 'EMPTY_NOTE', 'Write some content before summarizing this note.');
  const summary = await callChat(
    [
      {
        role: 'system',
        content:
          'Summarize the user’s note in 2 to 4 concise sentences. Capture the main point and any next step. Use plain text only, no preamble, no headings. Do not invent information.',
      },
      { role: 'user', content: `Title: ${existing.title}\n\n${String(existing.content).slice(0, 12_000)}` },
    ],
    { maxTokens: 260, temperature: 0.2, timeoutMs: 30_000 },
  );
  const clean = summary.trim().slice(0, 1500);
  run('UPDATE notes SET summary = ?, updated_at = ? WHERE id = ? AND user_id = ?', clean, isoNow(), req.params.id, userId);
  res.json({ note: mapNote(get('SELECT * FROM notes WHERE id = ?', req.params.id)!) });
});
