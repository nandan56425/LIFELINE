import { useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import type { Task, TaskEnergy, TaskStatus } from '../../../shared/types';
import { api } from '../../lib/api';
import { TASK_CATEGORIES, errorMessage } from '../../lib/format';
import { Modal } from '../ui/Modal';

interface TaskFormModalProps {
  open: boolean;
  task: Task | null;
  defaultDueDate?: string;
  onClose: () => void;
  onSaved: (task: Task, nextTask: Task | null) => void;
}

interface FormState {
  title: string;
  description: string;
  status: TaskStatus;
  priority: Task['priority'];
  dueDate: string;
  dueTime: string;
  category: string;
  estimatedMinutes: string;
  energy: TaskEnergy;
  recurrence: Task['recurrence'];
  plannedDate: string;
  plannedStart: string;
}

function emptyForm(dueDate = ''): FormState {
  return {
    title: '',
    description: '',
    status: 'todo',
    priority: 'medium',
    dueDate,
    dueTime: '',
    category: 'General',
    estimatedMinutes: '30',
    energy: 'light',
    recurrence: 'none',
    plannedDate: '',
    plannedStart: '',
  };
}

function fromTask(task: Task): FormState {
  return {
    title: task.title,
    description: task.description,
    status: task.status,
    priority: task.priority,
    dueDate: task.dueDate ?? '',
    dueTime: task.dueTime ?? '',
    category: task.category,
    estimatedMinutes: String(task.estimatedMinutes),
    energy: task.energy,
    recurrence: task.recurrence,
    plannedDate: task.plannedDate ?? '',
    plannedStart: task.plannedStart ?? '',
  };
}

const ENERGY_OPTIONS: Array<{ value: TaskEnergy; label: string; hint: string }> = [
  { value: 'deep', label: 'Deep work', hint: 'Focused thinking: writing, coding, analysis, design.' },
  { value: 'light', label: 'Light work', hint: 'Easier tasks: reading, planning, research, errands.' },
  { value: 'admin', label: 'Admin', hint: 'Quick logistics: email, booking, paying, organising.' },
];

export function TaskFormModal({ open, task, defaultDueDate, onClose, onSaved }: TaskFormModalProps) {
  const [form, setForm] = useState<FormState>(() => emptyForm(defaultDueDate));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setForm(task ? fromTask(task) : emptyForm(defaultDueDate ?? ''));
    setError('');
    setSaving(false);
  }, [open, task, defaultDueDate]);

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    if (!form.title.trim()) {
      setError('Give the task a clear title.');
      return;
    }
    const estimate = Number(form.estimatedMinutes);
    if (!Number.isFinite(estimate) || estimate < 5 || estimate > 600) {
      setError('Estimated time must be between 5 and 600 minutes.');
      return;
    }
    if (form.plannedStart && !form.plannedDate) {
      setError('Add a planned date before setting a planned start time.');
      return;
    }
    const payload = {
      title: form.title.trim(),
      description: form.description.trim(),
      status: form.status,
      priority: form.priority,
      dueDate: form.dueDate || null,
      dueTime: form.dueTime || null,
      category: form.category.trim() || 'General',
      estimatedMinutes: Math.round(estimate),
      energy: form.energy,
      recurrence: form.recurrence,
      plannedDate: form.plannedDate || null,
      plannedStart: form.plannedStart || null,
    };
    setSaving(true);
    try {
      if (task) {
        const res = await api.put<{ task: Task; nextTask: Task | null }>(`/tasks/${task.id}`, payload);
        onSaved(res.task, res.nextTask);
      } else {
        const res = await api.post<{ task: Task }>('/tasks', { ...payload, source: 'manual' });
        onSaved(res.task, null);
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const energyHint = ENERGY_OPTIONS.find((o) => o.value === form.energy)?.hint ?? '';

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!saving) onClose();
      }}
      title={task ? 'Edit task' : 'New task'}
      description={task ? 'Update the details, timing or status of this task.' : 'Capture what needs to happen. Add a realistic estimate so the Planner can help.'}
      size="lg"
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {error && (
          <div className="flex items-start gap-2.5 rounded-xl border border-danger/25 bg-danger-soft px-3.5 py-3 text-[12.5px] leading-relaxed text-danger" role="alert">
            <AlertTriangle size={15} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div>
          <label htmlFor="task-title" className="label">Title</label>
          <input
            id="task-title"
            type="text"
            value={form.title}
            onChange={(event) => update('title', event.target.value)}
            placeholder="What needs to be done?"
            className="input"
            maxLength={160}
            autoFocus
            disabled={saving}
          />
        </div>

        <div>
          <label htmlFor="task-description" className="label">
            Notes <span className="font-medium text-faint">(optional)</span>
          </label>
          <textarea
            id="task-description"
            value={form.description}
            onChange={(event) => update('description', event.target.value)}
            placeholder="Context, first step, or anything future-you should know."
            className="textarea"
            rows={3}
            maxLength={5000}
            disabled={saving}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="task-priority" className="label">Priority</label>
            <select id="task-priority" value={form.priority} onChange={(event) => update('priority', event.target.value as Task['priority'])} className="select" disabled={saving}>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </select>
          </div>
          <div>
            <label htmlFor="task-status" className="label">Status</label>
            <select id="task-status" value={form.status} onChange={(event) => update('status', event.target.value as TaskStatus)} className="select" disabled={saving}>
              <option value="todo">To do</option>
              <option value="in_progress">In progress</option>
              <option value="done">Done</option>
            </select>
          </div>
          <div>
            <label htmlFor="task-category" className="label">Category</label>
            <input
              id="task-category"
              type="text"
              list="task-category-list"
              value={form.category}
              onChange={(event) => update('category', event.target.value)}
              placeholder="General"
              className="input"
              maxLength={40}
              disabled={saving}
            />
            <datalist id="task-category-list">
              {TASK_CATEGORIES.map((cat) => (
                <option key={cat} value={cat} />
              ))}
            </datalist>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="task-due-date" className="label">Due date</label>
            <input id="task-due-date" type="date" value={form.dueDate} onChange={(event) => update('dueDate', event.target.value)} className="input" disabled={saving} />
          </div>
          <div>
            <label htmlFor="task-due-time" className="label">
              Due time <span className="font-medium text-faint">(optional)</span>
            </label>
            <input id="task-due-time" type="time" value={form.dueTime} onChange={(event) => update('dueTime', event.target.value)} className="input" disabled={saving} />
          </div>
          <div>
            <label htmlFor="task-estimate" className="label">Estimate (minutes)</label>
            <input
              id="task-estimate"
              type="number"
              min={5}
              max={600}
              step={5}
              value={form.estimatedMinutes}
              onChange={(event) => update('estimatedMinutes', event.target.value)}
              className="input"
              disabled={saving}
            />
          </div>
        </div>

        <div>
          <span className="label">Energy type</span>
          <div className="grid grid-cols-3 gap-2" role="group" aria-label="Energy type">
            {ENERGY_OPTIONS.map((option) => {
              const active = form.energy === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => update('energy', option.value)}
                  aria-pressed={active}
                  className={`rounded-xl border px-3 py-2.5 text-[12.5px] font-semibold transition ${
                    active ? 'border-accent-border bg-accent-soft text-accent' : 'border-line bg-surface2 text-muted hover:border-line-strong hover:text-text'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
          <p className="field-hint">{energyHint}</p>
        </div>

        <div className="rounded-xl border border-line bg-surface2/60 p-4">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div>
              <div className="text-[12.5px] font-bold text-text">Planner settings</div>
              <div className="mt-0.5 text-[11.5px] text-muted">Pin a task to a specific time, or leave it for energy-aware auto-scheduling.</div>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="task-planned-date" className="label">Planned date</label>
              <input id="task-planned-date" type="date" value={form.plannedDate} onChange={(event) => update('plannedDate', event.target.value)} className="input" disabled={saving} />
            </div>
            <div>
              <label htmlFor="task-planned-start" className="label">Pinned start time</label>
              <input
                id="task-planned-start"
                type="time"
                value={form.plannedStart}
                onChange={(event) => update('plannedStart', event.target.value)}
                className="input"
                disabled={saving || !form.plannedDate}
              />
            </div>
            <div>
              <label htmlFor="task-recurrence" className="label">Repeats</label>
              <select id="task-recurrence" value={form.recurrence} onChange={(event) => update('recurrence', event.target.value as Task['recurrence'])} className="select" disabled={saving}>
                <option value="none">Does not repeat</option>
                <option value="daily">Every day</option>
                <option value="weekly">Every week</option>
                <option value="monthly">Every month</option>
              </select>
            </div>
          </div>
          {form.recurrence !== 'none' && (
            <p className="field-hint mt-2">When you complete this task, LIFELINE creates the next occurrence automatically.</p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-4">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving && <Loader2 size={15} className="spin" />}
            {task ? 'Save changes' : 'Create task'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
