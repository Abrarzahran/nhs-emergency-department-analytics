import { describe, it, expect } from 'vitest';
import { buildReviewInbox, findExtermaMatches, findTransferCandidates } from '@/domain/review';
import { detectRecurring } from '@/domain/recurring';
import { bankAlerts } from '@/domain/alerts';
import type { Account, BizPayment, Connection, Recurring, Txn } from '@/db/types';

const acc = (id: string, o: Partial<Account> = {}): Account => ({ id, name: id, institution: 'x', kind: 'current', ownership: 'mine', openingBalance: 0, openingDate: '2031-01-01', createdAt: 'x', updatedAt: 'x', ...o } as Account);
let n = 0;
const tx = (o: Partial<Txn>): Txn => ({ id: `t${++n}`, accountId: 'a1', date: '2031-03-10', amount: -1000, description: 'Synthetic', kind: 'expense', source: 'bank', createdAt: 'x', updatedAt: 'x', deletedAt: null, ...o } as Txn);
const pay = (o: Partial<BizPayment>): BizPayment => ({ id: 'p1', jobId: 'j1', date: '2031-03-09', amount: 12000, method: 'bank', createdAt: 'x', updatedAt: 'x', ...o } as BizPayment);
const accounts = [acc('a1'), acc('a2'), acc('biz', { ownership: 'business' })];

describe('transfer candidates', () => {
  it('pairs equal and opposite amounts across accounts within three days, when a bank feed is involved', () => {
    const out = tx({ id: 'o', accountId: 'a1', amount: -50000, date: '2031-03-10' }); const inn = tx({ id: 'i', accountId: 'a2', amount: 50000, date: '2031-03-12', kind: 'income' });
    expect(findTransferCandidates([out, inn], accounts).map((p) => [p.a.id, p.b.id])).toEqual([['o', 'i']]);
  });
  it('does not pair across too many days, within one account, or when both are manual entries', () => {
    expect(findTransferCandidates([tx({ id: 'o', amount: -500 }), tx({ id: 'i', accountId: 'a2', amount: 500, date: '2031-03-20' })], accounts)).toHaveLength(0);
    expect(findTransferCandidates([tx({ id: 'o', amount: -500 }), tx({ id: 'i', amount: 500 })], accounts)).toHaveLength(0);
    expect(findTransferCandidates([tx({ id: 'o', amount: -500, source: 'manual' }), tx({ id: 'i', accountId: 'a2', amount: 500, source: 'manual' })], accounts)).toHaveLength(0);
  });
  it('skips confirmed transfers and uses each transaction once', () => {
    expect(findTransferCandidates([tx({ id: 'o', amount: -500, kind: 'transfer', transferGroupId: 'g' }), tx({ id: 'i', accountId: 'a2', amount: 500 })], accounts)).toHaveLength(0);
    const r = findTransferCandidates([tx({ id: 'o1', amount: -500 }), tx({ id: 'o2', amount: -500, date: '2031-03-11' }), tx({ id: 'i', accountId: 'a2', amount: 500 })], accounts); expect(r).toHaveLength(1);
  });
});

describe('EXTERMA matching', () => {
  it('suggests a link for an equal amount within five days, but never for cash or an already linked payment', () => {
    const t = tx({ id: 'in', amount: 12000, kind: 'income', date: '2031-03-11' });
    expect(findExtermaMatches([t], [pay({})])).toHaveLength(1);
    expect(findExtermaMatches([t], [pay({ method: 'cash' })])).toHaveLength(0);
    expect(findExtermaMatches([t], [pay({ date: '2031-03-30' })])).toHaveLength(0);
    expect(findExtermaMatches([t, tx({ id: 'done', amount: 12000, matchedPaymentId: 'p1', kind: 'income' })], [pay({})])).toHaveLength(0);
  });
  it('matches one payment to one transaction only, preferring the closest date', () => {
    const r = findExtermaMatches([tx({ id: 'far', amount: 12000, kind: 'income', date: '2031-03-13' }), tx({ id: 'near', amount: 12000, kind: 'income', date: '2031-03-09' })], [pay({})]);
    expect(r).toHaveLength(1); expect(r[0].txn.id).toBe('near');
  });
  it('leaves what the person already classified as personal income alone', () => {
    expect(findExtermaMatches([tx({ amount: 12000, kind: 'income', classification: 'personal_income' })], [pay({})])).toHaveLength(0);
  });
});

