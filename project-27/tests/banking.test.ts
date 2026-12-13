/**
 * Banking tests. The Starling fixtures below are written by hand from the public API documentation. They are NOT captures from a live account,
 * so these tests prove our parsing, planning and sync logic, not that Starling's real responses match. That needs a live check with a real token.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { handleStarling, normaliseAccounts, normaliseFeed, type StarlingEnv } from '@/banking/starling';
import { BankApiError, withRetry } from '@/banking/client';
import { planSync, anchorOpening, driftPence, syncWindow, chunkRange, freshness, consentDaysLeft } from '@/domain/bankSync';
import { matchRule, learnRule, patternFor, mapBankCategory } from '@/domain/rules';
import { syncConnection, reanchorAccount } from '@/banking/sync';
import { db, create, setSetting } from '@/db/db';
import { accountBalance } from '@/domain/finance';
import type { Account, Category, CategoryRule, Txn } from '@/db/types';
import type { BankTxn } from '@/banking/types';

const ACC = 'aaaaaaaa-0000-4000-8000-000000000001'; const CAT = 'cccccccc-0000-4000-8000-000000000001'; const SPACE = 'ssssssss-0000-4000-8000-000000000001';
const ENV: StarlingEnv = { SYNC_API_KEY: 'test-sync-key', STARLING_PAT_PERSONAL: 'SYNTHETIC-PAT-PERSONAL', STARLING_PAT_BUSINESS: 'SYNTHETIC-PAT-BUSINESS' };
const accountsDoc = { accounts: [{ accountUid: ACC, accountType: 'PRIMARY', defaultCategory: CAT, currency: 'GBP', createdAt: '2025-01-01T00:00:00.000Z', name: 'Personal' }] };
const balanceDoc = { clearedBalance: { currency: 'GBP', minorUnits: 100000 }, effectiveBalance: { currency: 'GBP', minorUnits: 99000 }, pendingTransactions: { currency: 'GBP', minorUnits: -1000 } };
const spacesDoc = { savingsGoalList: [{ savingsGoalUid: SPACE, name: 'Rainy day', totalSaved: { currency: 'GBP', minorUnits: 250000 } }] };
const item = (id: string, minorUnits: number, direction: 'IN' | 'OUT', time: string, extra: Record<string, unknown> = {}) => ({ feedItemUid: id, categoryUid: CAT, amount: { currency: 'GBP', minorUnits }, direction, transactionTime: time, status: 'SETTLED', source: 'MASTER_CARD', counterPartyName: 'Synthetic Shop', spendingCategory: 'GROCERIES', ...extra });

describe('Starling normalisers', () => {
  it('turns accounts, balances and spaces into provider-neutral shapes', () => {
    const r = normaliseAccounts(accountsDoc, { [ACC]: balanceDoc }, { [ACC]: spacesDoc });
    expect(r.accounts).toHaveLength(2);
    expect(r.accounts[0]).toMatchObject({ externalId: ACC, kind: 'current', effectiveBalance: 99000, clearedBalance: 100000, feedCategoryId: CAT });
    expect(r.accounts[1]).toMatchObject({ externalId: SPACE, kind: 'savings', parentExternalId: ACC, effectiveBalance: 250000 });
  });
  it('skips non-GBP accounts and accounts without a balance, and says why', () => {
    const doc = { accounts: [{ ...accountsDoc.accounts[0] }, { accountUid: 'bbbbbbbb-0000-4000-8000-000000000002', currency: 'EUR', name: 'Euro', defaultCategory: CAT }, { accountUid: 'cccccccc-0000-4000-8000-000000000009', currency: 'GBP', name: 'No bal', defaultCategory: CAT }] };
    const r = normaliseAccounts(doc, { [ACC]: balanceDoc }, {});
    expect(r.accounts.map((a) => a.externalId)).toEqual([ACC]); expect(r.skipped).toHaveLength(2);
  });
  it('rejects a response with the wrong shape', () => { expect(() => normaliseAccounts({ nope: 1 }, {}, {})).toThrow(); expect(() => normaliseFeed(ACC, { nope: 1 })).toThrow(); });
  it('signs amounts by direction, keeps integer pence, and maps statuses', () => {
    const r = normaliseFeed(ACC, { feedItems: [item('i1', 1234, 'OUT', '2031-03-10T12:00:00.000Z'), item('i2', 50000, 'IN', '2031-03-11T12:00:00.000Z', { source: 'FASTER_PAYMENTS_IN', counterPartyName: 'Synthetic Employer' }), item('i3', 500, 'OUT', '2031-03-12T12:00:00.000Z', { status: 'PENDING' }), item('i4', 900, 'OUT', '2031-03-12T12:00:00.000Z', { status: 'DECLINED' }), item('i5', 10000, 'OUT', '2031-03-12T12:00:00.000Z', { source: 'INTERNAL_TRANSFER', counterPartyName: 'Rainy day' })] });
    expect(r.transactions.map((t) => [t.externalId, t.amount, t.status, t.isInternalTransfer])).toEqual([['i1', -1234, 'settled', false], ['i2', 50000, 'settled', false], ['i3', -500, 'pending', false], ['i4', -900, 'void', false], ['i5', -10000, 'settled', true]]);
    expect(r.transactions.every((t) => Number.isInteger(t.amount))).toBe(true);
  });
  it('uses the Europe/London calendar day, not the UTC day', () => {
    const r = normaliseFeed(ACC, { feedItems: [item('late', 100, 'OUT', '2031-07-10T23:30:00.000Z')] }); // 00:30 on the 11th in BST
    expect(r.transactions[0].date).toBe('2031-07-11');
    expect(normaliseFeed(ACC, { feedItems: [item('w', 100, 'OUT', '2031-01-10T23:30:00.000Z')] }).transactions[0].date).toBe('2031-01-10');
  });
  it('drops malformed items instead of guessing', () => {
    const r = normaliseFeed(ACC, { feedItems: [{ feedItemUid: 'x' }, item('ok', 100, 'OUT', '2031-03-10T12:00:00.000Z'), item('frac', 10.5 as any, 'OUT', '2031-03-10T12:00:00.000Z'), item('dir', 100, 'SIDEWAYS' as any, '2031-03-10T12:00:00.000Z')] });
    expect(r.transactions.map((t) => t.externalId)).toEqual(['ok']);
  });
});

type Upstream = (url: string) => { status: number; body?: unknown; headers?: Record<string, string> };
function mockFetch(up: Upstream, seen: { url: string; init: any }[] = []) {
  return async (url: string, init: any) => { seen.push({ url, init }); const r = up(url); return { ok: r.status >= 200 && r.status < 300, status: r.status, headers: { get: (n: string) => r.headers?.[n.toLowerCase()] ?? null }, json: async () => r.body }; };
}
const req = (qs: string, headers: Record<string, string> = { authorization: 'Bearer test-sync-key' }, method = 'GET') => new Request(`https://app.example/api/banking/starling?${qs}`, { method, headers });
const happy: Upstream = (url) => url.endsWith('/api/v2/accounts') ? { status: 200, body: accountsDoc } : url.includes('/balance') ? { status: 200, body: balanceDoc } : url.includes('savings-goals') ? { status: 200, body: spacesDoc } : { status: 200, body: { feedItems: [item('i1', 1234, 'OUT', '2031-03-10T12:00:00.000Z')] } };

describe('server handler', () => {
  it('refuses requests without the sync key, with a wrong key, or with a non-GET method', async () => {
    expect((await handleStarling(req('profile=personal&action=accounts', {}), ENV, mockFetch(happy))).status).toBe(401);
    expect((await handleStarling(req('profile=personal&action=accounts', { authorization: 'Bearer wrong' }), ENV, mockFetch(happy))).status).toBe(401);
    expect((await handleStarling(req('profile=personal&action=accounts', { authorization: 'Bearer test-sync-key' }, 'POST'), ENV, mockFetch(happy))).status).toBe(405);
  });
  it('is closed when not configured, and never calls the bank before authenticating', async () => {
    const seen: any[] = [];
    expect((await handleStarling(req('profile=personal&action=accounts'), {}, mockFetch(happy, seen))).status).toBe(503);
    expect((await handleStarling(req('profile=business&action=accounts'), { SYNC_API_KEY: 'test-sync-key' }, mockFetch(happy, seen))).status).toBe(503);
    await handleStarling(req('profile=personal&action=accounts', {}), ENV, mockFetch(happy, seen)); expect(seen).toHaveLength(0);
  });
  it('makes only read-only GET requests to Starling with the server-side token, and returns no token', async () => {
    const seen: { url: string; init: any }[] = [];
    const res = await handleStarling(req('profile=personal&action=accounts'), ENV, mockFetch(happy, seen));
    expect(res.status).toBe(200); const text = await res.text();
    expect(text).not.toContain('SYNTHETIC-PAT'); expect(text).not.toContain('test-sync-key');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(seen.length).toBeGreaterThan(0);
    for (const s of seen) { expect(s.init.method).toBe('GET'); expect(s.url.startsWith('https://api.starlingbank.com/api/v2/')).toBe(true); expect(s.init.headers.Authorization).toBe('Bearer SYNTHETIC-PAT-PERSONAL'); }
    expect(JSON.parse(text).accounts).toHaveLength(2);
  });
  it('uses the business token only for the business profile', async () => {
    const seen: any[] = []; await handleStarling(req('profile=business&action=accounts'), ENV, mockFetch(happy, seen));
    expect(seen.every((s) => s.init.headers.Authorization === 'Bearer SYNTHETIC-PAT-BUSINESS')).toBe(true);
  });
  it('validates transaction parameters', async () => {
    for (const qs of ['profile=personal&action=transactions', `profile=personal&action=transactions&account=${ACC}&category=${CAT}&from=bad&to=bad`, `profile=personal&action=transactions&account=../x&category=${CAT}&from=2031-01-01T00:00:00.000Z&to=2031-01-05T00:00:00.000Z`, `profile=personal&action=transactions&account=${ACC}&category=${CAT}&from=2031-01-01T00:00:00.000Z&to=2031-06-05T00:00:00.000Z`, 'profile=other&action=accounts', 'profile=personal&action=delete'])
      expect((await handleStarling(req(qs), ENV, mockFetch(happy))).status).toBe(400);
  });
  it('maps upstream failures to stable codes without leaking upstream text', async () => {
    const run = async (up: Upstream) => { const r = await handleStarling(req('profile=personal&action=accounts'), ENV, mockFetch(up)); return { status: r.status, body: await r.json(), headers: r.headers }; };
    expect((await run(() => ({ status: 401, body: { error: 'secret detail' } }))).body.error.code).toBe('TOKEN_REJECTED');
    const rl = await run(() => ({ status: 429, headers: { 'retry-after': '42' } })); expect(rl.status).toBe(429); expect(rl.body.error).toMatchObject({ code: 'RATE_LIMITED', retryAfterSec: 42 }); expect(rl.headers.get('retry-after')).toBe('42');
    const e5 = await run(() => ({ status: 503, body: { detail: 'PRIVATE' } })); expect(e5.body.error.code).toBe('UPSTREAM_ERROR'); expect(JSON.stringify(e5.body)).not.toContain('PRIVATE');
    expect((await run(() => ({ status: 200, body: { unexpected: true } }))).body.error.code).toBe('BAD_RESPONSE');
    const net = await handleStarling(req('profile=personal&action=accounts'), ENV, async () => { throw new Error('boom account data'); }); expect(JSON.stringify(await net.json())).not.toContain('boom');
  });
});

// ───────────── Planner ─────────────
const cat = (id: string, name: string, kind: 'expense' | 'income' = 'expense'): Category => ({ id, name, kind, createdAt: 'x', updatedAt: 'x' } as Category);
const CATS = [cat('c-groc', 'Groceries'), cat('c-sub', 'Subscriptions'), cat('c-emp', 'Employment', 'income')];
const bt = (id: string, amount: number, date: string, extra: Partial<BankTxn> = {}): BankTxn => ({ externalId: id, accountExternalId: ACC, date, time: `${date}T12:00:00.000Z`, amount, description: 'Synthetic Shop', merchant: 'Synthetic Shop', status: 'settled', isInternalTransfer: false, ...extra });
const ex = (o: Partial<Txn>): Txn => ({ id: 't', accountId: 'a1', date: '2031-03-10', amount: -1234, description: 'x', kind: 'expense', source: 'import', createdAt: 'x', updatedAt: 'x', deletedAt: null, ...o } as Txn);
const rule = (o: Partial<CategoryRule>): CategoryRule => ({ id: 'r', pattern: 'x', categoryId: 'c-groc', createdAt: '2031-01-01', updatedAt: 'x', ...o } as CategoryRule);

describe('planSync', () => {
  it('creates new transactions, categorises by bank category, and flags what it cannot place', () => {
    const p = planSync({ accountId: 'a1', incoming: [bt('1', -500, '2031-03-10', { bankCategory: 'GROCERIES' }), bt('2', -700, '2031-03-10', { bankCategory: 'GENERAL', merchant: 'Odd', description: 'Odd' }), bt('3', 200000, '2031-03-11', { merchant: 'Synthetic Employer', description: 'Synthetic Employer' })], existing: [], rules: [], categories: CATS });
    expect(p.create).toHaveLength(3);
    expect(p.create[0]).toMatchObject({ kind: 'expense', categoryId: 'c-groc', source: 'bank', externalId: '1' }); expect(p.create[0].needsReview).toBeUndefined();
    expect(p.create[1]).toMatchObject({ categoryId: null, needsReview: true });
    expect(p.create[2]).toMatchObject({ kind: 'income', needsReview: true }); expect(p.counts.flagged).toBe(2);
  });
  it('is idempotent: planning the same data again changes nothing', () => {
    const first = planSync({ accountId: 'a1', incoming: [bt('1', -500, '2031-03-10')], existing: [], rules: [], categories: CATS });
    const stored = first.create.map((d, i) => ({ ...d, id: `s${i}`, createdAt: 'x', updatedAt: 'x' } as Txn));
    const again = planSync({ accountId: 'a1', incoming: [bt('1', -500, '2031-03-10')], existing: stored, rules: [], categories: CATS });
    expect(again.create).toHaveLength(0); expect(again.update).toHaveLength(0); expect(again.link).toHaveLength(0);
  });
  it('treats duplicate ids within one response as one transaction', () => {
    expect(planSync({ accountId: 'a1', incoming: [bt('1', -500, '2031-03-10'), bt('1', -500, '2031-03-10')], existing: [], rules: [], categories: CATS }).create).toHaveLength(1);
  });
  it('updates pending to settled and a changed amount, but keeps the user category', () => {
    const stored = ex({ id: 's1', externalId: '1', amount: -500, pending: true, source: 'bank', categoryId: 'c-sub', userConfirmed: true, description: 'Synthetic Shop' });
    const p = planSync({ accountId: 'a1', incoming: [bt('1', -550, '2031-03-11')], existing: [stored], rules: [], categories: CATS });
    expect(p.update).toEqual([{ id: 's1', changes: { amount: -550, date: '2031-03-11', pending: false } }]);
  });
  it('voids a transaction the bank later declines, and never resurrects one the user deleted', () => {
    const live = ex({ id: 's1', externalId: '1', source: 'bank' }); const gone = ex({ id: 's2', externalId: '2', source: 'bank', deletedAt: '2031-03-12T00:00:00Z' });
    const p = planSync({ accountId: 'a1', incoming: [bt('1', -1234, '2031-03-10', { status: 'void' }), bt('2', -1234, '2031-03-10')], existing: [live, gone], rules: [], categories: CATS });
    expect(p.void).toEqual(['s1']); expect(p.create).toHaveLength(0); expect(p.update).toHaveLength(0);
  });
  it('links an existing CSV or manual row instead of duplicating it', () => {
    const csv = ex({ id: 'csv1', amount: -1234, date: '2031-03-10', categoryId: 'c-groc', source: 'import' });
    const p = planSync({ accountId: 'a1', incoming: [bt('1', -1234, '2031-03-11')], existing: [csv], rules: [], categories: CATS });
    expect(p.create).toHaveLength(0); expect(p.link).toHaveLength(1); expect(p.link[0].id).toBe('csv1'); expect(p.link[0].changes.externalId).toBe('1'); expect(p.link[0].changes.categoryId).toBeUndefined();
  });
  it('prefers the exact date, and flags rather than guesses when several rows match', () => {
    const a = ex({ id: 'a', date: '2031-03-10' }), b = ex({ id: 'b', date: '2031-03-12' });
    expect(planSync({ accountId: 'a1', incoming: [bt('1', -1234, '2031-03-10')], existing: [a, b], rules: [], categories: CATS }).link[0].id).toBe('a');
    const amb = planSync({ accountId: 'a1', incoming: [bt('1', -1234, '2031-03-11')], existing: [a, b], rules: [], categories: CATS });
    expect(amb.link).toHaveLength(0); expect(amb.create[0]).toMatchObject({ needsReview: true }); expect(amb.create[0].reviewReason).toMatch(/duplicate/i);
  });
  it('does not link across accounts, amounts, or beyond the window', () => {
    const other = ex({ id: 'o', accountId: 'a2' }), amt = ex({ id: 'm', amount: -1235 }), far = ex({ id: 'f', date: '2031-03-20' });
    expect(planSync({ accountId: 'a1', incoming: [bt('1', -1234, '2031-03-10')], existing: [other, amt, far], rules: [], categories: CATS }).create).toHaveLength(1);
  });
  it('applies rules over bank categories, including kind and classification, and treats internal transfers as transfers', () => {
    const rules = [rule({ pattern: 'synthetic employer', categoryId: 'c-emp', classification: 'personal_income' }), rule({ id: 'r2', pattern: 'netflix', categoryId: 'c-sub' })];
    const p = planSync({ accountId: 'a1', incoming: [bt('1', 200000, '2031-03-11', { merchant: 'Synthetic Employer', description: 'Synthetic Employer' }), bt('2', -999, '2031-03-11', { merchant: 'NETFLIX.COM', description: 'NETFLIX.COM', bankCategory: 'ENTERTAINMENT' }), bt('3', -10000, '2031-03-11', { isInternalTransfer: true, merchant: 'Rainy day', description: 'Rainy day' })], existing: [], rules, categories: CATS });
    expect(p.create[0]).toMatchObject({ kind: 'income', categoryId: 'c-emp', classification: 'personal_income' }); expect(p.create[0].needsReview).toBeUndefined();
    expect(p.create[1]).toMatchObject({ categoryId: 'c-sub' });
    expect(p.create[2]).toMatchObject({ kind: 'transfer', classification: 'internal_transfer' });
  });
});

describe('rules and learning', () => {
  it('longest pattern wins; disabled and deleted rules are ignored', () => {
    const rs = [rule({ id: '1', pattern: 'tesco', categoryId: 'a' }), rule({ id: '2', pattern: 'tesco mobile', categoryId: 'b' }), rule({ id: '3', pattern: 'tesco mobile plan', categoryId: 'c', disabled: true })];
    expect(matchRule(rs, 'TESCO MOBILE 1234')?.categoryId).toBe('b'); expect(matchRule(rs, 'Tesco Express')?.categoryId).toBe('a'); expect(matchRule(rs, 'Aldi')).toBeNull();
  });
  it('learns a distinctive pattern from a correction, not a noisy or duplicate one', () => {
    expect(patternFor('NETFLIX.COM 8842 LONDON')).toBe('netflix com london'); expect(patternFor('CARD 1234')).toBe('card');
    const l = learnRule({ description: 'Pret A Manger 4412', merchant: 'Pret A Manger' }, { categoryId: 'c-groc' }, []);
    expect(l).toMatchObject({ pattern: 'pret a manger', categoryId: 'c-groc', origin: 'learned' });
    expect(learnRule({ description: 'Pret A Manger', merchant: 'Pret A Manger' }, { categoryId: 'c-groc' }, [rule({ pattern: 'pret a manger', categoryId: 'c-groc' })])).toBeNull();
    expect(learnRule({ description: 'ab', merchant: undefined }, { categoryId: 'c-groc' }, [])).toBeNull();
    expect(learnRule({ description: 'Pret', merchant: 'Pret' }, {}, [])).toBeNull();
  });
  it('maps only unambiguous bank categories', () => { expect(mapBankCategory('GROCERIES', CATS)).toBe('c-groc'); expect(mapBankCategory('GENERAL', CATS)).toBeNull(); expect(mapBankCategory(undefined, CATS)).toBeNull(); });
});

describe('balances, windows and freshness', () => {
  const acct = (o: Partial<Account> = {}): Account => ({ id: 'a1', name: 'A', institution: 'Starling', kind: 'current', ownership: 'mine', openingBalance: 0, openingDate: '2031-01-01', createdAt: 'x', updatedAt: 'x', ...o } as Account);
  it('anchors the opening balance so ledger equals the bank, then reports drift', () => {
    const t = [ex({ amount: -2000 }), ex({ amount: 5000 })];
    const opening = anchorOpening(99000, t); expect(opening).toBe(96000);
    const a = acct({ openingBalance: opening }); expect(accountBalance(a, t)).toBe(99000); expect(driftPence(a, t, 99000)).toBe(0);
    expect(driftPence(a, [...t, ex({ amount: -300 })], 99000)).toBe(300); // a missing transaction shows as drift, not silently absorbed
  });
  it('ignores deleted transactions when measuring drift', () => { const a = acct({ openingBalance: 1000 }); expect(driftPence(a, [ex({ amount: -500, deletedAt: 'x' })], 1000)).toBe(0); });
  it('syncs full history first, then an overlapping incremental window clipped to the history limit', () => {
    expect(syncWindow({ today: '2031-03-31', lastSuccessDate: null, historyDays: 90 })).toEqual({ from: '2030-12-31', to: '2031-03-31' });
    expect(syncWindow({ today: '2031-03-31', lastSuccessDate: '2031-03-30', historyDays: 90 })).toEqual({ from: '2031-03-23', to: '2031-03-31' });
    expect(syncWindow({ today: '2031-03-31', lastSuccessDate: '2030-01-01', historyDays: 90 }).from).toBe('2030-12-31');
  });
  it('chunks long ranges into windows the backend accepts', () => {
    const c = chunkRange('2031-01-01', '2031-04-01', 30); expect(c.length).toBeGreaterThan(2); expect(c[0].from).toBe('2031-01-01'); expect(c.at(-1)!.to).toBe('2031-04-01');
    expect(chunkRange('2031-03-01', '2031-03-05', 30)).toEqual([{ from: '2031-03-01', to: '2031-03-05' }]);
  });
  it('reports freshness and consent expiry', () => {
    const now = Date.parse('2031-03-10T12:00:00Z');
    expect(freshness(null, now)).toBe('never'); expect(freshness('2031-03-10T10:00:00Z', now)).toBe('fresh'); expect(freshness('2031-03-09T12:00:00Z', now)).toBe('stale'); expect(freshness('2031-03-01T12:00:00Z', now)).toBe('old');
    expect(consentDaysLeft(null, now)).toBeNull(); expect(consentDaysLeft('2031-03-15T12:00:00Z', now)).toBe(5); expect(consentDaysLeft('2031-03-09T12:00:00Z', now)).toBe(-1);
  });
});

describe('withRetry', () => {
  const noSleep = async () => {};
  it('retries transient errors with backoff and then succeeds', async () => {
    let n = 0; const waits: number[] = [];
    const r = await withRetry(async () => { if (++n < 3) throw new BankApiError('UPSTREAM_ERROR', 'x'); return 'ok'; }, { sleep: async (ms) => { waits.push(ms); } });
    expect(r).toBe('ok'); expect(n).toBe(3); expect(waits).toEqual([800, 1600]);
  });
  it('does not retry auth or shape errors, and gives up after the attempt limit', async () => {
    let n = 0; await expect(withRetry(async () => { n++; throw new BankApiError('TOKEN_REJECTED', 'x'); }, { sleep: noSleep })).rejects.toThrow(); expect(n).toBe(1);
    n = 0; await expect(withRetry(async () => { n++; throw new BankApiError('UPSTREAM_ERROR', 'x'); }, { sleep: noSleep })).rejects.toThrow(); expect(n).toBe(3);
  });
  it('honours Retry-After when short and surfaces it when long', async () => {
    const waits: number[] = []; let n = 0;
    await withRetry(async () => { if (++n < 2) throw new BankApiError('RATE_LIMITED', 'x', 5); return 1; }, { sleep: async (ms) => { waits.push(ms); } }); expect(waits).toEqual([5000]);
    await expect(withRetry(async () => { throw new BankApiError('RATE_LIMITED', 'x', 600); }, { sleep: noSleep })).rejects.toMatchObject({ code: 'RATE_LIMITED' });
  });
});

// ───────────── End to end through the real handler, with a mocked Starling ─────────────
describe('syncConnection', () => {
  let upstream: Upstream; let calls: string[];
  const backend = (async (url: string, init: any) => {
    const u = new URL(url, 'https://app.example');
    const res = await handleStarling(new Request(u.toString(), { method: init?.method ?? 'GET', headers: init?.headers }), ENV, mockFetch((x) => { calls.push(x); return upstream(x); }));
    return res;
  }) as unknown as typeof fetch;
  const NOW = Date.parse('2031-03-31T10:00:00Z');
  const feed = (items: unknown[]): Upstream => (url) => url.endsWith('/api/v2/accounts') ? { status: 200, body: accountsDoc } : url.includes('/balance') ? { status: 200, body: balanceDoc } : url.includes('savings-goals') ? { status: 200, body: spacesDoc } : { status: 200, body: { feedItems: items } };
  async function connection(extra: Record<string, unknown> = {}) {
    await setSetting('banking', { apiKey: 'test-sync-key', baseUrl: '' });
    return create('connections', { provider: 'starling', label: 'Starling', profile: 'personal', ownership: 'mine', status: 'connected', historyDays: 90, autoSync: true, ...extra } as any);
  }
  beforeEach(async () => { calls = []; for (const t of db.tables) await t.clear(); });

  it('first sync creates the account and a Space, anchors the balance, and is idempotent', async () => {
    const items = [item('i1', 1234, 'OUT', '2031-03-10T12:00:00.000Z'), item('i2', 50000, 'IN', '2031-03-11T12:00:00.000Z', { counterPartyName: 'Synthetic Employer', source: 'FASTER_PAYMENTS_IN' }), item('i3', 500, 'OUT', '2031-03-30T12:00:00.000Z', { status: 'PENDING' })];
    upstream = feed(items); const id = await connection();
    const log = await syncConnection(id, 'manual', { fetchImpl: backend, nowMs: () => NOW, sleep: async () => {} });
    expect(log.ok).toBe(true); expect(log).toMatchObject({ added: 3, accounts: 2, pending: 1 });
    const accs = await db.accounts.toArray(); const main = accs.find((a) => a.externalAccountId === ACC)!; const space = accs.find((a) => a.externalAccountId === SPACE)!;
    expect(main.ownership).toBe('mine'); expect(main.balanceMode).toBe('ledger'); expect(main.syncDriftPence).toBe(0);
    expect(accountBalance(main, await db.txns.toArray())).toBe(99000); // equals the bank's effective balance, pending included
    expect(space).toMatchObject({ balanceMode: 'reported', kind: 'savings' }); expect(accountBalance(space, [])).toBe(250000);
    const again = await syncConnection(id, 'manual', { fetchImpl: backend, nowMs: () => NOW + 60_000, sleep: async () => {} });
    expect(again).toMatchObject({ ok: true, added: 0, linked: 0 }); expect(await db.txns.count()).toBe(3);
    expect((await db.connections.get(id))!).toMatchObject({ status: 'connected', lastError: null });
    expect(await db.syncLogs.count()).toBe(2);
  });

  it('later syncs add only new items, settle pending ones, and report drift when the bank disagrees', async () => {
    upstream = feed([item('i1', 1234, 'OUT', '2031-03-10T12:00:00.000Z'), item('i3', 500, 'OUT', '2031-03-30T12:00:00.000Z', { status: 'PENDING' })]); const id = await connection();
    await syncConnection(id, 'manual', { fetchImpl: backend, nowMs: () => NOW, sleep: async () => {} });
    upstream = (url) => url.includes('/balance') ? { status: 200, body: { effectiveBalance: { currency: 'GBP', minorUnits: 97000 } } } : feed([item('i1', 1234, 'OUT', '2031-03-10T12:00:00.000Z'), item('i3', 500, 'OUT', '2031-03-30T12:00:00.000Z', { status: 'SETTLED' }), item('i4', 700, 'OUT', '2031-03-31T08:00:00.000Z')])(url);
    const log = await syncConnection(id, 'auto', { fetchImpl: backend, nowMs: () => NOW + 86_400_000, sleep: async () => {} });
    expect(log).toMatchObject({ ok: true, added: 1, updated: 1 });
    const t3 = (await db.txns.toArray()).find((t) => t.externalId === 'i3')!; expect(t3.pending).toBe(false);
    const main = (await db.accounts.toArray()).find((a) => a.externalAccountId === ACC)!;
    expect(main.reportedBalance).toBe(97000);
    const ledger = accountBalance(main, await db.txns.toArray()); expect(main.syncDriftPence).toBe(97000 - ledger); expect(main.syncDriftPence).not.toBe(0); // 99000 ledger after the first sync, -700 new item, bank says 97000: 1300 unexplained
    await reanchorAccount(main.id); const after = (await db.accounts.get(main.id))!; expect(after.syncDriftPence).toBe(0); expect(accountBalance(after, await db.txns.toArray())).toBe(97000);
  });

  it('adopts an existing CSV-tracked account and links matching rows instead of duplicating', async () => {
    const local = await create('accounts', { name: 'Starling (CSV)', institution: 'Starling', kind: 'current', ownership: 'mine', openingBalance: 100000, openingDate: '2031-03-01' } as any);
    await create('txns', { accountId: local, date: '2031-03-10', amount: -1234, description: 'Synthetic Shop', kind: 'expense', categoryId: 'c-groc', source: 'import' } as any);
    upstream = feed([item('i1', 1234, 'OUT', '2031-03-10T12:00:00.000Z')]); const id = await connection({ accountLinks: { [ACC]: local } });
    const log = await syncConnection(id, 'manual', { fetchImpl: backend, nowMs: () => NOW, sleep: async () => {} });
    expect(log).toMatchObject({ ok: true, added: 0, linked: 1 });
    const txns = await db.txns.toArray(); expect(txns).toHaveLength(1); expect(txns[0]).toMatchObject({ externalId: 'i1', categoryId: 'c-groc', source: 'import' });
    const a = (await db.accounts.get(local))!; expect(a.connectionId).toBe(id); expect(a.syncDriftPence).toBe(99000 - (100000 - 1234)); // reported, not hidden
    expect((await db.accounts.toArray()).filter((x) => x.externalAccountId === ACC)).toHaveLength(1);
  });

  it('records a rejected token as needs_reauth and leaves existing data untouched', async () => {
    upstream = feed([item('i1', 1234, 'OUT', '2031-03-10T12:00:00.000Z')]); const id = await connection();
    await syncConnection(id, 'manual', { fetchImpl: backend, nowMs: () => NOW, sleep: async () => {} });
    const before = JSON.stringify(await db.txns.toArray());
    upstream = () => ({ status: 401 });
    const log = await syncConnection(id, 'manual', { fetchImpl: backend, nowMs: () => NOW + 1000, sleep: async () => {} });
    expect(log).toMatchObject({ ok: false, code: 'TOKEN_REJECTED', attempts: 1 });
    expect((await db.connections.get(id))!).toMatchObject({ status: 'needs_reauth', lastError: { code: 'TOKEN_REJECTED' } });
    expect(JSON.stringify(await db.txns.toArray())).toBe(before);
  });

  it('retries a transient outage, then reports it, without changing data', async () => {
    upstream = () => ({ status: 503 }); const id = await connection(); const waits: number[] = [];
    const log = await syncConnection(id, 'manual', { fetchImpl: backend, nowMs: () => NOW, sleep: async (ms) => { waits.push(ms); } });
    expect(log).toMatchObject({ ok: false, code: 'UPSTREAM_ERROR', attempts: 3 }); expect(waits).toEqual([800, 1600]);
    expect((await db.connections.get(id))!.status).toBe('error'); expect(await db.txns.count()).toBe(0);
  });

  it('reports a missing backend or key plainly', async () => {
    upstream = feed([]); const id = await connection();
    const html = (async () => new Response('<html></html>', { headers: { 'content-type': 'text/html' } })) as unknown as typeof fetch;
    expect(await syncConnection(id, 'manual', { fetchImpl: html, sleep: async () => {} })).toMatchObject({ ok: false, code: 'BACKEND_UNREACHABLE' });
    await setSetting('banking', { apiKey: '', baseUrl: '' });
    expect(await syncConnection(id, 'manual', { fetchImpl: backend, sleep: async () => {} })).toMatchObject({ ok: false, code: 'UNAUTHORISED' });
  });

  it('refuses to sync a disconnected connection and never runs two syncs at once', async () => {
    upstream = feed([]); const id = await connection({ status: 'disconnected' });
    expect(await syncConnection(id, 'manual', { fetchImpl: backend, sleep: async () => {} })).toMatchObject({ ok: false });
    expect(calls).toHaveLength(0);
    const id2 = await connection(); const p = syncConnection(id2, 'manual', { fetchImpl: backend, nowMs: () => NOW, sleep: async () => {} });
    await expect(syncConnection(id2, 'manual', { fetchImpl: backend, sleep: async () => {} })).rejects.toThrow(/already running/); await p;
  });
});
