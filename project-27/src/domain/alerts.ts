import type { Application, Assessment, BizPayment, CalEvent, Contact, Invoice, Job, Obligation, Recurring, Position, Task, WeeklyReview } from '@/db/types';
import type { AlertPrefs } from './settings';
import { addDays, diffDays, fmtDayShort, fmtTime, today, weekStart } from '@/lib/dates';
import { contactNudges } from './career';
import { dueItems } from './finance';
import { fmtMoney } from '@/lib/money';

export type AlertSeverity = 'critical' | 'warn' | 'info';
export interface Alert { id: string; category: keyof Omit<AlertPrefs, 'leadDays' | 'backupEveryDays'>; severity: AlertSeverity; title: string; detail?: string; to: string }
export interface AlertInput {
  apps: Application[]; assessments: Assessment[]; tasks: Task[]; contacts: Contact[]; invoices: Invoice[]; jobs: Job[]; payments: BizPayment[]; obligations: Obligation[]; recurring: Recurring[]; positions: Position[];
  events: CalEvent[]; weeklyReviews: WeeklyReview[]; lastBackupAt: string | null; hasData: boolean;
}
const rank: Record<AlertSeverity, number> = { critical: 0, warn: 1, info: 2 };

export function computeAlerts(i: AlertInput, prefs: AlertPrefs, now: string = today(), nowTime = new Date()): Alert[] {
  const out: Alert[] = []; const lead = addDays(now, prefs.leadDays);
  const when = (d: string) => { const n = diffDays(now, d); return n < 0 ? `${-n} day${n === -1 ? '' : 's'} overdue` : n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days (${fmtDayShort(d)})`; };
  if (prefs.deadlines) {
    for (const a of i.apps) if (a.deadline && ['wishlist', 'preparing'].includes(a.stage) && a.deadline <= lead) out.push({ id: `app-${a.id}`, category: 'deadlines', severity: a.deadline < now ? 'critical' : a.deadline <= addDays(now, 2) ? 'warn' : 'info', title: `Application deadline: ${a.role}, ${a.company}`, detail: when(a.deadline), to: `/work/career?open=${a.id}` });
    for (const a of i.assessments) if (a.dueDate && a.status !== 'marked' && a.status !== 'submitted' && a.dueDate <= lead) out.push({ id: `ass-${a.id}`, category: 'deadlines', severity: a.dueDate < now ? 'critical' : a.dueDate <= addDays(now, 3) ? 'warn' : 'info', title: `Assessment due: ${a.title}`, detail: when(a.dueDate), to: '/work/education/modules' });
  }
  if (prefs.overdueTasks) for (const t of i.tasks) if (t.status === 'todo' && t.dueDate && t.dueDate < now) out.push({ id: `task-${t.id}`, category: 'overdueTasks', severity: 'warn', title: `Overdue task: ${t.title}`, detail: when(t.dueDate), to: '/goals' });
  if (prefs.followUps) for (const n of contactNudges(i.contacts, now).slice(0, 5)) out.push({ id: `fu-${n.contact.id}`, category: 'followUps', severity: n.reason === 'follow_up' ? 'warn' : 'info', title: `${n.reason === 'follow_up' ? 'Follow up with' : 'Catch up with'} ${n.contact.name}`, detail: when(n.dueDate), to: `/work/career/contacts?open=${n.contact.id}` });
  if (prefs.invoices) {
    for (const inv of i.invoices) {
      if (inv.status !== 'sent' || inv.dueDate >= now) continue; const job = i.jobs.find((j) => j.id === inv.jobId); if (!job) continue;
      const paid = i.payments.filter((p) => p.jobId === job.id).reduce((a, p) => a + p.amount, 0); const owed = inv.lines.reduce((a, l) => a + l.amount, 0) - paid;
      if (owed > 0) out.push({ id: `inv-${inv.id}`, category: 'invoices', severity: 'warn', title: `Invoice ${inv.number} unpaid: ${fmtMoney(owed)}`, detail: when(inv.dueDate), to: '/work/exterma/documents' });
    }
  }
  if (prefs.obligations) for (const d of dueItems(i.recurring, i.obligations, i.positions, now, prefs.leadDays)) if (d.direction === 'out') out.push({ id: `due-${d.id}`, category: 'obligations', severity: d.overdue ? 'critical' : 'info', title: `${d.title}: ${fmtMoney(d.amount)}`, detail: when(d.date), to: '/finance/bills' });
  if (prefs.appointments) for (const e of i.events) if (!e.allDay && e.startDate >= now && e.startDate <= addDays(now, 1) && e.end > nowTime.toISOString()) out.push({ id: `ev-${e.id}`, category: 'appointments', severity: e.kind === 'interview' ? 'warn' : 'info', title: e.title, detail: `${e.startDate === now ? 'Today' : 'Tomorrow'} ${fmtTime(e.start)}`, to: `/more/calendar?open=${e.id}` });
  if (prefs.review) { const sunday = addDays(weekStart(now), 6) === now || diffDays(weekStart(now), now) >= 5; const done = i.weeklyReviews.some((r) => r.weekStart === weekStart(now) && r.completedAt); if (sunday && !done) out.push({ id: `rev-${weekStart(now)}`, category: 'review', severity: 'info', title: 'Weekly review is ready', to: '/more/reviews' }); }
  if (prefs.backup && i.hasData) { const age = i.lastBackupAt ? diffDays(i.lastBackupAt.slice(0, 10), now) : null; if (age === null || age >= prefs.backupEveryDays) out.push({ id: 'backup', category: 'backup', severity: 'warn', title: age === null ? 'No backup has been exported yet' : `Last backup was ${age} days ago`, detail: 'Your data lives only on this device. Export a backup.', to: '/more/settings' }); }
  return out.sort((a, b) => rank[a.severity] - rank[b.severity]);
}

import type { Connection } from '@/db/types';
import { consentDaysLeft, freshness } from './bankSync';
/** Bank sync alerts: reconnect needed, consent about to lapse, data out of date, and items waiting in the review inbox. */
export function bankAlerts(conns: Connection[], reviewCount: number, nowMs: number): Alert[] {
  const out: Alert[] = [];
  for (const c of conns) {
    if (c.deletedAt || c.status === 'disconnected') continue;
    if (c.status === 'needs_reauth') out.push({ id: `bank-reauth-${c.id}`, category: 'banking', severity: 'critical', title: `${c.label}: reconnect needed`, detail: c.lastError?.message, to: '/finance/connected' });
    else if (c.status === 'error' && freshness(c.lastSuccessAt, nowMs) !== 'fresh') out.push({ id: `bank-err-${c.id}`, category: 'banking', severity: 'warn', title: `${c.label}: last sync failed`, detail: c.lastError?.message, to: '/finance/connected' });
    const left = consentDaysLeft(c.consentExpiresAt, nowMs);
    if (left !== null && left <= 7) out.push({ id: `bank-consent-${c.id}`, category: 'banking', severity: left <= 0 ? 'critical' : 'warn', title: left <= 0 ? `${c.label}: consent expired` : `${c.label}: consent expires in ${left} day${left === 1 ? '' : 's'}`, to: '/finance/connected' });
    if (c.status === 'connected' && freshness(c.lastSuccessAt, nowMs) === 'old') out.push({ id: `bank-old-${c.id}`, category: 'banking', severity: 'info', title: `${c.label}: balances are out of date`, detail: 'Open Finance, Connected and refresh.', to: '/finance/connected' });
  }
  if (reviewCount > 0) out.push({ id: 'bank-review', category: 'banking', severity: 'info', title: `${reviewCount} item${reviewCount === 1 ? '' : 's'} to review`, detail: 'Uncertain categories, possible transfers or duplicates.', to: '/finance/review' });
  return out;
}
