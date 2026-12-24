import type { LifeboatPreview, LifeboatTaskPreview, Settings, Task } from '../shared/types';
import { addDays, diffDays, isWeekend, timeToMinutes } from './dates';

const PRIORITY_POINTS: Record<Task['priority'], number> = { urgent: 25, high: 15, medium: 5, low: 0 };
const PRIORITY_ORDER: Record<Task['priority'], number> = { urgent: 0, high: 1, medium: 2, low: 3 };

function scoreTask(task: Task, today: string): LifeboatTaskPreview {
  let score = 0;
  const reasons: string[] = [];
  if (task.dueDate && task.dueDate < today) {
    const days = diffDays(today, task.dueDate);
    const points = 30 + Math.min(20, days * 4);
    score += points;
    reasons.push(`Overdue by ${days} day${days === 1 ? '' : 's'} (+${points})`);
  } else if (task.dueDate === today) {
    score += 25;
    reasons.push('Due today (+25)');
  } else if (task.plannedDate === today) {
    score += 10;
    reasons.push('Planned for today (+10)');
  }
  const pp = PRIORITY_POINTS[task.priority];
  if (pp > 0) {
    score += pp;
    reasons.push(`${task.priority[0].toUpperCase()}${task.priority.slice(1)} priority (+${pp})`);
  }
  if (task.status === 'in_progress') {
    score += 10;
    reasons.push('Already in progress (+10)');
  }
  return {
    id: task.id,
    title: task.title,
    priority: task.priority,
    dueDate: task.dueDate,
    estimatedMinutes: task.estimatedMinutes,
    score,
    reasons,
  };
}

function nextWorkingDays(today: string, count: number): string[] {
  const days: string[] = [];
  let cursor = today;
  while (days.length < count) {
    cursor = addDays(cursor, 1);
    if (!isWeekend(cursor)) days.push(cursor);
  }
  return days;
}

export function buildLifeboatPreview(tasks: Task[], settings: Settings, today: string): LifeboatPreview {
  const open = tasks.filter((t) => t.status !== 'done');
  const rescueBudgetMinutes = Math.max(30, Math.min(settings.dailyFocusMinutes || 240, 240));

  const candidateTasks = open.filter(
    (t) => (t.dueDate !== null && t.dueDate <= today) || t.plannedDate === today,
  );
  const candidateIds = new Set(candidateTasks.map((t) => t.id));
  const scored = candidateTasks
    .map((t) => ({ task: t, preview: scoreTask(t, today) }))
    .sort((a, b) => {
      if (b.preview.score !== a.preview.score) return b.preview.score - a.preview.score;
      const da = a.task.dueDate ?? '9999-99-99';
      const db = b.task.dueDate ?? '9999-99-99';
      if (da !== db) return da.localeCompare(db);
      const pa = PRIORITY_ORDER[a.task.priority];
      const pb = PRIORITY_ORDER[b.task.priority];
      if (pa !== pb) return pa - pb;
      return a.task.estimatedMinutes - b.task.estimatedMinutes;
    });

  const protect: LifeboatTaskPreview[] = [];
  const protectedIds = new Set<string>();
  let protectedMinutes = 0;
  for (const { task, preview } of scored) {
    if (protect.length >= 3) break;
    if (protect.length === 0) {
      protect.push(preview);
      protectedIds.add(task.id);
      protectedMinutes += task.estimatedMinutes;
      continue;
    }
    if (protectedMinutes + task.estimatedMinutes <= rescueBudgetMinutes) {
      protect.push(preview);
      protectedIds.add(task.id);
      protectedMinutes += task.estimatedMinutes;
    }
  }

  const dayCapacity = Math.min(
    settings.dailyFocusMinutes || 300,
    Math.max(60, timeToMinutes(settings.workEnd) - timeToMinutes(settings.workStart) - 60),
  );
  const days = nextWorkingDays(today, 5);
  const load = new Map<string, number>();
  for (const day of days) {
    const due = open.filter((t) => t.dueDate === day).reduce((sum, t) => sum + t.estimatedMinutes, 0);
    load.set(day, due);
  }

  const defer: Array<LifeboatTaskPreview & { suggestedDate: string }> = [];
  let deferMinutes = 0;
  for (const { task, preview } of scored) {
    if (protectedIds.has(task.id)) continue;
    let chosen = days.find((day) => (load.get(day) ?? 0) + task.estimatedMinutes <= dayCapacity);
    if (!chosen) {
      chosen = [...days].sort((a, b) => (load.get(a) ?? 0) - (load.get(b) ?? 0))[0];
    }
    load.set(chosen, (load.get(chosen) ?? 0) + task.estimatedMinutes);
    defer.push({ ...preview, suggestedDate: chosen });
    deferMinutes += task.estimatedMinutes;
  }

  const untouched = open.filter((t) => !candidateIds.has(t.id));

  return {
    today,
    rescueBudgetMinutes,
    protectedMinutes,
    deferMinutes,
    protect,
    defer,
    untouchedCount: untouched.length,
    untouchedMinutes: untouched.reduce((sum, t) => sum + t.estimatedMinutes, 0),
    remainingCapacityMinutes: Math.max(0, rescueBudgetMinutes - protectedMinutes),
    rules: [
      'Urgency score = overdue or due-today points + priority points + an in-progress bonus.',
      `Lifeboat protects up to 3 urgent items that fit in your rescue budget (${rescueBudgetMinutes} min = the smaller of your focus cap and 240 min). The top item is protected even if it exceeds the budget.`,
      'Other overdue or due-today items are spread across the next 5 working days. Each day gets up to its planning capacity, based on estimated task minutes.',
      'Future-dated tasks are left untouched. Nothing changes until you review the lists and apply the plan.',
    ],
  };
}
