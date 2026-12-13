import { describe, expect, it } from 'vitest';
import { weekScore, type ExecData } from '@/domain/execution';
import { DEFAULT_WEEKLY_TARGETS } from '@/domain/settings';

const b = { id: 'x', createdAt: '', updatedAt: '' };
const empty: ExecData = { sessions: [], applications: [], contacts: [], actionLogs: [], workouts: [], reflections: [], weekPlans: [] };
describe('weekly execution score', () => {
  it('is 0 with nothing logged and 100 when every target is met', () => {
    expect(weekScore('2026-12-07', DEFAULT_WEEKLY_TARGETS, empty, '2026-12-13').score).toBe(0);
    const d: ExecData = { ...empty,
      sessions: Array.from({ length: 5 }, (_, i) => ({ ...b, id: `s${i}`, date: '2026-12-08', minutes: 30, topic: 't', skillIds: [], kind: 'study', independent: true } as any)),
      applications: Array.from({ length: 3 }, (_, i) => ({ ...b, id: `a${i}`, appliedDate: '2026-12-09' } as any)),
      contacts: [{ ...b, conversations: [{ date: '2026-12-10', note: 'x' }] } as any],
      workouts: Array.from({ length: 3 }, (_, i) => ({ ...b, id: `w${i}`, date: '2026-12-10' } as any)),
      actionLogs: ['process_improvement', 'growth_experiment', 'financial_review', 'reflection'].map((k, i) => ({ ...b, id: `l${i}`, kind: k, date: '2026-12-11', note: '' } as any)) };
    expect(weekScore('2026-12-07', DEFAULT_WEEKLY_TARGETS, d, '2026-12-13').score).toBeCloseTo(100);
  });
  it('does not count assisted learning sessions and caps each target at 100%', () => {
    const d: ExecData = { ...empty, sessions: Array.from({ length: 9 }, (_, i) => ({ ...b, id: `s${i}`, date: '2026-12-08', independent: i < 7 } as any)) };
    const w = weekScore('2026-12-07', DEFAULT_WEEKLY_TARGETS, d, '2026-12-13');
    expect(w.rows[0].count).toBe(7); expect(w.rows[0].ratio).toBe(1);
  });
  it('paused weeks have no score; adjusted weeks scale targets', () => {
    const paused = weekScore('2026-12-07', DEFAULT_WEEKLY_TARGETS, { ...empty, weekPlans: [{ ...b, weekStart: '2026-12-07', status: 'paused' } as any] }, '2026-12-13');
    expect(paused.score).toBeNull();
    const adj = weekScore('2026-12-07', DEFAULT_WEEKLY_TARGETS, { ...empty, weekPlans: [{ ...b, weekStart: '2026-12-07', status: 'adjusted', scale: 0.5 } as any], sessions: Array.from({ length: 3 } , (_, i) => ({ ...b, id: `s${i}`, date: '2026-12-08', independent: true } as any)) }, '2026-12-13');
    expect(adj.rows[0].goal).toBe(2.5); expect(adj.rows[0].ratio).toBe(1);
  });
  it('flags an in-progress week as incomplete', () => { expect(weekScore('2026-12-07', DEFAULT_WEEKLY_TARGETS, empty, '2026-12-09').complete).toBe(false); });
});
