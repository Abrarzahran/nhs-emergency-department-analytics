import type { Evidence } from '@/db/types';

export const LEVELS = ['Not started', 'Basic awareness', 'Can explain the concept', 'Can apply with assistance', 'Can apply independently', 'Can troubleshoot and teach'] as const;
export const EVIDENCE_LABEL: Record<Evidence['kind'], string> = { project: 'Project built', exercise: 'Independent exercise', case_study: 'Case study', taught: 'Taught or explained to someone', troubleshoot: 'Debugged a real problem', work: 'Used in real work', certification: 'Course or certification', ai_summary: 'AI-generated summary' };

/** Highest level the evidence supports. AI-generated summaries never count towards competency. Levels run 1 to 6. */
export function evidencedLevel(ev: Evidence[]): number {
  const q = ev.filter((e) => e.kind !== 'ai_summary');
  if (!q.length) return 1;
  let lvl = 3;                      // some real evidence supports "can explain"
  if (q.some((e) => e.kind !== 'certification')) lvl = 4; // built, applied or used something
  if (q.some((e) => e.independent && e.kind !== 'certification')) lvl = 5;
  if (q.some((e) => (e.kind === 'taught' || e.kind === 'troubleshoot') && e.independent)) lvl = 6;
  return lvl;
}
export const needsEvidence = (claimed: number, ev: Evidence[]) => claimed > evidencedLevel(ev) && claimed > 2;
