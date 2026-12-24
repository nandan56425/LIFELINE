import { Router } from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { DocumentRecord } from '../../shared/types';
import { callChat, extractJson } from '../ai';
import { UPLOADS_DIR, all, get, mapDocument, mapTask, run } from '../db';
import { isoNow } from '../dates';
import { ApiError, parseWith } from '../errors';
import { MAX_UPLOAD_BYTES, SUPPORTED_EXTENSIONS, DocumentExtractionError, extractDocumentText, getExtension, localAnalyze } from '../extract';
import { rateLimit } from '../security';

export const documentsRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 5 },
});

function getOwnedDocRow(userId: string, id: string): Record<string, any> {
  const row = get('SELECT * FROM documents WHERE id = ? AND user_id = ?', id, userId);
  if (!row) throw new ApiError(404, 'NOT_FOUND', 'Document not found.');
  return row;
}

documentsRouter.get('/', (req, res) => {
  const rows = all('SELECT * FROM documents WHERE user_id = ? ORDER BY created_at DESC', req.user!.id);
  res.json({ documents: rows.map((r) => ({ ...mapDocument(r), textContent: '' })) });
});

documentsRouter.post('/', upload.single('file'), async (req, res) => {
  const userId = req.user!.id;
  const file = req.file;
  if (!file) throw new ApiError(400, 'NO_FILE', 'Choose a file to upload.');
  const originalName = path.basename(file.originalname || 'document').slice(0, 200);
  const ext = getExtension(originalName);
  if (!SUPPORTED_EXTENSIONS.includes(ext)) {
    throw new ApiError(
      415,
      'UNSUPPORTED_FILE',
      `Unsupported file type ".${ext || '?'}". Upload a PDF, DOCX, TXT, Markdown, CSV or JSON file.`,
    );
  }
  if (file.size > MAX_UPLOAD_BYTES) throw new ApiError(413, 'FILE_TOO_LARGE', 'Files must be 10 MB or smaller.');

  let extracted: { text: string; note: string | null };
  try {
    extracted = await extractDocumentText(originalName, file.buffer);
  } catch (error) {
    if (error instanceof DocumentExtractionError) {
      throw new ApiError(422, 'EXTRACTION_FAILED', error.message);
    }
    throw error;
  }

  const local = localAnalyze(extracted.text, originalName);
  const id = randomUUID();
  const storedName = `${id}.${ext}`;
  const fullPath = path.join(UPLOADS_DIR, storedName);
  fs.writeFileSync(fullPath, file.buffer, { mode: 0o600 });
  try {
    run(
      `INSERT INTO documents (id, user_id, file_path, original_name, mime_type, size, text_content, summary, key_points, action_items, analysis_mode, status, extraction_note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'local', 'processed', ?, ?)`,
      id,
      userId,
      storedName,
      originalName,
      file.mimetype || 'application/octet-stream',
      file.size,
      extracted.text,
      local.summary,
      JSON.stringify(local.keyPoints),
      JSON.stringify(local.actionItems),
      extracted.note,
      isoNow(),
    );
  } catch (error) {
    fs.rmSync(fullPath, { force: true });
    throw error;
  }
  res.status(201).json({ document: mapDocument(getOwnedDocRow(userId, id)) });
});

documentsRouter.get('/:id', (req, res) => {
  res.json({ document: mapDocument(getOwnedDocRow(req.user!.id, req.params.id)) });
});

documentsRouter.delete('/:id', (req, res) => {
  const userId = req.user!.id;
  const row = getOwnedDocRow(userId, req.params.id);
  const fullPath = path.resolve(UPLOADS_DIR, row.file_path);
  if (fullPath.startsWith(UPLOADS_DIR + path.sep)) {
    try {
      fs.rmSync(fullPath, { force: true });
    } catch {
      // The database record should still be removed if the file is already gone.
    }
  }
  run('DELETE FROM documents WHERE id = ? AND user_id = ?', req.params.id, userId);
  res.json({ ok: true });
});

