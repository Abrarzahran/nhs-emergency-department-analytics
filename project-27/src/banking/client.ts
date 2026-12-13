import type { AccountsResponse, BankError, BankErrorCode, TxnsResponse } from './types';

export class BankApiError extends Error {
  constructor(public code: BankErrorCode, message: string, public retryAfterSec?: number) { super(message); this.name = 'BankApiError'; }
}
export interface BankingConfig { apiKey: string; baseUrl: string }
type Fetch = typeof fetch;

/** Same-origin by default, so the Content Security Policy needs no extra hosts. Responses are never cached or stored by the browser. */
async function call<T>(cfg: BankingConfig, provider: string, params: Record<string, string>, fetchImpl: Fetch): Promise<T> {
  if (!cfg.apiKey) throw new BankApiError('UNAUTHORISED', 'Add the sync API key in Connected accounts first.');
  const qs = new URLSearchParams(params).toString();
  let res: Response;
  try { res = await fetchImpl(`${cfg.baseUrl.replace(/\/$/, '')}/api/banking/${provider}?${qs}`, { method: 'GET', headers: { Authorization: `Bearer ${cfg.apiKey}`, Accept: 'application/json' }, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' }); }
  catch { throw new BankApiError('BACKEND_UNREACHABLE', 'Could not reach the sync backend. Check your connection.'); }
  const type = res.headers.get('content-type') ?? '';
  if (!type.includes('application/json')) throw new BankApiError('BACKEND_UNREACHABLE', 'The sync backend is not deployed here. Bank sync works only on the hosted app with its backend configured.');
  let body: any; try { body = await res.json(); } catch { throw new BankApiError('BAD_RESPONSE', 'The sync backend returned something unreadable.'); }
  if (!res.ok) { const e = (body?.error ?? {}) as Partial<BankError>; throw new BankApiError((e.code ?? 'UNKNOWN') as BankErrorCode, e.message ?? `Request failed (${res.status}).`, e.retryAfterSec); }
  return body as T;
}

export const starling = {
  accounts: (cfg: BankingConfig, profile: 'personal' | 'business', fetchImpl: Fetch = fetch) => call<AccountsResponse>(cfg, 'starling', { action: 'accounts', profile }, fetchImpl),
  transactions: (cfg: BankingConfig, profile: 'personal' | 'business', p: { account: string; category: string; from: string; to: string }, fetchImpl: Fetch = fetch) =>
    call<TxnsResponse>(cfg, 'starling', { action: 'transactions', profile, ...p }, fetchImpl),
};

const RETRYABLE = new Set<BankErrorCode>(['UPSTREAM_ERROR', 'UPSTREAM_UNREACHABLE', 'BACKEND_UNREACHABLE', 'RATE_LIMITED']);
/** Retries transient failures with exponential backoff. Auth and shape errors fail at once: retrying them cannot help and risks lockouts. */
export async function withRetry<T>(fn: () => Promise<T>, o: { attempts?: number; baseMs?: number; maxWaitMs?: number; sleep?: (ms: number) => Promise<void>; onAttempt?: (n: number) => void } = {}): Promise<T> {
  const attempts = o.attempts ?? 3; const sleep = o.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  for (let n = 1; ; n++) {
    o.onAttempt?.(n);
    try { return await fn(); }
    catch (e) {
      if (!(e instanceof BankApiError) || !RETRYABLE.has(e.code) || n >= attempts) throw e;
      const wait = e.code === 'RATE_LIMITED' && e.retryAfterSec ? e.retryAfterSec * 1000 : (o.baseMs ?? 800) * 2 ** (n - 1);
      if (wait > (o.maxWaitMs ?? 30_000)) throw e; // do not hold the UI for minutes: report it and let the next sync try
      await sleep(wait);
    }
  }
}
