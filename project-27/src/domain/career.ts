import type { AppStage, Application, Contact } from '@/db/types';
import { addDays, diffDays, today } from '@/lib/dates';

export const STAGES: { id: AppStage; label: string; tone: 'neutral' | 'info' | 'accent' | 'warn' | 'danger' }[] = [
  { id: 'wishlist', label: 'Wishlist', tone: 'neutral' }, { id: 'preparing', label: 'Preparing', tone: 'neutral' }, { id: 'applied', label: 'Applied', tone: 'info' },
  { id: 'screening', label: 'Screening or assessment', tone: 'info' }, { id: 'interview', label: 'Interview', tone: 'warn' }, { id: 'final', label: 'Final round', tone: 'warn' },
  { id: 'offer', label: 'Offer', tone: 'accent' }, { id: 'accepted', label: 'Accepted', tone: 'accent' }, { id: 'rejected', label: 'Rejected', tone: 'danger' }, { id: 'withdrawn', label: 'Withdrawn', tone: 'neutral' },
];
export const stageLabel = (s: AppStage) => STAGES.find((x) => x.id === s)?.label ?? s;
const order = (s: AppStage) => STAGES.findIndex((x) => x.id === s);
export const ROLE_TYPES = ['AI Solutions Consultant', 'AI Transformation Consultant', 'AI Implementation Consultant', 'AI Solutions Engineer', 'Technical Business Analyst', 'AI Pre-Sales Consultant', 'AI Customer Success Engineer', 'AI Product Management', 'Healthcare AI', 'Healthtech and medical technology', 'Other'];

/** Funnel based on furthest evidence of progress. Rejected/withdrawn applications keep their earlier milestones when dates exist. */
export function funnel(apps: Application[]) {
  const applied = apps.filter((a) => a.appliedDate || order(a.stage) >= order('applied') && a.stage !== 'withdrawn' || a.stage === 'rejected' && a.appliedDate);
  const reached = (min: AppStage, extra: (a: Application) => boolean) => applied.filter((a) => (!['rejected', 'withdrawn'].includes(a.stage) && order(a.stage) >= order(min)) || extra(a));
  const screening = reached('screening', (a) => a.assessmentDates.length > 0 || a.interviews.length > 0);
  const interview = reached('interview', (a) => a.interviews.length > 0);
  const offer = reached('offer', () => false);
  const rate = (n: number, d: number) => (d ? (n / d) * 100 : null);
  return { applied: applied.length, screening: screening.length, interview: interview.length, offer: offer.length, toScreening: rate(screening.length, applied.length), toInterview: rate(interview.length, applied.length), toOffer: rate(offer.length, applied.length), active: apps.filter((a) => !['rejected', 'withdrawn', 'accepted', 'wishlist'].includes(a.stage)).length };
}

export const DEFAULT_CADENCE = 45;
export interface ContactNudge { contact: Contact; reason: 'follow_up' | 'catch_up'; dueDate: string; daysOver: number }
export function contactNudges(contacts: Contact[], now: string = today()): ContactNudge[] {
  const out: ContactNudge[] = [];
  for (const c of contacts) {
    if (c.followUpDate && c.followUpDate <= addDays(now, 2)) { out.push({ contact: c, reason: 'follow_up', dueDate: c.followUpDate, daysOver: diffDays(c.followUpDate, now) }); continue; }
    const cadence = c.cadenceDays ?? DEFAULT_CADENCE;
    if (cadence > 0 && c.lastContact) { const due = addDays(c.lastContact, cadence); if (due <= now) out.push({ contact: c, reason: 'catch_up', dueDate: due, daysOver: diffDays(due, now) }); }
  }
  return out.sort((a, b) => b.daysOver - a.daysOver);
}

export interface Factor { id: string; label: string; weight: number }
export const DEFAULT_FACTORS: Factor[] = [
  { id: 'compensation', label: 'Compensation', weight: 8 }, { id: 'progression', label: 'Career progression', weight: 8 }, { id: 'technical', label: 'Technical exposure', weight: 9 },
  { id: 'business', label: 'Business exposure', weight: 7 }, { id: 'network', label: 'Professional network', weight: 6 }, { id: 'balance', label: 'Work-life balance', weight: 6 },
  { id: 'ethics', label: 'Ethical compatibility', weight: 8 }, { id: 'entrepreneurial', label: 'Entrepreneurial value', weight: 7 }, { id: 'location', label: 'Location', weight: 4 }, { id: 'income', label: 'Long-term income potential', weight: 9 },
];
/** Weighted score 0 to 100. Unscored factors are ignored (not treated as zero) and reported. */
export function weightedScore(weights: Record<string, number>, scores: Record<string, number>, factors: Factor[]): { score: number | null; scored: number; total: number } {
  let num = 0, den = 0, scored = 0;
  for (const f of factors) { const w = weights[f.id] ?? f.weight; const s = scores[f.id]; if (s === undefined || s === null || w <= 0) continue; num += w * s; den += w * 10; scored++; }
  return { score: den > 0 ? (num / den) * 100 : null, scored, total: factors.length };
}
