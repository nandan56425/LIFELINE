import type {
  PlannerData,
  PlannerDay,
  PlannerItem,
  PlannerWeekDay,
  Priority,
  Settings,
  Task,
  TaskEnergy,
} from '../shared/types';
import { addDays, diffDays, isValidTimeString, minutesToTime, timeToMinutes } from './dates';

interface Interval {
  start: number;
  end: number;
}

const BUFFER_MINUTES = 10;
const LUNCH_START = 12 * 60;
const LUNCH_END = 12 * 60 + 30;

const PERIOD_DEFS: Array<{ period: 'morning' | 'afternoon' | 'evening'; label: string; start: number; end: number }> = [
  { period: 'morning', label: 'Morning', start: 5 * 60, end: 12 * 60 },
  { period: 'afternoon', label: 'Afternoon', start: 12 * 60, end: 17 * 60 },
  { period: 'evening', label: 'Evening', start: 17 * 60, end: 22 * 60 },
];

const PRIORITY_RANK: Record<Priority, number> = { urgent: 0, high: 1, medium: 2, low: 3 };

function subtractInterval(intervals: Interval[], cutStart: number, cutEnd: number): Interval[] {
  const out: Interval[] = [];
  for (const iv of intervals) {
    if (cutEnd <= iv.start || cutStart >= iv.end) {
      out.push(iv);
      continue;
    }
    if (cutStart > iv.start) out.push({ start: iv.start, end: Math.min(cutStart, iv.end) });
    if (cutEnd < iv.end) out.push({ start: Math.max(cutEnd, iv.start), end: iv.end });
  }
  return out.filter((iv) => iv.end - iv.start >= 5).sort((a, b) => a.start - b.start);
}

function displayEnd(minutes: number): string {
  return minutes >= 1440 ? '24:00' : minutesToTime(minutes);
}

function splitEstimate(estimate: number): number[] {
  const total = Math.max(5, Math.round(estimate));
  const count = Math.max(1, Math.ceil(total / 60));
  const base = Math.floor(total / count);
  const extra = total % count;
  return Array.from({ length: count }, (_, i) => base + (i < extra ? 1 : 0));
}

function energyForPeriod(settings: Settings, period: 'morning' | 'afternoon' | 'evening'): number {
  if (period === 'morning') return settings.energyMorning;
  if (period === 'afternoon') return settings.energyAfternoon;
  return settings.energyEvening;
}

function windowInfo(settings: Settings): { workStart: number; workEnd: number; lunchOverlap: number; windowMinutes: number; focusCapacity: number } {
  const workStart = timeToMinutes(settings.workStart);
  const workEnd = timeToMinutes(settings.workEnd);
  const lunchOverlap = Math.max(0, Math.min(workEnd, LUNCH_END) - Math.max(workStart, LUNCH_START));
  const windowMinutes = Math.max(0, workEnd - workStart - lunchOverlap);
  const focusCapacity = Math.min(settings.dailyFocusMinutes, windowMinutes);
  return { workStart, workEnd, lunchOverlap, windowMinutes, focusCapacity };
}

