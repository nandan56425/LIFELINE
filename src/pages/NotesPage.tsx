import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Bold,
  Check,
  Code,
  Eye,
  Heading2,
  Italic,
  Link2,
  List,
  ListChecks,
  Loader2,
  Pencil,
  Pin,
  Plus,
  Quote,
  RefreshCw,
  Search,
  Sparkles,
  StickyNote,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type { AiStatus, Note, Task } from '../../shared/types';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/ui/EmptyState';
import { Markdown } from '../components/ui/Markdown';
import { PageHeader } from '../components/ui/PageHeader';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import { formatLocalDateTime, formatShortDate } from '../lib/dates';
import { cn, errorMessage, NOTE_CATEGORIES } from '../lib/format';

interface NoteDraft {
  title: string;
  content: string;
  category: string;
  tags: string;
  pinned: boolean;
  taskId: string;
}

function toDraft(note: Note): NoteDraft {
  return {
    title: note.title,
    content: note.content,
    category: note.category,
    tags: note.tags.join(', '),
    pinned: note.pinned,
    taskId: note.taskId ?? '',
  };
}

const EMPTY_DRAFT: NoteDraft = { title: '', content: '', category: 'General', tags: '', pinned: false, taskId: '' };

function parseTags(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(',')) {
    const tag = part.trim().replace(/^#/, '').slice(0, 24);
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
    if (out.length >= 12) break;
  }
  return out;
}

function plainSnippet(content: string): string {
  return content
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#>*_`~\-[\]()!]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function notesMatch(note: Note, query: string, category: string): boolean {
  if (category !== 'all' && note.category !== category) return false;
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return `${note.title} ${note.content} ${note.tags.join(' ')} ${note.category}`.toLowerCase().includes(q);
}

