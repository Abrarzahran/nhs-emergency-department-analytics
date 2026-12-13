import { describe, expect, it } from 'vitest';
import { allTime, monthMetrics, runScenario, DEFAULT_SCENARIO, type BizData } from '@/domain/exterma';
import type { Job, Snapshot } from '@/db/types';

const base = { id: 'x', createdAt: '', updatedAt: '' };
const snap: Snapshot = { ...base, id: 's1', entity: 'exterma', asOf: '2026-12-06', coversFrom: '2026-10-01', coversThrough: '2026-12-06', label: 'Reported', provenance: 'Owner reported',
  revenueByMonth: { '2026-10': 100000, '2026-11': 200000, '2026-12': 50000 }, received: 330000, outstanding: 20000, expenditure: 40000, propertiesServiced: 18, employees: 0 };
const job = (p: Partial<Job>): Job => ({ ...base, date: '2026-12-10', treatment: 'Mice', status: 'completed', price: 10000, materialsCost: 1000, travelCost: 500, hours: 2, ownerRequired: true, ...p } as Job);
const data = (jobs: Job[], snapshots: Snapshot[] = [snap]): BizData => ({ jobs, payments: [], expenses: [], snapshots, customers: [], properties: [], enquiries: [], invoices: [], reviews: [] });

describe('EXTERMA metrics with historical snapshot', () => {
  it('reproduces the reported totals from the snapshot only', () => {
    const t = allTime(data([]));
    expect(t.revenue).toBe(350000);
    expect(t.received).toBe(330000);
    expect(t.outstanding).toBe(20000);
    expect(t.expenses).toBe(40000);
    expect(t.profit).toBe(310000);
    expect(t.properties).toBe(18);
  });
  it('does not double count ledger jobs inside the covered window', () => {
    const t = allTime(data([job({ date: '2026-11-15', price: 50000 }), job({ date: '2026-12-06', price: 9000 })]));
    expect(t.revenue).toBe(350000);
  });
  it('adds ledger jobs after the covered window', () => {
    expect(monthMetrics('2026-12', data([job({ date: '2026-12-10', price: 10000 })])).revenue).toBe(50000 + 10000);
  });
  it('flags allocated snapshot spend as an estimate, never as a verified month figure', () => {
    const m = monthMetrics('2026-11', data([]));
    expect(m.profitEstimated).toBe(true);
    expect(m.revenue).toBe(200000);
    expect(m.expenses).toBe(Math.round((40000 * 200000) / 350000));
  });
  it('works without any snapshot', () => {
    const m = monthMetrics('2026-12', data([job({})], []));
    expect(m.revenue).toBe(10000);
    expect(m.profit).toBe(10000);
    expect(m.profitEstimated).toBe(false);
  });
});
describe('scenario model', () => {
  it('computes break-even and does not reuse sole-trader margin', () => {
    const r = runScenario(DEFAULT_SCENARIO);
    expect(r.revenue).toBe(30 * 12000);
    expect(r.technicianCost).toBe(Math.round(2600000 / 12));
    expect(r.employerNi).toBe(Math.round(((2600000 - 500000) * 0.15) / 12));
    expect(r.breakEvenJobs).toBeGreaterThan(0);
    const up = runScenario({ ...DEFAULT_SCENARIO, pricingChangePct: 10 });
    expect(up.operatingProfit).toBeGreaterThan(r.operatingProfit);
  });
});
