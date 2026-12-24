import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import type { Task } from '../../shared/types';
import { addDays, addMonths, isoNow, todayISO } from '../dates';
import { all, get, mapNote, mapTask, run } from '../db';
import { ApiError, parseWith } from '../errors';
import { noteCreateSchema, noteUpdateSchema, taskCreateSchema, taskUpdateSchema } from '../validation';

export const tasksRouter = Router();
export const notesRouter = Router();

function getOwnedTaskRow(userId: string, id: string): Record<string, any> {
  const row = get('SELECT * FROM tasks WHERE id = ? AND user_id = ?', id, userId);
  if (!row) throw new ApiError(404, 'NOT_FOUND', 'Task not found.');
  return row;
}

function nextDueDate(dueDate: string | null, recurrence: Task['recurrence'], today: string): string {
  const base = dueDate ?? today;
  if (recurrence === 'daily') return addDays(base, 1);
  if (recurrence === 'weekly') return addDays(base, 7);
  if (recurrence === 'monthly') return addMonths(base, 1);
  return base;
}

tasksRouter.get('/', (req, res) => {
  const rows = all('SELECT * FROM tasks WHERE user_id = ? ORDER BY created_at DESC', req.user!.id);
  res.json({ tasks: rows.map(mapTask) });
});

tasksRouter.get('/:id', (req, res) => {
  res.json({ task: mapTask(getOwnedTaskRow(req.user!.id, req.params.id)) });
});

