import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Coffee,
  Copy,
  Info,
  Loader2,
  Lock,
  LogOut,
  Moon,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Sun,
  type LucideIcon,
} from 'lucide-react';
import type { AiStatus, Settings } from '../../shared/types';
import { PageHeader } from '../components/ui/PageHeader';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import { cn, errorMessage, formatMinutes, initials } from '../lib/format';

const ENERGY_LEVELS: Record<number, string> = {
  1: 'Drained',
  2: 'Low',
  3: 'Steady',
  4: 'Good',
  5: 'Peak',
};

const ENERGY_ROWS: Array<{ key: 'energyMorning' | 'energyAfternoon' | 'energyEvening'; label: string; hint: string; icon: LucideIcon; tile: string }> = [
  { key: 'energyMorning', label: 'Morning', hint: 'Before noon', icon: Sun, tile: 'icon-tile-warning' },
  { key: 'energyAfternoon', label: 'Afternoon', hint: 'Noon to 5 pm', icon: Coffee, tile: 'icon-tile-info' },
  { key: 'energyEvening', label: 'Evening', hint: 'After 5 pm', icon: Moon, tile: 'icon-tile-violet' },
];

const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'CAD', 'AUD', 'JPY', 'SGD', 'AED', 'ZAR', 'NGN', 'KES'];
const CURRENCY_LABELS: Record<string, string> = { INR: 'INR — Indian rupee (₹)' };

const AI_TABS: Array<{ id: string; label: string; snippet: string }> = [
  {
    id: 'openai',
    label: 'OpenAI',
    snippet: ['AI_PROVIDER=openai', 'AI_API_KEY=sk-your-key-here', 'AI_MODEL=gpt-4o-mini'].join('\n'),
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    snippet: ['AI_PROVIDER=openrouter', 'AI_API_KEY=sk-or-your-key-here', 'AI_MODEL=openai/gpt-4o-mini'].join('\n'),
  },
  {
    id: 'groq',
    label: 'Groq',
    snippet: ['AI_PROVIDER=groq', 'AI_API_KEY=gsk_your-key-here', 'AI_MODEL=llama-3.3-70b-versatile'].join('\n'),
  },
  {
    id: 'ollama',
    label: 'Ollama (local)',
    snippet: ['AI_PROVIDER=ollama', '# No API key is needed for local Ollama', 'AI_MODEL=llama3.2', 'AI_BASE_URL=http://127.0.0.1:11434/v1'].join('\n'),
  },
  {
    id: 'custom',
    label: 'Custom endpoint',
    snippet: ['AI_PROVIDER=custom', 'AI_API_KEY=your-key-if-required', 'AI_BASE_URL=https://your-endpoint.example/v1', 'AI_MODEL=your-model-name'].join('\n'),
  },
];

