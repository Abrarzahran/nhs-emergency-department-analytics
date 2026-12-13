import type { ActionLog, Application, Contact, LearningSession, Reflection, WeekPlan, Workout } from '@/db/types';
import { addDays, inRange, weekEnd, weekStart, weekdayIndex, today } from '@/lib/dates';
import type { WeeklyTarget } from './settings';

export interface ExecData { sessions: LearningSession[]; applications: Application[]; contacts: Contact[]; actionLogs: ActionLog[]; workouts: Workout[]; reflections: Reflection[]; weekPlans: WeekPlan[] }

export function countFor(t: WeeklyTarget, ws: string, d: ExecData): number {
  const we = weekEnd(ws);
  switch (t.source) {
    case 'learning': return d.sessions.filter((s) => s.independent && inRange(s.date, ws, we)).length;
    case 'applications': return d.applications.filter((a) => a.appliedDate && inRange(a.appliedDate, ws, we)).length;
    case 'networking': return d.contacts.reduce((n, c) => n + c.conversations.filter((x) => inRange(x.date, ws, we)).length, 0);
    case 'exercise': return d.workouts.filter((w) => inRange(w.date, ws, we)).length;
    case 'log_process_improvement': return d.actionLogs.filter((a) => a.kind === 'process_improvement' && inRange(a.date, ws, we)).length;
    case 'log_growth_experiment': return d.actionLogs.filter((a) => a.kind === 'growth_experiment' && inRange(a.date, ws, we)).length;
    case 'log_financial_review': return d.actionLogs.filter((a) => a.kind === 'financial_review' && inRange(a.date, ws, we)).length;
    case 'log_reflection': return d.actionLogs.filter((a) => a.kind === 'reflection' && inRange(a.date, ws, we)).length + d.reflections.filter((r) => inRange(r.date, ws, we)).length;
  }
}

export interface ScoreRow { target: WeeklyTarget; count: number; goal: number; ratio: number }
export interface WeekScore { weekStart: string; status: 'normal' | 'paused' | 'adjusted'; reason?: string; scale: number; score: number | null; rows: ScoreRow[]; complete: boolean; expectedByNow: number }
/** Score = weighted share of each target achieved (capped at 100% per target). Paused weeks have no score so they never count against you. */
export function weekScore(ws: string, targets: WeeklyTarget[], d: ExecData, now: string = today()): WeekScore {
  const plan = d.weekPlans.find((p) => p.weekStart === ws);
  const status = plan?.status ?? 'normal';
  const scale = status === 'adjusted' ? plan?.scale ?? 1 : 1;
  const active = targets.filter((t) => t.active && t.target > 0);
  const rows: ScoreRow[] = active.map((t) => { const goal = Math.max(0.0001, t.target * scale); const count = countFor(t, ws, d); return { target: t, count, goal, ratio: Math.min(1, count / goal) }; });
  const wsum = rows.reduce((a, r) => a + r.target.weight, 0);
  const score = status === 'paused' || wsum === 0 ? null : (rows.reduce((a, r) => a + r.ratio * r.target.weight, 0) / wsum) * 100;
  const complete = weekEnd(ws) < now;
  const expectedByNow = complete ? 1 : (weekdayIndex(now) + 1) / 7;
  return { weekStart: ws, status, reason: plan?.reason, scale, score, rows, complete, expectedByNow };
}
/** Scores for the last n weeks ending with the current one. Incomplete current week is flagged, never silently compared. */
export function recentWeeks(n: number, targets: WeeklyTarget[], d: ExecData, now: string = today()): WeekScore[] {
  const cur = weekStart(now);
  return Array.from({ length: n }, (_, i) => weekScore(addDays(cur, -7 * (n - 1 - i)), targets, d, now));
}
