import { Banknote, CalendarDays, Cloud, FileSpreadsheet, HeartPulse, Mail, Smartphone, Sparkles, Upload } from 'lucide-react';
import { Badge, Button, Card, PageHeader } from '@/ui/primitives';
import type { ReactNode } from 'react';

interface Item { icon: ReactNode; name: string; status: 'working' | 'phase2' | 'phase3' | 'phase4' | 'impossible'; body: string; action?: { label: string; to: string } }
const ITEMS: Item[] = [
  { icon: <FileSpreadsheet className="size-5" />, name: 'Bank CSV import', status: 'working', body: 'Santander and Starling presets with preview, column mapping, duplicate detection and import history. You download the CSV from your bank. This app never sees your banking login.', action: { label: 'Open import', to: '/finance/import' } },
  { icon: <CalendarDays className="size-5" />, name: 'Calendar file (.ics)', status: 'working', body: 'Import and export iCalendar files. Duplicates are skipped by UID. Repeating events are imported once, not expanded.', action: { label: 'Open calendar', to: '/more/calendar' } },
  { icon: <Upload className="size-5" />, name: 'Backup and restore', status: 'working', body: 'Full JSON export and validated restore, with a safety copy taken before every restore.', action: { label: 'Open settings', to: '/more/settings' } },
  { icon: <Smartphone className="size-5" />, name: 'Apple Shortcuts', status: 'working', body: 'A Shortcut can open a link such as /log?type=workout&minutes=40 to pre-fill a log entry. You confirm before anything is saved. Shortcuts can pass values you type or values read from Health inside the Shortcut, but the web app itself cannot read Health.', action: { label: 'See link format', to: '/log' } },
  { icon: <HeartPulse className="size-5" />, name: 'Apple Health / HealthKit', status: 'impossible', body: 'Not available. A web app installed to the Home Screen has no HealthKit access. Only a native iOS app can read it. Log workouts and sleep manually or through a Shortcut.' },
  { icon: <Cloud className="size-5" />, name: 'Cloud sync and sign-in (Supabase)', status: 'phase2', body: 'Awaiting configuration. Needs a Supabase project and your approval of any cost. Until then all data stays on this device only.' },
  { icon: <Mail className="size-5" />, name: 'Gmail', status: 'phase2', body: 'Awaiting configuration. Read-only access to surface invoices, bills and application replies in a review inbox. Nothing would be sent or deleted automatically.' },
  { icon: <CalendarDays className="size-5" />, name: 'Google Calendar and Drive', status: 'phase2', body: 'Awaiting configuration. Needs Google OAuth credentials. Events would be read, never modified or deleted without confirmation.' },
  { icon: <Banknote className="size-5" />, name: 'Open Banking sync', status: 'phase3', body: 'Not built. Would use an FCA-authorised provider (for example GoCardless, TrueLayer or Yapily) through official consent flows. No screen scraping, and your banking passwords are never handled by this app. Provider fees must be approved first.' },
  { icon: <Sparkles className="size-5" />, name: 'AI assistant', status: 'phase4', body: 'Not built. If added, it would be opt-in, and Personal reflections and the decision journal would be excluded.' },
];
const TONE: Record<Item['status'], { label: string; tone: 'accent' | 'warn' | 'neutral' | 'danger' }> = { working: { label: 'Working', tone: 'accent' }, phase2: { label: 'Phase 2, awaiting configuration', tone: 'warn' }, phase3: { label: 'Phase 3, not built', tone: 'neutral' }, phase4: { label: 'Phase 4, not built', tone: 'neutral' }, impossible: { label: 'Not possible in a web app', tone: 'danger' } };

export default function Integrations() {
  return (<>
    <PageHeader title="Integrations" sub="What works today, and what is waiting on credentials or a later phase." />
    <div className="grid gap-4 md:grid-cols-2">{ITEMS.map((i) => <Card key={i.name}><div className="flex items-start gap-3"><span className="text-ink-2 mt-0.5">{i.icon}</span><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h3 className="text-sm font-semibold">{i.name}</h3><Badge tone={TONE[i.status].tone}>{TONE[i.status].label}</Badge></div><p className="text-[13px] text-ink-2 mt-1.5 leading-relaxed">{i.body}</p>{i.action && <Button size="sm" className="mt-3" to={i.action.to}>{i.action.label}</Button>}</div></div></Card>)}</div>
  </>);
}