export function buildDayPlan(tasks: Task[], settings: Settings, date: string): PlannerDay {
  const { workStart, workEnd, lunchOverlap, windowMinutes, focusCapacity } = windowInfo(settings);

  const pinned = tasks
    .filter((t) => t.status !== 'done' && t.plannedDate === date && isValidTimeString(t.plannedStart))
    .map((t) => {
      const start = timeToMinutes(t.plannedStart as string);
      const end = Math.min(1440, start + Math.max(5, t.estimatedMinutes));
      return { task: t, start, end };
    })
    .sort((a, b) => a.start - b.start || a.task.title.localeCompare(b.task.title));

  const pinnedIds = new Set(pinned.map((p) => p.task.id));
  const pinnedItems: PlannerItem[] = pinned.map((p) => ({
    taskId: p.task.id,
    title: p.task.title,
    start: minutesToTime(p.start),
    end: displayEnd(p.end),
    minutes: p.end - p.start,
    energy: p.task.energy,
    priority: p.task.priority,
    category: p.task.category,
    segment: 1,
    totalSegments: 1,
    pinned: true,
    dueDate: p.task.dueDate,
  }));

  const conflicts: PlannerDay['conflicts'] = [];
  const conflictKeys = new Set<string>();
  const addConflict = (key: string, taskIds: string[], message: string, severity: 'high' | 'medium') => {
    if (conflictKeys.has(key)) return;
    conflictKeys.add(key);
    conflicts.push({ taskIds, message, severity });
  };

  for (let i = 0; i < pinned.length; i += 1) {
    const a = pinned[i];
    if (a.start < workStart || a.end > workEnd) {
      addConflict(
        `outside:${a.task.id}`,
        [a.task.id],
        `“${a.task.title}” is pinned outside your work hours (${settings.workStart}–${settings.workEnd}).`,
        'medium',
      );
    }
    for (let j = i + 1; j < pinned.length; j += 1) {
      const b = pinned[j];
      if (a.start < b.end && b.start < a.end) {
        addConflict(
          `overlap:${a.task.id}:${b.task.id}`,
          [a.task.id, b.task.id],
          `“${a.task.title}” overlaps “${b.task.title}” between ${minutesToTime(Math.max(a.start, b.start))} and ${displayEnd(Math.min(a.end, b.end))}.`,
          'high',
        );
      }
    }
  }

  // Build the free timeline inside work hours, then reserve lunch and pinned blocks.
  let intervals: Interval[] = windowMinutes > 0 ? [{ start: workStart, end: workEnd }] : [];
  if (lunchOverlap > 0) intervals = subtractInterval(intervals, Math.max(workStart, LUNCH_START), Math.min(workEnd, LUNCH_END));
  let pinnedInWindow = 0;
  for (const p of pinned) {
    const overlap = Math.max(0, Math.min(p.end, workEnd) - Math.max(p.start, workStart));
    pinnedInWindow += overlap;
    if (overlap > 0) intervals = subtractInterval(intervals, Math.max(p.start, workStart), Math.min(p.end, workEnd));
  }

  const autoCap = Math.max(0, focusCapacity - pinnedInWindow);

  const isDueOrPlanned = (t: Task) => (t.dueDate !== null && t.dueDate <= date) || t.plannedDate === date;
  const isNearHigh = (t: Task) =>
    (t.priority === 'urgent' || t.priority === 'high') && (t.dueDate === null || t.dueDate <= addDays(date, 3));

  const candidates = tasks
    .filter((t) => t.status !== 'done' && !pinnedIds.has(t.id) && (isDueOrPlanned(t) || isNearHigh(t)))
    .sort((a, b) => {
      const ga = isDueOrPlanned(a) ? 0 : 1;
      const gb = isDueOrPlanned(b) ? 0 : 1;
      if (ga !== gb) return ga - gb;
      const pa = PRIORITY_RANK[a.priority];
      const pb = PRIORITY_RANK[b.priority];
      if (pa !== pb) return pa - pb;
      const da = a.dueDate ?? '9999-99-99';
      const db = b.dueDate ?? '9999-99-99';
      if (da !== db) return da.localeCompare(db);
      return a.estimatedMinutes - b.estimatedMinutes || a.title.localeCompare(b.title);
    });

  const energy = {
    morning: settings.energyMorning,
    afternoon: settings.energyAfternoon,
    evening: settings.energyEvening,
  };
  const deepPrefs = [...PERIOD_DEFS].sort((a, b) => energy[b.period] - energy[a.period] || a.start - b.start);
  const lightPrefs = [...PERIOD_DEFS].sort((a, b) => energy[a.period] - energy[b.period] || a.start - b.start);
  const prefsFor = (e: TaskEnergy) => (e === 'deep' ? deepPrefs : lightPrefs);

  const items: PlannerItem[] = [...pinnedItems];
  let autoScheduled = 0;

  const placeTask = (task: Task): boolean => {
    const estimate = Math.max(5, Math.round(task.estimatedMinutes));
    if (autoScheduled + estimate > autoCap) return false;
    const chunks = splitEstimate(estimate);
    let localIntervals = intervals.map((iv) => ({ ...iv }));
    const placements: Array<{ start: number; end: number }> = [];

    for (const chunk of chunks) {
      let placed = false;
      for (const period of prefsFor(task.energy)) {
        for (const iv of localIntervals) {
          const start = Math.max(iv.start, period.start);
          const limit = Math.min(iv.end, period.end);
          if (limit - start < chunk) continue;
          const end = start + chunk;
          placements.push({ start, end });
          localIntervals = subtractInterval(localIntervals, start, end + BUFFER_MINUTES);
          placed = true;
          break;
        }
        if (placed) break;
      }
      if (!placed) return false;
    }

    intervals = localIntervals;
    autoScheduled += estimate;
    placements.forEach((placement, index) => {
      items.push({
        taskId: task.id,
        title: task.title,
        start: minutesToTime(placement.start),
        end: displayEnd(placement.end),
        minutes: placement.end - placement.start,
        energy: task.energy,
        priority: task.priority,
        category: task.category,
        segment: index + 1,
        totalSegments: chunks.length,
        pinned: false,
        dueDate: task.dueDate,
      });
    });
    return true;
  };

  // Deep work gets first access to high-energy windows; lighter work fills the rest.
  const deepPass = candidates.filter((t) => t.energy === 'deep');
  const lightPass = candidates.filter((t) => t.energy !== 'deep');
  for (const task of [...deepPass, ...lightPass]) placeTask(task);

  items.sort((a, b) => timeToMinutes(a.start) - timeToMinutes(b.start) || Number(b.pinned) - Number(a.pinned));

  const scheduledTaskIds = new Set(items.map((i) => i.taskId));
  const unscheduled = candidates
    .filter((t) => !scheduledTaskIds.has(t.id))
    .map((t) => ({
      id: t.id,
      title: t.title,
      estimatedMinutes: t.estimatedMinutes,
      priority: t.priority,
      dueDate: t.dueDate,
      reason: autoCap - autoScheduled < t.estimatedMinutes ? 'capacity' : 'fragmented',
    }));

  const overdue = tasks
    .filter((t) => t.status !== 'done' && t.dueDate !== null && t.dueDate < date)
    .map((t) => ({
      id: t.id,
      title: t.title,
      dueDate: t.dueDate as string,
      daysOverdue: diffDays(date, t.dueDate as string),
    }))
    .sort((a, b) => b.daysOverdue - a.daysOverdue || a.title.localeCompare(b.title))
    .slice(0, 25);

  const energyProfile = PERIOD_DEFS.map((p) => ({
    ...p,
    energy: energyForPeriod(settings, p.period),
    isPeak: energyForPeriod(settings, p.period) === Math.max(settings.energyMorning, settings.energyAfternoon, settings.energyEvening),
  }));

  const energyText = energyProfile.map((p) => `${p.label} ${p.energy}/5`).join(', ');
  const assumptions = [
    `Work window is ${settings.workStart}–${settings.workEnd}${lunchOverlap > 0 ? ', with a 30-minute lunch break at 12:00' : ''}.`,
    `Your focus cap is ${settings.dailyFocusMinutes} minutes (effective today: ${focusCapacity} min). Pinned tasks inside work hours count toward it.`,
    `Deep-work tasks use your highest-energy periods first (${energyText}); light and admin tasks fill lower-energy periods first.`,
    'Tasks longer than 60 minutes are split into balanced blocks. A 10-minute buffer is added after each scheduled block.',
    'Auto-scheduling considers unfinished tasks due on or before this day, tasks planned for this day, and high or urgent tasks due within 3 days. Deep work is placed before other work.',
    'This is a transparent rule-based suggestion, not a mathematically optimal schedule. Lock in, pin or move blocks yourself.',
  ];

  return {
    date,
    items,
    unscheduled,
    conflicts,
    overdue,
    stats: {
      windowMinutes,
      capacityMinutes: focusCapacity,
      plannedMinutes: autoScheduled,
      pinnedMinutes: pinnedInWindow,
      freeMinutes: Math.max(0, focusCapacity - autoScheduled - pinnedInWindow),
      focusCapMinutes: settings.dailyFocusMinutes,
    },
    assumptions,
    energyProfile,
  };
}