const aiAnalysisSchema = z.object({
  summary: z.string().trim().min(1).max(3000),
  key_points: z.array(z.string().trim().min(1).max(400)).max(10).optional(),
  action_items: z.array(z.string().trim().min(1).max(240)).max(12).optional(),
});

documentsRouter.post('/:id/analyze', async (req, res) => {
  const userId = req.user!.id;
  const row = getOwnedDocRow(userId, req.params.id);
  const limit = rateLimit(`doc-ai:${userId}`, 20, 60 * 1000);
  if (!limit.allowed) throw new ApiError(429, 'RATE_LIMITED', 'Too many AI requests. Wait a minute and try again.');
  if (!row.text_content || !String(row.text_content).trim()) {
    throw new ApiError(400, 'NO_TEXT', 'This document has no extractable text to analyze.');
  }
  const excerpt = String(row.text_content).slice(0, 24_000);
  const raw = await callChat(
    [
      {
        role: 'system',
        content:
          'You analyze documents for a personal command centre. Use only facts present in the document. Return a single JSON object with keys: "summary" (string, 3 to 5 concise sentences), "key_points" (array of up to 6 short strings), and "action_items" (array of up to 8 short imperative strings; include only actions supported by the document). Do not wrap the JSON in markdown.',
      },
      {
        role: 'user',
        content: `Document name: ${row.original_name}\n\nDocument text:\n${excerpt}`,
      },
    ],
    { json: true, maxTokens: 1000, temperature: 0.2 },
  );
  const parsed = parseWith(aiAnalysisSchema, extractJson(raw));
  const summary = parsed.summary.slice(0, 2000);
  const keyPoints = (parsed.key_points ?? []).slice(0, 6);
  const actionItems = (parsed.action_items ?? []).slice(0, 8);
  run(
    `UPDATE documents SET summary = ?, key_points = ?, action_items = ?, analysis_mode = 'ai' WHERE id = ? AND user_id = ?`,
    summary,
    JSON.stringify(keyPoints),
    JSON.stringify(actionItems),
    req.params.id,
    userId,
  );
  const updated: DocumentRecord = mapDocument(getOwnedDocRow(userId, req.params.id));
  res.json({ document: updated });
});

documentsRouter.post('/:id/actions/:index/task', (req, res) => {
  const userId = req.user!.id;
  const row = getOwnedDocRow(userId, req.params.id);
  const index = Number.parseInt(req.params.index, 10);
  let actionItems: string[] = [];
  try {
    actionItems = JSON.parse(row.action_items || '[]');
  } catch {
    actionItems = [];
  }
  if (!Number.isInteger(index) || index < 0 || index >= actionItems.length) {
    throw new ApiError(404, 'NOT_FOUND', 'Action item not found. Re-analyze the document if it changed.');
  }
  const actionText = String(actionItems[index]).trim();
  if (!actionText) throw new ApiError(400, 'VALIDATION_ERROR', 'This action item is empty.');
  const sourceKey = `document:${req.params.id}:${index}`;
  const existing = get('SELECT * FROM tasks WHERE user_id = ? AND source = ?', userId, sourceKey);
  if (existing) {
    res.json({ task: mapTask(existing), alreadyCreated: true });
    return;
  }
  const id = randomUUID();
  const now = isoNow();
  run(
    `INSERT INTO tasks (id, user_id, title, description, status, priority, due_date, due_time, category, estimated_minutes, energy, recurrence, planned_date, planned_start, source, completed_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'todo', 'medium', NULL, NULL, 'Documents', 30, 'light', 'none', NULL, NULL, ?, NULL, ?, ?)`,
    id,
    userId,
    actionText.slice(0, 160),
    `Created from the document “${row.original_name}”.\n\n${actionText}`,
    sourceKey,
    now,
    now,
  );
  res.status(201).json({ task: mapTask(get('SELECT * FROM tasks WHERE id = ?', id)!), alreadyCreated: false });
});
