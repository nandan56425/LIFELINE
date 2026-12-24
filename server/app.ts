import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import fs from 'node:fs';
import path from 'node:path';
import { error } from 'node:console';
import { requireAuth } from './auth';
import { db, get, initSchema } from './db';
import { ApiError } from './errors';
import { ensureDemoUser } from './seed';
import { assistantRouter } from './routes/assistant';
import { authRouter } from './routes/auth';
import { decisionsRouter } from './routes/decisions';
import { documentsRouter } from './routes/documents';
import { lifeRouter } from './routes/life';
import { overviewRouter } from './routes/overview';
import { notesRouter, tasksRouter } from './routes/tasks';

initSchema();
ensureDemoUser();

export function createApp() {
  const app = express();
  const isProd = process.env.NODE_ENV === 'production';

  app.disable('x-powered-by');
  app.use(
    helmet({
      contentSecurityPolicy: isProd
        ? {
            directives: {
              defaultSrc: ["'self'"],
              scriptSrc: ["'self'"],
              styleSrc: ["'self'", "'unsafe-inline'"],
              imgSrc: ["'self'", 'data:', 'blob:'],
              fontSrc: ["'self'", 'data:'],
              connectSrc: ["'self'"],
              objectSrc: ["'none'"],
              baseUri: ["'self'"],
              formAction: ["'self'"],
              frameAncestors: ["'none'"],
            },
          }
        : false,
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: 'same-origin' },
    }),
  );
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    const row = get<{ ok: number }>('SELECT 1 AS ok');
    res.json({ ok: true, database: row?.ok === 1, time: new Date().toISOString() });
  });

  app.use('/api/auth', authRouter);

  // Every route below this line requires a valid session.
  app.use('/api', requireAuth);
  app.use('/api/tasks', tasksRouter);
  app.use('/api/notes', notesRouter);
  app.use('/api/documents', documentsRouter);
  app.use('/api', lifeRouter);
  app.use('/api', assistantRouter);
  app.use('/api', decisionsRouter);
  app.use('/api', overviewRouter);

  app.use('/api', (_req, _res, next) => {
    next(new ApiError(404, 'NOT_FOUND', 'API route not found.'));
  });

  if (isProd) {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir, { index: false, maxAge: '1h' }));
      app.get(/^\/(?!api(?:\/|$)).*/, (_req, res) => {
        // Use a root-relative path so the SPA fallback also works when the project
        // directory itself contains dot-prefixed segments such as ~/.config.
        res.sendFile('index.html', { root: distDir });
      });
    }
  }

  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    if (err instanceof ApiError) {
      res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
      return;
    }
    const anyErr = err as { name?: string; code?: string; type?: string; status?: number };
    if (anyErr?.name === 'MulterError') {
      const message =
        anyErr.code === 'LIMIT_FILE_SIZE'
          ? 'Files must be 10 MB or smaller.'
          : 'The upload could not be accepted. Send one file at a time.';
      res.status(anyErr.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ error: { code: anyErr.code || 'UPLOAD_ERROR', message } });
      return;
    }
    if (anyErr?.type === 'entity.too.large') {
      res.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'The request body is too large.' } });
      return;
    }
    if (anyErr?.type === 'entity.parse.failed') {
      res.status(400).json({ error: { code: 'INVALID_JSON', message: 'The request body must be valid JSON.' } });
      return;
    }
    error(`[lifeline] unhandled error on ${req.method} ${req.path}:`, err);
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Something went wrong on the server. Please try again.' } });
  });

  return app;
}

export { db };