export function buildWeekPlan(tasks: Task[], settings: Settings, weekStart: string): PlannerWeekDay[] {
  const { focusCapacity } = windowInfo(settings);
  const out: PlannerWeekDay[] = [];
  for (let i = 0; i < 7; i += 1) {
    const date = addDays(weekStart, i);
    const due = tasks.filter((t) => t.status !== 'done' && t.dueDate === date);
    const dueMinutes = due.reduce((sum, t) => sum + t.estimatedMinutes, 0);
    const ratio = focusCapacity > 0 ? dueMinutes / focusCapacity : dueMinutes > 0 ? 99 : 0;
    let status: PlannerWeekDay['status'] = 'clear';
    if (dueMinutes > 0) status = ratio <= 0.75 ? 'balanced' : ratio <= 1 ? 'heavy' : 'overloaded';
    out.push({
      date,
      dueCount: due.length,
      dueMinutes,
      capacityMinutes: focusCapacity,
      ratio: Math.round(ratio * 100) / 100,
      status,
    });
  }
  return out;
}

export function buildPlanner(tasks: Task[], settings: Settings, date: string, weekStart: string): PlannerData {
  return {
    date,
    day: buildDayPlan(tasks, settings, date),
    week: buildWeekPlan(tasks, settings, weekStart),
    settings,
  };
}
