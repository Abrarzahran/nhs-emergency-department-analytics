/**
 * The automation review inbox. Everything here is a SUGGESTION. Nothing is applied until a person confirms it, and no verified record
 * is changed silently. Items are derived from current data, so they disappear on their own once the cause is resolved.
 */
import type { Account, BizPayment, Job, Txn } from '@/db/types';
import { diffDays } from '@/lib/dates';
import type { Pence } from '@/lib/money';

export type ReviewKind = 'needs_category' | 'needs_income_source' | 'possible_duplicate' | 'possible_transfer' | 'exterma_match' | 'balance_drift';
export interface ReviewItem {
  id: string; kind: ReviewKind; title: string; detail: string; date: string; amount: Pence;
  txnId?: string; otherTxnId?: string; paymentId?: string; accountId?: string;
}
const live = (t: Txn) => !t.deletedAt;
const isTransferish = (t: Txn) => t.kind === 'transfer' || !!t.transferGroupId;

export const TRANSFER_WINDOW_DAYS = 3;
export const EXTERMA_WINDOW_DAYS = 5;

export function findTransferCandidates(txns: Txn[], accounts: Account[]): { a: Txn; b: Txn }[] {
  const known = new Set(accounts.filter((x) => !x.deletedAt && !x.archived).map((x) => x.id));
  const pool = txns.filter((t) => live(t) && !isTransferish(t) && known.has(t.accountId) && !t.userConfirmed);
  const outs = pool.filter((t) => t.amount < 0).sort((x, y) => x.date.localeCompare(y.date)); const used = new Set<string>(); const pairs: { a: Txn; b: Txn }[] = [];
  for (const o of outs) {
    let best: Txn | null = null; let bestGap = Infinity;
    for (const i of pool) {
      if (i.amount !== -o.amount || i.accountId === o.accountId || used.has(i.id)) continue;
      const gap = Math.abs(diffDays(o.date, i.date)); if (gap <= TRANSFER_WINDOW_DAYS && gap < bestGap) { best = i; bestGap = gap; }
    }
    // Only suggest when at least one side came from a bank feed. Two manual entries are the person's own choice.
    if (best && (o.source === 'bank' || best.source === 'bank')) { used.add(o.id); used.add(best.id); pairs.push({ a: o, b: best }); }
  }
  return pairs;
}

export function findExtermaMatches(txns: Txn[], payments: BizPayment[]): { txn: Txn; payment: BizPayment }[] {
  const matched = new Set(txns.filter(live).map((t) => t.matchedPaymentId).filter(Boolean) as string[]);
  const free = payments.filter((p) => !p.deletedAt && p.method !== 'cash' && !matched.has(p.id));
  const out: { txn: Txn; payment: BizPayment }[] = []; const taken = new Set<string>();
  const cands = txns.filter((t) => live(t) && t.amount > 0 && !isTransferish(t) && !t.matchedPaymentId && !t.userConfirmed && t.classification !== 'personal_income').sort((a, b) => a.date.localeCompare(b.date));
  for (const t of cands) {
    const options = free.filter((p) => !taken.has(p.id) && p.amount === t.amount && Math.abs(diffDays(p.date, t.date)) <= EXTERMA_WINDOW_DAYS).sort((x, y) => Math.abs(diffDays(x.date, t.date)) - Math.abs(diffDays(y.date, t.date)));
    if (options.length) { taken.add(options[0].id); out.push({ txn: t, payment: options[0] }); }
  }
  return out;
}

export function buildReviewInbox(args: { txns: Txn[]; accounts: Account[]; payments: BizPayment[]; jobs: Job[]; dismissed: Set<string> }): ReviewItem[] {
  const { txns, accounts, payments, dismissed } = args; const items: ReviewItem[] = []; const seen = new Set<string>();
  const add = (i: ReviewItem) => { if (!dismissed.has(i.id) && !seen.has(i.id)) { seen.add(i.id); items.push(i); } };
  const name = (id: string) => accounts.find((a) => a.id === id)?.name ?? 'account';

  for (const t of txns) {
    if (!live(t) || !t.needsReview || t.userConfirmed) continue;
    const kind: ReviewKind = /duplicate/i.test(t.reviewReason ?? '') ? 'possible_duplicate' : t.kind === 'income' ? 'needs_income_source' : 'needs_category';
    add({ id: `${kind}:${t.id}`, kind, txnId: t.id, accountId: t.accountId, date: t.date, amount: t.amount, title: t.merchant || t.description, detail: `${t.reviewReason ?? 'Needs a decision.'} ${name(t.accountId)}.` });
  }
  for (const { a, b } of findTransferCandidates(txns, accounts))
    add({ id: `possible_transfer:${a.id}:${b.id}`, kind: 'possible_transfer', txnId: a.id, otherTxnId: b.id, date: a.date, amount: a.amount, title: `Transfer from ${name(a.accountId)} to ${name(b.accountId)}?`, detail: 'Equal and opposite amounts within a few days. If it is a transfer it will stop counting as spend and income.' });
  for (const { txn, payment } of findExtermaMatches(txns, payments)) {
    const job = args.jobs.find((j) => j.id === payment.jobId);
    add({ id: `exterma_match:${txn.id}:${payment.id}`, kind: 'exterma_match', txnId: txn.id, paymentId: payment.id, date: txn.date, amount: txn.amount, title: `Matches an EXTERMA payment${job ? ` (${job.treatment})` : ''}?`, detail: 'Same amount within a few days of a recorded job payment. Linking marks it as EXTERMA income so it is not counted as separate personal income.' });
  }
  for (const a of accounts) {
    if (a.deletedAt || a.archived || !a.syncDriftPence || a.balanceMode === 'reported') continue;
    add({ id: `balance_drift:${a.id}`, kind: 'balance_drift', accountId: a.id, date: (a.reportedAt ?? '').slice(0, 10), amount: a.syncDriftPence, title: `${a.name} does not match the bank`, detail: 'Your records and the bank balance differ. Check for a missing or duplicated transaction.' });
  }
  return items.sort((x, y) => y.date.localeCompare(x.date));
}
