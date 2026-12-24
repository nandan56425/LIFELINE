import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CornerDownLeft,
  FileText,
  Flame,
  LifeBuoy,
  ListTodo,
  Loader2,
  Plus,
  Search,
  Sparkles,
  StickyNote,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react';
import type { SearchResults } from '../../../shared/types';
import { api } from '../../lib/api';
import { cn } from '../../lib/format';
import { NAV_GROUPS } from '../../lib/navigation';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

interface PaletteItem {
  key: string;
  group: string;
  icon: LucideIcon;
  title: string;
  subtitle?: string;
  href: string;
}

const QUICK_ACTIONS: PaletteItem[] = [
  { key: 'action-task', group: 'Quick actions', icon: Plus, title: 'Create a new task', subtitle: 'Open the task form', href: '/tasks?new=1' },
  { key: 'action-note', group: 'Quick actions', icon: StickyNote, title: 'Write a new note', subtitle: 'Open the note editor', href: '/notes?new=1' },
  { key: 'action-ai', group: 'Quick actions', icon: Sparkles, title: 'Ask the Assistant', subtitle: 'Plan, brainstorm or break down a goal', href: '/assistant' },
  { key: 'action-lifeboat', group: 'Quick actions', icon: LifeBuoy, title: 'Open Lifeboat', subtitle: 'Triage an overwhelming day', href: '/lifeboat' },
  { key: 'action-plan', group: 'Quick actions', icon: ArrowRight, title: 'Plan today', subtitle: 'Energy-aware schedule', href: '/planner' },
];

const EMPTY_RESULTS: SearchResults = { query: '', tasks: [], notes: [], documents: [], transactions: [], habits: [] };

export function CommandPalette({ open, onClose }: CommandPaletteProps) {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResults>(EMPTY_RESULTS);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const navItems = useMemo<PaletteItem[]>(
    () =>
      NAV_GROUPS.flatMap((group) =>
        group.items.map((item) => ({ key: `nav-${item.to}`, group: 'Jump to', icon: item.icon, title: item.label, href: item.to })),
      ),
    [],
  );

  const groups = useMemo<{ label: string; items: PaletteItem[] }[]>(() => {
    if (!query.trim()) {
      return [
        { label: 'Jump to', items: navItems },
        { label: 'Quick actions', items: QUICK_ACTIONS },
      ];
    }
    const r = results;
    return [
      {
        label: 'Tasks',
        items: r.tasks.map((t) => ({ key: `task-${t.id}`, group: 'Tasks', icon: ListTodo, title: t.title, subtitle: t.meta, href: t.href })),
      },
      {
        label: 'Notes',
        items: r.notes.map((n) => ({ key: `note-${n.id}`, group: 'Notes', icon: StickyNote, title: n.title, subtitle: n.snippet, href: n.href })),
      },
      {
        label: 'Documents',
        items: r.documents.map((d) => ({ key: `doc-${d.id}`, group: 'Documents', icon: FileText, title: d.title, subtitle: d.snippet, href: d.href })),
      },
      {
        label: 'Transactions',
        items: r.transactions.map((t) => ({ key: `tx-${t.id}`, group: 'Transactions', icon: Wallet, title: t.title, subtitle: t.meta, href: t.href })),
      },
      {
        label: 'Habits',
        items: r.habits.map((h) => ({ key: `habit-${h.id}`, group: 'Habits', icon: Flame, title: h.title, subtitle: h.meta, href: h.href })),
      },
    ].filter((g) => g.items.length > 0);
  }, [query, results, navItems]);

  const flatItems = useMemo(() => groups.flatMap((g) => g.items), [groups]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setResults(EMPTY_RESULTS);
    setSearchError('');
    setActiveIndex(0);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 40);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [open, onClose]);

  useEffect(() => {
    const q = query.trim();
    if (!open || !q) {
      setSearching(false);
      setResults(EMPTY_RESULTS);
      setSearchError('');
      return;
    }
    setSearching(true);
    setSearchError('');
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const data = await api.get<SearchResults>(`/search?q=${encodeURIComponent(q)}`, { signal: controller.signal });
        setResults(data);
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setSearchError(error instanceof Error ? error.message : 'Search failed.');
        setResults(EMPTY_RESULTS);
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, 170);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, results]);

  if (!open) return null;

  const select = (item: PaletteItem | undefined) => {
    if (!item) return;
    onClose();
    navigate(item.href);
  };

  const handleKeyDown = (event: ReactKeyboardEvent) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((i) => (flatItems.length ? (i + 1) % flatItems.length : 0));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((i) => (flatItems.length ? (i - 1 + flatItems.length) % flatItems.length : 0));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      select(flatItems[activeIndex]);
    }
  };

  let runningIndex = -1;
  const hasQuery = query.trim().length > 0;

  return (
    <div
      className="fixed inset-0 z-[90] flex items-start justify-center overflow-y-auto bg-black/60 px-4 pb-10 pt-[10vh] backdrop-blur-md"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Global search and quick actions"
    >
      <div className="w-full max-w-[620px] overflow-hidden rounded-[20px] border border-line-strong bg-elevated shadow-[var(--shadow-pop)]" onKeyDown={handleKeyDown}>
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Search size={18} className="shrink-0 text-muted" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search tasks, notes, documents, transactions, habits…"
            className="h-[58px] min-w-0 flex-1 bg-transparent text-[15px] text-text outline-none placeholder:text-faint"
            aria-label="Search everything"
          />
          {searching && <Loader2 size={16} className="spin shrink-0 text-muted" />}
          <button
            type="button"
            onClick={onClose}
            className="hidden shrink-0 items-center gap-1 rounded-lg p-1.5 text-muted transition hover:bg-surface2 hover:text-text sm:flex"
            aria-label="Close search"
          >
            <X size={15} />
            <span className="kbd">Esc</span>
          </button>
        </div>

        <div className="max-h-[56vh] overflow-y-auto px-2 py-2.5">
          {hasQuery && !searching && flatItems.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-surface2 text-muted">
                <Search size={18} />
              </div>
              <p className="text-[13.5px] font-semibold text-text">No matches for “{query.trim()}”</p>
              <p className="mt-1 text-[12.5px] text-muted">Try a different word, or search a category such as Work or Food.</p>
              {searchError && <p className="mt-2 text-[12px] text-danger">{searchError}</p>}
            </div>
          ) : (
            groups.map((group) => (
              <div key={group.label} className="mb-2 last:mb-0">
                <div className="px-3 pb-1.5 pt-2 text-[10.5px] font-bold uppercase tracking-[0.14em] text-faint">{group.label}</div>
                {group.items.map((item) => {
                  runningIndex += 1;
                  const index = runningIndex;
                  const active = index === activeIndex;
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => select(item)}
                      className={cn(
                        'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition',
                        active ? 'bg-surface3' : 'hover:bg-surface2',
                      )}
                    >
                      <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line', active ? 'bg-accent-soft text-accent' : 'bg-surface2 text-muted')}>
                        <Icon size={15} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-semibold text-text">{item.title}</span>
                        {item.subtitle && <span className="mt-0.5 block truncate text-[11.5px] text-muted">{item.subtitle}</span>}
                      </span>
                      {active && <CornerDownLeft size={14} className="shrink-0 text-faint" />}
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-2.5 text-[10.5px] text-faint">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1"><span className="kbd">↑</span><span className="kbd">↓</span> navigate</span>
            <span className="flex items-center gap-1"><span className="kbd">↵</span> open</span>
          </div>
          <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-accent" /> Searches your saved data only</span>
        </div>
      </div>
    </div>
  );
}
