import type { ZodType } from 'zod';

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function parseWith<T>(schema: ZodType<T>, data: unknown, message = 'Please check the highlighted fields.'): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    const first = result.error.issues[0];
    const detail = first ? `${first.path.join('.') ? `${first.path.join('.')}: ` : ''}${first.message}` : message;
    throw new ApiError(400, 'VALIDATION_ERROR', detail, result.error.issues);
  }
  return result.data;
}

export function requireDateParam(value: unknown, fallback: string, name = 'date'): string {
  if (value === undefined || value === '') return fallback;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new ApiError(400, 'VALIDATION_ERROR', `${name} must use YYYY-MM-DD format.`);
  }
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) {
    throw new ApiError(400, 'VALIDATION_ERROR', `${name} is not a real date.`);
  }
  return value;
}
