import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  FileText,
  Gauge,
  ListTodo,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Scale,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { Decision, DecisionCriterion, DecisionOption, Note, Task } from '../../shared/types';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import { formatLocalDateTime, formatShortDate } from '../lib/dates';
import { analyzeDecision, MAX_CRITERIA, MAX_OPTIONS, OPTION_TONES, WEIGHT_LABELS } from '../lib/decisions';
import { cn, colorSoftVar, colorVar, errorMessage, uid } from '../lib/format';

/* ------------------------------------------------------------------ */
/* List view                                                           */
/* ------------------------------------------------------------------ */

function NewDecisionModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (decision: Decision) => void;
}) {
  const { toast } = useToast();
  const [title, setTitle] = useState('');
  const [context, setContext] = useState('');
  const [reviewDate, setReviewDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setTitle('');
    setContext('');
    setReviewDate('');
    setSaving(false);
    setError('');
  }, [open]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    if (!title.trim()) {
      setError('Give the decision a clear title, for example “Which specialization should I choose?”.');
      return;
    }
    setSaving(true);
    try {
      const optionIds = [uid('opt'), uid('opt')];
      const criterionId = uid('crit');
      const res = await api.post<{ decision: Decision }>('/decisions', {
        title: title.trim(),
        context: context.trim(),
        options: [
          { id: optionIds[0], name: 'Option A' },
          { id: optionIds[1], name: 'Option B' },
        ],
        criteria: [{ id: criterionId, name: 'Main criterion', weight: 3 }],
        scores: Object.fromEntries(optionIds.map((oid) => [oid, { [criterionId]: 5 }])),
        reviewDate: reviewDate || null,
      });
      toast('Decision started. Add your real options, criteria and scores in the studio.', 'success');
      onCreated(res.decision);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!saving) onClose();
      }}
      title="Start a decision"
      description="Name the choice first. The studio then starts you with two options and one criterion so you can shape it in seconds."
      size="md"
    >
      <form onSubmit={submit} noValidate className="space-y-4">
        {error && (
          <div className="flex items-start gap-2.5 rounded-xl border border-danger/25 bg-danger-soft px-3.5 py-3 text-[12.5px] leading-relaxed text-danger" role="alert">
            <AlertTriangle size={15} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        <div>
          <label htmlFor="decision-title" className="label">What are you deciding?</label>
          <input
            id="decision-title"
            type="text"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="e.g. Which specialization should I choose?"
            className="input"
            maxLength={160}
            autoFocus
            disabled={saving}
          />
        </div>
        <div>
          <label htmlFor="decision-context" className="label">Context <span className="font-normal normal-case tracking-normal text-faint">(optional)</span></label>
          <textarea
            id="decision-context"
            value={context}
            onChange={(event) => setContext(event.target.value)}
            placeholder="What is happening, what matters here, and what constraints are you working within?"
            className="textarea"
            rows={3}
            maxLength={3000}
            disabled={saving}
          />
        </div>
        <div>
          <label htmlFor="decision-review" className="label">Review date <span className="font-normal normal-case tracking-normal text-faint">(optional)</span></label>
          <input
            id="decision-review"
            type="date"
            value={reviewDate}
            onChange={(event) => setReviewDate(event.target.value)}
            className="input"
            disabled={saving}
          />
          <p className="mt-1.5 text-[11px] leading-relaxed text-muted">When should you check whether this choice worked? You can change this later.</p>
        </div>
        <div className="flex justify-end gap-2 border-t border-line pt-4">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />}
            {saving ? 'Opening…' : 'Open in studio'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function ListSkeleton() {
  return (
    <div className="page">
      <div className="mb-7 space-y-3">
        <div className="skeleton h-3 w-32" />
        <div className="skeleton h-9 w-56" />
        <div className="skeleton h-4 w-[430px] max-w-full" />
      </div>
      <div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="skeleton h-[104px] rounded-[20px]" />
        ))}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="skeleton h-[290px] rounded-[20px]" />
        <div className="skeleton h-[290px] rounded-[20px]" />
      </div>
    </div>
  );
}

