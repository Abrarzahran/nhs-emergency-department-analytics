import { db, create, patch, getSetting, alive } from '@/db/db';
import type { Account, Connection, SyncLog } from '@/db/types';
import { planSync, anchorOpening, driftPence, syncWindow, chunkRange } from '@/domain/bankSync';
import { dateKey, londonToUtc, addDays, nowIso } from '@/lib/dates';
import { BankApiError, starling, withRetry, type BankingConfig } from './client';
import type { BankAccountInfo, BankErrorCode, BankTxn } from './types';

export const DEFAULT_BANKING: BankingConfig = { apiKey: '', baseUrl: '' };
export const getBankingConfig = () => getSetting<BankingConfig>('banking', DEFAULT_BANKING);

const running = new Set<string>();
export interface SyncDeps { fetchImpl?: typeof fetch; sleep?: (ms: number) => Promise<void>; nowMs?: () => number }

const NEEDS_REAUTH = new Set<BankErrorCode>(['TOKEN_REJECTED']);

/**
 * Pulls accounts, balances and transactions for one connection and merges them into the local database.
 * Idempotent: running it twice adds nothing. A failure leaves existing data untouched and is recorded in the sync log.
 */
export async function syncConnection(connectionId: string, trigger: 'manual' | 'auto', deps: SyncDeps = {}): Promise<SyncLog> {
  if (running.has(connectionId)) throw new Error('A sync is already running for this connection.');
  running.add(connectionId);
  const started = nowIso(); const stats = { accounts: 0, added: 0, updated: 0, linked: 0, flagged: 0, pending: 0 }; let attempts = 0;
  const conn = await db.connections.get(connectionId);
  if (!conn || conn.deletedAt) { running.delete(connectionId); throw new Error('Connection not found'); }
  await patch('connections', conn.id, { lastAttemptAt: started });
  try {
    if (conn.status === 'disconnected') throw new BankApiError('BAD_REQUEST', 'This connection is disconnected. Reconnect it first.');
    const cfg = await getBankingConfig(); const f = deps.fetchImpl ?? fetch;
    const retry = <T>(fn: () => Promise<T>) => withRetry(fn, { sleep: deps.sleep, onAttempt: (n) => { attempts = Math.max(attempts, n); } });

    const acc = await retry(() => starling.accounts(cfg, conn.profile, f));
    const now = deps.nowMs ? new Date(deps.nowMs()).toISOString() : nowIso();
    const todayKey = dateKey(now); const lastDate = conn.lastSuccessAt ? dateKey(conn.lastSuccessAt) : null;
    const win = syncWindow({ today: todayKey, lastSuccessDate: lastDate, historyDays: conn.historyDays });

    for (const ext of acc.accounts) {
      stats.accounts++;
      if (ext.parentExternalId) { await upsertSpace(conn, ext, now, todayKey); continue; }
      const txns: BankTxn[] = [];
      const merged = new Map<string, BankTxn>();
      if (ext.feedCategoryId) {
        for (const ch of chunkRange(win.from, win.to, 30)) {
          const res = await retry(() => starling.transactions(cfg, conn.profile, { account: ext.externalId, category: ext.feedCategoryId!, from: londonToUtc(ch.from, 0, 0), to: londonToUtc(addDays(ch.to, 1), 0, 0) }, f));
          for (const t of res.transactions) merged.set(t.externalId, t);
        }
      }
      txns.push(...merged.values());
      await applyAccount(conn, ext, txns, win.from, now, stats);
    }
    await patch('connections', conn.id, { status: 'connected', lastSuccessAt: now, lastError: null });
    return await log(conn.id, started, true, trigger, stats, attempts);
  } catch (e) {
    const err = e instanceof BankApiError ? e : new BankApiError('UNKNOWN', e instanceof Error ? e.message : 'Sync failed');
    await patch('connections', conn.id, { status: NEEDS_REAUTH.has(err.code) ? 'needs_reauth' : 'error', lastError: { code: err.code, message: err.message, at: nowIso() } });
    return await log(conn.id, started, false, trigger, stats, attempts, err);
  } finally { running.delete(connectionId); }
}

async function upsertSpace(conn: Connection, ext: BankAccountInfo, now: string, todayKey: string) {
  const all = alive(await db.accounts.where('connectionId').equals(conn.id).toArray());
  const local = all.find((a) => a.externalAccountId === ext.externalId);
  if (local) { await patch('accounts', local.id, { reportedBalance: ext.effectiveBalance, reportedAt: now, openingBalance: ext.effectiveBalance }); return; }
  await create('accounts', { name: ext.name, institution: 'Starling', kind: 'savings', ownership: conn.ownership, openingBalance: ext.effectiveBalance, openingDate: todayKey, balanceMode: 'reported', reportedBalance: ext.effectiveBalance, reportedAt: now, connectionId: conn.id, externalAccountId: ext.externalId, syncDriftPence: null } as Omit<Account, 'id' | 'createdAt' | 'updatedAt'>);
}