export function NotesPage() {
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [notes, setNotes] = useState<Note[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [ai, setAi] = useState<AiStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [listSearch, setListSearch] = useState('');
  const [listCategory, setListCategory] = useState('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState<NoteDraft>(EMPTY_DRAFT);
  const [mode, setMode] = useState<'write' | 'preview'>('write');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [summaryBusy, setSummaryBusy] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [pinBusyId, setPinBusyId] = useState<string | null>(null);
  const handledDeepLink = useRef('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [notesRes, tasksRes, statusRes] = await Promise.all([
        api.get<{ notes: Note[] }>('/notes'),
        api.get<{ tasks: Task[] }>('/tasks'),
        api.get<{ ai: AiStatus }>('/ai/status'),
      ]);
      setNotes(notesRes.notes);
      setTasks(tasksRes.tasks);
      setAi(statusRes.ai);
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

  const selectedNote = useMemo(() => notes.find((n) => n.id === selectedId) ?? null, [notes, selectedId]);
  const savedDraft = useMemo<NoteDraft | null>(() => (selectedNote ? toDraft(selectedNote) : null), [selectedNote]);
  const dirty = useMemo(() => {
    if (creating) {
      return draft.title.trim() !== '' || draft.content.trim() !== '' || draft.tags.trim() !== '' || draft.taskId !== '' || draft.category !== 'General' || draft.pinned;
    }
    if (!savedDraft) return false;
    return JSON.stringify(savedDraft) !== JSON.stringify(draft);
  }, [creating, draft, savedDraft]);

  // Select a note on desktop or open the deep-linked note / new editor.
  useEffect(() => {
    if (loading) return;
    const noteId = searchParams.get('note');
    const isNew = searchParams.get('new') === '1';
    if (!noteId && !isNew) {
      handledDeepLink.current = '';
      if (!selectedId && !creating && window.matchMedia('(min-width: 1024px)').matches && notes.length > 0) {
        const first = [...notes].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt))[0];
        setSelectedId(first.id);
        setDraft(toDraft(first));
      }
      return;
    }
    const key = noteId ? `note:${noteId}` : 'new';
    if (handledDeepLink.current === key) return;
    handledDeepLink.current = key;
    if (isNew) {
      setSelectedId(null);
      setCreating(true);
      setDraft(EMPTY_DRAFT);
      setMode('write');
      setSaveError('');
    } else if (noteId) {
      const found = notes.find((n) => n.id === noteId);
      if (found) {
        setCreating(false);
        setSelectedId(found.id);
        setDraft(toDraft(found));
        setMode('write');
        setSaveError('');
      } else {
        toast('That note could not be found. It may have been deleted.', 'error');
      }
    }
    const next = new URLSearchParams(searchParams);
    next.delete('note');
    next.delete('new');
    setSearchParams(next, { replace: true });
  }, [loading, notes, searchParams, setSearchParams, selectedId, creating, toast]);

  const categories = useMemo(() => {
    const set = new Set<string>(NOTE_CATEGORIES);
    for (const n of notes) set.add(n.category);
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [notes]);

  const filteredNotes = useMemo(
    () =>
      notes
        .filter((n) => notesMatch(n, listSearch, listCategory))
        .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt)),
    [notes, listSearch, listCategory],
  );

  const openTasks = useMemo(
    () =>
      [...tasks].sort((a, b) => {
        const ad = a.status === 'done' ? 1 : 0;
        const bd = b.status === 'done' ? 1 : 0;
        if (ad !== bd) return ad - bd;
        return (a.dueDate ?? '9999-99-99').localeCompare(b.dueDate ?? '9999-99-99');
      }),
    [tasks],
  );

  const confirmDiscard = (): boolean => {
    if (!dirty) return true;
    return window.confirm('You have unsaved changes to this note. Discard them?');
  };

  const selectNote = (note: Note) => {
    if (note.id === selectedId && !creating) return;
    if (!confirmDiscard()) return;
    setCreating(false);
    setSelectedId(note.id);
    setDraft(toDraft(note));
    setMode('write');
    setSaveError('');
  };

  const startNew = () => {
    if (!confirmDiscard()) return;
    setCreating(true);
    setSelectedId(null);
    setDraft(EMPTY_DRAFT);
    setMode('write');
    setSaveError('');
    window.setTimeout(() => titleRef.current?.focus(), 50);
  };

  const closeEditorMobile = () => {
    if (!confirmDiscard()) return;
    setSelectedId(null);
    setCreating(false);
    setDraft(EMPTY_DRAFT);
    setSaveError('');
  };

  const updateDraft = <K extends keyof NoteDraft>(key: K, value: NoteDraft[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const saveNote = async () => {
    setSaveError('');
    if (!draft.title.trim()) {
      setSaveError('Give the note a title before saving.');
      return;
    }
    const payload = {
      title: draft.title.trim(),
      content: draft.content,
      category: draft.category.trim() || 'General',
      tags: parseTags(draft.tags),
      pinned: draft.pinned,
      taskId: draft.taskId || null,
    };
    setSaving(true);
    try {
      if (creating) {
        const res = await api.post<{ note: Note }>('/notes', payload);
        setNotes((prev) => [res.note, ...prev]);
        setCreating(false);
        setSelectedId(res.note.id);
        setDraft(toDraft(res.note));
        toast('Note created.', 'success');
      } else if (selectedNote) {
        const res = await api.put<{ note: Note }>(`/notes/${selectedNote.id}`, payload);
        setNotes((prev) => prev.map((n) => (n.id === res.note.id ? res.note : n)));
        setDraft(toDraft(res.note));
        toast('Note saved.', 'success');
      }
    } catch (err) {
      setSaveError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const togglePin = async (note: Note) => {
    if (pinBusyId) return;
    setPinBusyId(note.id);
    try {
      const res = await api.put<{ note: Note }>(`/notes/${note.id}`, { pinned: !note.pinned });
      setNotes((prev) => prev.map((n) => (n.id === res.note.id ? res.note : n)));
      if (selectedId === res.note.id) {
        // Keep the open draft in sync without marking it dirty.
        setDraft((prev) => ({ ...prev, pinned: res.note.pinned }));
      }
      toast(res.note.pinned ? 'Note pinned to the top.' : 'Note unpinned.', 'success');
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setPinBusyId(null);
    }
  };

  const summarize = async () => {
    if (!selectedNote) return;
    if (!ai?.configured) {
      toast('No AI model is configured. Add one in Settings → AI setup to summarize notes.', 'info');
      return;
    }
    if (dirty) {
      toast('Save your changes before summarizing this note.', 'info');
      return;
    }
    setSummaryBusy(true);
    try {
      const res = await api.post<{ note: Note }>(`/notes/${selectedNote.id}/summarize`);
      setNotes((prev) => prev.map((n) => (n.id === res.note.id ? res.note : n)));
      toast('AI summary saved to the note.', 'success');
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setSummaryBusy(false);
    }
  };

  const deleteNote = async () => {
    if (!selectedNote) return;
    setDeleting(true);
    try {
      await api.delete(`/notes/${selectedNote.id}`);
      setNotes((prev) => prev.filter((n) => n.id !== selectedNote.id));
      setSelectedId(null);
      setCreating(false);
      setDraft(EMPTY_DRAFT);
      setDeleteOpen(false);
      toast('Note deleted.', 'success');
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const wrapSelection = (before: string, after: string, placeholder: string) => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = draft.content.slice(start, end) || placeholder;
    const next = draft.content.slice(0, start) + before + selected + after + draft.content.slice(end);
    updateDraft('content', next);
    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + before.length, start + before.length + selected.length);
    });
  };

  const prefixLine = (prefix: string) => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const lineStart = draft.content.lastIndexOf('\n', start - 1) + 1;
    const next = draft.content.slice(0, lineStart) + prefix + draft.content.slice(lineStart);
    updateDraft('content', next);
    window.requestAnimationFrame(() => {
      el.focus();
      const pos = start + prefix.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const editorOpen = creating || selectedId !== null;
  const wordCount = draft.content.trim() ? draft.content.trim().split(/\s+/).length : 0;
  const linkedTask = selectedNote?.taskId ? tasks.find((t) => t.id === selectedNote.taskId) : null;

  if (loading) {
    return (
      <div className="page">
        <div className="mb-7 flex items-end justify-between gap-4">
          <div className="space-y-3">
            <div className="skeleton h-3 w-28" />
            <div className="skeleton h-9 w-36" />
            <div className="skeleton h-4 w-80 max-w-full" />
          </div>
          <div className="skeleton hidden h-10 w-28 sm:block" />
        </div>
        <div className="grid gap-5 lg:grid-cols-[340px_minmax(0,1fr)]">
          <div className="skeleton h-[520px] w-full rounded-[20px]" />
          <div className="skeleton h-[520px] w-full rounded-[20px]" />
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
          <h1 className="text-[18px] font-bold text-text">Could not load your notes</h1>
          <p className="mt-2 text-[13px] leading-relaxed text-muted">{error}</p>
          <button type="button" className="btn btn-primary mt-5" onClick={() => void load()}>
            <RefreshCw size={15} /> Try again
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <PageHeader
        eyebrow="Knowledge hub"
        title="Notes"
        description="A home for ideas, research and meeting notes. Write in Markdown, link notes to tasks, pin what matters and summarize with AI when configured."
        actions={
          <button type="button" className="btn btn-primary" onClick={startNew}>
            <Plus size={16} /> New note
          </button>
        }
      />

      <div className="grid items-start gap-5 lg:grid-cols-[340px_minmax(0,1fr)] xl:grid-cols-[370px_minmax(0,1fr)]">
        {/* Notes list */}
        <aside
          className={cn(
            'card flex flex-col overflow-hidden lg:sticky lg:top-[84px] lg:max-h-[calc(100vh-112px)]',
            editorOpen && 'hidden lg:flex',
          )}
          aria-label="Notes list"
        >
          <div className="space-y-3 border-b border-line p-4">
            <div className="relative">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
              <input
                type="text"
                value={listSearch}
                onChange={(event) => setListSearch(event.target.value)}
                placeholder="Search notes, tags…"
                className="input !h-[38px] !pl-9 !pr-8 !text-[12.5px]"
                aria-label="Search notes"
              />
              {listSearch && (
                <button
                  type="button"
                  onClick={() => setListSearch('')}
                  className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-faint hover:bg-surface3 hover:text-text"
                  aria-label="Clear note search"
                >
                  <X size={13} />
                </button>
              )}
            </div>
            <div className="flex items-center justify-between gap-2">
              <select
                value={listCategory}
                onChange={(event) => setListCategory(event.target.value)}
                className="select !h-[34px] !w-auto !min-w-[130px] !text-[12px]"
                aria-label="Filter notes by category"
              >
                <option value="all">All categories</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <span className="text-[11px] text-muted">
                {filteredNotes.length} of {notes.length}
              </span>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            {notes.length === 0 ? (
              <div className="px-4 py-10 text-center">
                <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-surface2 text-muted">
                  <StickyNote size={18} />
                </div>
                <p className="text-[13px] font-semibold text-text">No notes yet</p>
                <p className="mt-1 text-[12px] leading-relaxed text-muted">Capture your first idea, meeting note or reference.</p>
                <button type="button" className="btn btn-secondary btn-sm mt-4" onClick={startNew}>
                  <Plus size={14} /> Write a note
                </button>
              </div>
            ) : filteredNotes.length === 0 ? (
              <div className="px-4 py-10 text-center">
                <p className="text-[13px] font-semibold text-text">No notes match</p>
                <p className="mt-1 text-[12px] text-muted">Try another search or category.</p>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm mt-3"
                  onClick={() => {
                    setListSearch('');
                    setListCategory('all');
                  }}
                >
                  Clear filters
                </button>
              </div>
            ) : (
              <ul className="space-y-1">
                {filteredNotes.map((note) => {
                  const active = note.id === selectedId && !creating;
                  return (
                    <li key={note.id} className="relative">
                      <button
                        type="button"
                        onClick={() => selectNote(note)}
                        className={cn(
                          'w-full rounded-xl border px-3.5 py-3 pr-9 text-left transition',
                          active ? 'border-accent-border bg-accent-soft/55' : 'border-transparent hover:border-line hover:bg-surface2',
                        )}
                      >
                        <div className="flex items-start gap-2">
                          <span className={cn('min-w-0 flex-1 truncate text-[13px] font-bold', active ? 'text-text' : 'text-text2')}>
                            {note.title || 'Untitled note'}
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-2 text-[11.5px] leading-relaxed text-muted">
                          {plainSnippet(note.content) || 'No content yet.'}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10.5px] text-faint">
                          <span className="rounded-md border border-line bg-surface px-1.5 py-0.5 font-semibold text-muted">{note.category}</span>
                          {note.tags.slice(0, 2).map((tag) => (
                            <span key={tag} className="truncate">
                              #{tag}
                            </span>
                          ))}
                          <span className="ml-auto shrink-0">{formatShortDate(note.updatedAt.slice(0, 10))}</span>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => void togglePin(note)}
                        disabled={pinBusyId === note.id}
                        className={cn(
                          'absolute right-2 top-2.5 flex h-7 w-7 items-center justify-center rounded-lg transition',
                          note.pinned ? 'text-accent hover:bg-accent-soft' : 'text-faint hover:bg-surface3 hover:text-text',
                        )}
                        aria-label={note.pinned ? `Unpin "${note.title}"` : `Pin "${note.title}"`}
                        title={note.pinned ? 'Unpin note' : 'Pin note'}
                      >
                        {pinBusyId === note.id ? <Loader2 size={13} className="spin" /> : <Pin size={13} className={note.pinned ? 'fill-current' : ''} />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </aside>

        {/* Editor */}
        <section className={cn('min-w-0', !editorOpen && 'hidden lg:block')} aria-label="Note editor">
          {!editorOpen ? (
            <div className="card flex min-h-[520px] flex-col items-center justify-center p-8 text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-line bg-surface2 text-muted">
                <StickyNote size={24} strokeWidth={1.7} />
              </div>
              <h2 className="text-[17px] font-bold tracking-[-0.02em] text-text">Pick a note or start a new one</h2>
              <p className="mt-2 max-w-[42ch] text-[13px] leading-relaxed text-muted">
                Your notes support Markdown, tags, pinning, task links and AI summaries. Choose a note on the left, or write something new.
              </p>
              <button type="button" className="btn btn-primary mt-5" onClick={startNew}>
                <Plus size={16} /> New note
              </button>
            </div>
          ) : (
            <div className="card overflow-hidden">
              {/* Editor top bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
                <div className="flex items-center gap-2">
                  <button type="button" onClick={closeEditorMobile} className="btn btn-ghost btn-sm -ml-2 lg:hidden">
                    <ArrowLeft size={15} /> All notes
                  </button>
                  <SegmentedControl
                    ariaLabel="Editor mode"
                    value={mode}
                    onChange={(v) => setMode(v as 'write' | 'preview')}
                    options={[
                      { value: 'write', label: 'Write', icon: Pencil },
                      { value: 'preview', label: 'Preview', icon: Eye },
                    ]}
                  />
                  <span className={cn('hidden text-[11px] sm:inline', dirty ? 'font-semibold text-warning' : 'text-muted')}>
                    {creating ? 'New note' : dirty ? 'Unsaved changes' : 'All changes saved'}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {!creating && selectedNote && (
                    <button
                      type="button"
                      className={cn('btn btn-ghost btn-icon btn-sm', draft.pinned && '!text-accent')}
                      onClick={() => void togglePin(selectedNote)}
                      aria-label={draft.pinned ? 'Unpin note' : 'Pin note'}
                      title={draft.pinned ? 'Unpin note' : 'Pin note'}
                    >
                      <Pin size={15} className={draft.pinned ? 'fill-current' : ''} />
                    </button>
                  )}
                  {!creating && selectedNote && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon btn-sm hover:!bg-danger-soft hover:!text-danger"
                      onClick={() => setDeleteOpen(true)}
                      aria-label="Delete note"
                      title="Delete note"
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => void saveNote()} disabled={saving || (!dirty && !creating)}>
                    {saving ? <Loader2 size={14} className="spin" /> : dirty || creating ? null : <Check size={14} />}
                    {saving ? 'Saving…' : creating ? 'Create note' : dirty ? 'Save changes' : 'Saved'}
                  </button>
                </div>
              </div>

              <div className="p-4 sm:p-5">
                {saveError && (
                  <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-danger/25 bg-danger-soft px-3.5 py-3 text-[12.5px] leading-relaxed text-danger" role="alert">
                    <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                    <span>{saveError}</span>
                  </div>
                )}

                <input
                  ref={titleRef}
                  type="text"
                  value={draft.title}
                  onChange={(event) => updateDraft('title', event.target.value)}
                  placeholder="Untitled note"
                  maxLength={160}
                  className="w-full border-0 bg-transparent px-0 text-[25px] font-extrabold leading-tight tracking-[-0.035em] text-text outline-none placeholder:text-faint sm:text-[28px]"
                  aria-label="Note title"
                  disabled={saving}
                />

                <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  <div>
                    <label htmlFor="note-category" className="label">Category</label>
                    <select
                      id="note-category"
                      value={draft.category}
                      onChange={(event) => updateDraft('category', event.target.value)}
                      className="select !h-[38px] !text-[12.5px]"
                      disabled={saving}
                    >
                      {[...new Set([...categories, draft.category])].map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="note-tags" className="label">Tags</label>
                    <div className="relative">
                      <Tag size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
                      <input
                        id="note-tags"
                        type="text"
                        value={draft.tags}
                        onChange={(event) => updateDraft('tags', event.target.value)}
                        placeholder="ideas, research"
                        className="input !h-[38px] !pl-8 !text-[12.5px]"
                        disabled={saving}
                      />
                    </div>
                  </div>
                  <div className="sm:col-span-2 xl:col-span-1">
                    <label htmlFor="note-task" className="label">Linked task</label>
                    <select
                      id="note-task"
                      value={draft.taskId}
                      onChange={(event) => updateDraft('taskId', event.target.value)}
                      className="select !h-[38px] !text-[12.5px]"
                      disabled={saving}
                    >
                      <option value="">No linked task</option>
                      {openTasks.map((task) => (
                        <option key={task.id} value={task.id}>
                          {task.status === 'done' ? '✓ ' : ''}
                          {task.title}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {linkedTask && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 text-[11.5px] text-muted">
                    <Link2 size={12} />
                    <span>Linked task:</span>
                    <Link to={`/tasks?task=${linkedTask.id}`} className="font-semibold text-accent hover:underline">
                      {linkedTask.title}
                    </Link>
                    {linkedTask.dueDate && <span>· due {formatShortDate(linkedTask.dueDate)}</span>}
                  </div>
                )}

                {/* AI summary */}
                {!creating && selectedNote && (
                  <div className="mt-4">
                    {selectedNote.summary ? (
                      <div className="rounded-xl border border-accent-border bg-accent-soft/55 p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.09em] text-accent">
                            <Sparkles size={12} /> AI summary
                          </div>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm !h-7 !px-2 !text-[11px]"
                            onClick={() => void summarize()}
                            disabled={summaryBusy || dirty || !ai?.configured}
                            title={!ai?.configured ? 'No AI model configured' : dirty ? 'Save changes before regenerating' : 'Regenerate summary'}
                          >
                            {summaryBusy ? <Loader2 size={12} className="spin" /> : <RefreshCw size={12} />} Regenerate
                          </button>
                        </div>
                        <p className="mt-2 text-[12.5px] leading-relaxed text-text2">{selectedNote.summary}</p>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface2/60 px-3.5 py-2.5">
                        <div className="flex items-center gap-2 text-[12px] text-muted">
                          <Sparkles size={13} className={ai?.configured ? 'text-accent' : 'text-faint'} />
                          {ai?.configured ? (
                            <span>Turn this note into a short summary with {ai.model}.</span>
                          ) : (
                            <span>AI summarization is off. Add a model in Settings → AI setup to use it.</span>
                          )}
                        </div>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => void summarize()}
                          disabled={summaryBusy || dirty || !ai?.configured}
                          title={!ai?.configured ? 'No AI model configured' : 'Summarize note'}
                        >
                          {summaryBusy ? <Loader2 size={13} className="spin" /> : <Sparkles size={13} />}
                          {summaryBusy ? 'Summarizing…' : 'Summarize'}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Write / Preview */}
                <div className="mt-4 overflow-hidden rounded-xl border border-line">
                  {mode === 'write' ? (
                    <>
                      <div className="flex flex-wrap items-center gap-0.5 border-b border-line bg-surface2/70 px-2 py-1.5" role="toolbar" aria-label="Markdown formatting">
                        <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => wrapSelection('**', '**', 'bold text')} title="Bold" aria-label="Bold">
                          <Bold size={14} />
                        </button>
                        <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => wrapSelection('*', '*', 'italic text')} title="Italic" aria-label="Italic">
                          <Italic size={14} />
                        </button>
                        <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => prefixLine('## ')} title="Heading" aria-label="Heading">
                          <Heading2 size={15} />
                        </button>
                        <span className="mx-1 h-4 w-px bg-line" />
                        <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => prefixLine('- ')} title="Bulleted list" aria-label="Bulleted list">
                          <List size={15} />
                        </button>
                        <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => prefixLine('- [ ] ')} title="Checklist" aria-label="Checklist">
                          <ListChecks size={15} />
                        </button>
                        <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => prefixLine('> ')} title="Quote" aria-label="Quote">
                          <Quote size={14} />
                        </button>
                        <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => wrapSelection('`', '`', 'code')} title="Inline code" aria-label="Inline code">
                          <Code size={15} />
                        </button>
                        <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => wrapSelection('[', '](https://)', 'link text')} title="Link" aria-label="Link">
                          <Link2 size={14} />
                        </button>
                        <span className="ml-auto hidden items-center gap-1.5 pr-2 text-[10.5px] text-faint sm:inline-flex">
                          <span className="kbd">#</span> headings
                          <span className="kbd">**</span> bold
                          <span className="kbd">- [ ]</span> checklist
                        </span>
                      </div>
                      <textarea
                        ref={textareaRef}
                        value={draft.content}
                        onChange={(event) => updateDraft('content', event.target.value)}
                        placeholder={"Start writing…\n\n## A section heading\n- A useful point\n- [ ] A next step"}
                        className="block min-h-[430px] w-full resize-y border-0 bg-surface/40 px-4 py-4 text-[13.5px] leading-[1.75] text-text outline-none placeholder:text-faint"
                        aria-label="Note content in Markdown"
                        spellCheck
                        disabled={saving}
                      />
                    </>
                  ) : (
                    <div className="min-h-[430px] bg-surface/40 px-5 py-5 sm:px-6">
                      {draft.content.trim() ? (
                        <Markdown content={draft.content} />
                      ) : (
                        <p className="text-[13px] italic text-faint">Nothing to preview yet. Switch to Write and add some content.</p>
                      )}
                    </div>
                  )}
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
                  <span>
                    {wordCount} word{wordCount === 1 ? '' : 's'} · {draft.content.length} characters · Markdown supported
                  </span>
                  {!creating && selectedNote && <span>Last saved {formatLocalDateTime(selectedNote.updatedAt)}</span>}
                </div>
              </div>
            </div>
          )}
        </section>
      </div>

      <ConfirmDialog
        open={deleteOpen}
        title="Delete this note?"
        description={`“${selectedNote?.title ?? ''}” will be removed permanently. This cannot be undone.`}
        confirmLabel="Delete note"
        loading={deleting}
        onConfirm={() => void deleteNote()}
        onClose={() => setDeleteOpen(false)}
      />
    </div>
  );
}
