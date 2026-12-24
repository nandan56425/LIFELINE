import { Router } from 'express';
import { z } from 'zod';
import type { User } from '../../shared/types';
import { createSession, destroySession, requireAuth } from '../auth';
import { DEMO_EMAIL, DEMO_USER_ID, createUser, get, getUserById, mapUser, run } from '../db';
import { ApiError, parseWith } from '../errors';
import { insertNotification } from '../notifications';
import { ensureDemoUser } from '../seed';
import { hashPassword, rateLimit, verifyPassword } from '../security';

export const authRouter = Router();
const DUMMY_HASH = hashPassword('lifeline-dummy-password');

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Enter your name (at least 2 characters).').max(60, 'Keep your name under 60 characters.'),
  email: z.string().trim().toLowerCase().email('Enter a valid email address.').max(200),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .max(128, 'Password is too long.')
    .refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v), 'Use at least one letter and one number.'),
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address.').max(200),
  password: z.string().min(1, 'Enter your password.').max(128),
});

const profileSchema = z.object({
  name: z.string().trim().min(2, 'Enter your name (at least 2 characters).').max(60, 'Keep your name under 60 characters.'),
});

function clientKey(req: { ip?: string }, scope: string): string {
  return `${scope}:${req.ip || 'local'}`;
}

authRouter.post('/register', (req, res) => {
  const limit = rateLimit(clientKey(req, 'register'), 10, 60 * 60 * 1000);
  if (!limit.allowed) throw new ApiError(429, 'RATE_LIMITED', 'Too many sign-up attempts. Try again later.');
  const data = parseWith(registerSchema, req.body);
  const existing = get('SELECT id FROM users WHERE email = ?', data.email);
  if (existing) throw new ApiError(409, 'EMAIL_IN_USE', 'An account with this email already exists.');
  const user = createUser(data.name, data.email, data.password, false);
  insertNotification(
    user.id,
    'system',
    'Welcome to LIFELINE',
    'Start with one task. Then open the Assistant or Planner to shape your day.',
    '/tasks?new=1',
    `welcome:${user.id}`,
  );
  createSession(res, user.id);
  res.status(201).json({ user });
});

authRouter.post('/login', (req, res) => {
  const limit = rateLimit(clientKey(req, 'login'), 20, 10 * 60 * 1000);
  if (!limit.allowed) throw new ApiError(429, 'RATE_LIMITED', 'Too many sign-in attempts. Wait a few minutes and try again.');
  const data = parseWith(loginSchema, req.body);
  const row = get('SELECT * FROM users WHERE email = ?', data.email);
  const valid = verifyPassword(data.password, row?.password_hash ?? DUMMY_HASH);
  if (!row || !valid) throw new ApiError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
  createSession(res, row.id);
  res.json({ user: mapUser(row) });
});

authRouter.post('/demo', (req, res) => {
  const limit = rateLimit(clientKey(req, 'demo'), 60, 60 * 1000);
  if (!limit.allowed) throw new ApiError(429, 'RATE_LIMITED', 'Too many requests. Try again in a minute.');
  ensureDemoUser();
  const user = getUserById(DEMO_USER_ID);
  if (!user) throw new ApiError(500, 'DEMO_UNAVAILABLE', 'The demo workspace could not be prepared.');
  createSession(res, user.id);
  res.json({ user });
});

authRouter.post('/logout', (req, res) => {
  destroySession(req, res);
  res.json({ ok: true });
});

authRouter.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user as User, demoEmail: req.user?.isDemo ? DEMO_EMAIL : undefined });
});

authRouter.put('/profile', requireAuth, (req, res) => {
  const data = parseWith(profileSchema, req.body);
  run('UPDATE users SET name = ? WHERE id = ?', data.name, req.user!.id);
  res.json({ user: { ...req.user!, name: data.name } });
});
