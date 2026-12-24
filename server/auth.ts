import type { NextFunction, Request, Response } from 'express';
import { isoNow } from './dates';
import { get, getUserById, run } from './db';
import { ApiError } from './errors';
import { generateToken, hashToken, parseCookies } from './security';

export const SESSION_COOKIE = 'lifeline_session';
const SESSION_DAYS = 30;

function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.COOKIE_SECURE === 'true',
    path: '/',
    maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000,
  };
}

export function createSession(res: Response, userId: string): void {
  const token = generateToken();
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  run('DELETE FROM sessions WHERE expires_at <= ?', now.toISOString());
  run(
    'INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)',
    hashToken(token),
    userId,
    expires.toISOString(),
    now.toISOString(),
  );
  res.cookie(SESSION_COOKIE, token, cookieOptions());
}

export function destroySession(req: Request, res: Response): void {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[SESSION_COOKIE];
  if (token) run('DELETE FROM sessions WHERE token_hash = ?', hashToken(token));
  res.clearCookie(SESSION_COOKIE, { ...cookieOptions(), maxAge: undefined });
}

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[SESSION_COOKIE];
  if (!token) {
    next(new ApiError(401, 'UNAUTHENTICATED', 'Please sign in to continue.'));
    return;
  }
  const sessionHash = hashToken(token);
  const session = get<{ user_id: string; expires_at: string }>(
    'SELECT user_id, expires_at FROM sessions WHERE token_hash = ?',
    sessionHash,
  );
  if (!session || session.expires_at <= isoNow()) {
    if (session) run('DELETE FROM sessions WHERE token_hash = ?', sessionHash);
    next(new ApiError(401, 'UNAUTHENTICATED', 'Your session has expired. Please sign in again.'));
    return;
  }
  const user = getUserById(session.user_id);
  if (!user) {
    next(new ApiError(401, 'UNAUTHENTICATED', 'Please sign in to continue.'));
    return;
  }
  req.user = user;
  req.sessionHash = sessionHash;
  next();
}
