import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import { Card, PageHeader } from '@/ui/primitives';
import { MORE_NAV, WORK_NAV } from '@/layout/nav';
import type { NavItem } from '@/layout/nav';

const BLURB: Record<string, string> = {
  '/work/exterma': 'Jobs, customers, money, documents, growth and scale.', '/work/career': 'Applications pipeline, professional network, offer comparison.', '/work/education': 'MSc modules, assessments, timetable and classification.', '/work/skills': 'Competency map, evidence-based levels, learning sessions.',
  '/more/calendar': 'Events, deadlines and time tracking.', '/more/health': 'Workouts, sleep, optional prayer log, important dates.', '/more/personal': 'Vision, anti-vision, values, decisions. Private.', '/more/reviews': 'Weekly, monthly and quarterly reviews.', '/more/integrations': 'What is connected, and what is waiting.', '/more/settings': 'Profile, targets, backup, security.',
};
function Hub({ title, items }: { title: string; items: NavItem[] }) {
  return (<><PageHeader title={title} /><div className="grid gap-3 md:grid-cols-2">{items.map(({ to, label, icon: Icon }) => <Link key={to} to={to} className="block"><Card className="flex items-center gap-4 hover:border-line-strong transition-colors min-h-[72px]"><span className="size-10 grid place-items-center rounded-ctl bg-surface-2 text-accent shrink-0"><Icon className="size-5" aria-hidden /></span><span className="flex-1 min-w-0"><span className="block text-sm font-semibold">{label}</span><span className="block text-xs text-ink-3 mt-0.5">{BLURB[to]}</span></span><ChevronRight className="size-4 text-ink-3" aria-hidden /></Card></Link>)}</div></>);
}
export const WorkHub = () => <Hub title="Work" items={WORK_NAV} />;
export const MoreHub = () => <Hub title="More" items={MORE_NAV} />;
