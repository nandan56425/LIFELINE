export type Priority = 'low' | 'medium' | 'high' | 'urgent';
export type TaskStatus = 'todo' | 'in_progress' | 'done';
export type TaskEnergy = 'deep' | 'light' | 'admin';
export type Recurrence = 'none' | 'daily' | 'weekly' | 'monthly';

export interface User {
  id: string;
  name: string;
  email: string;
  isDemo: boolean;
  createdAt: string;
}

export interface Settings {
  workStart: string;
  workEnd: string;
  energyMorning: number;
  energyAfternoon: number;
  energyEvening: number;
  dailyFocusMinutes: number;
  currency: string;
}

export interface Task {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: Priority;
  dueDate: string | null;
  dueTime: string | null;
  category: string;
  estimatedMinutes: number;
  energy: TaskEnergy;
  recurrence: Recurrence;
  plannedDate: string | null;
  plannedStart: string | null;
  source: string;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Note {
  id: string;
  title: string;
  content: string;
  category: string;
  tags: string[];
  pinned: boolean;
  taskId: string | null;
  summary: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Transaction {
  id: string;
  type: 'income' | 'expense';
  amountCents: number;
  category: string;
  description: string;
  date: string;
  createdAt: string;
}

export interface Budget {
  id: string;
  category: string;
  monthlyLimitCents: number;
}

export interface Habit {
  id: string;
  name: string;
  icon: string;
  color: string;
  targetPerWeek: number;
  createdAt: string;
  logs: string[];
  currentStreak: number;
  longestStreak: number;
}

export interface DocumentRecord {
  id: string;
  originalName: string;
  mimeType: string;
  size: number;
  textContent: string;
  summary: string | null;
  keyPoints: string[];
  actionItems: string[];
  analysisMode: 'local' | 'ai';
  status: 'processed' | 'failed';
  extractionNote: string | null;
  createdAt: string;
}

export interface DecisionOption {
  id: string;
  name: string;
  notes?: string;
}

export interface DecisionCriterion {
  id: string;
  name: string;
  weight: number;
}

export interface Decision {
  id: string;
  title: string;
  context: string;
  options: DecisionOption[];
  criteria: DecisionCriterion[];
  scores: Record<string, Record<string, number>>;
  status: 'open' | 'decided';
  chosenOptionId: string | null;
  reviewDate: string | null;
  outcomeNotes: string;
  decidedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AppNotification {
  id: string;
  type: 'deadline' | 'overdue' | 'habit' | 'budget' | 'system';
  title: string;
  body: string;
  link: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface AiStatus {
  configured: boolean;
  provider: string;
  model: string;
  baseUrl: string;
  keyConfigured: boolean;
  requiresKey: boolean;
  reason: string;
  demo: boolean;
}

export type AiAction =
  | {
      type: 'create_task';
      title: string;
      description?: string;
      priority?: Priority;
      due_date?: string | null;
      due_time?: string | null;
      category?: string;
      estimated_minutes?: number;
      energy?: TaskEnergy;
      recurrence?: Recurrence;
    }
  | {
      type: 'create_note';
      title: string;
      content?: string;
      category?: string;
      tags?: string[];
    };

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  demo: boolean;
  actions: AiAction[];
  actionsApplied: boolean;
  createdAt: string;
}

export interface Briefing {
  content: string;
  mode: 'ai' | 'local';
  generatedAt: string;
  date: string;
  notice?: string;
}

export interface DashboardData {
  today: string;
  currency: string;
  todayTasks: Task[];
  upcoming: Task[];
  weekly: { date: string; label: string; completed: number }[];
  stats: {
    completedThisWeek: number;
    completedToday: number;
    activeTasks: number;
    overdue: number;
    dueToday: number;
    completedTodayCount: number;
    todayTotal: number;
    todayProgress: number;
    habitsDone: number;
    habitsTotal: number;
    spentCents: number;
    incomeCents: number;
    budgetCents: number;
    notesCount: number;
    openDecisions: number;
  };
  alerts: { id: string; severity: 'high' | 'medium' | 'low'; title: string; body: string; link: string }[];
  briefing: Briefing | null;
  ai: AiStatus;
}

export interface PlannerItem {
  taskId: string;
  title: string;
  start: string;
  end: string;
  minutes: number;
  energy: TaskEnergy;
  priority: Priority;
  category: string;
  segment: number;
  totalSegments: number;
  pinned: boolean;
  dueDate: string | null;
}

export interface PlannerDay {
  date: string;
  items: PlannerItem[];
  unscheduled: { id: string; title: string; estimatedMinutes: number; priority: Priority; dueDate: string | null; reason: string }[];
  conflicts: { taskIds: string[]; message: string; severity: 'high' | 'medium' }[];
  overdue: { id: string; title: string; dueDate: string; daysOverdue: number }[];
  stats: {
    windowMinutes: number;
    capacityMinutes: number;
    plannedMinutes: number;
    pinnedMinutes: number;
    freeMinutes: number;
    focusCapMinutes: number;
  };
  assumptions: string[];
  energyProfile: { period: 'morning' | 'afternoon' | 'evening'; label: string; energy: number; isPeak: boolean }[];
}

export interface PlannerWeekDay {
  date: string;
  dueCount: number;
  dueMinutes: number;
  capacityMinutes: number;
  ratio: number;
  status: 'clear' | 'balanced' | 'heavy' | 'overloaded';
}

export interface PlannerData {
  date: string;
  day: PlannerDay;
  week: PlannerWeekDay[];
  settings: Settings;
}

export interface LifeboatTaskPreview {
  id: string;
  title: string;
  priority: Priority;
  dueDate: string | null;
  estimatedMinutes: number;
  score: number;
  reasons: string[];
}

export interface LifeboatPreview {
  today: string;
  rescueBudgetMinutes: number;
  protectedMinutes: number;
  deferMinutes: number;
  protect: LifeboatTaskPreview[];
  defer: (LifeboatTaskPreview & { suggestedDate: string })[];
  untouchedCount: number;
  untouchedMinutes: number;
  remainingCapacityMinutes: number;
  rules: string[];
}

export interface FinanceData {
  month: string;
  currency: string;
  summary: {
    incomeCents: number;
    expenseCents: number;
    netCents: number;
    savingsRate: number;
    budgetCents: number;
    budgetUsedPct: number;
  };
  categories: { category: string; amountCents: number; pct: number }[];
  budgets: { id: string; category: string; monthlyLimitCents: number; spentCents: number; pct: number; status: 'ok' | 'warning' | 'over' }[];
  monthly: { month: string; label: string; incomeCents: number; expenseCents: number }[];
  warnings: string[];
  report: string;
}

export interface SearchResults {
  query: string;
  tasks: { id: string; title: string; meta: string; href: string }[];
  notes: { id: string; title: string; snippet: string; href: string }[];
  documents: { id: string; title: string; snippet: string; href: string }[];
  transactions: { id: string; title: string; meta: string; href: string }[];
  habits: { id: string; title: string; meta: string; href: string }[];
}
