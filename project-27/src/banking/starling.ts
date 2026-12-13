/**
 * Starling Bank connector: pure normalisers and the server-side request handler.
 *
 * Runs in a Cloudflare Pages Function (see functions/api/banking/starling.ts). The personal access token lives only in that
 * function's environment. The browser never sees it and the app bundle never imports the handler.
 *
 * Endpoint and field shapes follow Starling's public v2 API documentation as I understand it. They have NOT been exercised
 * against a live account in this repository. Parsing is deliberately tolerant and every unexpected shape becomes BAD_RESPONSE.
 * Read-only: only GET requests are ever made, and no scope beyond account/balance/transaction/space reads is needed.
 */
import { dateKey } from '../lib/dates';
import type { AccountsResponse, BankAccountInfo, BankError, BankErrorCode, BankTxn, TxnsResponse } from './types';

const BASE = 'https://api.starlingbank.com';
export const STARLING_SCOPES = ['account:read', 'account-list:read', 'balance:read', 'transaction:read', 'space:read'] as const;

type Json = Record<string, any>;
const minor = (v: any): number | null => (v && typeof v.minorUnits === 'number' && Number.isFinite(v.minorUnits) && Number.isInteger(v.minorUnits) ? v.minorUnits : null);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

export function normaliseAccounts(accountsJson: Json, balances: Record<string, Json>, spaces: Record<string, Json>): AccountsResponse {
  const list = Array.isArray(accountsJson?.accounts) ? accountsJson.accounts : null;
  if (!list) throw new ParseError('accounts list missing');
  const accounts: BankAccountInfo[] = []; const skipped: AccountsResponse['skipped'] = [];
  for (const a of list) {
    const id = str(a?.accountUid); if (!id) continue;
    if (str(a?.currency) !== 'GBP') { skipped.push({ externalId: id, reason: `Currency ${str(a?.currency) || 'unknown'} is not supported yet` }); continue; }
    const b = balances[id]; const eff = minor(b?.effectiveBalance) ?? minor(b?.totalEffectiveBalance);
    if (eff === null) { skipped.push({ externalId: id, reason: 'No balance returned' }); continue; }
    accounts.push({ externalId: id, name: str(a?.name) || 'Starling account', kind: 'current', currency: 'GBP', feedCategoryId: str(a?.defaultCategory) || null, effectiveBalance: eff, clearedBalance: minor(b?.clearedBalance) });
    for (const g of Array.isArray(spaces[id]?.savingsGoalList) ? spaces[id].savingsGoalList : []) {
      const gid = str(g?.savingsGoalUid); const saved = minor(g?.totalSaved);
      if (!gid || saved === null) continue;
      accounts.push({ externalId: gid, name: `${str(g?.name) || 'Space'} (Space)`, kind: 'savings', currency: 'GBP', feedCategoryId: null, effectiveBalance: saved, clearedBalance: saved, parentExternalId: id });
    }
  }
  return { accounts, skipped, fetchedAt: new Date().toISOString() };
}

const VOID = new Set(['DECLINED', 'REVERSED', 'RETRYING', 'ACCOUNT_CHECK']);
const PENDING = new Set(['UPCOMING', 'PENDING']);
export function normaliseFeed(accountExternalId: string, feedJson: Json): TxnsResponse {
  const items = Array.isArray(feedJson?.feedItems) ? feedJson.feedItems : null;
  if (!items) throw new ParseError('feedItems missing');
  const transactions: BankTxn[] = [];
  for (const it of items) {
    const id = str(it?.feedItemUid); const cents = minor(it?.amount); const time = str(it?.transactionTime) || str(it?.settlementTime) || str(it?.updatedAt);
    if (!id || cents === null || !time || Number.isNaN(Date.parse(time))) continue;
    if (str(it?.amount?.currency) && it.amount.currency !== 'GBP') continue;
    const dir = str(it?.direction); if (dir !== 'IN' && dir !== 'OUT') continue;
    const status = str(it?.status);
    const merchant = str(it?.counterPartyName) || undefined; const reference = str(it?.reference) || undefined;
    transactions.push({
      externalId: id, accountExternalId, date: dateKey(time), time, amount: dir === 'IN' ? cents : -cents,
      description: merchant ?? reference ?? (str(it?.source) || 'Starling transaction'), merchant, reference,
      status: VOID.has(status) ? 'void' : PENDING.has(status) ? 'pending' : 'settled',
      isInternalTransfer: str(it?.source) === 'INTERNAL_TRANSFER', bankCategory: str(it?.spendingCategory) || undefined, source: str(it?.source) || undefined,
    });
  }
  return { transactions, fetchedAt: new Date().toISOString() };
}

class ParseError extends Error {}
class UpstreamError extends Error { constructor(public err: BankError, public httpStatus: number) { super(err.message); } }

// ───────────── Handler ─────────────
export interface StarlingEnv { SYNC_API_KEY?: string; STARLING_PAT_PERSONAL?: string; STARLING_PAT_BUSINESS?: string }
type FetchLike = (url: string, init: { method: 'GET'; headers: Record<string, string> }) => Promise<{ ok: boolean; status: number; headers: { get(n: string): string | null }; json(): Promise<any> }>;

