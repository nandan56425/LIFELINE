import {
  CalendarDays,
  FileText,
  Flame,
  LayoutDashboard,
  LifeBuoy,
  ListTodo,
  Scale,
  Sparkles,
  StickyNote,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Overview',
    items: [
      { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
      { to: '/planner', label: 'Planner', icon: CalendarDays },
    ],
  },
  {
    label: 'Workspace',
    items: [
      { to: '/tasks', label: 'Tasks', icon: ListTodo },
      { to: '/notes', label: 'Notes', icon: StickyNote },
      { to: '/documents', label: 'Documents', icon: FileText },
      { to: '/decisions', label: 'Decisions', icon: Scale },
    ],
  },
  {
    label: 'Life',
    items: [
      { to: '/habits', label: 'Habits', icon: Flame },
      { to: '/finance', label: 'Finance', icon: Wallet },
    ],
  },
  {
    label: 'Intelligence',
    items: [
      { to: '/assistant', label: 'Assistant', icon: Sparkles },
      { to: '/lifeboat', label: 'Lifeboat', icon: LifeBuoy },
    ],
  },
];
