import type { AiStatus } from '../shared/types';
import { ApiError } from './errors';

interface ProviderPreset {
  label: string;
  baseUrl: string;
  model: string;
  requiresKey: boolean;
}

const PROVIDERS: Record<string, ProviderPreset> = {
  openai: { label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', requiresKey: true },
  openrouter: {
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'openai/gpt-4o-mini',
    requiresKey: true,
  },
  groq: { label: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile', requiresKey: true },
  ollama: { label: 'Ollama (local)', baseUrl: 'http://127.0.0.1:11434/v1', model: 'llama3.2', requiresKey: false },
  custom: { label: 'Custom OpenAI-compatible endpoint', baseUrl: '', model: '', requiresKey: false },
};

function resolveProvider(): string {
  const explicit = process.env.AI_PROVIDER?.trim().toLowerCase();
  if (explicit) return explicit;
  if ((process.env.AI_BASE_URL?.trim() || process.env.AI_MODEL?.trim()) && !process.env.AI_API_KEY?.trim()) return 'custom';
  return 'openai';
}

export function getAiStatus(): AiStatus {
  const provider = resolveProvider();
  const preset = PROVIDERS[provider];
  const keyConfigured = Boolean(process.env.AI_API_KEY?.trim());
  const baseUrl = (process.env.AI_BASE_URL?.trim() || preset?.baseUrl || '').replace(/\/+$/, '');
  const model = process.env.AI_MODEL?.trim() || preset?.model || '';
  const requiresKey = preset?.requiresKey ?? true;

  if (!preset) {
    return {
      configured: false,
      provider,
      model,
      baseUrl,
      keyConfigured,
      requiresKey,
      reason: `Unsupported AI_PROVIDER "${provider}". Use openai, openrouter, groq, ollama or custom.`,
      demo: true,
    };
  }

  let reason = '';
  if (!baseUrl || !/^https?:\/\//i.test(baseUrl)) reason = 'AI_BASE_URL is missing or is not an http(s) URL.';
  else if (!model) reason = 'AI_MODEL is not set.';
  else if (requiresKey && !keyConfigured) reason = 'AI_API_KEY is not set.';
  const configured = reason === '';

  return {
    configured,
    provider,
    model,
    baseUrl,
    keyConfigured,
    requiresKey,
    reason: configured ? 'AI model is configured on the server.' : reason,
    demo: !configured,
  };
}

export interface ChatTurn {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatOptions {
  json?: boolean;
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
}

function sanitize(text: string, secret: string): string {
  let out = text.replace(/\s+/g, ' ').trim();
  if (secret) out = out.split(secret).join('[redacted]');
  return out.slice(0, 400);
}

function contentToText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part === 'string' ? part : typeof part?.text === 'string' ? part.text : ''))
      .join('');
  }
  return '';
}

export async function callChat(messages: ChatTurn[], options: ChatOptions = {}): Promise<string> {
  const status = getAiStatus();
  if (!status.configured) {
    throw new ApiError(503, 'AI_NOT_CONFIGURED', status.reason || 'No AI model is configured.');
  }
  const apiKey = process.env.AI_API_KEY?.trim() || '';

  const attempt = async (useJsonMode: boolean): Promise<{ ok: boolean; status: number; text: string }> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 60_000);
    try {
      const body: Record<string, unknown> = {
        model: status.model,
        messages,
        temperature: options.temperature ?? 0.4,
        max_tokens: options.maxTokens ?? 1400,
      };
      if (useJsonMode) body.response_format = { type: 'json_object' };
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
      if (status.provider === 'openrouter') {
        headers['HTTP-Referer'] = process.env.APP_ORIGIN || 'http://localhost:5173';
        headers['X-Title'] = 'LIFELINE';
      }
      const response = await fetch(`${status.baseUrl}/chat/completions`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      const raw = await response.text();
      return { ok: response.ok, status: response.status, text: raw };
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw new ApiError(504, 'AI_TIMEOUT', 'The AI provider did not respond in time. Try again.');
      }
      throw new ApiError(502, 'AI_UNREACHABLE', 'Could not reach the AI provider. Check AI_BASE_URL and that the server is running.');
    } finally {
      clearTimeout(timer);
    }
  };

  let result = await attempt(Boolean(options.json));
  if (!result.ok && options.json && (result.status === 400 || result.status === 422)) {
    const lower = result.text.toLowerCase();
    if (lower.includes('response_format') || lower.includes('json_object') || lower.includes('json mode')) {
      result = await attempt(false);
    }
  }

  if (!result.ok) {
    let detail = result.text;
    try {
      const parsed = JSON.parse(result.text);
      detail = parsed?.error?.message || parsed?.message || result.text;
    } catch {
      // Keep the raw response body as the detail.
    }
    detail = sanitize(String(detail || 'Unknown provider error'), apiKey);
    if (result.status === 401 || result.status === 403) {
      throw new ApiError(502, 'AI_AUTH_FAILED', `The AI provider rejected the API key. ${detail}`);
    }
    if (result.status === 429) {
      throw new ApiError(502, 'AI_RATE_LIMIT', 'The AI provider is rate limiting requests. Wait a moment and try again.');
    }
    throw new ApiError(502, 'AI_REQUEST_FAILED', `The AI provider returned an error (${result.status}). ${detail}`);
  }

  let parsed: any;
  try {
    parsed = JSON.parse(result.text);
  } catch {
    throw new ApiError(502, 'AI_BAD_RESPONSE', 'The AI provider returned a response LIFELINE could not read.');
  }
  const text = contentToText(parsed?.choices?.[0]?.message?.content).trim();
  if (!text) throw new ApiError(502, 'AI_EMPTY_RESPONSE', 'The AI provider returned an empty response.');
  return text;
}

export function extractJson<T = any>(raw: string): T {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const first = cleaned.indexOf('{');
    const last = cleaned.lastIndexOf('}');
    if (first >= 0 && last > first) {
      try {
        return JSON.parse(cleaned.slice(first, last + 1)) as T;
      } catch {
        // Fall through to the error below.
      }
    }
    throw new ApiError(502, 'AI_BAD_JSON', 'The AI response was not valid JSON. Try again.');
  }
}

export function aiProviderLabel(provider: string): string {
  return PROVIDERS[provider]?.label || provider;
}
