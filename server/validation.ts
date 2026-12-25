import { z } from 'zod';
import { isValidDateString, isValidTimeString } from './dates';

export const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format.')
  .refine(isValidDateString, 'This date does not exist.');

export const timeString = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM (24-hour) format.')
  .refine(isValidTimeString, 'This time does not exist.');

export const priorityEnum = z.enum(['low', 'medium', 'high', 'urgent']);
export const statusEnum = z.enum(['todo', 'in_progress', 'done']);
export const energyEnum = z.enum(['deep', 'light', 'admin']);
export const recurrenceEnum = z.enum(['none', 'daily', 'weekly', 'monthly']);
export const sourceEnum = z.enum(['manual', 'ai', 'document', 'decision', 'lifeboat', 'demo']);

export const taskCreateSchema = z.object({
  title: z.string().trim().min(1, 'Title is required.').max(160, 'Keep the title under 160 characters.'),
  description: z.string().max(5000, 'Keep the description under 5,000 characters.').optional(),
  status: statusEnum.optional(),
  priority: priorityEnum.optional(),
  dueDate: dateString.nullable().optional(),
  dueTime: timeString.nullable().optional(),
  category: z.string().trim().min(1).max(40).optional(),
  estimatedMinutes: z.number().int().min(5, 'Use at least 5 minutes.').max(600, 'Use 600 minutes or less.').optional(),
  energy: energyEnum.optional(),
  recurrence: recurrenceEnum.optional(),
  plannedDate: dateString.nullable().optional(),
  plannedStart: timeString.nullable().optional(),
  source: sourceEnum.optional(),
});

export const taskUpdateSchema = taskCreateSchema.partial();

export const noteCreateSchema = z.object({
  title: z.string().trim().min(1, 'Title is required.').max(160, 'Keep the title under 160 characters.'),
  content: z.string().max(60_000, 'Keep notes under 60,000 characters.').optional(),
  category: z.string().trim().min(1).max(40).optional(),
  tags: z.array(z.string().trim().min(1).max(24)).max(12).optional(),
  pinned: z.boolean().optional(),
  taskId: z.string().nullable().optional(),
});

export const noteUpdateSchema = noteCreateSchema.partial();

export const settingsSchema = z.object({
  workStart: timeString.optional(),
  workEnd: timeString.optional(),
  energyMorning: z.number().int().min(1).max(5).optional(),
  energyAfternoon: z.number().int().min(1).max(5).optional(),
  energyEvening: z.number().int().min(1).max(5).optional(),
  dailyFocusMinutes: z.number().int().min(30, 'Use at least 30 minutes.').max(720, 'Use 720 minutes or less.').optional(),
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, 'Use a 3-letter currency code, for example INR.').optional(),
});

export const transactionSchema = z.object({
  type: z.enum(['income', 'expense']),
  amountCents: z.number().int().min(1, 'Amount must be more than zero.').max(100_000_000_000),
  category: z.string().trim().min(1, 'Category is required.').max(40),
  description: z.string().trim().max(160, 'Keep the description under 160 characters.').optional(),
  date: dateString,
});

export const transactionUpdateSchema = transactionSchema.partial();

export const budgetSchema = z.object({
  category: z.string().trim().min(1, 'Category is required.').max(40),
  monthlyLimitCents: z.number().int().min(1, 'Budget must be more than zero.').max(100_000_000_000),
});

export const habitCreateSchema = z.object({
  name: z.string().trim().min(1, 'Habit name is required.').max(80),
  icon: z.string().trim().max(30).optional(),
  color: z.enum(['accent', 'coral', 'info', 'violet', 'warning', 'success']).optional(),
  targetPerWeek: z.number().int().min(1).max(7).optional(),
});

export const habitUpdateSchema = habitCreateSchema.partial();

export const decisionOptionSchema = z.object({
  id: z.string().min(1).max(60),
  name: z.string().trim().min(1, 'Every option needs a name.').max(120),
  notes: z.string().max(500).optional(),
});
export const decisionCriterionSchema = z.object({
  id: z.string().min(1).max(60),
  name: z.string().trim().min(1, 'Every criterion needs a name.').max(100),
  weight: z.number().int().min(1, 'Weight must be at least 1.').max(5, 'Weight can be at most 5.'),
});
export const decisionSchema = z.object({
  title: z.string().trim().min(1, 'Title is required.').max(160),
  context: z.string().max(3000).optional(),
  options: z.array(decisionOptionSchema).min(2, 'Add at least two options.').max(8, 'Use up to 8 options.'),
  criteria: z.array(decisionCriterionSchema).min(1, 'Add at least one criterion.').max(10, 'Use up to 10 criteria.'),
  scores: z.record(z.string(), z.record(z.string(), z.number().min(0).max(10))).optional(),
  reviewDate: dateString.nullable().optional(),
});