describe('review inbox', () => {
  const base = { accounts, payments: [] as BizPayment[], jobs: [] };
  it('lists flagged bank transactions by what is missing, and drops them once confirmed', () => {
    const items = buildReviewInbox({ ...base, txns: [tx({ id: 'e', needsReview: true, reviewReason: 'No category rule matched.' }), tx({ id: 'inc', amount: 5000, kind: 'income', needsReview: true, reviewReason: 'Income needs a source.' }), tx({ id: 'dup', needsReview: true, reviewReason: 'May duplicate an existing record.' }), tx({ id: 'done', needsReview: true, userConfirmed: true })], dismissed: new Set() });
    expect(items.map((i) => i.kind).sort()).toEqual(['needs_category', 'needs_income_source', 'possible_duplicate']);
  });
  it('respects dismissals and ignores deleted transactions', () => {
    const t = tx({ id: 'e', needsReview: true, reviewReason: 'x' });
    expect(buildReviewInbox({ ...base, txns: [t], dismissed: new Set(['needs_category:e']) })).toHaveLength(0);
    expect(buildReviewInbox({ ...base, txns: [{ ...t, deletedAt: 'x' }], dismissed: new Set() })).toHaveLength(0);
  });
  it('reports balance drift for ledger accounts only', () => {
    const items = buildReviewInbox({ ...base, txns: [], accounts: [acc('a1', { syncDriftPence: 300, reportedAt: '2031-03-10T10:00:00Z' }), acc('sp', { syncDriftPence: 300, balanceMode: 'reported' }), acc('ok', { syncDriftPence: 0 })], dismissed: new Set() });
    expect(items.map((i) => i.accountId)).toEqual(['a1']);
  });
});

describe('recurring detection', () => {
  const monthly = (name: string, amounts: number[], day = 5) => amounts.map((a, i) => tx({ description: name, merchant: name, amount: -a, date: `2031-0${i + 1}-0${day}` }));
  it('finds a steady monthly subscription and estimates the annual cost', () => {
    const r = detectRecurring(monthly('Synthetic Stream', [999, 999, 999, 999]), accounts);
    expect(r).toHaveLength(1); expect(r[0]).toMatchObject({ frequency: 'monthly', typicalAmount: 999, count: 4, variable: false, annualCost: 11988, nextDue: '2031-05-05' });
  });
  it('flags varying amounts as a variable bill, not a subscription', () => {
    expect(detectRecurring(monthly('Synthetic Energy', [4500, 6200, 3900, 7000]), accounts)[0].variable).toBe(true);
  });
  it('needs three occurrences and a regular rhythm', () => {
    expect(detectRecurring(monthly('Synthetic Two', [500, 500]), accounts)).toHaveLength(0);
    const irregular = ['2031-01-03', '2031-01-09', '2031-02-20', '2031-02-22', '2031-04-30'].map((d) => tx({ description: 'Synthetic Erratic', date: d }));
    expect(detectRecurring(irregular, accounts)).toHaveLength(0);
  });
  it('ignores income, transfers, pending items, business accounts and deleted rows', () => {
    const rows = [...monthly('Synthetic Pay', [999, 999, 999]).map((t) => ({ ...t, amount: 999, kind: 'income' as const })), ...monthly('Synthetic Move', [999, 999, 999]).map((t) => ({ ...t, kind: 'transfer' as const })), ...monthly('Synthetic Pend', [999, 999, 999]).map((t) => ({ ...t, pending: true })), ...monthly('Synthetic Biz', [999, 999, 999]).map((t) => ({ ...t, accountId: 'biz' })), ...monthly('Synthetic Gone', [999, 999, 999]).map((t) => ({ ...t, deletedAt: 'x' }))];
    expect(detectRecurring(rows, accounts)).toHaveLength(0);
  });
  it('marks payments already in Bills as tracked', () => {
    const r = detectRecurring(monthly('Synthetic Stream', [999, 999, 999]), accounts, [{ name: 'Synthetic Stream', deletedAt: null } as Recurring]);
    expect(r[0].tracked).toBe(true);
  });
});

describe('bank alerts', () => {
  const conn = (o: Partial<Connection>): Connection => ({ id: 'c1', label: 'Starling', provider: 'starling', profile: 'personal', ownership: 'mine', status: 'connected', historyDays: 90, autoSync: true, createdAt: 'x', updatedAt: 'x', ...o } as Connection);
  const now = Date.parse('2031-03-10T12:00:00Z');
  it('raises reconnect, failure, expiry and staleness alerts, and a review count', () => {
    expect(bankAlerts([conn({ status: 'needs_reauth' })], 0, now)[0]).toMatchObject({ severity: 'critical' });
    expect(bankAlerts([conn({ status: 'error', lastSuccessAt: '2031-03-01T00:00:00Z' })], 0, now)[0].title).toMatch(/failed/);
    expect(bankAlerts([conn({ lastSuccessAt: '2031-03-10T11:00:00Z', consentExpiresAt: '2031-03-13T12:00:00Z' })], 0, now)[0].title).toMatch(/3 days/);
    expect(bankAlerts([conn({ lastSuccessAt: '2031-03-01T00:00:00Z' })], 0, now)[0].title).toMatch(/out of date/);
    expect(bankAlerts([], 4, now)[0].title).toBe('4 items to review');
  });
  it('is quiet when everything is healthy, disconnected or deleted', () => {
    expect(bankAlerts([conn({ lastSuccessAt: '2031-03-10T11:00:00Z' }), conn({ id: 'c2', status: 'disconnected' }), conn({ id: 'c3', status: 'needs_reauth', deletedAt: 'x' })], 0, now)).toEqual([]);
  });
});