function timeToMinutes(time: string): number | null {
  if (!/^\d{2}:\d{2}$/.test(time)) return null;
  const [h, m] = time.split(':').map(Number);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

function formatWindow(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

function SettingsSkeleton() {
  return (
    <div className="page">
      <div className="mb-7 space-y-3">
        <div className="skeleton h-3 w-36" />
        <div className="skeleton h-9 w-44" />
        <div className="skeleton h-4 w-[430px] max-w-full" />
      </div>
      <div className="grid gap-5 xl:grid-cols-12">
        <div className="space-y-5 xl:col-span-8">
          <div className="skeleton h-[520px] rounded-[20px]" />
          <div className="skeleton h-[520px] rounded-[20px]" />
        </div>
        <div className="space-y-5 xl:col-span-4">
          <div className="skeleton h-[280px] rounded-[20px]" />
          <div className="skeleton h-[200px] rounded-[20px]" />
          <div className="skeleton h-[260px] rounded-[20px]" />
        </div>
      </div>
    </div>
  );
}

export function SettingsPage() {
  const { toast } = useToast();
  const { user, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();

  const [settings, setSettings] = useState<Settings | null>(null);
  const [draft, setDraft] = useState<Settings | null>(null);
  const [ai, setAi] = useState<AiStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [providerTab, setProviderTab] = useState('openai');
  const [copied, setCopied] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [settingsRes, aiRes] = await Promise.all([
        api.get<{ settings: Settings }>('/settings'),
        api.get<{ ai: AiStatus }>('/ai/status'),
      ]);
      setSettings(settingsRes.settings);
      setDraft(settingsRes.settings);
      setAi(aiRes.ai);
      setProviderTab(aiRes.ai.provider && AI_TABS.some((t) => t.id === aiRes.ai.provider) ? aiRes.ai.provider : 'openai');
      setError('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (loading) return;
    const hash = location.hash.replace('#', '');
    if (!hash) return;
    const timer = window.setTimeout(() => {
      document.getElementById(hash)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [loading, location.hash]);

  const dirty = useMemo(() => JSON.stringify(settings) !== JSON.stringify(draft), [settings, draft]);

  const windowState = useMemo(() => {
    if (!draft) return { minutes: 0, invalid: false };
    const start = timeToMinutes(draft.workStart);
    const end = timeToMinutes(draft.workEnd);
    if (start === null || end === null) return { minutes: 0, invalid: true };
    if (end <= start) return { minutes: 0, invalid: true };
    return { minutes: end - start, invalid: false };
  }, [draft]);

  const update = <K extends keyof Settings>(key: K, value: Settings[K]) => {
    setDraft((prev) => (prev ? { ...prev, [key]: value } : prev));
  };

  const handleSave = async () => {
    if (!draft) return;
    setFormError('');
    const start = timeToMinutes(draft.workStart);
    const end = timeToMinutes(draft.workEnd);
    if (start === null || end === null) {
      setFormError('Enter a valid start time and end time for your work window.');
      return;
    }
    if (end <= start) {
      setFormError('Work end time must be after work start time.');
      return;
    }
    if (draft.dailyFocusMinutes < 30 || draft.dailyFocusMinutes > 720) {
      setFormError('Keep the daily focus target between 30 minutes and 12 hours.');
      return;
    }
    if (!/^[A-Z]{3}$/.test(draft.currency)) {
      setFormError('Choose a 3-letter currency code.');
      return;
    }
    setSaving(true);
    try {
      const res = await api.put<{ settings: Settings }>('/settings', {
        workStart: draft.workStart,
        workEnd: draft.workEnd,
        energyMorning: draft.energyMorning,
        energyAfternoon: draft.energyAfternoon,
        energyEvening: draft.energyEvening,
        dailyFocusMinutes: draft.dailyFocusMinutes,
        currency: draft.currency,
      });
      setSettings(res.settings);
      setDraft(res.settings);
      toast('Planning preferences saved. New plans use them right away.', 'success');
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const discard = () => {
    if (settings) {
      setDraft(settings);
      setFormError('');
    }
  };

  const testConnection = async () => {
    if (testing) return;
    setTesting(true);
    try {
      const res = await api.post<{ ok: boolean; message: string }>('/ai/test');
      toast(res.message || 'AI provider connection works.', 'success');
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setTesting(false);
    }
  };

  const copySnippet = async (snippet: string) => {
    try {
      await navigator.clipboard.writeText(snippet);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
      toast('Snippet copied. Paste it into your server .env file and add your real key.', 'success');
    } catch {
      toast('Could not copy automatically. Select the snippet and copy it manually.', 'error');
    }
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
      navigate('/login', { replace: true });
    } finally {
      setLoggingOut(false);
    }
  };

  if (loading) return <SettingsSkeleton />;

  if (error || !draft || !settings || !ai) {
    return (
      <div className="page">
        <div className="card mx-auto mt-16 max-w-md p-7 text-center">
          <div className="icon-tile icon-tile-danger mx-auto mb-4">
            <AlertTriangle size={19} />
          </div>
          <h1 className="text-[18px] font-bold text-text">Could not load settings</h1>
          <p className="mt-2 text-[13px] leading-relaxed text-muted">{error || 'Your settings could not be read.'}</p>
          <button type="button" className="btn btn-primary mt-5" onClick={() => void load()}>
            <RefreshCw size={15} /> Try again
          </button>
        </div>
      </div>
    );
  }

  const providerLabel = `${ai.provider[0]?.toUpperCase() ?? ''}${ai.provider.slice(1)}`;
  const currencyOptions = CURRENCIES.includes(draft.currency) ? CURRENCIES : [draft.currency, ...CURRENCIES];
  const activeTab = AI_TABS.find((t) => t.id === providerTab) ?? AI_TABS[0];
  const memberSince = (() => {
    if (!user) return '';
    const d = new Date(user.createdAt);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  })();

  return (
    <div className="page">
      <PageHeader
        eyebrow="Workspace · Preferences"
        title="Settings"
        description="Tune how LIFELINE plans your day, connect an AI model and review your account. Changes here only affect your own workspace."
      />

      <div className="grid items-start gap-5 xl:grid-cols-12">
        {/* Left column */}
        <div className="space-y-5 xl:col-span-8">
          {/* Planning rhythm */}
          <section id="planning" className="card scroll-mt-24 p-5 sm:p-6" aria-labelledby="planning-title">
            <div className="flex items-start gap-3">
              <span className="icon-tile icon-tile-accent">
                <Clock size={18} />
              </span>
              <div className="min-w-0">
                <h2 id="planning-title" className="text-[17px] font-bold tracking-[-0.025em] text-text">Planning rhythm</h2>
                <p className="mt-1 text-[12.5px] leading-relaxed text-muted">
                  The Rhythm Planner uses these preferences to suggest when work fits. Every suggestion shows its assumptions, so you can see why a task landed where it did.
                </p>
              </div>
            </div>

            {formError && (
              <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-danger/25 bg-danger-soft px-3.5 py-3 text-[12.5px] leading-relaxed text-danger" role="alert">
                <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <div className="mt-5 space-y-5">
              {/* Work window */}
              <div>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="label !mb-0">Work window</span>
                  <span className={cn('badge', windowState.invalid ? 'badge-danger' : 'badge-neutral')}>
                    {windowState.invalid ? 'End must be after start' : `${formatWindow(windowState.minutes)} available`}
                  </span>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="work-start" className="mb-1.5 block text-[11.5px] font-medium text-muted">Start time</label>
                    <input
                      id="work-start"
                      type="time"
                      className="input"
                      value={draft.workStart}
                      onChange={(event) => update('workStart', event.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor="work-end" className="mb-1.5 block text-[11.5px] font-medium text-muted">End time</label>
                    <input
                      id="work-end"
                      type="time"
                      className="input"
                      value={draft.workEnd}
                      onChange={(event) => update('workEnd', event.target.value)}
                    />
                  </div>
                </div>
                <p className="mt-2 text-[11.5px] leading-relaxed text-muted">
                  The planner only places suggested time blocks inside this window. Plan for breaks and real life — a packed day leaves no room for surprises.
                </p>
              </div>

              {/* Daily focus */}
              <div>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="daily-focus" className="label !mb-0">Daily deep-focus target</label>
                  <span className="badge badge-accent">{formatMinutes(draft.dailyFocusMinutes)} per day</span>
                </div>
                <input
                  id="daily-focus"
                  type="range"
                  min={30}
                  max={720}
                  step={15}
                  value={draft.dailyFocusMinutes}
                  onChange={(event) => update('dailyFocusMinutes', Number(event.target.value))}
                  className="range"
                />
                <div className="mt-1.5 flex justify-between text-[10.5px] text-faint">
                  <span>30m</span>
                  <span>~6h</span>
                  <span>12h</span>
                </div>
                <p className="mt-2 text-[11.5px] leading-relaxed text-muted">
                  A soft ceiling for focused work each day. The planner uses it to decide how much deep work to schedule before suggesting lighter tasks.
                </p>
              </div>

              {/* Energy profile */}
              <div>
                <div className="mb-2.5">
                  <span className="label !mb-0">Energy through the day</span>
                  <p className="mt-1 text-[11.5px] leading-relaxed text-muted">
                    Rate your typical energy in each part of the day. Deep-work tasks go where your energy is highest; admin goes where it is lowest.
                  </p>
                </div>
                <div className="space-y-2.5">
                  {ENERGY_ROWS.map((row) => {
                    const Icon = row.icon;
                    const value = draft[row.key];
                    return (
                      <div key={row.key} className="flex flex-col gap-3 rounded-xl border border-line bg-surface2/45 p-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-center gap-2.5">
                          <span className={cn('icon-tile !h-8 !w-8 !rounded-[9px]', row.tile)}>
                            <Icon size={15} />
                          </span>
                          <div>
                            <div className="text-[12.5px] font-bold text-text">{row.label}</div>
                            <div className="text-[10.5px] text-muted">{row.hint} · {ENERGY_LEVELS[value]}</div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5" role="group" aria-label={`${row.label} energy level`}>
                          {[1, 2, 3, 4, 5].map((level) => {
                            const selected = value === level;
                            return (
                              <button
                                key={level}
                                type="button"
                                onClick={() => update(row.key, level)}
                                aria-pressed={selected}
                                aria-label={`${row.label}: ${level} out of 5, ${ENERGY_LEVELS[level]}`}
                                title={`${level} · ${ENERGY_LEVELS[level]}`}
                                className={cn(
                                  'flex h-8 w-8 items-center justify-center rounded-[9px] border text-[12px] font-bold transition',
                                  selected
                                    ? 'border-transparent bg-accent-fill text-[var(--accent-ink)] shadow-[0_1px_0_rgba(255,255,255,0.3)_inset]'
                                    : 'border-line bg-surface text-muted hover:border-line-strong hover:text-text',
                                )}
                              >
                                {level}
                              </button>
                            );
                          })}
                          <span className="ml-1 w-[52px] text-[10.5px] font-semibold text-muted">{ENERGY_LEVELS[value]}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <p className="mt-2 text-[11.5px] leading-relaxed text-muted">
                  Scale: 1 Drained · 2 Low · 3 Steady · 4 Good · 5 Peak. These are your own estimates, not a medical or diagnostic measure.
                </p>
              </div>

              {/* Currency */}
              <div className="max-w-[260px]">
                <label htmlFor="currency" className="label">Display currency</label>
                <select
                  id="currency"
                  className="select"
                  value={draft.currency}
                  onChange={(event) => update('currency', event.target.value)}
                >
                  {currencyOptions.map((code) => (
                    <option key={code} value={code}>{CURRENCY_LABELS[code] ?? code}</option>
                  ))}
                </select>
                <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted">
                  Defaults to Indian rupees (INR). Used to format amounts in Finance, budgets and the dashboard. LIFELINE does not convert between currencies or fetch exchange rates.
                </p>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
              <span className={cn('inline-flex items-center gap-1.5 text-[11.5px] font-semibold', dirty ? 'text-warning' : 'text-muted')}>
                <span className={cn('h-1.5 w-1.5 rounded-full', dirty ? 'bg-warning' : 'bg-success')} />
                {dirty ? 'Unsaved changes' : 'All changes saved'}
              </span>
              <div className="flex items-center gap-2">
                <button type="button" className="btn btn-ghost" onClick={discard} disabled={!dirty || saving}>
                  <RotateCcw size={14} /> Discard
                </button>
                <button type="button" className="btn btn-primary" onClick={() => void handleSave()} disabled={!dirty || saving}>
                  {saving ? <Loader2 size={15} className="spin" /> : <Save size={15} />}
                  {saving ? 'Saving…' : 'Save preferences'}
                </button>
              </div>
            </div>
          </section>

          {/* AI setup */}
          <section id="ai" className="card scroll-mt-24 p-5 sm:p-6" aria-labelledby="ai-setup-title">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className={cn('icon-tile', ai.configured ? 'icon-tile-accent' : '')}>
                  <Sparkles size={18} />
                </span>
                <div className="min-w-0">
                  <h2 id="ai-setup-title" className="text-[17px] font-bold tracking-[-0.025em] text-text">AI setup</h2>
                  <p className="mt-1 text-[12.5px] leading-relaxed text-muted">
                    Connect an OpenAI-compatible model to turn on real AI in the Assistant, note summaries, document analysis and the Daily Briefing. Keys stay on the server.
                  </p>
                </div>
              </div>
              <span className={cn('badge', ai.configured ? 'badge-success' : 'badge-warning')}>
                {ai.configured ? 'AI mode active' : 'Demo / local mode'}
              </span>
            </div>

            {ai.configured ? (
              <div className="mt-5">
                <div className="rounded-xl border border-success/25 bg-success-soft/70 px-4 py-3.5">
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-success" />
                    <div className="text-[12.5px] leading-relaxed text-text2">
                      <strong className="font-bold text-text">Real AI is on.</strong> The Assistant, note summaries, document analysis and AI briefings use this model. If a live call fails, LIFELINE shows the provider error; briefings and document extraction fall back to local logic and say so. It never pretends a model answered.
                    </div>
                  </div>
                </div>
                <dl className="mt-4 grid gap-x-6 gap-y-3 rounded-xl border border-line bg-surface2/55 p-4 text-[12px] sm:grid-cols-2">
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-muted">Provider</dt>
                    <dd className="truncate font-bold text-text">{providerLabel}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-muted">Model</dt>
                    <dd className="truncate font-bold text-text">{ai.model}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3 sm:col-span-2">
                    <dt className="text-muted">Base URL</dt>
                    <dd className="truncate font-mono text-[11px] text-text2">{ai.baseUrl}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-muted">API key</dt>
                    <dd className="inline-flex items-center gap-1.5 font-bold text-success">
                      <Lock size={12} /> {ai.keyConfigured ? 'Stored on server' : 'Not required'}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-muted">Configured through</dt>
                    <dd className="font-semibold text-text2">Server environment</dd>
                  </div>
                </dl>
                <div className="mt-3.5 flex flex-wrap items-center gap-2">
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => void testConnection()} disabled={testing}>
                    {testing ? <Loader2 size={13} className="spin" /> : <RefreshCw size={13} />}
                    {testing ? 'Testing connection…' : 'Test connection'}
                  </button>
                  <span className="text-[11px] text-muted">Sends a tiny test request to the configured provider.</span>
                </div>
              </div>
            ) : (
              <div className="mt-5 space-y-3">
                <div className="rounded-xl border border-warning/25 bg-warning-soft/70 px-4 py-3.5">
                  <div className="flex items-start gap-2.5">
                    <Info size={16} className="mt-0.5 shrink-0 text-warning" />
                    <div className="text-[12.5px] leading-relaxed text-text2">
                      <strong className="font-bold text-text">Demo mode is active.</strong> No model is configured. The Assistant returns clearly labelled scripted previews with no actions, note summaries and document analysis use local rules, and the Daily Briefing uses a local template. Nothing pretends to be AI.
                    </div>
                  </div>
                </div>
                <div className="flex items-start gap-2 rounded-xl border border-line bg-surface2/55 px-3.5 py-3 text-[12px] leading-relaxed text-muted">
                  <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                  <span>
                    <strong className="font-semibold text-text2">Current status:</strong> {ai.reason}
                  </span>
                </div>
              </div>
            )}

            <div className="mt-6 border-t border-line pt-5">
              <h3 className="text-[13px] font-bold text-text">Connect a provider</h3>
              <ol className="mt-3 space-y-2">
                {[
                  'Open .env in the project root (start from .env.example) and add the variables for your chosen provider below.',
                  'Replace the placeholder with your real API key. Never paste keys into chat, screenshots or commits — .env is gitignored.',
                  'Restart the server (npm run dev or npm start), then reload this page and use Test connection.',
                ].map((step, i) => (
                  <li key={step} className="flex items-start gap-2.5 text-[12px] leading-relaxed text-text2">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-line bg-surface2 text-[10px] font-bold text-text2">{i + 1}</span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>

              <div className="mt-4">
                <div className="hide-scrollbar mb-2.5 flex gap-1.5 overflow-x-auto pb-0.5" role="tablist" aria-label="AI provider snippets">
                  {AI_TABS.map((tab) => {
                    const active = providerTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => {
                          setProviderTab(tab.id);
                          setCopied(false);
                        }}
                        className={cn('chip shrink-0', active && 'chip-active')}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
                <div className="relative overflow-hidden rounded-xl border border-line bg-elevated">
                  <div className="flex items-center justify-between border-b border-line px-3.5 py-2">
                    <span className="font-mono text-[10.5px] text-faint">.env · {activeTab.label}</span>
                    <button
                      type="button"
                      onClick={() => void copySnippet(activeTab.snippet)}
                      className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-semibold text-muted transition hover:bg-surface2 hover:text-text"
                      aria-label={`Copy ${activeTab.label} environment variables`}
                    >
                      {copied ? <Check size={12} className="text-success" /> : <Copy size={12} />}
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <pre className="overflow-x-auto px-3.5 py-3 font-mono text-[11.5px] leading-[1.75] text-text2">
                    <code>{activeTab.snippet}</code>
                  </pre>
                </div>
                <p className="mt-2.5 text-[11px] leading-relaxed text-muted">
                  Defaults: OpenAI uses <code className="rounded bg-surface2 px-1 py-0.5 text-[10.5px]">gpt-4o-mini</code>, OpenRouter uses <code className="rounded bg-surface2 px-1 py-0.5 text-[10.5px]">openai/gpt-4o-mini</code>, Groq uses <code className="rounded bg-surface2 px-1 py-0.5 text-[10.5px]">llama-3.3-70b-versatile</code>, and Ollama uses <code className="rounded bg-surface2 px-1 py-0.5 text-[10.5px]">llama3.2</code> at <code className="rounded bg-surface2 px-1 py-0.5 text-[10.5px]">http://127.0.0.1:11434/v1</code> with no key. You can override AI_MODEL and AI_BASE_URL.
                </p>
              </div>

              <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-line bg-surface2/45 px-3.5 py-3 text-[11.5px] leading-relaxed text-muted">
                <ShieldCheck size={15} className="mt-0.5 shrink-0 text-muted" />
                <span>
                  <strong className="font-semibold text-text2">Privacy note:</strong> when AI is on, your prompts and the workspace context LIFELINE includes (open task titles, dates, energy settings and recent note titles) are sent to the provider you configure. API keys are read only by the server and are never returned to the browser.
                </span>
              </div>
            </div>
          </section>
        </div>

        {/* Right rail */}
        <div className="space-y-5 xl:col-span-4">
          {/* Account */}
          <section className="card p-5" aria-labelledby="account-title">
            <div className="flex items-center gap-2.5">
              <span className="icon-tile icon-tile-accent !h-9 !w-9 !rounded-[10px]">
                <CheckCircle2 size={16} />
              </span>
              <div>
                <h2 id="account-title" className="section-title">Account</h2>
                <p className="text-[10.5px] text-muted">Your local LIFELINE profile</p>
              </div>
            </div>
            {user && (
              <>
                <div className="mt-4 flex items-center gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-accent-border bg-accent-soft text-[13px] font-extrabold text-accent">
                    {initials(user.name)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-[13.5px] font-bold text-text">{user.name}</span>
                      {user.isDemo && <span className="badge badge-warning !h-[19px] !px-1.5 !text-[9px]">Demo</span>}
                    </div>
                    <div className="truncate text-[11.5px] text-muted">{user.email}</div>
                  </div>
                </div>
                <dl className="mt-4 space-y-2.5 rounded-xl border border-line bg-surface2/55 p-3.5 text-[11.5px]">
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-muted">Workspace</dt>
                    <dd className="font-semibold text-text">{user.isDemo ? 'Sample demo data' : 'Personal'}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-muted">Account created</dt>
                    <dd className="font-semibold text-text">{memberSince || '—'}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-muted">Storage</dt>
                    <dd className="font-semibold text-text">Local SQLite on this server</dd>
                  </div>
                </dl>
                {user.isDemo && (
                  <div className="mt-3 flex items-start gap-2 rounded-xl border border-warning/25 bg-warning-soft/70 px-3 py-2.5 text-[11.5px] leading-relaxed text-warning">
                    <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                    <span>The demo workspace is shared with everyone who opens it. Sample data is labelled; do not add private information. Create your own account for private use.</span>
                  </div>
                )}
                <button type="button" className="btn btn-secondary mt-3.5 w-full" onClick={() => void handleLogout()} disabled={loggingOut}>
                  {loggingOut ? <Loader2 size={15} className="spin" /> : <LogOut size={15} />}
                  {loggingOut ? 'Signing out…' : 'Sign out'}
                </button>
              </>
            )}
            <p className="mt-3 text-[10.5px] leading-relaxed text-faint">This build has no password-reset email flow. Keep your password somewhere safe.</p>
          </section>

          {/* Appearance */}
          <section className="card p-5" aria-labelledby="appearance-title">
            <div className="flex items-center gap-2.5">
              <span className="icon-tile icon-tile-violet !h-9 !w-9 !rounded-[10px]">
                <Sun size={16} />
              </span>
              <div>
                <h2 id="appearance-title" className="section-title">Appearance</h2>
                <p className="text-[10.5px] text-muted">Dark first, light when you prefer</p>
              </div>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2.5" role="group" aria-label="Theme">
              {[
                { id: 'dark' as const, label: 'Dark', icon: Moon, previewBg: '#0f1318', previewSurface: '#161b22', previewLine: '#2a323d', accent: '#d7f36b' },
                { id: 'light' as const, label: 'Light', icon: Sun, previewBg: '#f6f4ef', previewSurface: '#ffffff', previewLine: '#dedad1', accent: '#a9c83f' },
              ].map((option) => {
                const Icon = option.icon;
                const active = theme === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setTheme(option.id)}
                    aria-pressed={active}
                    className={cn(
                      'rounded-xl border p-2.5 text-left transition',
                      active ? 'border-accent-border bg-accent-soft/55' : 'border-line bg-surface2/45 hover:border-line-strong',
                    )}
                  >
                    <span className="block h-[62px] overflow-hidden rounded-lg border p-2" style={{ background: option.previewBg, borderColor: option.previewLine }}>
                      <span className="flex items-center justify-between">
                        <span className="block h-1.5 w-8 rounded-full" style={{ background: option.accent }} />
                        <span className="block h-2 w-2 rounded-full" style={{ background: option.previewLine }} />
                      </span>
                      <span className="mt-2 block rounded-md p-1.5" style={{ background: option.previewSurface, border: `1px solid ${option.previewLine}` }}>
                        <span className="block h-1.5 w-3/4 rounded-full" style={{ background: option.previewLine }} />
                        <span className="mt-1.5 block h-1.5 w-1/2 rounded-full" style={{ background: option.accent }} />
                      </span>
                    </span>
                    <span className="mt-2.5 flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-[12px] font-bold text-text">
                        <Icon size={13} /> {option.label}
                      </span>
                      {active && <Check size={13} className="text-accent" />}
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="mt-2.5 text-[10.5px] leading-relaxed text-muted">Your choice is saved in this browser only and applies instantly.</p>
          </section>

          {/* Privacy & data */}
          <section className="card p-5" aria-labelledby="privacy-title">
            <div className="flex items-center gap-2.5">
              <span className="icon-tile icon-tile-success !h-9 !w-9 !rounded-[10px]">
                <ShieldCheck size={16} />
              </span>
              <div>
                <h2 id="privacy-title" className="section-title">Privacy &amp; data</h2>
                <p className="text-[10.5px] text-muted">How this build protects your workspace</p>
              </div>
            </div>
            <ul className="mt-3.5 space-y-2.5">
              {[
                'Passwords are hashed with scrypt before storage. Plain-text passwords are never saved.',
                'Session tokens are stored hashed in the database and sent in an HttpOnly, SameSite=Lax cookie.',
                'AI keys live only in server environment variables and never reach the browser.',
                'Every API write is validated on the server, and every record is scoped to your account.',
                'Uploads are limited to 10 MB, checked by type, and never served from a public URL.',
                'Finance is fully manual: no bank connections, no financial advice.',
              ].map((item) => (
                <li key={item} className="flex items-start gap-2.5 text-[11.5px] leading-relaxed text-muted">
                  <Check size={13} className="mt-0.5 shrink-0 text-success" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex items-start gap-2 border-t border-line pt-3.5 text-[11px] leading-relaxed text-muted">
              <Info size={13} className="mt-0.5 shrink-0" />
              <span>
                Press <span className="kbd">⌘</span> <span className="kbd">K</span> (or <span className="kbd">Ctrl</span> <span className="kbd">K</span>) anywhere to search tasks, notes, documents, transactions, habits and decisions.
              </span>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
