/** Pure planning for a bank sync. Nothing here touches the database, so every rule is unit tested. */
import type { Account, Category, CategoryRule, Classification, Txn } from '@/db/types';
import type { BankTxn } from '@/banking/types';
import { accountBalance } from './finance';
import { mapBankCategory, matchRule } from './rules';
import { addDays, diffDays } from '@/lib/dates';
import type { Pence } from '@/lib/money';

export type TxnDraft = Omit<Txn, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>;
export interface SyncPlan {
  create: TxnDraft[];
  /** Bank-owned fields refreshed on a transaction already linked to the bank. */
  update: { id: string; changes: Partial<Txn> }[];
  /** An existing manual or CSV row recognised as the same transaction: the bank id is attached, nothing else changes. */
  link: { id: string; changes: Partial<Txn> }[];
  /** A transaction the bank has since declined or reversed. */
  void: string[];
  counts: { added: number; updated: number; linked: number; flagged: number; pending: number; voided: number };
}

export const LINK_WINDOW_DAYS = 3;

export function planSync(args: { accountId: string; incoming: BankTxn[]; existing: Txn[]; rules: CategoryRule[]; categories: Category[] }): SyncPlan {
  const { accountId, incoming, existing, rules, categories } = args;
  const byExternal = new Map<string, Txn>(); const unlinked: Txn[] = [];
  for (const t of existing) { if (t.externalId) byExternal.set(t.externalId, t); else if (!t.deletedAt && t.source !== 'bank') unlinked.push(t); }
  const claimed = new Set<string>();
  const plan: SyncPlan = { create: [], update: [], link: [], void: [], counts: { added: 0, updated: 0, linked: 0, flagged: 0, pending: 0, voided: 0 } };
  const seen = new Set<string>();

  for (const b of incoming) {
    if (seen.has(b.externalId)) continue; seen.add(b.externalId);
    const known = byExternal.get(b.externalId);
    if (known) {
      if (known.deletedAt) continue; // the user removed it: do not bring it back
      if (b.status === 'void') { plan.void.push(known.id); plan.counts.voided++; continue; }
      const changes: Partial<Txn> = {};
      if (known.amount !== b.amount) changes.amount = b.amount;
      if (known.date !== b.date) changes.date = b.date;
      if (!!known.pending !== (b.status === 'pending')) changes.pending = b.status === 'pending';
      if (!known.userConfirmed && b.description && known.description !== b.description && known.source === 'bank') changes.description = b.description;
      if (Object.keys(changes).length) { plan.update.push({ id: known.id, changes }); plan.counts.updated++; }
      if (b.status === 'pending') plan.counts.pending++;
      continue;
    }
    if (b.status === 'void') continue;

    // Same transaction already entered by hand or imported from CSV? Link instead of duplicating.
    const candidates = unlinked.filter((t) => !claimed.has(t.id) && t.accountId === accountId && t.amount === b.amount && Math.abs(diffDays(t.date, b.date)) <= LINK_WINDOW_DAYS);
    candidates.sort((x, y) => Math.abs(diffDays(x.date, b.date)) - Math.abs(diffDays(y.date, b.date)));
    const exact = candidates.filter((c) => c.date === b.date);
    const pick = exact.length === 1 ? exact[0] : candidates.length === 1 ? candidates[0] : null;
    if (pick) {
      claimed.add(pick.id);
      plan.link.push({ id: pick.id, changes: { externalId: b.externalId, merchant: b.merchant, pending: b.status === 'pending', bankCategory: b.bankCategory } });
      plan.counts.linked++; if (b.status === 'pending') plan.counts.pending++;
      continue;
    }

    plan.create.push(draft(accountId, b, rules, categories, candidates.length > 1));
    plan.counts.added++; if (b.status === 'pending') plan.counts.pending++;
  }
  plan.counts.flagged = plan.create.filter((t) => t.needsReview).length;
  return plan;
}

function draft(accountId: string, b: BankTxn, rules: CategoryRule[], categories: Category[], ambiguousDuplicate: boolean): TxnDraft {
  const text = [b.merchant, b.description, b.reference].filter(Boolean).join(' ');
  const rule = matchRule(rules, text);
  let kind: Txn['kind'] = b.amount >= 0 ? 'income' : 'expense';
  let classification: Classification | undefined;
  let categoryId: string | null = null; let reason: string | undefined;

  if (b.isInternalTransfer) { kind = 'transfer'; classification = 'internal_transfer'; }
  if (rule) {
    if (rule.kind && !b.isInternalTransfer) kind = rule.kind;
    if (rule.classification) classification = rule.classification;
    if (rule.categoryId) categoryId = rule.categoryId;
  } else if (kind === 'expense') categoryId = mapBankCategory(b.bankCategory, categories);

  if (ambiguousDuplicate) reason = 'May duplicate an existing record. Several entries match this amount and date.';
  else if (kind === 'expense' && !categoryId) reason = 'No category rule matched.';
  else if (kind === 'income' && !rule) reason = 'Income needs a source: personal, EXTERMA, student finance or family.';

  return {
    accountId, date: b.date, amount: b.amount, description: b.description, kind, categoryId, classification, source: 'bank',
    externalId: b.externalId, merchant: b.merchant, pending: b.status === 'pending', bankCategory: b.bankCategory, incomeSource: kind === 'income' ? (b.merchant ?? b.description) : undefined,
    needsReview: reason ? true : undefined, reviewReason: reason,
  };
}

// ───────────── Balances ─────────────
/** First sync: choose the opening balance so the ledger equals the bank balance on the day of the sync. */
export function anchorOpening(reported: Pence, txnsSinceOpening: { amount: Pence }[]): Pence {
  return reported - txnsSinceOpening.reduce((s, t) => s + t.amount, 0);
}
/** Bank balance minus ledger balance. Zero means the ledger agrees with the bank. */
export function driftPence(account: Account, txns: Txn[], reported: Pence): Pence {
  return reported - accountBalance(account, txns.filter((t) => !t.deletedAt));
}

// ───────────── Windows and freshness ─────────────
export function syncWindow(opts: { today: string; lastSuccessDate: string | null; historyDays: number }): { from: string; to: string } {
  const floor = addDays(opts.today, -opts.historyDays);
  // Overlap by a week so pending items that settle later, and late-arriving items, are picked up.
  const from = opts.lastSuccessDate ? (addDays(opts.lastSuccessDate, -7) > floor ? addDays(opts.lastSuccessDate, -7) : floor) : floor;
  return { from, to: opts.today };
}
/** Splits a date range into chunks of at most `days` (inclusive start, exclusive end semantics are handled by the caller). */
export function chunkRange(from: string, to: string, days = 30): { from: string; to: string }[] {
  const out: { from: string; to: string }[] = []; let cur = from;
  while (cur <= to) { const end = addDays(cur, days); out.push({ from: cur, to: end < to ? end : to }); if (end >= to) break; cur = end; }
  return out;
}
export type Freshness = 'fresh' | 'stale' | 'old' | 'never';
export function freshness(lastSuccessAt: string | null | undefined, nowMs: number): Freshness {
  if (!lastSuccessAt) return 'never'; const h = (nowMs - Date.parse(lastSuccessAt)) / 3_600_000;
  return h < 6 ? 'fresh' : h < 48 ? 'stale' : 'old';
}
/** Days until consent lapses, or null when the provider has no expiry. */
export function consentDaysLeft(expiresAt: string | null | undefined, nowMs: number): number | null {
  if (!expiresAt) return null; return Math.ceil((Date.parse(expiresAt) - nowMs) / 86_400_000);
}
