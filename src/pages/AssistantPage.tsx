import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Info,
  ListTodo,
  Loader2,
  Lock,
  RefreshCw,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  StickyNote,
  Trash2,
} from 'lucide-react';
import type { AiAction, AiStatus, ChatMessage } from '../../shared/types';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Markdown } from '../components/ui/Markdown';
import { PageHeader } from '../components/ui/PageHeader';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import { dueLabel, formatLocalDateTime, formatShortDate, todayISO } from '../lib/dates';
import { cn, ENERGY_META, errorMessage, formatMinutes, PRIORITY_META, RECURRENCE_LABELS } from '../lib/format';

const PROMPTS = [
  {
    title: 'Plan my week',
    text: 'Help me plan my week around my open tasks. Suggest a realistic plan for today first, then the rest of the week.',
  },
  {
    title: 'Break down a goal',
    text: 'Break my goal of building a personal portfolio into small, estimated tasks I can start this week.',
  },
  {
    title: 'Triage my day',
    text: 'Look at my overdue and due-today work. Tell me what to protect today and what to move. Suggest tasks to reschedule if useful.',
  },
  {
    title: 'Explain a concept',
    text: 'Explain confidence intervals to me in simple terms with one concrete example. Keep it under 180 words.',
  },
];

function actionTitle(action: AiAction): string {
  return action.title;
}

function actionMeta(action: AiAction, today: string): string[] {
  if (action.type === 'create_task') {
    const parts: string[] = [];
    parts.push(PRIORITY_META[action.priority ?? 'medium'].label);
    if (action.due_date) parts.push(`Due ${dueLabel(action.due_date, today)}`);
    parts.push(formatMinutes(action.estimated_minutes ?? 30));
    parts.push(action.category || 'General');
    parts.push(ENERGY_META[action.energy ?? 'light'].label);
    if (action.recurrence && action.recurrence !== 'none') parts.push(RECURRENCE_LABELS[action.recurrence]);
    return parts;
  }
  const parts = [action.category || 'General'];
  if (action.tags && action.tags.length > 0) parts.push(action.tags.map((t) => `#${t}`).join(' '));
  return parts;
}

function AssistantAvatar({ demo }: { demo: boolean }) {
  return (
    <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border', demo ? 'border-line bg-surface2 text-muted' : 'border-accent-border bg-accent-soft text-accent')}>
      <Sparkles size={15} />
    </span>
  );
}