const enc = new TextEncoder();
async function safeEqual(a: string, b: string): Promise<boolean> {
  // Hash both so lengths match, then compare without early exit.
  const [x, y] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(a)), crypto.subtle.digest('SHA-256', enc.encode(b))]);
  const u = new Uint8Array(x), v = new Uint8Array(y); let d = 0; for (let i = 0; i < u.length; i++) d |= u[i] ^ v[i]; return d === 0;
}
const respond = (status: number, body: unknown, extra: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...extra } });
const fail = (status: number, code: BankErrorCode, message: string, extra: Record<string, string> = {}, retryAfterSec?: number) => respond(status, { error: { code, message, ...(retryAfterSec ? { retryAfterSec } : {}) } satisfies BankError }, extra);

async function getJson(fetchImpl: FetchLike, token: string, path: string): Promise<Json> {
  let res;
  try { res = await fetchImpl(`${BASE}${path}`, { method: 'GET', headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } }); }
  catch { throw new UpstreamError({ code: 'UPSTREAM_UNREACHABLE', message: 'Could not reach Starling.' }, 502); }
  if (res.status === 401 || res.status === 403) throw new UpstreamError({ code: 'TOKEN_REJECTED', message: 'Starling refused the access token. Check that it is valid and has the read scopes.' }, 502);
  if (res.status === 429) { const ra = Number(res.headers.get('retry-after')); throw new UpstreamError({ code: 'RATE_LIMITED', message: 'Starling is rate limiting requests.', retryAfterSec: Number.isFinite(ra) && ra > 0 ? ra : 60 }, 429); }
  if (!res.ok) throw new UpstreamError({ code: 'UPSTREAM_ERROR', message: `Starling returned status ${res.status}.` }, 502);
  try { return await res.json(); } catch { throw new UpstreamError({ code: 'BAD_RESPONSE', message: 'Starling returned an unreadable response.' }, 502); }
}

const ID = /^[A-Za-z0-9-]{8,64}$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
export async function handleStarling(request: Request, env: StarlingEnv, fetchImpl: FetchLike = (u, i) => fetch(u, i) as any): Promise<Response> {
  if (request.method !== 'GET') return fail(405, 'BAD_REQUEST', 'Read-only endpoint.', { allow: 'GET' });
  const key = env.SYNC_API_KEY;
  if (!key) return fail(503, 'NOT_CONFIGURED', 'The sync backend has no SYNC_API_KEY configured.');
  const presented = (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!presented || !(await safeEqual(presented, key))) return fail(401, 'UNAUTHORISED', 'Unauthorised.');

  const url = new URL(request.url); const profile = url.searchParams.get('profile'); const action = url.searchParams.get('action');
  const token = profile === 'personal' ? env.STARLING_PAT_PERSONAL : profile === 'business' ? env.STARLING_PAT_BUSINESS : undefined;
  if (profile !== 'personal' && profile !== 'business') return fail(400, 'BAD_REQUEST', 'profile must be personal or business.');
  if (!token) return fail(503, 'NOT_CONFIGURED', `No Starling token is configured for the ${profile} profile.`);

  try {
    if (action === 'accounts') {
      const accountsJson = await getJson(fetchImpl, token, '/api/v2/accounts');
      const list: Json[] = Array.isArray(accountsJson?.accounts) ? accountsJson.accounts : [];
      const balances: Record<string, Json> = {}; const spaces: Record<string, Json> = {};
      for (const a of list.slice(0, 10)) {
        const id = str(a?.accountUid); if (!ID.test(id)) continue;
        balances[id] = await getJson(fetchImpl, token, `/api/v2/accounts/${id}/balance`);
        try { spaces[id] = await getJson(fetchImpl, token, `/api/v2/account/${id}/savings-goals`); }
        catch (e) { if (e instanceof UpstreamError && e.err.code === 'TOKEN_REJECTED') spaces[id] = {}; else throw e; } // Spaces are optional: a missing space:read scope should not block the account
      }
      return respond(200, normaliseAccounts(accountsJson, balances, spaces));
    }
    if (action === 'transactions') {
      const acc = url.searchParams.get('account') ?? ''; const cat = url.searchParams.get('category') ?? ''; const from = url.searchParams.get('from') ?? ''; const to = url.searchParams.get('to') ?? '';
      if (!ID.test(acc) || !ID.test(cat) || !ISO.test(from) || !ISO.test(to) || from >= to) return fail(400, 'BAD_REQUEST', 'account, category, from and to are required.');
      if (Date.parse(to) - Date.parse(from) > 32 * 86_400_000) return fail(400, 'BAD_REQUEST', 'Request at most 32 days at a time.');
      const feed = await getJson(fetchImpl, token, `/api/v2/feed/account/${acc}/category/${cat}/transactions-between?minTransactionTimestamp=${encodeURIComponent(from)}&maxTransactionTimestamp=${encodeURIComponent(to)}`);
      return respond(200, normaliseFeed(acc, feed));
    }
    return fail(400, 'BAD_REQUEST', 'action must be accounts or transactions.');
  } catch (e) {
    if (e instanceof UpstreamError) return respond(e.httpStatus, { error: e.err }, e.err.retryAfterSec ? { 'retry-after': String(e.err.retryAfterSec) } : {});
    if (e instanceof ParseError) return fail(502, 'BAD_RESPONSE', `Starling returned an unexpected shape (${e.message}).`);
    return fail(500, 'UNKNOWN', 'Unexpected error.'); // never include the error text: it could contain account data
  }
}