async function applyAccount(conn: Connection, ext: BankAccountInfo, incoming: BankTxn[], windowFrom: string, now: string, stats: { added: number; updated: number; linked: number; flagged: number; pending: number }) {
  const [rules, categories] = await Promise.all([db.categoryRules.toArray(), db.categories.toArray()]);
  await db.transaction('rw', db.accounts, db.txns, async () => {
    let local = alive(await db.accounts.where('connectionId').equals(conn.id).toArray()).find((a) => a.externalAccountId === ext.externalId);
    const linkId = conn.accountLinks?.[ext.externalId];
    if (!local && linkId) { // adopt an account you already track, so CSV history and bank data merge instead of doubling
      const target = await db.accounts.get(linkId);
      if (target && !target.deletedAt) { await patch('accounts', target.id, { connectionId: conn.id, externalAccountId: ext.externalId }); local = (await db.accounts.get(target.id))!; }
    }
    const existing = local ? await db.txns.where('accountId').equals(local.id).toArray() : [];
    const accountId = local?.id ?? (await create('accounts', { name: ext.name, institution: 'Starling', kind: 'current', ownership: conn.ownership, openingBalance: 0, openingDate: windowFrom, balanceMode: 'ledger', connectionId: conn.id, externalAccountId: ext.externalId, reportedBalance: ext.effectiveBalance, reportedAt: now, syncDriftPence: 0 } as Omit<Account, 'id' | 'createdAt' | 'updatedAt'>));
    const plan = planSync({ accountId, incoming, existing, rules: alive(rules), categories: alive(categories) });
    if (plan.create.length) await db.txns.bulkAdd(plan.create as any);
    for (const u of [...plan.update, ...plan.link]) await patch('txns', u.id, u.changes);
    for (const id of plan.void) await patch('txns', id, { deletedAt: nowIso() });
    local = (await db.accounts.get(accountId))!;
    if (!existing.length && !(local.syncDriftPence)) {
      // First sync for this account: anchor so the ledger equals the bank balance today. History starts at the sync window.
      const inWindow = (await db.txns.where('accountId').equals(accountId).toArray()).filter((t) => !t.deletedAt && t.date >= local!.openingDate);
      await patch('accounts', accountId, { openingBalance: anchorOpening(ext.effectiveBalance, inWindow), reportedBalance: ext.effectiveBalance, reportedAt: now, syncDriftPence: 0 });
    } else {
      const all = await db.txns.where('accountId').equals(accountId).toArray();
      await patch('accounts', accountId, { reportedBalance: ext.effectiveBalance, reportedAt: now, syncDriftPence: driftPence(local, all, ext.effectiveBalance) });
    }
    stats.added += plan.counts.added; stats.updated += plan.counts.updated + plan.counts.voided; stats.linked += plan.counts.linked; stats.flagged += plan.counts.flagged; stats.pending += plan.counts.pending;
  });
}

async function log(connectionId: string, started: string, ok: boolean, trigger: 'manual' | 'auto', s: { accounts: number; added: number; updated: number; linked: number; flagged: number; pending: number }, attempts: number, err?: BankApiError): Promise<SyncLog> {
  const row = { connectionId, startedAt: started, finishedAt: nowIso(), ok, trigger, ...s, attempts: Math.max(1, attempts), ...(err ? { code: err.code, message: err.message } : {}) };
  const id = await create('syncLogs', row as any);
  const all = await db.syncLogs.orderBy('startedAt').primaryKeys();
  if (all.length > 300) await db.syncLogs.bulkDelete(all.slice(0, all.length - 300) as string[]);
  return { ...row, id, createdAt: row.finishedAt, updatedAt: row.finishedAt } as SyncLog;
}

/** Re-anchors the ledger to the bank balance. Used when drift shows the ledger and bank disagree and the person accepts the bank figure. */
export async function reanchorAccount(accountId: string): Promise<void> {
  const a = await db.accounts.get(accountId); if (!a || a.reportedBalance === undefined) return;
  const txns = (await db.txns.where('accountId').equals(accountId).toArray()).filter((t) => !t.deletedAt && t.date >= a.openingDate);
  await patch('accounts', accountId, { openingBalance: anchorOpening(a.reportedBalance, txns), syncDriftPence: 0 });
}
