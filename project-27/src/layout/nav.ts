import { Home, Wallet, Briefcase, Target, LayoutGrid, Building2, UserRoundSearch, GraduationCap, Cpu, CalendarDays, HeartPulse, BookOpenText, ClipboardCheck, Plug, Settings, type LucideIcon } from 'lucide-react';

export interface NavItem { to: string; label: string; icon: LucideIcon; end?: boolean; match?: string }
export const PRIMARY_NAV: NavItem[] = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/finance', label: 'Finance', icon: Wallet, match: '/finance' },
  { to: '/work', label: 'Work', icon: Briefcase, match: '/work' },
  { to: '/goals', label: 'Goals', icon: Target, match: '/goals' },
  { to: '/more', label: 'More', icon: LayoutGrid, match: '/more' },
];
export const WORK_NAV: NavItem[] = [
  { to: '/work/exterma', label: 'EXTERMA', icon: Building2 },
  { to: '/work/career', label: 'Career', icon: UserRoundSearch },
  { to: '/work/education', label: 'Education', icon: GraduationCap },
  { to: '/work/skills', label: 'Skills', icon: Cpu },
];
export const MORE_NAV: NavItem[] = [
  { to: '/more/calendar', label: 'Calendar', icon: CalendarDays },
  { to: '/more/health', label: 'Health', icon: HeartPulse },
  { to: '/more/personal', label: 'Personal', icon: BookOpenText },
  { to: '/more/reviews', label: 'Reviews', icon: ClipboardCheck },
  { to: '/more/integrations', label: 'Integrations', icon: Plug },
  { to: '/more/settings', label: 'Settings', icon: Settings },
];
export const SIDEBAR_GROUPS: { label: string; items: NavItem[] }[] = [
  { label: 'Overview', items: [PRIMARY_NAV[0], PRIMARY_NAV[3]] },
  { label: 'Money', items: [PRIMARY_NAV[1]] },
  { label: 'Work', items: WORK_NAV },
  { label: 'Life', items: MORE_NAV.slice(0, 4) },
  { label: 'System', items: MORE_NAV.slice(4) },
];
