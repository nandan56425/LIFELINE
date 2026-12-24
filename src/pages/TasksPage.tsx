import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  GripVertical,
  LayoutGrid,
  LayoutList,
  ListTodo as ListTodoIcon,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type { Priority, Task, TaskStatus } from '../../shared/types';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { TaskFormModal } from '../components/tasks/TaskFormModal';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import {
  calendarMonthGrid,
  dueLabel,
  formatMediumDate,
  formatShortDate,
  formatTime,
  monthKey,
  monthTitle,
  nextMonth,
  prevMonth,
  todayISO,
} from '../lib/dates';
import {
  cn,
  errorMessage,
  formatMinutes,
  PRIORITY_META,
  RECURRENCE_LABELS,
  STATUS_META,
  TASK_CATEGORIES,
} from '../lib/format';

type View = 'list' | 'board' | 'calendar';
type StatusFilter = 'all' | 'active' | TaskStatus;

const PRIORITY_RANK: Record<Priority, number> = { urgent: 0, high: 1, medium: 2, low: 3 };

function sortOpen(a: Task, b: Task): number {
  const dp = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
  if (dp !== 0) return dp;
  const da = a.dueDate ?? '9999-99-99';
  const db = b.dueDate ?? '9999-99-99';
  if (da !== db) return da.localeCompare(db);
  return a.title.localeCompare(b.title);
}

function sortDone(a: Task, b: Task): number {
  return (b.completedAt ?? b.updatedAt).localeCompare(a.completedAt ?? a.updatedAt);
}

function TaskRow({
  task,
  today,
  busy,
  onToggle,
  onEdit,
  onDelete,
}: {
  task: Task;
  today: string;
  busy: boolean;
  onToggle: (task: Task) => void;
  onEdit: (task: Task) => void;
  onDelete: (task: Task) => void;
}) {
  const done = task.status === 'done';
  const overdue = !done && task.dueDate !== null && task.dueDate < today;
  const dueToday = !done && task.dueDate === today;
  const pm = PRIORITY_META[task.priority];
  const sm = STATUS_META[task.status];
  return (
    <div className="group flex items-start gap-3 px-4 py-3.5 transition hover:bg-surface2 sm:px-5">
      <button
        type="button"
        onClick={() => onToggle(task)}
        disabled={busy}
        aria-label={done ? `Reopen "${task.title}"` : `Complete "${task.title}"`}
        className={cn(
          'mt-0.5 flex h-[19px] w-[19px] shrink-0 items-center justify-center rounded-[6px] border transition',
          done
            ? 'border-accent-fill bg-accent-fill text-accent-ink'
            : 'border-line-strong bg-surface hover:border-accent hover:bg-accent-soft',
        )}
      >
        {busy ? <Loader2 size={12} className="spin text-muted" /> : done ? <Check size={13} strokeWidth={3} /> : null}
      </button>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <button
            type="button"
            onClick={() => onEdit(task)}
            className={cn(
              'text-left text-[13.5px] font-semibold leading-snug transition hover:text-accent',
              done ? 'text-muted line-through decoration-line-strong' : 'text-text',
            )}
          >
            {task.title}
          </button>
          {task.status === 'in_progress' && <span className="badge badge-info !h-5 !px-1.5 !text-[10px]">In progress</span>}
        </div>
        {task.description && <p className="mt-1 line-clamp-1 text-[12px] text-muted">{task.description}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11.5px] text-muted">
          <span className={cn('badge !h-[21px] !px-1.5 !text-[10.5px]', pm.badge)}>{pm.label}</span>
          {task.dueDate && (
            <span className={cn('inline-flex items-center gap-1 font-semibold', overdue ? 'text-danger' : dueToday ? 'text-warning' : 'text-muted')}>
              <CalendarDays size={11.5} />
              {dueLabel(task.dueDate, today)}
              {task.dueTime ? ` · ${formatTime(task.dueTime)}` : ''}
            </span>
          )}
          {task.plannedDate && task.plannedStart && !done && (
            <span className="inline-flex items-center gap-1 font-semibold text-accent">
              <Clock size={11.5} /> Pinned {dueLabel(task.plannedDate, today)} {formatTime(task.plannedStart)}
            </span>
          )}
          <span className="inline-flex items-center gap-1">
            <Tag size={11.5} /> {task.category}
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock size={11.5} /> {formatMinutes(task.estimatedMinutes)}
          </span>
          {task.recurrence !== 'none' && (
            <span className="inline-flex items-center gap-1">
              <RefreshCw size={11} /> {RECURRENCE_LABELS[task.recurrence]}
            </span>
          )}
          {done && <span className="badge badge-success !h-[21px] !px-1.5 !text-[10.5px]">Done</span>}
          {task.status === 'todo' && !done && <span className="sr-only">{sm.label}</span>}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-0.5 sm:opacity-70 sm:transition sm:group-hover:opacity-100">
        <button type="button" onClick={() => onEdit(task)} className="btn btn-ghost btn-icon btn-sm" aria-label={`Edit "${task.title}"`} title="Edit task">
          <Pencil size={14} />
        </button>
        <button
          type="button"
          onClick={() => onDelete(task)}
          className="btn btn-ghost btn-icon btn-sm hover:!bg-danger-soft hover:!text-danger"
          aria-label={`Delete "${task.title}"`}
          title="Delete task"
        >
          <Trash2 size={14} />
        </button>
      </div>
    </div>
  );
}

