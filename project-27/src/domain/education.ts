import type { Assessment, Module } from '@/db/types';
import type { GradingConfig } from './settings';

export interface ModuleResult { mark: number | null; markedWeight: number; totalWeight: number; weightOk: boolean; complete: boolean }
export function moduleResult(assessments: Assessment[]): ModuleResult {
  const totalWeight = assessments.reduce((a, x) => a + x.weight, 0);
  const marked = assessments.filter((x) => x.mark !== null && x.mark !== undefined && x.status === 'marked');
  const markedWeight = marked.reduce((a, x) => a + x.weight, 0);
  const mark = markedWeight > 0 ? marked.reduce((a, x) => a + (x.mark as number) * x.weight, 0) / markedWeight : null;
  return { mark, markedWeight, totalWeight, weightOk: Math.abs(totalWeight - 100) < 0.01, complete: assessments.length > 0 && Math.abs(markedWeight - 100) < 0.01 };
}

export interface Programme {
  totalCredits: number; markedCredits: number; average: number | null; remainingCredits: number; requiredOnRemaining: number | null; band: string | null; targetStatus: 'secured' | 'achievable' | 'stretch' | 'unreachable' | 'unknown';
  bestCase: number | null; worstCase: number | null;
}
/** Credit-weighted using each assessment's share of its module's credits. Unequal credits and weights are respected. */
export function programme(modules: Module[], assessments: Assessment[], g: GradingConfig): Programme {
  let marked = 0, sumMarks = 0;
  for (const m of modules) for (const a of assessments.filter((x) => x.moduleId === m.id)) {
    if (a.status === 'marked' && a.mark !== null && a.mark !== undefined) { const pts = (m.credits * a.weight) / 100; marked += pts; sumMarks += a.mark * pts; }
  }
  const total = g.totalCredits;
  const average = marked > 0 ? sumMarks / marked : null;
  const remaining = Math.max(0, total - marked);
  const required = remaining > 0 ? (g.targetAverage * total - sumMarks) / remaining : null;
  const band = average === null ? null : average >= g.distinction ? 'Distinction' : average >= g.merit ? 'Merit' : average >= g.pass ? 'Pass' : 'Below pass';
  let status: Programme['targetStatus'] = 'unknown';
  if (marked > 0) {
    if (remaining === 0) status = (average ?? 0) >= g.targetAverage ? 'secured' : 'unreachable';
    else if (required !== null) status = required <= 0 ? 'secured' : required > 100 ? 'unreachable' : required > 85 ? 'stretch' : 'achievable';
  }
  return { totalCredits: total, markedCredits: marked, average, remainingCredits: remaining, requiredOnRemaining: required, band, targetStatus: status,
    bestCase: marked > 0 ? (sumMarks + 100 * remaining) / total : null, worstCase: marked > 0 ? sumMarks / total : null };
}