function DecisionsList() {
  const { toast } = useToast();
  const navigate = useNavigate();
  const [decisions, setDecisions] = useState<Decision[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Decision | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<{ decisions: Decision[] }>('/decisions');
      setDecisions(res.decisions);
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

  const stats = useMemo(() => {
    const open = decisions.filter((d) => d.status === 'open').length;
    const decided = decisions.filter((d) => d.status === 'decided').length;
    const reflected = decisions.filter((d) => d.status === 'decided' && d.outcomeNotes.trim().length > 0).length;
    let closest: { title: string; gap: number } | null = null;
    for (const d of decisions) {
      const a = analyzeDecision(d);
      if (a.ranked.length >= 2 && (!closest || a.gap < closest.gap)) closest = { title: d.title, gap: a.gap };
    }
    return { open, decided, reflected, closest };
  }, [decisions]);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/decisions/${deleteTarget.id}`);
      setDecisions((prev) => prev.filter((d) => d.id !== deleteTarget.id));
      setDeleteTarget(null);
      toast('Decision deleted.', 'success');
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setDeleting(false);
    }
  };

  if (loading) return <ListSkeleton />;

  if (error) {
    return (
      <div className="page">
        <div className="card mx-auto mt-16 max-w-md p-7 text-center">
          <div className="icon-tile icon-tile-danger mx-auto mb-4">
            <AlertTriangle size={19} />
          </div>
          <h1 className="text-[18px] font-bold text-text">Could not load your decisions</h1>
          <p className="mt-2 text-[13px] leading-relaxed text-muted">{error}</p>
          <button type="button" className="btn btn-primary mt-5" onClick={() => void load()}>
            <RefreshCw size={15} /> Try again
          </button>
        </div>
      </div>
    );
  }

  const tiles = [
    { label: 'Open decisions', value: String(stats.open), hint: stats.open === 0 ? 'Nothing waiting on you' : 'Still being weighed', icon: Scale, tile: 'icon-tile-accent' },
    { label: 'Decisions made', value: String(stats.decided), hint: 'Recorded in your journal', icon: CheckCircle2, tile: 'icon-tile-success' },
    { label: 'Reflections written', value: String(stats.reflected), hint: 'Learning from outcomes', icon: BookOpen, tile: 'icon-tile-info' },
    {
      label: 'Closest call',
      value: stats.closest ? `${stats.closest.gap.toFixed(2)} pts` : '—',
      hint: stats.closest ? stats.closest.title : 'Add options to compare',
      icon: Gauge,
      tile: 'icon-tile-warning',
    },
  ];

  return (
    <div className="page">
      <PageHeader
        eyebrow="Thinking · Decisions"
        title="Decision Studio"
        description="Make important choices with a clear head. Score options against what matters, see how sensitive the result is, then record the call and reflect on it later."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setCreateOpen(true)}>
            <Plus size={16} /> New decision
          </button>
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
        {tiles.map((tile) => {
          const Icon = tile.icon;
          return (
            <div key={tile.label} className="card flex items-center gap-3.5 p-4 sm:p-5">
              <span className={cn('icon-tile !h-11 !w-11 !rounded-xl', tile.tile)}>
                <Icon size={19} />
              </span>
              <div className="min-w-0">
                <div className="truncate text-[22px] font-extrabold leading-tight tracking-[-0.04em] text-text">{tile.value}</div>
                <div className="mt-0.5 truncate text-[12px] font-semibold text-text2">{tile.label}</div>
                <div className="mt-0.5 truncate text-[11px] text-muted">{tile.hint}</div>
              </div>
            </div>
          );
        })}
      </div>

      {decisions.length === 0 ? (
        <EmptyState
          icon={Scale}
          title="Make the next hard choice easier"
          description="Start a decision, list your real options, and score them against what matters to you. LIFELINE shows the weighted result and how sensitive it is, then keeps a journal of what you chose and what happened."
          action={
            <button type="button" className="btn btn-primary" onClick={() => setCreateOpen(true)}>
              <Plus size={16} /> Start your first decision
            </button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {decisions.map((decision) => {
            const analysis = analyzeDecision(decision);
            const chosen = decision.options.find((o) => o.id === decision.chosenOptionId);
            const leader = analysis.leader;
            return (
              <article key={decision.id} className="card group flex flex-col p-5 transition hover:border-line-strong">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {decision.status === 'decided' ? (
                      <span className="badge badge-success">
                        <CheckCircle2 size={11} /> Decided
                      </span>
                    ) : (
                      <span className="badge badge-accent">Open</span>
                    )}
                    {analysis.closeCall && decision.options.length >= 2 && (
                      <span className="badge badge-warning">Close call</span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon btn-sm -mr-1 -mt-1 hover:!bg-danger-soft hover:!text-danger"
                    onClick={() => setDeleteTarget(decision)}
                    aria-label={`Delete ${decision.title}`}
                    title="Delete decision"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>

                <h2 className="mt-3 text-[16px] font-bold leading-snug tracking-[-0.02em] text-text">
                  <Link to={`/decisions/${decision.id}`} className="outline-none transition hover:text-accent focus-visible:underline">
                    {decision.title}
                  </Link>
                </h2>
                {decision.context && <p className="mt-1.5 line-clamp-2 text-[12.5px] leading-relaxed text-muted">{decision.context}</p>}

                {decision.status === 'decided' && chosen ? (
                  <div className="mt-4 rounded-xl border border-success/25 bg-success-soft px-3.5 py-3">
                    <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.1em] text-success">
                      <Check size={12} /> You chose
                    </div>
                    <div className="mt-0.5 text-[13.5px] font-bold text-text">{chosen.name}</div>
                    <div className="mt-0.5 text-[11px] text-muted">
                      Recorded {formatLocalDateTime(decision.decidedAt ?? decision.updatedAt)}
                      {decision.outcomeNotes.trim() ? ' · Reflection added' : ''}
                    </div>
                  </div>
                ) : leader ? (
                  <div className="mt-4 rounded-xl border border-accent-border bg-accent-soft/45 px-3.5 py-3">
                    <div className="text-[10px] font-bold uppercase tracking-[0.1em] text-accent">Current leader</div>
                    <div className="mt-0.5 flex flex-wrap items-baseline justify-between gap-2">
                      <span className="text-[13.5px] font-bold text-text">{leader.name}</span>
                      <span className="text-[12px] font-bold tabular-nums text-accent">{leader.score.toFixed(2)} / 10</span>
                    </div>
                    {analysis.runnerUp && (
                      <div className="mt-0.5 text-[11px] text-muted">
                        {analysis.closeCall ? `Only ${analysis.gap.toFixed(2)} ahead of ${analysis.runnerUp.name} — treat this as a close call.` : `${analysis.gap.toFixed(2)} ahead of ${analysis.runnerUp.name}.`}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="mt-4 rounded-xl border border-dashed border-line bg-surface2/50 px-3.5 py-3 text-[12px] text-muted">Add options and scores to see the analysis.</div>
                )}

                {analysis.ranked.length > 0 && (
                  <div className="mt-4 space-y-2">
                    {analysis.ranked.slice(0, 3).map((ranked) => {
                      const optIndex = decision.options.findIndex((o) => o.id === ranked.optionId);
                      const tone = OPTION_TONES[Math.max(0, optIndex) % OPTION_TONES.length];
                      return (
                        <div key={ranked.optionId} className="flex items-center gap-2.5">
                          <span className="w-[110px] shrink-0 truncate text-[11.5px] font-semibold text-text2 sm:w-[150px]">{ranked.name}</span>
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface3">
                            <div className="h-full rounded-full transition-all duration-500" style={{ width: `${Math.max(2, (ranked.score / 10) * 100)}%`, background: colorVar(tone) }} />
                          </div>
                          <span className="w-9 shrink-0 text-right text-[11px] font-bold tabular-nums text-text2">{ranked.score.toFixed(2)}</span>
                        </div>
                      );
                    })}
                    {analysis.ranked.length > 3 && <div className="text-[10.5px] text-faint">+ {analysis.ranked.length - 3} more option{analysis.ranked.length - 3 === 1 ? '' : 's'}</div>}
                  </div>
                )}

                <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
                  <span className="text-[11px] text-muted">
                    {decision.options.length} option{decision.options.length === 1 ? '' : 's'} · {decision.criteria.length} criteri{decision.criteria.length === 1 ? 'on' : 'a'}
                    {decision.reviewDate ? ` · Review ${formatShortDate(decision.reviewDate)}` : ''}
                  </span>
                  <Link to={`/decisions/${decision.id}`} className="btn btn-secondary btn-sm">
                    Open studio <ArrowRight size={13} />
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <NewDecisionModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(decision) => {
          setCreateOpen(false);
          navigate(`/decisions/${decision.id}`);
        }}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete this decision?"
        description={`“${deleteTarget?.title ?? ''}” will be removed permanently, including its options, scores, recorded choice and reflections. Notes and tasks already exported from it will stay.`}
        confirmLabel="Delete decision"
        loading={deleting}
        onConfirm={() => void handleDelete()}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Detail / studio view                                                */
/* ------------------------------------------------------------------ */

function DetailSkeleton() {
  return (
    <div className="page">
      <div className="mb-6 space-y-3">
        <div className="skeleton h-3 w-28" />
        <div className="skeleton h-9 w-2/3 max-w-[420px]" />
        <div className="skeleton h-4 w-[430px] max-w-full" />
      </div>
      <div className="grid gap-5 xl:grid-cols-12">
        <div className="space-y-5 xl:col-span-8">
          <div className="skeleton h-[230px] rounded-[20px]" />
          <div className="skeleton h-[270px] rounded-[20px]" />
          <div className="skeleton h-[230px] rounded-[20px]" />
          <div className="skeleton h-[280px] rounded-[20px]" />
        </div>
        <div className="space-y-5 xl:col-span-4">
          <div className="skeleton h-[350px] rounded-[20px]" />
          <div className="skeleton h-[330px] rounded-[20px]" />
        </div>
      </div>
    </div>
  );
}

function DecisionStudio({ id }: { id: string }) {
  const { toast } = useToast();
  const navigate = useNavigate();
  const [decision, setDecision] = useState<Decision | null>(null);
  const [draft, setDraft] = useState<Decision | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [selectedChoiceId, setSelectedChoiceId] = useState<string | null>(null);
  const [choiceNotes, setChoiceNotes] = useState('');
  const [showChoiceForm, setShowChoiceForm] = useState(false);
  const [deciding, setDeciding] = useState(false);
  const [reflection, setReflection] = useState('');
  const [savingReflection, setSavingReflection] = useState(false);
  const [exportBusy, setExportBusy] = useState<'note' | 'task' | null>(null);
  const [exportedNoteId, setExportedNoteId] = useState<string | null>(null);
  const [exportedTaskId, setExportedTaskId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<{ decision: Decision }>(`/decisions/${id}`);
      setDecision(res.decision);
      setDraft(res.decision);
      setReflection(res.decision.outcomeNotes);
      setChoiceNotes(res.decision.outcomeNotes);
      setSelectedChoiceId(res.decision.chosenOptionId ?? null);
      setShowChoiceForm(res.decision.status === 'open');
      setDirty(false);
      setFormError('');
      setExportedNoteId(null);
      setExportedTaskId(null);
      setError('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const analysis = useMemo(() => (draft ? analyzeDecision(draft) : null), [draft]);

  const updateDraft = (mutator: (d: Decision) => Decision) => {
    setDraft((prev) => (prev ? mutator(prev) : prev));
    setDirty(true);
  };

  const validateDraft = (d: Decision): string | null => {
    if (!d.title.trim()) return 'Give the decision a clear title.';
    if (d.options.length < 2) return 'Add at least two options.';
    if (d.options.length > MAX_OPTIONS) return `Use up to ${MAX_OPTIONS} options.`;
    if (d.options.some((o) => !o.name.trim())) return 'Every option needs a name.';
    if (d.criteria.length < 1) return 'Add at least one criterion.';
    if (d.criteria.length > MAX_CRITERIA) return `Use up to ${MAX_CRITERIA} criteria.`;
    if (d.criteria.some((c) => !c.name.trim())) return 'Every criterion needs a name.';
    const names = d.options.map((o) => o.name.trim().toLowerCase());
    if (new Set(names).size !== names.length) return 'Give each option a different name so the scorecard stays clear.';
    const critNames = d.criteria.map((c) => c.name.trim().toLowerCase());
    if (new Set(critNames).size !== critNames.length) return 'Give each criterion a different name.';
    return null;
  };

  const saveDraft = async (): Promise<Decision | null> => {
    if (!draft) return null;
    const problem = validateDraft(draft);
    if (problem) {
      setFormError(problem);
      return null;
    }
    setFormError('');
    setSaving(true);
    try {
      const payload = {
        title: draft.title.trim(),
        context: draft.context,
        options: draft.options.map((o) => ({ id: o.id, name: o.name.trim(), notes: o.notes?.trim() || undefined })),
        criteria: draft.criteria.map((c) => ({ id: c.id, name: c.name.trim(), weight: c.weight })),
        scores: draft.scores,
        reviewDate: draft.reviewDate || null,
      };
      const res = await api.put<{ decision: Decision }>(`/decisions/${id}`, payload);
      setDecision(res.decision);
      setDraft(res.decision);
      setDirty(false);
      return res.decision;
    } catch (err) {
      const message = errorMessage(err);
      setFormError(message);
      toast(message, 'error');
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async () => {
    const saved = await saveDraft();
    if (saved) toast('Decision saved.', 'success');
  };

  const addOption = () => {
    updateDraft((d) => {
      if (d.options.length >= MAX_OPTIONS) return d;
      const optionId = uid('opt');
      const nextLetter = String.fromCharCode(65 + d.options.length);
      const optionScores = Object.fromEntries(d.criteria.map((c) => [c.id, 5]));
      return {
        ...d,
        options: [...d.options, { id: optionId, name: `Option ${nextLetter}`, notes: '' }],
        scores: { ...d.scores, [optionId]: optionScores },
      };
    });
  };

  const updateOption = (optionId: string, patch: Partial<DecisionOption>) => {
    updateDraft((d) => ({ ...d, options: d.options.map((o) => (o.id === optionId ? { ...o, ...patch } : o)) }));
  };

  const removeOption = (optionId: string) => {
    updateDraft((d) => {
      if (d.options.length <= 2) return d;
      const scores = { ...d.scores };
      delete scores[optionId];
      const wasChosen = d.chosenOptionId === optionId;
      return {
        ...d,
        options: d.options.filter((o) => o.id !== optionId),
        scores,
        chosenOptionId: wasChosen ? null : d.chosenOptionId,
        status: wasChosen ? 'open' : d.status,
      };
    });
    setSelectedChoiceId((prev) => (prev === optionId ? null : prev));
  };

  const addCriterion = () => {
    updateDraft((d) => {
      if (d.criteria.length >= MAX_CRITERIA) return d;
      const criterionId = uid('crit');
      const scores: Decision['scores'] = {};
      for (const option of d.options) {
        scores[option.id] = { ...(d.scores[option.id] ?? {}), [criterionId]: 5 };
      }
      return {
        ...d,
        criteria: [...d.criteria, { id: criterionId, name: 'New criterion', weight: 3 }],
        scores,
      };
    });
  };

  const updateCriterion = (criterionId: string, patch: Partial<DecisionCriterion>) => {
    updateDraft((d) => ({ ...d, criteria: d.criteria.map((c) => (c.id === criterionId ? { ...c, ...patch } : c)) }));
  };

  const removeCriterion = (criterionId: string) => {
    updateDraft((d) => {
      if (d.criteria.length <= 1) return d;
      const scores: Decision['scores'] = {};
      for (const option of d.options) {
        const row = { ...(d.scores[option.id] ?? {}) };
        delete row[criterionId];
        scores[option.id] = row;
      }
      return { ...d, criteria: d.criteria.filter((c) => c.id !== criterionId), scores };
    });
  };

  const setScore = (optionId: string, criterionId: string, raw: string) => {
    const parsed = Number(raw);
    const value = Number.isFinite(parsed) ? Math.max(0, Math.min(10, parsed)) : 0;
    updateDraft((d) => ({
      ...d,
      scores: { ...d.scores, [optionId]: { ...(d.scores[optionId] ?? {}), [criterionId]: value } },
    }));
  };

  const handleDecide = async () => {
    if (!draft || !analysis) return;
    if (!selectedChoiceId || !draft.options.some((o) => o.id === selectedChoiceId)) {
      toast('Choose the option you want to record first.', 'info');
      return;
    }
    let base = draft;
    if (dirty) {
      const saved = await saveDraft();
      if (!saved) return;
      base = saved;
      if (!saved.options.some((o) => o.id === selectedChoiceId)) {
        toast('The selected option was removed. Choose again.', 'info');
        return;
      }
    }
    setDeciding(true);
    try {
      const res = await api.post<{ decision: Decision }>(`/decisions/${id}/decide`, {
        chosenOptionId: selectedChoiceId,
        outcomeNotes: choiceNotes,
        reviewDate: base.reviewDate || null,
      });
      setDecision(res.decision);
      setDraft(res.decision);
      setReflection(res.decision.outcomeNotes);
      setChoiceNotes(res.decision.outcomeNotes);
      setDirty(false);
      setShowChoiceForm(false);
      setFormError('');
      toast('Decision recorded. Come back to reflect on how it goes.', 'success');
      window.dispatchEvent(new Event('lifeline:notifications-changed'));
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setDeciding(false);
    }
  };

  const handleSaveReflection = async () => {
    if (!draft) return;
    if (dirty) {
      const saved = await saveDraft();
      if (!saved) return;
    }
    setSavingReflection(true);
    try {
      const res = await api.post<{ decision: Decision }>(`/decisions/${id}/review`, { outcomeNotes: reflection });
      setDecision(res.decision);
      setDraft((prev) => (prev ? { ...prev, outcomeNotes: res.decision.outcomeNotes } : res.decision));
      setReflection(res.decision.outcomeNotes);
      toast('Reflection saved.', 'success');
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setSavingReflection(false);
    }
  };

  const handleExport = async (kind: 'note' | 'task') => {
    if (dirty) {
      const saved = await saveDraft();
      if (!saved) return;
    }
    setExportBusy(kind);
    try {
      if (kind === 'note') {
        const res = await api.post<{ note: Note }>(`/decisions/${id}/export/note`);
        setExportedNoteId(res.note.id);
        toast('Decision summary saved as a Markdown note.', 'success');
      } else {
        const res = await api.post<{ task: Task }>(`/decisions/${id}/export/task`, {});
        setExportedTaskId(res.task.id);
        toast(`Task created: “${res.task.title}”.`, 'success');
      }
      window.dispatchEvent(new Event('lifeline:notifications-changed'));
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setExportBusy(null);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await api.delete(`/decisions/${id}`);
      toast('Decision deleted.', 'success');
      navigate('/decisions');
    } catch (err) {
      toast(errorMessage(err), 'error');
      setDeleting(false);
    }
  };

  if (loading) return <DetailSkeleton />;

  if (error || !draft || !decision || !analysis) {
    return (
      <div className="page">
        <div className="card mx-auto mt-16 max-w-md p-7 text-center">
          <div className="icon-tile icon-tile-danger mx-auto mb-4">
            <AlertTriangle size={19} />
          </div>
          <h1 className="text-[18px] font-bold text-text">Could not open this decision</h1>
          <p className="mt-2 text-[13px] leading-relaxed text-muted">{error || 'This decision does not exist or was deleted.'}</p>
          <div className="mt-5 flex justify-center gap-2">
            <Link to="/decisions" className="btn btn-secondary">
              <ArrowLeft size={15} /> All decisions
            </Link>
            <button type="button" className="btn btn-primary" onClick={() => void load()}>
              <RefreshCw size={15} /> Try again
            </button>
          </div>
        </div>
      </div>
    );
  }

  const chosen = decision.options.find((o) => o.id === decision.chosenOptionId) ?? null;
  const isDecided = decision.status === 'decided';
  const sourceOptions = draft.options;
  const scoreOf = (optionId: string, criterionId: string) => draft.scores[optionId]?.[criterionId] ?? 0;
  const optionTone = (optionId: string) => OPTION_TONES[Math.max(0, sourceOptions.findIndex((o) => o.id === optionId)) % OPTION_TONES.length];

  return (
    <div className="page">
      <Link to="/decisions" className="btn btn-ghost btn-sm -ml-2 mb-3">
        <ArrowLeft size={15} /> All decisions
      </Link>
      <PageHeader
        eyebrow={
          <span className="inline-flex flex-wrap items-center gap-2">
            Decision Studio
            <span className={cn('badge !h-[21px] !px-2 !text-[10px]', isDecided ? 'badge-success' : 'badge-accent')}>{isDecided ? 'Decided' : 'Open'}</span>
          </span>
        }
        title={draft.title.trim() || 'Untitled decision'}
        description={
          isDecided
            ? 'This choice is recorded in your journal. You can still adjust the scorecard, change the call or add a reflection.'
            : 'Shape the options, decide what matters and score each choice. The live analysis updates as you type.'
        }
        actions={
          <>
            <button type="button" className="btn btn-primary" onClick={() => void handleSave()} disabled={saving || !dirty}>
              {saving ? <Loader2 size={15} className="spin" /> : <Save size={15} />}
              {saving ? 'Saving…' : 'Save changes'}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-icon"
              onClick={() => setDeleteOpen(true)}
              aria-label="Delete decision"
              title="Delete decision"
            >
              <Trash2 size={15} />
            </button>
          </>
        }
      />

      {formError && (
        <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-danger/25 bg-danger-soft px-3.5 py-3 text-[12.5px] leading-relaxed text-danger" role="alert">
          <AlertTriangle size={15} className="mt-0.5 shrink-0" />
          <span className="flex-1">{formError}</span>
          <button type="button" onClick={() => setFormError('')} className="shrink-0 rounded p-0.5 hover:bg-danger/10" aria-label="Dismiss error">
            <X size={13} />
          </button>
        </div>
      )}

      <div className="grid items-start gap-5 xl:grid-cols-12">
        {/* Left column: editor */}
        <div className="space-y-5 xl:col-span-8">
          {/* The decision */}
          <section className="card p-5" aria-labelledby="decision-details-title">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="decision-details-title" className="section-title">The decision</h2>
              <span className={cn('inline-flex items-center gap-1.5 text-[11px] font-semibold', dirty ? 'text-warning' : 'text-muted')}>
                <span className={cn('h-1.5 w-1.5 rounded-full', dirty ? 'bg-warning' : 'bg-success')} />
                {dirty ? 'Unsaved changes' : 'All changes saved'}
              </span>
            </div>
            <div className="mt-4 space-y-4">
              <div>
                <label htmlFor="studio-title" className="label">Decision title</label>
                <input
                  id="studio-title"
                  type="text"
                  className="input"
                  value={draft.title}
                  maxLength={160}
                  onChange={(event) => updateDraft((d) => ({ ...d, title: event.target.value }))}
                  placeholder="What are you deciding?"
                />
              </div>
              <div>
                <label htmlFor="studio-context" className="label">Context</label>
                <textarea
                  id="studio-context"
                  className="textarea"
                  rows={3}
                  value={draft.context}
                  maxLength={3000}
                  onChange={(event) => updateDraft((d) => ({ ...d, context: event.target.value }))}
                  placeholder="What is happening, what constraints matter, and what would a good outcome look like?"
                />
                <p className="mt-1.5 text-[11px] leading-relaxed text-muted">Writing the context down first makes it easier to notice what you are really optimizing for.</p>
              </div>
            </div>
          </section>

          {/* Options */}
          <section className="card p-5" aria-labelledby="decision-options-title">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 id="decision-options-title" className="section-title">Options</h2>
                <p className="mt-1 text-[11.5px] text-muted">Include the realistic alternatives — even the uncomfortable ones.</p>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={addOption} disabled={draft.options.length >= MAX_OPTIONS}>
                <Plus size={13} /> Add option
              </button>
            </div>
            <div className="mt-4 space-y-3">
              {draft.options.map((option, index) => {
                const tone = OPTION_TONES[index % OPTION_TONES.length];
                return (
                  <div key={option.id} className="rounded-xl border border-line bg-surface2/45 p-3.5">
                    <div className="flex items-start gap-3">
                      <span
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-line text-[12px] font-extrabold"
                        style={{ background: colorSoftVar(tone), color: colorVar(tone) }}
                        aria-hidden="true"
                      >
                        {String.fromCharCode(65 + index)}
                      </span>
                      <div className="min-w-0 flex-1 space-y-2">
                        <div>
                          <label htmlFor={`option-name-${option.id}`} className="sr-only">Option {index + 1} name</label>
                          <input
                            id={`option-name-${option.id}`}
                            type="text"
                            className="input !h-[38px] !text-[13px] font-semibold"
                            value={option.name}
                            maxLength={120}
                            placeholder={`Option ${String.fromCharCode(65 + index)}`}
                            onChange={(event) => updateOption(option.id, { name: event.target.value })}
                          />
                        </div>
                        <div>
                          <label htmlFor={`option-notes-${option.id}`} className="sr-only">Option {index + 1} notes</label>
                          <input
                            id={`option-notes-${option.id}`}
                            type="text"
                            className="input !h-[34px] !text-[12px]"
                            value={option.notes ?? ''}
                            maxLength={500}
                            placeholder="Short notes: cost, trade-offs, what it unlocks (optional)"
                            onChange={(event) => updateOption(option.id, { notes: event.target.value })}
                          />
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon btn-sm hover:!bg-danger-soft hover:!text-danger"
                        onClick={() => removeOption(option.id)}
                        disabled={draft.options.length <= 2}
                        aria-label={`Remove option ${option.name || index + 1}`}
                        title={draft.options.length <= 2 ? 'Keep at least two options' : 'Remove option'}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            {draft.options.length <= 2 && <p className="mt-2.5 text-[10.5px] text-faint">A comparison needs at least two options. Add another to widen the choice.</p>}
          </section>

          {/* Criteria */}
          <section className="card p-5" aria-labelledby="decision-criteria-title">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 id="decision-criteria-title" className="section-title">What matters</h2>
                <p className="mt-1 text-[11.5px] text-muted">Name the criteria and weight how much each one counts.</p>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={addCriterion} disabled={draft.criteria.length >= MAX_CRITERIA}>
                <Plus size={13} /> Add criterion
              </button>
            </div>
            <div className="mt-4 space-y-2.5">
              {draft.criteria.map((criterion, index) => (
                <div key={criterion.id} className="flex flex-col gap-2.5 rounded-xl border border-line bg-surface2/45 p-3 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <label htmlFor={`criterion-name-${criterion.id}`} className="sr-only">Criterion {index + 1} name</label>
                    <input
                      id={`criterion-name-${criterion.id}`}
                      type="text"
                      className="input !h-[38px] !text-[13px] font-semibold"
                      value={criterion.name}
                      maxLength={100}
                      placeholder="e.g. Long-term growth"
                      onChange={(event) => updateCriterion(criterion.id, { name: event.target.value })}
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <label htmlFor={`criterion-weight-${criterion.id}`} className="sr-only">Weight for criterion {index + 1}</label>
                    <select
                      id={`criterion-weight-${criterion.id}`}
                      className="select !h-[38px] !w-[142px] !text-[12px]"
                      value={criterion.weight}
                      onChange={(event) => updateCriterion(criterion.id, { weight: Math.max(1, Math.min(5, Number(event.target.value) || 3)) })}
                    >
                      {[1, 2, 3, 4, 5].map((weight) => (
                        <option key={weight} value={weight}>
                          Weight {weight} · {WEIGHT_LABELS[weight]}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon btn-sm hover:!bg-danger-soft hover:!text-danger"
                      onClick={() => removeCriterion(criterion.id)}
                      disabled={draft.criteria.length <= 1}
                      aria-label={`Remove criterion ${criterion.name || index + 1}`}
                      title={draft.criteria.length <= 1 ? 'Keep at least one criterion' : 'Remove criterion'}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-3 flex items-start gap-2 text-[11px] leading-relaxed text-muted">
              <Scale size={13} className="mt-0.5 shrink-0" />
              Weights run from 1 (slight) to 5 (critical). The weighted score is each option’s ratings multiplied by these weights, then divided by the total weight — so it stays on a 0–10 scale.
            </p>
          </section>

          {/* Score matrix */}
          <section className="card p-5" aria-labelledby="decision-scores-title">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 id="decision-scores-title" className="section-title">Score the options</h2>
                <p className="mt-1 text-[11.5px] text-muted">Rate each option from 0 to 10 on every criterion. Half points are allowed.</p>
              </div>
              <span className="text-[11px] text-muted">Total weight: <strong className="font-bold text-text2">{analysis.totalWeight}</strong></span>
            </div>
            <div className="mt-4 overflow-x-auto rounded-xl border border-line">
              <table className="w-full min-w-[620px] border-collapse text-left">
                <thead>
                  <tr className="bg-surface2/70">
                    <th scope="col" className="w-[190px] px-3.5 py-3 text-[10.5px] font-bold uppercase tracking-[0.08em] text-muted">Criterion</th>
                    {draft.options.map((option, index) => (
                      <th key={option.id} scope="col" className="min-w-[150px] px-3.5 py-3">
                        <span className="flex items-center gap-1.5 text-[11.5px] font-bold text-text">
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[9px] font-extrabold" style={{ background: colorSoftVar(OPTION_TONES[index % OPTION_TONES.length]), color: colorVar(OPTION_TONES[index % OPTION_TONES.length]) }}>
                            {String.fromCharCode(65 + index)}
                          </span>
                          <span className="truncate">{option.name.trim() || `Option ${String.fromCharCode(65 + index)}`}</span>
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {draft.criteria.map((criterion) => (
                    <tr key={criterion.id} className="border-t border-line">
                      <th scope="row" className="px-3.5 py-3.5 align-middle">
                        <div className="text-[12px] font-semibold leading-snug text-text">{criterion.name.trim() || 'Unnamed criterion'}</div>
                        <div className="mt-1 flex items-center gap-1.5 text-[10px] text-muted">
                          <span className="badge badge-neutral !h-[18px] !px-1.5 !text-[9.5px]">Weight {criterion.weight}</span>
                          {WEIGHT_LABELS[criterion.weight]}
                        </div>
                      </th>
                      {draft.options.map((option) => {
                        const value = scoreOf(option.id, criterion.id);
                        return (
                          <td key={option.id} className="px-3.5 py-3.5 align-middle">
                            <div className="flex items-center gap-2">
                              <input
                                type="range"
                                min={0}
                                max={10}
                                step={0.5}
                                value={value}
                                onChange={(event) => setScore(option.id, criterion.id, event.target.value)}
                                className="range min-w-[84px] flex-1"
                                aria-label={`Score for ${option.name.trim() || 'option'} on ${criterion.name.trim() || 'criterion'}`}
                              />
                              <span className="w-8 shrink-0 text-right text-[12px] font-bold tabular-nums text-text">{Number.isInteger(value) ? value.toFixed(0) : value.toFixed(1)}</span>
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2.5 text-[10.5px] leading-relaxed text-faint">Ratings are your honest judgement in the moment. Revisit them if new information appears.</p>
          </section>

          {/* Reflection */}
          {isDecided ? (
            <section className="card p-5" aria-labelledby="decision-reflection-title">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 id="decision-reflection-title" className="section-title">Reflection</h2>
                  <p className="mt-1 text-[11.5px] text-muted">Come back after you have lived with the choice for a while.</p>
                </div>
                <span className="badge badge-success">
                  <CheckCircle2 size={11} /> Decided {formatLocalDateTime(decision.decidedAt ?? decision.updatedAt)}
                </span>
              </div>
              <div className="mt-4 space-y-4">
                <div>
                  <label htmlFor="reflection-notes" className="label">How did it go?</label>
                  <textarea
                    id="reflection-notes"
                    className="textarea"
                    rows={5}
                    value={reflection}
                    maxLength={5000}
                    onChange={(event) => setReflection(event.target.value)}
                    placeholder="What happened after you decided? Would you choose the same again? What would you do differently next time?"
                  />
                </div>
                <div className="max-w-[240px]">
                  <label htmlFor="reflection-review-date" className="label">Review date <span className="font-normal normal-case tracking-normal text-faint">(optional)</span></label>
                  <input
                    id="reflection-review-date"
                    type="date"
                    className="input"
                    value={draft.reviewDate ?? ''}
                    onChange={(event) => updateDraft((d) => ({ ...d, reviewDate: event.target.value || null }))}
                  />
                  <p className="mt-1.5 text-[11px] leading-relaxed text-muted">Set a date to check back on this decision.</p>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
                  <span className="text-[11px] text-muted">Reflections are private and only visible in your workspace.</span>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleSaveReflection()} disabled={savingReflection || saving}>
                    {savingReflection ? <Loader2 size={13} className="spin" /> : <Save size={13} />}
                    {savingReflection ? 'Saving…' : 'Save reflection'}
                  </button>
                </div>
              </div>
            </section>
          ) : (
            <section className="rounded-[20px] border border-dashed border-line bg-surface2/35 px-5 py-4">
              <div className="flex items-start gap-2.5">
                <BookOpen size={15} className="mt-0.5 shrink-0 text-muted" />
                <p className="text-[12px] leading-relaxed text-muted">
                  <strong className="font-semibold text-text2">Reflection comes after the decision.</strong> Once you record a choice, this space opens so you can write down how it went and what you learned.
                </p>
              </div>
            </section>
          )}
        </div>

        {/* Right rail: analysis + decision */}
        <div className="space-y-5 xl:col-span-4">
          <section className="card p-5" aria-labelledby="decision-analysis-title">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="icon-tile icon-tile-accent !h-9 !w-9 !rounded-[10px]">
                  <Sparkles size={16} />
                </span>
                <div>
                  <h2 id="decision-analysis-title" className="section-title">Live analysis</h2>
                  <p className="text-[10.5px] text-muted">Weighted scorecard</p>
                </div>
              </div>
              <span className="badge badge-neutral">0–10 scale</span>
            </div>

            {analysis.leader ? (
              <>
                <div className="mt-4 rounded-xl border border-accent-border bg-accent-soft/45 px-4 py-3.5">
                  <div className="text-[10px] font-bold uppercase tracking-[0.1em] text-accent">Current leader</div>
                  <div className="mt-1 flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-[16px] font-bold leading-snug tracking-[-0.02em] text-text">{analysis.leader.name}</span>
                    <span className="text-[15px] font-extrabold tabular-nums tracking-[-0.02em] text-accent">{analysis.leader.score.toFixed(2)}</span>
                  </div>
                  {analysis.runnerUp && (
                    <div className="mt-1 text-[11.5px] leading-relaxed text-muted">
                      {analysis.closeCall
                        ? `Close call: ${analysis.gap.toFixed(2)} points ahead of ${analysis.runnerUp.name}. Sleep on it and check what you are weighting.`
                        : `${analysis.gap.toFixed(2)} points ahead of ${analysis.runnerUp.name}.`}
                    </div>
                  )}
                </div>

                {analysis.closeCall && (
                  <div className="mt-3 flex items-start gap-2 rounded-xl border border-warning/25 bg-warning-soft px-3 py-2.5 text-[11.5px] leading-relaxed text-warning">
                    <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                    <span>The top two options are within half a point. Small changes in weight could flip the result.</span>
                  </div>
                )}

                <ol className="mt-4 space-y-3">
                  {analysis.ranked.map((ranked, index) => {
                    const tone = optionTone(ranked.optionId);
                    return (
                      <li key={ranked.optionId}>
                        <div className="mb-1 flex items-center justify-between gap-2 text-[12px]">
                          <span className="flex min-w-0 items-center gap-1.5">
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[9.5px] font-extrabold" style={{ background: colorSoftVar(tone), color: colorVar(tone) }}>
                              {index + 1}
                            </span>
                            <span className="truncate font-semibold text-text2">{ranked.name}</span>
                          </span>
                          <span className="shrink-0 font-bold tabular-nums text-text">{ranked.score.toFixed(2)}</span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-surface3">
                          <div className="h-full rounded-full transition-all duration-500" style={{ width: `${Math.max(2, (ranked.score / 10) * 100)}%`, background: colorVar(tone) }} />
                        </div>
                        {ranked.optionId === decision.chosenOptionId && <div className="mt-1 text-[10px] font-bold uppercase tracking-[0.08em] text-success">Your recorded choice</div>}
                      </li>
                    );
                  })}
                </ol>

                <div className="mt-4 space-y-2.5 border-t border-line pt-4 text-[11.5px] leading-relaxed text-muted">
                  <p className="flex items-start gap-2">
                    <Gauge size={13} className="mt-0.5 shrink-0 text-info" />
                    <span>
                      <strong className="font-semibold text-text2">Sensitivity:</strong>{' '}
                      {analysis.sensitivity.length > 0
                        ? `removing ${analysis.sensitivity.map((name) => `“${name}”`).join(' or ')} from the criteria would change which option leads. Check whether that criterion deserves its weight.`
                        : draft.criteria.length > 1
                          ? 'no single criterion changes the leader when removed on its own. The result is not fragile.'
                          : 'add more criteria to test how sensitive the result is.'}
                    </span>
                  </p>
                  <p className="text-[10.5px] leading-relaxed text-faint">
                    Scores come only from the weights and ratings you enter. They make your reasoning visible; they do not make the choice for you.
                  </p>
                </div>
              </>
            ) : (
              <p className="mt-4 text-[12.5px] leading-relaxed text-muted">Add at least two named options and one weighted criterion to see the weighted scorecard.</p>
            )}
          </section>

          {/* Make the call */}
          <section className="card p-5" aria-labelledby="decision-call-title">
            <div className="flex items-center gap-2.5">
              <span className="icon-tile icon-tile-success !h-9 !w-9 !rounded-[10px]">
                <CheckCircle2 size={16} />
              </span>
              <div>
                <h2 id="decision-call-title" className="section-title">Make the call</h2>
                <p className="text-[10.5px] text-muted">The scorecard informs; you decide</p>
              </div>
            </div>

            {isDecided && chosen && !showChoiceForm ? (
              <>
                <div className="mt-4 rounded-xl border border-success/25 bg-success-soft px-4 py-3.5">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.1em] text-success">
                    <Check size={12} /> You chose
                  </div>
                  <div className="mt-1 text-[16px] font-bold leading-snug tracking-[-0.02em] text-text">{chosen.name}</div>
                  <div className="mt-1 text-[11.5px] text-muted">
                    Recorded {formatLocalDateTime(decision.decidedAt ?? decision.updatedAt)}
                    {draft.reviewDate ? ` · Review on ${formatShortDate(draft.reviewDate)}` : ''}
                  </div>
                  {chosen.notes && <p className="mt-2 text-[11.5px] leading-relaxed text-text2">{chosen.notes}</p>}
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm mt-3 w-full"
                  onClick={() => {
                    setChoiceNotes(reflection);
                    setSelectedChoiceId(decision.chosenOptionId);
                    setShowChoiceForm(true);
                  }}
                >
                  Change this decision
                </button>
                <p className="mt-2.5 text-[10.5px] leading-relaxed text-faint">It is fine to change your mind when the facts change. Update the reflection afterwards.</p>
              </>
            ) : (
              <>
                {isDecided && (
                  <div className="mt-3 rounded-xl border border-warning/25 bg-warning-soft px-3 py-2.5 text-[11.5px] leading-relaxed text-warning">
                    Changing the call replaces your recorded choice and the short “why” note below. Your reflection stays unless you edit it.
                  </div>
                )}
                <fieldset className="mt-4">
                  <legend className="label">Which option are you choosing?</legend>
                  <div className="space-y-2">
                    {sourceOptions.map((option, index) => {
                      const active = selectedChoiceId === option.id;
                      const tone = OPTION_TONES[index % OPTION_TONES.length];
                      return (
                        <label
                          key={option.id}
                          className={cn(
                            'flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5 transition',
                            active ? 'border-accent-border bg-accent-soft/55' : 'border-line bg-surface2/45 hover:border-line-strong',
                          )}
                        >
                          <input
                            type="radio"
                            name="decision-choice"
                            className="sr-only"
                            checked={active}
                            onChange={() => setSelectedChoiceId(option.id)}
                          />
                          <span
                            className={cn('mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2', active ? 'border-accent bg-accent' : 'border-line-strong bg-surface')}
                            aria-hidden="true"
                          >
                            {active && <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-ink)]" />}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-1.5 text-[12.5px] font-semibold text-text">
                              <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: colorVar(tone) }} />
                              {option.name.trim() || `Option ${String.fromCharCode(65 + index)}`}
                            </span>
                            {option.notes && <span className="mt-0.5 block text-[11px] leading-relaxed text-muted">{option.notes}</span>}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>

                <div className="mt-4">
                  <label htmlFor="choice-notes" className="label">Why this option? <span className="font-normal normal-case tracking-normal text-faint">(optional)</span></label>
                  <textarea
                    id="choice-notes"
                    className="textarea !text-[12.5px]"
                    rows={3}
                    value={choiceNotes}
                    maxLength={5000}
                    onChange={(event) => setChoiceNotes(event.target.value)}
                    placeholder="What tipped the balance? What are you accepting or giving up?"
                  />
                </div>

                <div className="mt-4">
                  <label htmlFor="choice-review-date" className="label">Review date <span className="font-normal normal-case tracking-normal text-faint">(optional)</span></label>
                  <input
                    id="choice-review-date"
                    type="date"
                    className="input"
                    value={draft.reviewDate ?? ''}
                    onChange={(event) => updateDraft((d) => ({ ...d, reviewDate: event.target.value || null }))}
                  />
                  <p className="mt-1.5 text-[11px] leading-relaxed text-muted">When should you check whether this choice worked?</p>
                </div>

                <div className="mt-4 flex flex-col gap-2">
                  <button type="button" className="btn btn-primary w-full" onClick={() => void handleDecide()} disabled={deciding || saving || !selectedChoiceId}>
                    {deciding || saving ? <Loader2 size={15} className="spin" /> : <Check size={15} />}
                    {deciding ? 'Recording…' : saving ? 'Saving changes…' : isDecided ? 'Update recorded decision' : 'Record decision'}
                  </button>
                  {isDecided && (
                    <button type="button" className="btn btn-ghost btn-sm w-full" onClick={() => setShowChoiceForm(false)} disabled={deciding || saving}>
                      Cancel
                    </button>
                  )}
                </div>
                <p className="mt-2.5 text-[10.5px] leading-relaxed text-faint">Unsaved scorecard edits are saved automatically before the decision is recorded.</p>
              </>
            )}
          </section>

          {/* Take it forward */}
          <section className="card p-5" aria-labelledby="decision-forward-title">
            <div className="flex items-center gap-2.5">
              <span className="icon-tile icon-tile-info !h-9 !w-9 !rounded-[10px]">
                <FileText size={16} />
              </span>
              <div>
                <h2 id="decision-forward-title" className="section-title">Take it forward</h2>
                <p className="text-[10.5px] text-muted">Save the reasoning or act on it</p>
              </div>
            </div>
            <div className="mt-4 space-y-2">
              <button type="button" className="btn btn-secondary w-full !justify-start" onClick={() => void handleExport('note')} disabled={exportBusy !== null || saving || analysis.ranked.length === 0}>
                {exportBusy === 'note' ? <Loader2 size={15} className="spin" /> : <FileText size={15} />}
                <span className="flex-1 text-left">{exportBusy === 'note' ? 'Saving note…' : 'Save as a Markdown note'}</span>
                <ArrowRight size={14} className="text-faint" />
              </button>
              {exportedNoteId && (
                <Link to={`/notes?note=${exportedNoteId}`} className="flex items-center gap-1.5 px-1 text-[11.5px] font-bold text-accent hover:underline">
                  <CheckCircle2 size={12} /> Open the note you created
                </Link>
              )}
              <button type="button" className="btn btn-secondary w-full !justify-start" onClick={() => void handleExport('task')} disabled={exportBusy !== null || saving || analysis.ranked.length === 0}>
                {exportBusy === 'task' ? <Loader2 size={15} className="spin" /> : <ListTodo size={15} />}
                <span className="flex-1 text-left">{exportBusy === 'task' ? 'Creating task…' : 'Create an action task'}</span>
                <ArrowRight size={14} className="text-faint" />
              </button>
              {exportedTaskId && (
                <Link to={`/tasks?task=${exportedTaskId}`} className="flex items-center gap-1.5 px-1 text-[11.5px] font-bold text-accent hover:underline">
                  <CheckCircle2 size={12} /> View the task you created
                </Link>
              )}
            </div>
            <p className="mt-3.5 text-[10.5px] leading-relaxed text-muted">
              The note includes context, options, weights, the ranked scorecard, sensitivity and any reflections. The task is created for your recorded choice, or the current leader if you have not decided yet. Unsaved edits are saved first.
            </p>
          </section>
        </div>
      </div>

      <ConfirmDialog
        open={deleteOpen}
        title="Delete this decision?"
        description={`“${decision.title}” will be removed permanently, including its options, scores, recorded choice and reflections. Notes and tasks already exported from it will stay.`}
        confirmLabel="Delete decision"
        loading={deleting}
        onConfirm={() => void handleDelete()}
        onClose={() => setDeleteOpen(false)}
      />
    </div>
  );
}

export function DecisionsPage() {
  const { id } = useParams<{ id: string }>();
  if (id) return <DecisionStudio key={id} id={id} />;
  return <DecisionsList />;
}
