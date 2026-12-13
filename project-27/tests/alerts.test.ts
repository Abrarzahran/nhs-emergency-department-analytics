import { describe, expect, it } from 'vitest';
import { computeAlerts, type AlertInput } from '@/domain/alerts';
import { DEFAULT_ALERTS } from '@/domain/settings';

const base: AlertInput = { apps: [], assessments: [], tasks: [], contacts: [], invoices: [], jobs: [], payments: [], obligations: [], recurring: [], positions: [], events: [], weeklyReviews: [], lastBackupAt: null, hasData: false };
const now = '2026-12-14'; // Monday
describe('alerts', () => {
  it('is empty with no data and does not nag about backups', () => { expect(computeAlerts(base, DEFAULT_ALERTS, now)).toEqual([]); });
  it('flags overdue assessments as critical, sorted first', () => {
    const a = computeAlerts({ ...base, assessments: [{ id: 'a', title: 'Essay', dueDate: '2026-12-10', status: 'todo' } as any, { id: 'b', title: 'Lab', dueDate: '2026-12-20', status: 'todo' } as any] }, DEFAULT_ALERTS, now);
    expect(a[0].severity).toBe('critical'); expect(a[0].title).toContain('Essay'); expect(a[0].detail).toBe('4 days overdue');
  });
  it('respects category toggles', () => { expect(computeAlerts({ ...base, tasks: [{ id: 't', title: 'x', status: 'todo', dueDate: '2026-12-01' } as any] }, { ...DEFAULT_ALERTS, overdueTasks: false }, now)).toEqual([]); });
  it('reminds about backup only once data exists', () => {
    expect(computeAlerts({ ...base, hasData: true }, DEFAULT_ALERTS, now).some((a) => a.id === 'backup')).toBe(true);
    expect(computeAlerts({ ...base, hasData: true, lastBackupAt: '2026-12-10T10:00:00Z' }, DEFAULT_ALERTS, now).some((a) => a.id === 'backup')).toBe(false);
  });
  it('flags only unpaid sent invoices past due', () => {
    const inv = { id: 'i', number: 'EXT-1', jobId: 'j', status: 'sent', dueDate: '2026-12-01', lines: [{ description: 'x', amount: 10000 }] } as any;
    const pay = (n: number) => [{ jobId: 'j', amount: n }] as any;
    expect(computeAlerts({ ...base, invoices: [inv], jobs: [{ id: 'j' } as any], payments: pay(4000) }, DEFAULT_ALERTS, now)[0].title).toContain('£60.00');
    expect(computeAlerts({ ...base, invoices: [inv], jobs: [{ id: 'j' } as any], payments: pay(10000) }, DEFAULT_ALERTS, now)).toEqual([]);
  });
});