export function TasksPage() {
  const { toast } = useToast();
  const today = useMemo(() => todayISO(), []);
  const [searchParams, setSearchParams] = useSearchParams();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [view, setView] = useState<View>('list');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(() => {
    const s = searchParams.get('status');
    return s === 'active' || s === 'todo' || s === 'in_progress' || s === 'done' ? s : 'all';
  });
  const [priorityFilter, setPriorityFilter] = useState<'all' | Priority>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [calendarMonth, setCalendarMonth] = useState(() => monthKey(today));
  const [dayModalDate, setDayModalDate] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);
  const [defaultDueDate, setDefaultDueDate] = useState<string | undefined>(undefined);
  const [deleteTarget, setDeleteTarget] = useState<Task | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<TaskStatus | null>(null);
  const handledDeepLink = useRef('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.get<{ tasks: Task[] }>('/tasks');
      setTasks(data.tasks);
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

  // Open a task or the create form when arriving from search, notifications or the dashboard.
  useEffect(() => {
    if (loading) return;
    const taskId = searchParams.get('task');
    const isNew = searchParams.get('new') === '1';
    if (!taskId && !isNew) {
      handledDeepLink.current = '';
      return;
    }
    const key = taskId ? `task:${taskId}` : 'new';
    if (handledDeepLink.current === key) return;
    handledDeepLink.current = key;
    if (isNew) {
      setEditing(null);
      setDefaultDueDate(undefined);
      setFormOpen(true);
    } else if (taskId) {
      const found = tasks.find((t) => t.id === taskId);
      if (found) {
        setEditing(found);
        setFormOpen(true);
      } else {
        toast('That task could not be found. It may have been deleted.', 'error');
      }
    }
    const next = new URLSearchParams(searchParams);
    next.delete('task');
    next.delete('new');
    setSearchParams(next, { replace: true });
  }, [loading, tasks, searchParams, setSearchParams, toast]);

  const categories = useMemo(() => {
    const set = new Set<string>(TASK_CATEGORIES);
    for (const t of tasks) set.add(t.category);
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [tasks]);

  const hasActiveFilters = search.trim() !== '' || statusFilter !== 'all' || priorityFilter !== 'all' || categoryFilter !== 'all';

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((t) => {
      if (statusFilter === 'active' && t.status === 'done') return false;
      if (statusFilter !== 'all' && statusFilter !== 'active' && t.status !== statusFilter) return false;
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
      if (categoryFilter !== 'all' && t.category !== categoryFilter) return false;
      if (q) {
        const haystack = `${t.title} ${t.description} ${t.category}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [tasks, search, statusFilter, priorityFilter, categoryFilter]);

  const groups = useMemo(() => {
    const overdue: Task[] = [];
    const todayGroup: Task[] = [];
    const later: Task[] = [];
    const done: Task[] = [];
    for (const t of filtered) {
      if (t.status === 'done') done.push(t);
      else if (t.dueDate && t.dueDate < today) overdue.push(t);
      else if (t.dueDate === today || t.plannedDate === today) todayGroup.push(t);
      else later.push(t);
    }
    overdue.sort(sortOpen);
    todayGroup.sort(sortOpen);
    later.sort(sortOpen);
    done.sort(sortDone);
    return [
      { key: 'overdue', label: 'Overdue', dotClass: 'bg-danger', tasks: overdue },
      { key: 'today', label: 'Today', dotClass: 'bg-accent-fill', tasks: todayGroup },
      { key: 'later', label: 'Later', dotClass: 'bg-info', tasks: later },
      { key: 'done', label: 'Completed', dotClass: 'bg-success', tasks: done },
    ].filter((g) => g.tasks.length > 0);
  }, [filtered, today]);

  const boardColumns: Array<{ status: TaskStatus; label: string; dotClass: string; hint: string }> = [
    { status: 'todo', label: 'To do', dotClass: 'bg-info', hint: 'Ready when you are' },
    { status: 'in_progress', label: 'In progress', dotClass: 'bg-warning', hint: 'Currently moving' },
    { status: 'done', label: 'Done', dotClass: 'bg-success', hint: 'Checked off' },
  ];

  const resetFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setPriorityFilter('all');
    setCategoryFilter('all');
  };

  const openCreate = (dueDate?: string) => {
    setEditing(null);
    setDefaultDueDate(dueDate);
    setFormOpen(true);
  };

  const openEdit = (task: Task) => {
    setEditing(task);
    setDefaultDueDate(undefined);
    setFormOpen(true);
  };

  const handleSaved = (saved: Task, nextTask: Task | null) => {
    const existed = tasks.some((t) => t.id === saved.id);
    setTasks((prev) => {
      const base = existed ? prev.map((t) => (t.id === saved.id ? saved : t)) : [saved, ...prev];
      return nextTask ? [nextTask, ...base] : base;
    });
    setFormOpen(false);
    setEditing(null);
    if (nextTask) {
      toast(`Saved. The next recurring task is due ${formatShortDate(nextTask.dueDate || today)}.`, 'success');
    } else {
      toast(existed ? 'Task updated.' : 'Task created.', 'success');
    }
    window.dispatchEvent(new Event('lifeline:notifications-changed'));
  };

  const changeStatus = async (task: Task, status: TaskStatus) => {
    if (status === task.status || busyId) return;
    setBusyId(task.id);
    try {
      const res = await api.put<{ task: Task; nextTask: Task | null }>(`/tasks/${task.id}`, { status });
      setTasks((prev) => {
        const updated = prev.map((t) => (t.id === res.task.id ? res.task : t));
        return res.nextTask ? [res.nextTask, ...updated] : updated;
      });
      if (res.nextTask) {
        toast(`Recurring task rescheduled for ${formatShortDate(res.nextTask.dueDate || today)}.`, 'success');
      } else if (status === 'done') {
        toast('Task completed. Nice work.', 'success');
      } else if (status === 'in_progress') {
        toast('Task moved to in progress.', 'success');
      } else {
        toast('Task reopened.', 'info');
      }
      window.dispatchEvent(new Event('lifeline:notifications-changed'));
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggle = (task: Task) => void changeStatus(task, task.status === 'done' ? 'todo' : 'done');

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/tasks/${deleteTarget.id}`);
      setTasks((prev) => prev.filter((t) => t.id !== deleteTarget.id));
      toast('Task deleted.', 'success');
      setDeleteTarget(null);
      window.dispatchEvent(new Event('lifeline:notifications-changed'));
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const taskMapByDate = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const t of filtered) {
      if (!t.dueDate) continue;
      const list = map.get(t.dueDate) ?? [];
      list.push(t);
      map.set(t.dueDate, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => {
        if ((a.status === 'done') !== (b.status === 'done')) return a.status === 'done' ? 1 : -1;
        return sortOpen(a, b);
      });
    }
    return map;
  }, [filtered]);

  const monthGrid = useMemo(() => calendarMonthGrid(calendarMonth), [calendarMonth]);
  const monthTaskCount = useMemo(
    () => tasks.filter((t) => t.dueDate && monthKey(t.dueDate) === calendarMonth).length,
    [tasks, calendarMonth],
  );
  const dayModalTasks = dayModalDate ? taskMapByDate.get(dayModalDate) ?? [] : [];

  // Loading state
  if (loading) {
    return (
      <div className="page">
        <div className="mb-7 flex items-end justify-between gap-4">
          <div className="space-y-3">
            <div className="skeleton h-3 w-24" />
            <div className="skeleton h-9 w-44" />
            <div className="skeleton h-4 w-80 max-w-full" />
          </div>
          <div className="skeleton hidden h-10 w-28 sm:block" />
        </div>
        <div className="skeleton mb-5 h-[68px] w-full rounded-[20px]" />
        <div className="skeleton h-[360px] w-full rounded-[20px]" />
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
          <h1 className="text-[18px] font-bold text-text">Could not load your tasks</h1>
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
        eyebrow="Workspace"
        title="Tasks"
        description="Capture everything, then choose what matters. Work from a list, drag across a board, or see the month at a glance."
        actions={
          <>
            <Link to="/assistant" className="btn btn-secondary">
              <Sparkles size={15} /> Plan with assistant
            </Link>
            <button type="button" className="btn btn-primary" onClick={() => openCreate()}>
              <Plus size={16} /> New task
            </button>
          </>
        }
      />

      {/* Toolbar */}
      <div className="card mb-5 flex flex-col gap-3 p-3 sm:p-3.5 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-[230px]">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
            <input
              type="text"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search tasks…"
              className="input !h-[38px] !pl-9 !pr-8 !text-[12.5px]"
              aria-label="Search tasks"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-faint hover:bg-surface3 hover:text-text"
                aria-label="Clear search"
              >
                <X size={13} />
              </button>
            )}
          </div>
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
            className="select !h-[38px] !w-auto !min-w-[126px] !text-[12.5px]"
            aria-label="Filter by status"
          >
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="todo">To do</option>
            <option value="in_progress">In progress</option>
            <option value="done">Done</option>
          </select>
          <select
            value={priorityFilter}
            onChange={(event) => setPriorityFilter(event.target.value as 'all' | Priority)}
            className="select !h-[38px] !w-auto !min-w-[122px] !text-[12.5px]"
            aria-label="Filter by priority"
          >
            <option value="all">All priorities</option>
            <option value="urgent">Urgent</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
          <select
            value={categoryFilter}
            onChange={(event) => setCategoryFilter(event.target.value)}
            className="select !h-[38px] !w-auto !min-w-[124px] !text-[12.5px]"
            aria-label="Filter by category"
          >
            <option value="all">All categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          {hasActiveFilters && (
            <button type="button" onClick={resetFilters} className="btn btn-ghost btn-sm text-muted">
              <X size={13} /> Reset
            </button>
          )}
        </div>
        <SegmentedControl
          ariaLabel="Task view"
          value={view}
          onChange={(v) => setView(v as View)}
          options={[
            { value: 'list', label: 'List', icon: LayoutList },
            { value: 'board', label: 'Board', icon: LayoutGrid },
            { value: 'calendar', label: 'Calendar', icon: CalendarDays },
          ]}
        />
      </div>

      {tasks.length === 0 ? (
        <EmptyState
          icon={ListTodoIcon}
          title="Your task list is ready for its first entry"
          description="Add a task in seconds, or ask the Assistant to break a bigger goal into small, estimated steps."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <button type="button" className="btn btn-primary" onClick={() => openCreate()}>
                <Plus size={16} /> Create your first task
              </button>
              <Link to="/assistant" className="btn btn-secondary">
                <Sparkles size={15} /> Ask the Assistant
              </Link>
            </div>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Search}
          title="No tasks match these filters"
          description="Try a broader search or clear the filters to see everything again."
          action={
            <button type="button" className="btn btn-secondary" onClick={resetFilters}>
              <RotateCcw size={14} /> Clear filters
            </button>
          }
        />
      ) : view === 'list' ? (
        <div className="space-y-6">
          <div className="flex items-center justify-between px-1 text-[11.5px] text-muted">
            <span>
              Showing <span className="font-bold text-text2">{filtered.length}</span> of {tasks.length} task{tasks.length === 1 ? '' : 's'}
            </span>
            <span>{hasActiveFilters ? 'Filtered view' : 'Smart order: overdue, today, later, done'}</span>
          </div>
          {groups.map((group) => (
            <section key={group.key} aria-labelledby={`group-${group.key}`}>
              <div className="mb-2.5 flex items-center gap-2.5 px-1">
                <span className={cn('dot', group.dotClass)} />
                <h2 id={`group-${group.key}`} className="text-[12.5px] font-bold uppercase tracking-[0.1em] text-text2">
                  {group.label}
                </h2>
                <span className="rounded-md border border-line bg-surface2 px-1.5 py-0.5 text-[10.5px] font-bold text-muted">{group.tasks.length}</span>
              </div>
              <div className="card divide-y divide-line overflow-hidden">
                {group.tasks.map((task) => (
                  <TaskRow
                    key={task.id}
                    task={task}
                    today={today}
                    busy={busyId === task.id}
                    onToggle={handleToggle}
                    onEdit={openEdit}
                    onDelete={setDeleteTarget}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : view === 'board' ? (
        <div className="grid items-start gap-4 lg:grid-cols-3">
          {boardColumns.map((col) => {
            const colTasks = filtered.filter((t) => t.status === col.status).sort(col.status === 'done' ? sortDone : sortOpen);
            const isOver = dragOver === col.status;
            return (
              <section
                key={col.status}
                aria-label={`${col.label} column`}
                onDragOver={(event) => {
                  event.preventDefault();
                  if (dragOver !== col.status) setDragOver(col.status);
                }}
                onDragLeave={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragOver(null);
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  const id = event.dataTransfer.getData('text/plain') || draggingId;
                  setDragOver(null);
                  setDraggingId(null);
                  const task = tasks.find((t) => t.id === id);
                  if (task && task.status !== col.status) void changeStatus(task, col.status);
                }}
                className={cn(
                  'flex flex-col rounded-2xl border bg-surface/60 transition-colors',
                  isOver ? 'border-accent-border bg-accent-soft/40' : 'border-line',
                )}
              >
                <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3.5">
                  <div className="flex items-center gap-2.5">
                    <span className={cn('dot !h-2 !w-2', col.dotClass)} />
                    <div>
                      <h2 className="text-[13px] font-bold text-text">{col.label}</h2>
                      <p className="mt-0.5 text-[10.5px] text-muted">{col.hint}</p>
                    </div>
                  </div>
                  <span className="rounded-lg border border-line bg-surface2 px-2 py-0.5 text-[11px] font-bold text-text2">{colTasks.length}</span>
                </div>

                <div className="flex max-h-[calc(100vh-300px)] min-h-[210px] flex-col gap-2.5 overflow-y-auto p-3">
                  {colTasks.length === 0 ? (
                    <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-line px-4 py-10 text-center">
                      <p className="text-[12px] font-semibold text-muted">{isOver ? 'Drop here' : 'No tasks here'}</p>
                      <p className="mt-1 text-[11px] text-faint">Drag a card in, or add a task.</p>
                    </div>
                  ) : (
                    colTasks.map((task) => {
                      const overdue = task.status !== 'done' && task.dueDate !== null && task.dueDate < today;
                      const busy = busyId === task.id;
                      return (
                        <article
                          key={task.id}
                          draggable={!busy}
                          onDragStart={(event) => {
                            event.dataTransfer.setData('text/plain', task.id);
                            event.dataTransfer.effectAllowed = 'move';
                            setDraggingId(task.id);
                          }}
                          onDragEnd={() => {
                            setDraggingId(null);
                            setDragOver(null);
                          }}
                          className={cn(
                            'group rounded-xl border border-line bg-surface p-3.5 shadow-[0_1px_0_rgba(255,255,255,0.03)_inset] transition hover:border-line-strong',
                            draggingId === task.id && 'opacity-45',
                          )}
                        >
                          <div className="flex items-start gap-2">
                            <GripVertical size={14} className="mt-0.5 hidden shrink-0 cursor-grab text-faint sm:block" aria-hidden="true" />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className={cn('badge !h-[20px] !px-1.5 !text-[10px]', PRIORITY_META[task.priority].badge)}>{PRIORITY_META[task.priority].label}</span>
                                {task.recurrence !== 'none' && (
                                  <span className="inline-flex items-center gap-1 text-[10px] text-muted">
                                    <RefreshCw size={10} /> {RECURRENCE_LABELS[task.recurrence]}
                                  </span>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => openEdit(task)}
                                className={cn(
                                  'mt-2 block w-full text-left text-[13px] font-semibold leading-snug transition hover:text-accent',
                                  task.status === 'done' ? 'text-muted line-through decoration-line-strong' : 'text-text',
                                )}
                              >
                                {task.title}
                              </button>
                              {task.description && <p className="mt-1.5 line-clamp-2 text-[11.5px] leading-relaxed text-muted">{task.description}</p>}
                              <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-muted">
                                {task.dueDate && (
                                  <span className={cn('inline-flex items-center gap-1 font-semibold', overdue ? 'text-danger' : task.dueDate === today ? 'text-warning' : 'text-muted')}>
                                    <CalendarDays size={11} /> {dueLabel(task.dueDate, today)}
                                  </span>
                                )}
                                <span className="inline-flex items-center gap-1">
                                  <Clock size={11} /> {formatMinutes(task.estimatedMinutes)}
                                </span>
                                <span>{task.category}</span>
                              </div>
                            </div>
                          </div>

                          <div className="mt-3 flex items-center gap-1.5 border-t border-line pt-2.5">
                            {task.status === 'todo' && (
                              <button type="button" onClick={() => void changeStatus(task, 'in_progress')} disabled={busy} className="btn btn-secondary btn-sm">
                                {busy ? <Loader2 size={12} className="spin" /> : <ArrowRight size={12} />} Start
                              </button>
                            )}
                            {task.status === 'in_progress' && (
                              <button type="button" onClick={() => void changeStatus(task, 'done')} disabled={busy} className="btn btn-primary btn-sm !h-7 !text-[11.5px]">
                                {busy ? <Loader2 size={12} className="spin" /> : <Check size={12} />} Complete
                              </button>
                            )}
                            {task.status === 'todo' && (
                              <button type="button" onClick={() => void changeStatus(task, 'done')} disabled={busy} className="btn btn-ghost btn-icon btn-sm" title="Complete task" aria-label={`Complete "${task.title}"`}>
                                <Check size={14} />
                              </button>
                            )}
                            {task.status === 'done' && (
                              <button type="button" onClick={() => void changeStatus(task, 'todo')} disabled={busy} className="btn btn-secondary btn-sm">
                                {busy ? <Loader2 size={12} className="spin" /> : <RotateCcw size={12} />} Reopen
                              </button>
                            )}
                            <div className="ml-auto flex items-center gap-0.5">
                              <button type="button" onClick={() => openEdit(task)} className="btn btn-ghost btn-icon btn-sm" aria-label={`Edit "${task.title}"`} title="Edit">
                                <Pencil size={13} />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(task)}
                                className="btn btn-ghost btn-icon btn-sm hover:!bg-danger-soft hover:!text-danger"
                                aria-label={`Delete "${task.title}"`}
                                title="Delete"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </div>
                        </article>
                      );
                    })
                  )}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <div className="card overflow-hidden p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[17px] font-bold tracking-[-0.025em] text-text">{monthTitle(calendarMonth)}</h2>
              <p className="mt-1 text-[11.5px] text-muted">
                {monthTaskCount} task{monthTaskCount === 1 ? '' : 's'} due this month{hasActiveFilters ? ' (filtered view)' : ''}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button type="button" className="btn btn-secondary btn-icon" onClick={() => setCalendarMonth(prevMonth(calendarMonth))} aria-label="Previous month">
                <ChevronLeft size={16} />
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setCalendarMonth(monthKey(today));
                }}
              >
                Today
              </button>
              <button type="button" className="btn btn-secondary btn-icon" onClick={() => setCalendarMonth(nextMonth(calendarMonth))} aria-label="Next month">
                <ChevronRight size={16} />
              </button>
            </div>
          </div>

          <div className="overflow-x-auto pb-1">
            <div className="min-w-[780px] overflow-hidden rounded-xl border border-line">
              <div className="grid grid-cols-7 border-b border-line bg-surface2">
                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
                  <div key={d} className="px-2 py-2.5 text-center text-[10.5px] font-bold uppercase tracking-[0.1em] text-muted">
                    {d}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7">
                {monthGrid.map((day) => {
                  const inMonth = monthKey(day) === calendarMonth;
                  const isToday = day === today;
                  const dayTasks = taskMapByDate.get(day) ?? [];
                  return (
                    <div
                      key={day}
                      className={cn(
                        'group/cell min-h-[112px] border-b border-r border-line p-1.5 [&:nth-child(7n)]:border-r-0',
                        !inMonth && 'bg-surface2/40',
                      )}
                    >
                      <div className="mb-1 flex items-center justify-between">
                        <span
                          className={cn(
                            'flex h-6 w-6 items-center justify-center rounded-full text-[11.5px] font-bold',
                            isToday
                              ? 'bg-accent-fill text-accent-ink'
                              : inMonth
                                ? 'text-text2'
                                : 'text-faint',
                          )}
                        >
                          {Number(day.slice(8, 10))}
                        </span>
                        {inMonth && (
                          <button
                            type="button"
                            onClick={() => openCreate(day)}
                            className="flex h-6 w-6 items-center justify-center rounded-md text-faint opacity-0 transition hover:bg-surface2 hover:text-text focus-visible:opacity-100 group-hover/cell:opacity-100"
                            aria-label={`Add a task on ${formatMediumDate(day)}`}
                            title="Add task on this day"
                          >
                            <Plus size={13} />
                          </button>
                        )}
                      </div>
                      <div className="space-y-1">
                        {dayTasks.slice(0, 3).map((task) => {
                          const done = task.status === 'done';
                          const tone = done
                            ? 'bg-surface2 text-muted line-through decoration-line-strong'
                            : task.priority === 'urgent'
                              ? 'bg-danger-soft text-danger'
                              : task.priority === 'high'
                                ? 'bg-warning-soft text-warning'
                                : task.priority === 'medium'
                                  ? 'bg-info-soft text-info'
                                  : 'bg-surface2 text-text2';
                          return (
                            <button
                              key={task.id}
                              type="button"
                              onClick={() => openEdit(task)}
                              className={cn('flex w-full items-center gap-1.5 rounded-md px-1.5 py-1 text-left text-[10.5px] font-semibold transition hover:brightness-110', tone)}
                              title={task.title}
                            >
                              <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', done ? 'bg-faint' : PRIORITY_META[task.priority].dot)} />
                              <span className="truncate">{task.title}</span>
                            </button>
                          );
                        })}
                        {dayTasks.length > 3 && (
                          <button
                            type="button"
                            onClick={() => setDayModalDate(day)}
                            className="w-full rounded-md px-1.5 py-0.5 text-left text-[10.5px] font-bold text-muted transition hover:bg-surface2 hover:text-text"
                          >
                            +{dayTasks.length - 3} more
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      <TaskFormModal
        open={formOpen}
        task={editing}
        defaultDueDate={defaultDueDate}
        onClose={() => {
          setFormOpen(false);
          setEditing(null);
        }}
        onSaved={handleSaved}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete this task?"
        description={`“${deleteTarget?.title ?? ''}” will be removed permanently. Notes linked to it will stay, but the link will be cleared.`}
        confirmLabel="Delete task"
        loading={deleting}
        onConfirm={() => void handleDelete()}
        onClose={() => setDeleteTarget(null)}
      />

      <Modal
        open={dayModalDate !== null}
        onClose={() => setDayModalDate(null)}
        title={dayModalDate ? formatMediumDate(dayModalDate) : ''}
        description={`${dayModalTasks.length} task${dayModalTasks.length === 1 ? '' : 's'} due on this day`}
        size="sm"
      >
        <div className="space-y-2">
          {dayModalTasks.map((task) => (
            <button
              key={task.id}
              type="button"
              onClick={() => {
                setDayModalDate(null);
                openEdit(task);
              }}
              className="flex w-full items-center gap-2.5 rounded-xl border border-line bg-surface2 px-3 py-2.5 text-left transition hover:border-line-strong"
            >
              <span className={cn('dot', task.status === 'done' ? 'bg-faint' : PRIORITY_META[task.priority].dot)} />
              <span className={cn('min-w-0 flex-1 truncate text-[12.5px] font-semibold', task.status === 'done' ? 'text-muted line-through' : 'text-text')}>{task.title}</span>
              <span className="shrink-0 text-[11px] text-muted">{STATUS_META[task.status].label}</span>
            </button>
          ))}
          <button
            type="button"
            className="btn btn-secondary mt-3 w-full"
            onClick={() => {
              const date = dayModalDate ?? today;
              setDayModalDate(null);
              openCreate(date);
            }}
          >
            <Plus size={15} /> Add a task on this day
          </button>
        </div>
      </Modal>
    </div>
  );
}