tasksRouter.post('/', (req, res) => {
  const data = parseWith(taskCreateSchema, req.body);
  const userId = req.user!.id;
  const now = isoNow();
  const id = randomUUID();
  const status = data.status ?? 'todo';
  const plannedDate = data.plannedDate ?? null;
  const plannedStart = data.plannedStart ?? null;
  if (plannedStart && !plannedDate) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Add a planned date before setting a planned start time.');
  }
  const dueDate = data.dueDate ?? null;
  if (dueDate && data.plannedDate === undefined && data.source && ['ai', 'document', 'decision'].includes(data.source)) {
    // No implicit planning for imported tasks; keep the due date only.
  }
  run(
    `INSERT INTO tasks (id, user_id, title, description, status, priority, due_date, due_time, category, estimated_minutes, energy, recurrence, planned_date, planned_start, source, completed_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    userId,
    data.title,
    data.description ?? '',
    status,
    data.priority ?? 'medium',
    dueDate,
    data.dueTime ?? null,
    data.category ?? 'General',
    data.estimatedMinutes ?? 30,
    data.energy ?? 'light',
    data.recurrence ?? 'none',
    plannedDate,
    plannedStart,
    data.source ?? 'manual',
    status === 'done' ? now : null,
    now,
    now,
  );
  res.status(201).json({ task: mapTask(getOwnedTaskRow(userId, id)) });
});

tasksRouter.put('/:id', (req, res) => {
  const userId = req.user!.id;
  const existing = getOwnedTaskRow(userId, req.params.id);
  const data = parseWith(taskUpdateSchema, req.body);
  const now = isoNow();

  const merged = {
    title: data.title ?? existing.title,
    description: data.description ?? existing.description,
    status: data.status ?? existing.status,
    priority: data.priority ?? existing.priority,
    dueDate: data.dueDate !== undefined ? data.dueDate : existing.due_date,
    dueTime: data.dueTime !== undefined ? data.dueTime : existing.due_time,
    category: data.category ?? existing.category,
    estimatedMinutes: data.estimatedMinutes ?? existing.estimated_minutes,
    energy: data.energy ?? existing.energy,
    recurrence: data.recurrence ?? existing.recurrence,
    plannedDate: data.plannedDate !== undefined ? data.plannedDate : existing.planned_date,
    plannedStart: data.plannedStart !== undefined ? data.plannedStart : existing.planned_start,
  };
  if (data.plannedDate === null && data.plannedStart === undefined) merged.plannedStart = null;
  if (merged.plannedStart && !merged.plannedDate) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Add a planned date before setting a planned start time.');
  }

  const completedAt = merged.status === 'done' ? existing.completed_at ?? now : null;
  run(
    `UPDATE tasks SET title = ?, description = ?, status = ?, priority = ?, due_date = ?, due_time = ?, category = ?, estimated_minutes = ?, energy = ?, recurrence = ?, planned_date = ?, planned_start = ?, completed_at = ?, updated_at = ? WHERE id = ? AND user_id = ?`,
    merged.title,
    merged.description,
    merged.status,
    merged.priority,
    merged.dueDate,
    merged.dueTime,
    merged.category,
    merged.estimatedMinutes,
    merged.energy,
    merged.recurrence,
    merged.plannedDate,
    merged.plannedStart,
    completedAt,
    now,
    req.params.id,
    userId,
  );

  let nextTask: Task | null = null;
  if (existing.status !== 'done' && merged.status === 'done' && merged.recurrence !== 'none') {
    const nextId = randomUUID();
    const nextDue = nextDueDate(merged.dueDate, merged.recurrence, todayISO());
    run(
      `INSERT INTO tasks (id, user_id, title, description, status, priority, due_date, due_time, category, estimated_minutes, energy, recurrence, planned_date, planned_start, source, completed_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'todo', ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, NULL, ?, ?)`,
      nextId,
      userId,
      merged.title,
      merged.description,
      merged.priority,
      nextDue,
      merged.dueTime,
      merged.category,
      merged.estimatedMinutes,
      merged.energy,
      merged.recurrence,
      existing.source,
      now,
      now,
    );
    nextTask = mapTask(getOwnedTaskRow(userId, nextId));
  }

  res.json({ task: mapTask(getOwnedTaskRow(userId, req.params.id)), nextTask });
});

tasksRouter.delete('/:id', (req, res) => {
  const userId = req.user!.id;
  getOwnedTaskRow(userId, req.params.id);
  run('DELETE FROM tasks WHERE id = ? AND user_id = ?', req.params.id, userId);
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Notes
// ---------------------------------------------------------------------------

function getOwnedNoteRow(userId: string, id: string): Record<string, any> {
  const row = get('SELECT * FROM notes WHERE id = ? AND user_id = ?', id, userId);
  if (!row) throw new ApiError(404, 'NOT_FOUND', 'Note not found.');
  return row;
}

function assertTaskLink(userId: string, taskId: string | null | undefined): void {
  if (!taskId) return;
  const task = get('SELECT id FROM tasks WHERE id = ? AND user_id = ?', taskId, userId);
  if (!task) throw new ApiError(400, 'VALIDATION_ERROR', 'The linked task does not exist.');
}

notesRouter.get('/', (req, res) => {
  const rows = all('SELECT * FROM notes WHERE user_id = ? ORDER BY pinned DESC, updated_at DESC', req.user!.id);
  res.json({ notes: rows.map(mapNote) });
});

notesRouter.post('/', (req, res) => {
  const userId = req.user!.id;
  const data = parseWith(noteCreateSchema, req.body);
  assertTaskLink(userId, data.taskId);
  const id = randomUUID();
  const now = isoNow();
  run(
    `INSERT INTO notes (id, user_id, title, content, category, tags, pinned, task_id, summary, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
    id,
    userId,
    data.title,
    data.content ?? '',
    data.category ?? 'General',
    JSON.stringify(data.tags ?? []),
    data.pinned ? 1 : 0,
    data.taskId ?? null,
    now,
    now,
  );
  res.status(201).json({ note: mapNote(getOwnedNoteRow(userId, id)) });
});

notesRouter.put('/:id', (req, res) => {
  const userId = req.user!.id;
  const existing = getOwnedNoteRow(userId, req.params.id);
  const data = parseWith(noteUpdateSchema, req.body);
  if (data.taskId !== undefined) assertTaskLink(userId, data.taskId);
  const now = isoNow();
  run(
    `UPDATE notes SET title = ?, content = ?, category = ?, tags = ?, pinned = ?, task_id = ?, updated_at = ? WHERE id = ? AND user_id = ?`,
    data.title ?? existing.title,
    data.content ?? existing.content,
    data.category ?? existing.category,
    data.tags !== undefined ? JSON.stringify(data.tags) : existing.tags,
    data.pinned !== undefined ? (data.pinned ? 1 : 0) : existing.pinned,
    data.taskId !== undefined ? data.taskId : existing.task_id,
    now,
    req.params.id,
    userId,
  );
  res.json({ note: mapNote(getOwnedNoteRow(userId, req.params.id)) });
});

notesRouter.delete('/:id', (req, res) => {
  const userId = req.user!.id;
  getOwnedNoteRow(userId, req.params.id);
  run('DELETE FROM notes WHERE id = ? AND user_id = ?', req.params.id, userId);
  res.json({ ok: true });
});
