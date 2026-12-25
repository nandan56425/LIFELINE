import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  Budget,
  Decision,
  DocumentRecord,
  Habit,
  Note,
  Settings,
  Task,
  Transaction,
  User,
} from '../shared/types';
import { isoNow } from './dates';
import { hashPassword, safeJsonParse } from './security';

const dataDir = path.resolve(process.env.LIFELINE_DATA_DIR || path.join(process.cwd(), 'data'));
export const UPLOADS_DIR = path.resolve(process.env.LIFELINE_UPLOADS_DIR || path.join(dataDir, 'uploads'));
const dbPath = path.resolve(process.env.LIFELINE_DB_PATH || path.join(dataDir, 'lifeline.db'));

fs.mkdirSync(path.dirname(dbPath), { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

export const db = new DatabaseSync(dbPath);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 4000;');

export const DEMO_USER_ID = 'demo-user-0001';
export const DEMO_EMAIL = 'demo@lifeline.app';

type SqlValue = string | number | null | bigint | Uint8Array;

export function run(sql: string, ...params: unknown[]) {
  return db.prepare(sql).run(...(params as SqlValue[]));
}

export function get<T = Record<string, any>>(sql: string, ...params: unknown[]): T | undefined {
  return db.prepare(sql).get(...(params as SqlValue[])) as T | undefined;
}

export function all<T = Record<string, any>>(sql: string, ...params: unknown[]): T[] {
  return db.prepare(sql).all(...(params as SqlValue[])) as T[];
}

export function transaction<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function initSchema(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

    CREATE TABLE IF NOT EXISTS settings (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      work_start TEXT NOT NULL DEFAULT '08:30',
      work_end TEXT NOT NULL DEFAULT '17:30',
      energy_morning INTEGER NOT NULL DEFAULT 4,
      energy_afternoon INTEGER NOT NULL DEFAULT 3,
      energy_evening INTEGER NOT NULL DEFAULT 2,
      daily_focus_minutes INTEGER NOT NULL DEFAULT 300,
      currency TEXT NOT NULL DEFAULT 'INR'
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'todo',
      priority TEXT NOT NULL DEFAULT 'medium',
      due_date TEXT,
      due_time TEXT,
      category TEXT NOT NULL DEFAULT 'General',
      estimated_minutes INTEGER NOT NULL DEFAULT 30,
      energy TEXT NOT NULL DEFAULT 'light',
      recurrence TEXT NOT NULL DEFAULT 'none',
      planned_date TEXT,
      planned_start TEXT,
      source TEXT NOT NULL DEFAULT 'manual',
      completed_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_tasks_user ON tasks(user_id);
    CREATE INDEX IF NOT EXISTS idx_tasks_due ON tasks(user_id, due_date);

    CREATE TABLE IF NOT EXISTS notes (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      content TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'General',
      tags TEXT NOT NULL DEFAULT '[]',
      pinned INTEGER NOT NULL DEFAULT 0,
      task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL,
      summary TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_notes_user ON notes(user_id);

    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      amount_cents INTEGER NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      date TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_tx_user_date ON transactions(user_id, date);

    CREATE TABLE IF NOT EXISTS budgets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category TEXT NOT NULL,
      monthly_limit_cents INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(user_id, category)
    );

    CREATE TABLE IF NOT EXISTS habits (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      icon TEXT NOT NULL DEFAULT 'CircleCheck',
      color TEXT NOT NULL DEFAULT 'accent',
      target_per_week INTEGER NOT NULL DEFAULT 7,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS habit_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      habit_id TEXT NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(habit_id, date)
    );
    CREATE INDEX IF NOT EXISTS idx_habit_logs_user ON habit_logs(user_id, date);

    CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      file_path TEXT NOT NULL,
      original_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size INTEGER NOT NULL,
      text_content TEXT NOT NULL DEFAULT '',
      summary TEXT,
      key_points TEXT NOT NULL DEFAULT '[]',
      action_items TEXT NOT NULL DEFAULT '[]',
      analysis_mode TEXT NOT NULL DEFAULT 'local',
      status TEXT NOT NULL DEFAULT 'processed',
      extraction_note TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_docs_user ON documents(user_id);

    CREATE TABLE IF NOT EXISTS decisions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      context TEXT NOT NULL DEFAULT '',
      options TEXT NOT NULL DEFAULT '[]',
      criteria TEXT NOT NULL DEFAULT '[]',
      scores TEXT NOT NULL DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'open',
      chosen_option_id TEXT,
      review_date TEXT,
      outcome_notes TEXT NOT NULL DEFAULT '',
      decided_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_decisions_user ON decisions(user_id);

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      link TEXT,
      is_read INTEGER NOT NULL DEFAULT 0,
      dedupe_key TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(user_id, dedupe_key)
    );
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at);

    CREATE TABLE IF NOT EXISTS ai_messages (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      demo INTEGER NOT NULL DEFAULT 0,
      meta TEXT NOT NULL DEFAULT '{}',
      actions_applied INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_ai_messages_user ON ai_messages(user_id, created_at);

    CREATE TABLE IF NOT EXISTS briefings (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      content TEXT NOT NULL,
      mode TEXT NOT NULL DEFAULT 'local',
      generated_at TEXT NOT NULL,
      PRIMARY KEY (user_id, date)
    );
  `);

  // v1 migration: switch the old USD default to Indian rupees (INR) and rescale the
  // demo ledger, which was written in dollar-sized amounts, to realistic rupee amounts.
  const version = get<{ user_version: number }>('PRAGMA user_version')?.user_version ?? 0;
  if (version < 1) {
    transaction(() => {
      run(`UPDATE settings SET currency = 'INR' WHERE currency = 'USD'`);
      run(`UPDATE transactions SET amount_cents = amount_cents * 10 WHERE user_id = ?`, DEMO_USER_ID);
      run(`UPDATE budgets SET monthly_limit_cents = monthly_limit_cents * 10 WHERE user_id = ?`, DEMO_USER_ID);
      db.exec('PRAGMA user_version = 1');
    });
  }
  // v2 migration: drop cached briefings and notifications that hold dollar-formatted
  // money text so they are regenerated with the workspace currency.
  if (version < 2) {
    transaction(() => {
      run(`DELETE FROM briefings WHERE content LIKE '%$%'`);
      run(`DELETE FROM notifications WHERE body LIKE '%$%' OR title LIKE '%$%'`);
      db.exec('PRAGMA user_version = 2');
    });
  }
}

export function mapUser(r: Record<string, any>): User {
  return { id: r.id, name: r.name, email: r.email, isDemo: Boolean(r.is_demo), createdAt: r.created_at };
}

export function mapSettings(r: Record<string, any> | undefined): Settings {
  return {
    workStart: r?.work_start ?? '08:30',
    workEnd: r?.work_end ?? '17:30',
    energyMorning: r?.energy_morning ?? 4,
    energyAfternoon: r?.energy_afternoon ?? 3,
    energyEvening: r?.energy_evening ?? 2,
    dailyFocusMinutes: r?.daily_focus_minutes ?? 300,
    currency: r?.currency ?? 'INR',
  };
}

export function mapTask(r: Record<string, any>): Task {
  return {
    id: r.id,
    title: r.title,
    description: r.description ?? '',
    status: r.status,
    priority: r.priority,
    dueDate: r.due_date ?? null,
    dueTime: r.due_time ?? null,
    category: r.category,
    estimatedMinutes: r.estimated_minutes,
    energy: r.energy,
    recurrence: r.recurrence,
    plannedDate: r.planned_date ?? null,
    plannedStart: r.planned_start ?? null,
    source: r.source,
    completedAt: r.completed_at ?? null,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export function mapNote(r: Record<string, any>): Note {
  return {
    id: r.id,
    title: r.title,
    content: r.content ?? '',
    category: r.category,
    tags: safeJsonParse<string[]>(r.tags, []),
    pinned: Boolean(r.pinned),
    taskId: r.task_id ?? null,
    summary: r.summary ?? null,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export function mapTransaction(r: Record<string, any>): Transaction {
  return {
    id: r.id,
    type: r.type,
    amountCents: r.amount_cents,
    category: r.category,
    description: r.description ?? '',
    date: r.date,
    createdAt: r.created_at,
  };
}

export function mapBudget(r: Record<string, any>): Budget {
  return { id: r.id, category: r.category, monthlyLimitCents: r.monthly_limit_cents };
}

export function mapDocument(r: Record<string, any>): DocumentRecord {
  return {
    id: r.id,
    originalName: r.original_name,
    mimeType: r.mime_type,
    size: r.size,
    textContent: r.text_content ?? '',
    summary: r.summary ?? null,
    keyPoints: safeJsonParse<string[]>(r.key_points, []),
    actionItems: safeJsonParse<string[]>(r.action_items, []),
    analysisMode: r.analysis_mode === 'ai' ? 'ai' : 'local',
    status: r.status === 'failed' ? 'failed' : 'processed',
    extractionNote: r.extraction_note ?? null,
    createdAt: r.created_at,
  };
}

export function mapDecision(r: Record<string, any>): Decision {
  return {
    id: r.id,
    title: r.title,
    context: r.context ?? '',
    options: safeJsonParse(r.options, []),
    criteria: safeJsonParse(r.criteria, []),
    scores: safeJsonParse(r.scores, {}),
    status: r.status === 'decided' ? 'decided' : 'open',
    chosenOptionId: r.chosen_option_id ?? null,
    reviewDate: r.review_date ?? null,
    outcomeNotes: r.outcome_notes ?? '',
    decidedAt: r.decided_at ?? null,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export function mapHabit(r: Record<string, any>, logs: string[], currentStreak: number, longestStreak: number): Habit {
  return {
    id: r.id,
    name: r.name,
    icon: r.icon,
    color: r.color,
    targetPerWeek: r.target_per_week,
    createdAt: r.created_at,
    logs,
    currentStreak,
    longestStreak,
  };
}

export function getUserById(id: string): User | undefined {
  const row = get('SELECT * FROM users WHERE id = ?', id);
  return row ? mapUser(row) : undefined;
}

export function getSettings(userId: string): Settings {
  let row = get('SELECT * FROM settings WHERE user_id = ?', userId);
  if (!row) {
    insertDefaultSettings(userId);
    row = get('SELECT * FROM settings WHERE user_id = ?', userId);
  }
  return mapSettings(row);
}

export function insertDefaultSettings(userId: string): void {
  run(
    `INSERT OR IGNORE INTO settings (user_id, work_start, work_end, energy_morning, energy_afternoon, energy_evening, daily_focus_minutes, currency)
     VALUES (?, '08:30', '17:30', 4, 3, 2, 300, 'INR')`,
    userId,
  );
}

export function createUser(name: string, email: string, password: string, isDemo = false): User {
  const id = randomUUID();
  const createdAt = isoNow();
  transaction(() => {
    run(
      'INSERT INTO users (id, name, email, password_hash, is_demo, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      id,
      name,
      email,
      hashPassword(password),
      isDemo ? 1 : 0,
      createdAt,
    );
    insertDefaultSettings(id);
  });
  return { id, name, email, isDemo, createdAt };
}
