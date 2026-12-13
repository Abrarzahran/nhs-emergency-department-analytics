import { describe, expect, it } from 'vitest';
import { contactNudges, funnel, weightedScore, DEFAULT_FACTORS } from '@/domain/career';
import type { Application, Contact } from '@/db/types';

const base = { id: 'a', createdAt: '', updatedAt: '' };
const app = (p: Partial<Application>): Application => ({ ...base, company: 'X', role: 'Y', stage: 'applied', interviews: [], assessmentDates: [], contactIds: [], skills: [], documents: [], ...p } as Application);
describe('career', () => {
  it('computes funnel conversion', () => {
    const f = funnel([app({ appliedDate: '2026-12-01' }), app({ stage: 'interview', appliedDate: '2026-12-01', interviews: [{ date: '2026-12-10', kind: 'x' }] }), app({ stage: 'rejected', appliedDate: '2026-11-01', assessmentDates: ['2026-11-10'] }), app({ stage: 'wishlist' })]);
    expect(f.applied).toBe(3); expect(f.screening).toBe(2); expect(f.interview).toBe(1);
    expect(f.toInterview).toBeCloseTo(33.33, 1);
  });
  it('nudges contacts by cadence and follow-up date', () => {
    const c = (p: Partial<Contact>): Contact => ({ ...base, name: 'N', kind: 'career', conversations: [], ...p } as Contact);
    const n = contactNudges([c({ id: '1', lastContact: '2026-10-01' }), c({ id: '2', lastContact: '2026-12-10' }), c({ id: '3', followUpDate: '2026-12-12', lastContact: '2026-12-01' })], '2026-12-13');
    expect(n.map((x) => x.contact.id).sort()).toEqual(['1', '3']);
  });
  it('weighted score ignores unscored factors and respects weights', () => {
    const w = { compensation: 10, technical: 0 };
    expect(weightedScore(w, { compensation: 8, technical: 10 }, DEFAULT_FACTORS).score).toBeCloseTo(80);
    expect(weightedScore({}, {}, DEFAULT_FACTORS).score).toBeNull();
  });
});