export function AssistantPage() {
  const { toast } = useToast();
  const today = useMemo(() => todayISO(), []);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [ai, setAi] = useState<AiStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<{ messages: ChatMessage[]; ai: AiStatus }>('/assistant/messages');
      setMessages(res.messages);
      setAi(res.ai);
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
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: messages.length > 2 ? 'smooth' : 'auto' });
  }, [messages.length, sending, loading]);

  const sendMessage = async (override?: string) => {
    const content = (override ?? input).trim();
    if (!content || sending) return;
    setInput('');
    setSending(true);
    try {
      const res = await api.post<{ userMessage: ChatMessage; assistantMessage: ChatMessage }>('/assistant/messages', { content });
      if (!mountedRef.current) return;
      setMessages((prev) => [...prev, res.userMessage, res.assistantMessage]);
    } catch (err) {
      if (mountedRef.current) {
        setInput(content);
        toast(errorMessage(err), 'error');
      }
    } finally {
      if (mountedRef.current) setSending(false);
    }
  };

  const applyMessage = async (message: ChatMessage) => {
    if (applyingId) return;
    setApplyingId(message.id);
    try {
      const res = await api.post<{ message: ChatMessage; createdTasks: unknown[]; createdNotes: unknown[] }>(`/assistant/messages/${message.id}/apply`);
      setMessages((prev) => prev.map((m) => (m.id === res.message.id ? res.message : m)));
      const total = res.createdTasks.length + res.createdNotes.length;
      toast(`Added ${res.createdTasks.length} task${res.createdTasks.length === 1 ? '' : 's'} and ${res.createdNotes.length} note${res.createdNotes.length === 1 ? '' : 's'} to your workspace.`, 'success');
      if (total > 0) window.dispatchEvent(new Event('lifeline:notifications-changed'));
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setApplyingId(null);
    }
  };

  const clearChat = async () => {
    setClearing(true);
    try {
      await api.delete('/assistant/messages');
      setMessages([]);
      setClearOpen(false);
      toast('Conversation cleared.', 'success');
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setClearing(false);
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

  const pickPrompt = (text: string) => {
    setInput(text);
    window.setTimeout(() => {
      inputRef.current?.focus();
      const len = text.length;
      inputRef.current?.setSelectionRange(len, len);
    }, 30);
  };

  const onComposerKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void sendMessage();
    }
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void sendMessage();
  };

  if (loading) {
    return (
      <div className="page">
        <div className="mb-7 space-y-3">
          <div className="skeleton h-3 w-28" />
          <div className="skeleton h-9 w-44" />
          <div className="skeleton h-4 w-[430px] max-w-full" />
        </div>
        <div className="grid gap-5 xl:grid-cols-12">
          <div className="skeleton h-[620px] rounded-[20px] xl:col-span-8" />
          <div className="space-y-5 xl:col-span-4">
            <div className="skeleton h-[260px] rounded-[20px]" />
            <div className="skeleton h-[220px] rounded-[20px]" />
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="page">
        <div className="card mx-auto mt-16 max-w-md p-7 text-center">
          <div className="icon-tile icon-tile-danger mx-auto mb-4">
            <AlertTriangle size={19} />
          </div>
          <h1 className="text-[18px] font-bold text-text">Could not open the Assistant</h1>
          <p className="mt-2 text-[13px] leading-relaxed text-muted">{error}</p>
          <button type="button" className="btn btn-primary mt-5" onClick={() => void load()}>
            <RefreshCw size={15} /> Try again
          </button>
        </div>
      </div>
    );
  }

  const configured = Boolean(ai?.configured);
  const providerLabel = ai ? `${ai.provider[0]?.toUpperCase() ?? ''}${ai.provider.slice(1)}` : '';
  const showEmpty = messages.length === 0 && !sending;

  return (
    <div className="page">
      <PageHeader
        eyebrow="Intelligence"
        title="Assistant"
        description="Think out loud, untangle a goal or turn a plan into tasks. Proposed actions always wait for your confirmation before anything is saved."
        actions={
          <>
            {messages.length > 0 && (
              <button type="button" className="btn btn-secondary" onClick={() => setClearOpen(true)}>
                <Trash2 size={15} /> Clear chat
              </button>
            )}
            <Link to="/settings#ai" className="btn btn-secondary">
              <Settings size={15} /> AI setup
            </Link>
          </>
        }
      />

      <div className="grid gap-5 xl:grid-cols-12">
        {/* Chat card */}
        <section className="card flex h-[calc(100vh-250px)] min-h-[580px] max-h-[880px] flex-col overflow-hidden xl:col-span-8" aria-label="Assistant conversation">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3 sm:px-5">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-accent-soft text-accent ring-1 ring-accent-border">
                <Sparkles size={15} />
              </span>
              <div>
                <div className="text-[13px] font-bold text-text">LIFELINE Assistant</div>
                <div className="text-[10.5px] text-muted">{configured ? `${providerLabel} · ${ai?.model}` : 'Local preview only'}</div>
              </div>
            </div>
            {configured ? (
              <span className="badge badge-success">
                <span className="dot bg-success" /> AI active
              </span>
            ) : (
              <span className="badge badge-warning">Demo mode · no AI model</span>
            )}
          </div>

          {!configured && (
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-warning/20 bg-warning-soft/70 px-4 py-2.5 sm:px-5">
              <div className="flex items-start gap-2 text-[11.5px] leading-relaxed text-warning">
                <Info size={14} className="mt-0.5 shrink-0" />
                <span>
                  <strong className="font-bold">Demo mode.</strong> No AI model is configured, so replies are scripted previews — not AI answers — and no task proposals are generated.
                </span>
              </div>
              <Link to="/settings#ai" className="shrink-0 text-[11.5px] font-bold text-warning underline decoration-warning/40 underline-offset-2 hover:decoration-warning">
                Connect a model
              </Link>
            </div>
          )}

          <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-5">
            {showEmpty ? (
              <div className="flex h-full flex-col items-center justify-center py-6 text-center">
                <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-accent-border bg-accent-soft text-accent">
                  <Sparkles size={24} />
                </div>
                <h2 className="text-[20px] font-bold tracking-[-0.03em] text-text">What should we tackle together?</h2>
                <p className="mt-2 max-w-[48ch] text-[13px] leading-relaxed text-muted">
                  {configured
                    ? 'Ask in plain language. I can break goals into estimated tasks, suggest priorities, explain ideas or draft notes — and I will always show proposals before saving them.'
                    : 'This workspace has no AI model connected yet. You can try the flow below to see clearly labelled scripted replies, then connect a provider to unlock real AI.'}
                </p>
                <div className="mt-6 grid w-full max-w-[600px] gap-2.5 sm:grid-cols-2">
                  {PROMPTS.map((prompt) => (
                    <button
                      key={prompt.title}
                      type="button"
                      onClick={() => pickPrompt(prompt.text)}
                      className="rounded-xl border border-line bg-surface2/60 px-3.5 py-3 text-left transition hover:border-accent-border hover:bg-surface2"
                    >
                      <span className="flex items-center justify-between gap-2 text-[12.5px] font-bold text-text">
                        {prompt.title}
                        <Sparkles size={12} className="shrink-0 text-faint" />
                      </span>
                      <span className="mt-1 line-clamp-2 block text-[11.5px] leading-relaxed text-muted">{prompt.text}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-6">
                {messages.map((message) =>
                  message.role === 'user' ? (
                    <div key={message.id} className="flex flex-col items-end">
                      <div className="max-w-[88%] rounded-2xl rounded-br-md border border-accent-border bg-accent-soft px-4 py-3 text-[13.5px] leading-relaxed text-text">
                        <p className="whitespace-pre-wrap break-words">{message.content}</p>
                      </div>
                      <span className="mt-1 pr-1 text-[10px] text-faint">{formatLocalDateTime(message.createdAt)}</span>
                    </div>
                  ) : (
                    <div key={message.id} className="flex items-start gap-2.5 sm:gap-3">
                      <AssistantAvatar demo={message.demo} />
                      <div className="min-w-0 flex-1">
                        <div className="mb-1.5 flex flex-wrap items-center gap-2">
                          <span className="text-[11.5px] font-bold text-text2">LIFELINE Assistant</span>
                          {message.demo && <span className="badge badge-warning !h-[19px] !px-1.5 !text-[9.5px]">Demo mode · scripted preview</span>}
                          {!message.demo && <span className="badge badge-accent !h-[19px] !px-1.5 !text-[9.5px]">AI response</span>}
                        </div>
                        <div className={cn('rounded-2xl rounded-tl-md border px-4 py-3.5', message.demo ? 'border-dashed border-line bg-surface2/45' : 'border-line bg-surface2/70')}>
                          <Markdown content={message.content} className="text-[13.5px]" />

                          {message.actions.length > 0 && (
                            <div className="mt-4 rounded-xl border border-accent-border bg-surface p-3">
                              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                                <span className="text-[11.5px] font-bold text-text">Proposed actions</span>
                                <span className={cn('badge !h-[20px] !px-1.5 !text-[9.5px]', message.actionsApplied ? 'badge-success' : 'badge-accent')}>
                                  {message.actionsApplied ? 'Applied' : 'Awaiting your approval'}
                                </span>
                              </div>
                              <ul className="space-y-2">
                                {message.actions.map((action, index) => (
                                  <li key={index} className="flex items-start gap-2.5 rounded-lg border border-line bg-surface2/60 px-3 py-2.5">
                                    <span className={cn('icon-tile !h-7 !w-7 !rounded-lg', action.type === 'create_task' ? 'icon-tile-info' : 'icon-tile-accent')}>
                                      {action.type === 'create_task' ? <ListTodo size={13} /> : <StickyNote size={13} />}
                                    </span>
                                    <div className="min-w-0 flex-1">
                                      <div className="text-[12px] font-semibold leading-snug text-text">{actionTitle(action)}</div>
                                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] text-muted">
                                        <span className="font-semibold text-text2">{action.type === 'create_task' ? 'Task' : 'Note'}</span>
                                        {actionMeta(action, today).map((part) => (
                                          <span key={part}>· {part}</span>
                                        ))}
                                      </div>
                                    </div>
                                  </li>
                                ))}
                              </ul>
                              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                                {message.actionsApplied ? (
                                  <>
                                    <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-success">
                                      <CheckCircle2 size={13} /> Saved to your workspace
                                    </span>
                                    <div className="flex items-center gap-2">
                                      <Link to="/tasks" className="text-[11.5px] font-bold text-accent hover:underline">
                                        View tasks
                                      </Link>
                                      <Link to="/notes" className="text-[11.5px] font-bold text-accent hover:underline">
                                        View notes
                                      </Link>
                                    </div>
                                  </>
                                ) : (
                                  <>
                                    <span className="text-[10.5px] text-muted">Nothing is saved until you apply.</span>
                                    <button
                                      type="button"
                                      className="btn btn-primary btn-sm"
                                      onClick={() => void applyMessage(message)}
                                      disabled={applyingId !== null}
                                    >
                                      {applyingId === message.id ? <Loader2 size={13} className="spin" /> : <Check size={13} />}
                                      {applyingId === message.id ? 'Applying…' : `Apply ${message.actions.length} action${message.actions.length === 1 ? '' : 's'}`}
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                        <span className="mt-1 block pl-1 text-[10px] text-faint">{formatLocalDateTime(message.createdAt)}</span>
                      </div>
                    </div>
                  ),
                )}

                {sending && (
                  <div className="flex items-start gap-2.5 sm:gap-3">
                    <AssistantAvatar demo={!configured} />
                    <div className="min-w-0 flex-1">
                      <div className="mb-1.5 text-[11.5px] font-bold text-text2">LIFELINE Assistant</div>
                      <div className="inline-flex items-center gap-2 rounded-2xl rounded-tl-md border border-line bg-surface2/70 px-4 py-3.5">
                        <span className="flex items-center gap-1" aria-hidden="true">
                          <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted [animation-delay:-0.3s]" />
                          <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted [animation-delay:-0.15s]" />
                          <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted" />
                        </span>
                        <span className="text-[12px] text-muted">{configured ? 'Thinking with your workspace context…' : 'Preparing a demo reply…'}</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <form onSubmit={onSubmit} className="border-t border-line bg-surface p-3 sm:p-4">
            <div className="flex items-end gap-2 rounded-2xl border border-line bg-surface2/70 p-2 transition focus-within:border-accent-border focus-within:bg-surface focus-within:shadow-[0_0_0_3px_var(--accent-soft)]">
              <textarea
                ref={inputRef}
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={onComposerKeyDown}
                placeholder={configured ? 'Ask for a plan, a summary, a decision or a first step…' : 'Try a prompt to see the demo mode response…'}
                rows={2}
                maxLength={4000}
                disabled={sending}
                className="max-h-[140px] min-h-[44px] flex-1 resize-none border-0 bg-transparent px-2 py-2 text-[13.5px] leading-relaxed text-text outline-none placeholder:text-faint disabled:opacity-60"
                aria-label="Message to the assistant"
                autoFocus
              />
              <button
                type="submit"
                className="btn btn-primary btn-icon !h-10 !w-10 shrink-0 !rounded-xl"
                disabled={sending || !input.trim()}
                aria-label="Send message"
                title="Send message"
              >
                {sending ? <Loader2 size={16} className="spin" /> : <Send size={16} />}
              </button>
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-1 px-1 text-[10.5px] text-faint">
              <span>Enter to send · Shift + Enter for a new line</span>
              <span>AI can make mistakes. Check important details before applying.</span>
            </div>
          </form>
        </section>

        {/* Side rail */}
        <div className="space-y-5 xl:col-span-4">
          <section className="card p-5" aria-labelledby="ai-status-title">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className={cn('icon-tile !h-9 !w-9 !rounded-[10px]', configured ? 'icon-tile-accent' : '')}>
                  <ShieldCheck size={17} />
                </span>
                <div>
                  <h2 id="ai-status-title" className="section-title">AI provider</h2>
                  <p className="text-[10.5px] text-muted">Server-side configuration</p>
                </div>
              </div>
              <span className={cn('badge', configured ? 'badge-success' : 'badge-warning')}>{configured ? 'Connected' : 'Not configured'}</span>
            </div>

            {configured ? (
              <>
                <dl className="mt-4 space-y-2.5 rounded-xl border border-line bg-surface2/60 p-3.5 text-[11.5px]">
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-muted">Provider</dt>
                    <dd className="truncate font-semibold text-text">{providerLabel}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-muted">Model</dt>
                    <dd className="truncate font-semibold text-text">{ai?.model}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-muted">API key</dt>
                    <dd className="inline-flex items-center gap-1.5 font-semibold text-success">
                      <Lock size={11} /> {ai?.keyConfigured ? 'Stored on server' : 'Not required'}
                    </dd>
                  </div>
                </dl>
                <p className="mt-3 text-[11px] leading-relaxed text-muted">
                  Assistant replies, note summaries, document analysis and AI briefings use this model. Keys never reach the browser.
                </p>
                <div className="mt-3.5 flex gap-2">
                  <button type="button" className="btn btn-secondary btn-sm flex-1" onClick={() => void testConnection()} disabled={testing}>
                    {testing ? <Loader2 size={13} className="spin" /> : <RefreshCw size={13} />} {testing ? 'Testing…' : 'Test connection'}
                  </button>
                  <Link to="/settings#ai" className="btn btn-ghost btn-sm">
                    Manage
                  </Link>
                </div>
              </>
            ) : (
              <>
                <p className="mt-4 text-[12.5px] leading-relaxed text-text2">
                  No model is connected. The Assistant runs in a clearly labelled demo mode: replies are scripted previews and no task proposals are created.
                </p>
                <ol className="mt-3.5 space-y-2">
                  {[
                    'Open Settings → AI setup and copy the provider snippet.',
                    'Add your provider and key to the server .env file.',
                    'Restart LIFELINE. The Assistant will switch to real AI mode.',
                  ].map((step, i) => (
                    <li key={step} className="flex items-start gap-2.5 text-[11.5px] leading-relaxed text-muted">
                      <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-line bg-surface2 text-[9px] font-bold text-text2">{i + 1}</span>
                      {step}
                    </li>
                  ))}
                </ol>
                <Link to="/settings#ai" className="btn btn-primary btn-sm mt-4 w-full">
                  <Settings size={13} /> Open AI setup
                </Link>
              </>
            )}
          </section>

          <section className="card p-5" aria-labelledby="prompt-title">
            <h2 id="prompt-title" className="section-title">Good prompts to try</h2>
            <p className="mt-1 text-[11.5px] text-muted">Click one to place it in the message box.</p>
            <div className="mt-3 space-y-1.5">
              {PROMPTS.map((prompt) => (
                <button
                  key={prompt.title}
                  type="button"
                  onClick={() => pickPrompt(prompt.text)}
                  className="flex w-full items-start gap-2.5 rounded-xl border border-line bg-surface2/50 px-3 py-2.5 text-left transition hover:border-accent-border hover:bg-surface2"
                >
                  <Sparkles size={13} className="mt-0.5 shrink-0 text-faint" />
                  <span className="min-w-0">
                    <span className="block text-[12px] font-bold text-text">{prompt.title}</span>
                    <span className="mt-0.5 line-clamp-2 block text-[11px] leading-relaxed text-muted">{prompt.text}</span>
                  </span>
                </button>
              ))}
            </div>
          </section>

          <section className="card p-5" aria-labelledby="how-actions-title">
            <div className="flex items-center gap-2">
              <Info size={15} className="text-muted" />
              <h2 id="how-actions-title" className="section-title">How actions work</h2>
            </div>
            <ul className="mt-3.5 space-y-3">
              {[
                ['You ask in plain language.', 'Goals, schedules, summaries, explanations or brainstorming.'],
                ['The assistant replies and proposes.', 'Tasks and notes appear as cards with due dates, estimates and categories when relevant.'],
                ['Nothing is saved until you approve.', 'Click Apply to add the proposals to your workspace. Ignore anything you do not want.'],
              ].map(([title, body], i) => (
                <li key={title} className="flex items-start gap-2.5">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-line bg-surface2 text-[10px] font-bold text-text2">{i + 1}</span>
                  <div>
                    <div className="text-[12px] font-semibold text-text">{title}</div>
                    <div className="mt-0.5 text-[11px] leading-relaxed text-muted">{body}</div>
                  </div>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex items-start gap-2 border-t border-line pt-3.5 text-[11px] leading-relaxed text-muted">
              <Clock size={13} className="mt-0.5 shrink-0" />
              Today is {formatShortDate(today)}. Relative dates in proposals are resolved against today.
            </div>
          </section>
        </div>
      </div>

      <ConfirmDialog
        open={clearOpen}
        title="Clear this conversation?"
        description="All messages with the Assistant will be removed. Tasks and notes you already applied stay in your workspace."
        confirmLabel="Clear conversation"
        loading={clearing}
        onConfirm={() => void clearChat()}
        onClose={() => setClearOpen(false)}
      />
    </div>
  );
}
