import type { Account, Category, Frequency, Obligation, Position, Recurring, Txn, Valuation } from '@/db/types';
import { addDays, addMonths, addMonthKey, monthEnd, monthKey, monthsBetween, today } from '@/lib/dates';
import { sum, type Pence } from '@/lib/money';
import type { ProjectionAssumptions } from './settings';

export const LIQUID_KINDS = new Set(['current', 'savings', 'cash']);

/** Transactions that belong to personal cash flow: own accounts only, never held-for-others or business-owned accounts. */
export function personalTxns(txns: Txn[], accounts: Account[]): Txn[] {
  const mine = new Set(accounts.filter((a) => a.ownership === 'mine').map((a) => a.id));
  return txns.filter((t) => mine.has(t.accountId));
}

/** Balance = opening balance + every transaction on or after the opening date (and on or before asOf). */
export function accountBalance(acc: Account, txns: Txn[], asOf?: string): Pence {
  let b = acc.openingBalance;
  for (const t of txns) {
    if (t.accountId !== acc.id) continue;
    if (t.date < acc.openingDate) continue;
    if (asOf && t.date > asOf) continue;
    b += t.amount;
  }
  return b;
}

/** Latest valuation on or before `asOf`. Falls back to the position's own value when it already existed. */
export function positionValueAt(p: Position, vals: Valuation[], asOf: string): Pence | null {
  let best: Valuation | null = null;
  for (const v of vals) if (v.positionId === p.id && v.date <= asOf && (!best || v.date >= best.date)) best = v;
  if (best) return best.amount;
  return p.valuationDate <= asOf ? p.amount : null;
}

export interface NetWorthBreakdown {
  total: Pence; cash: Pence; savings: Pence; investments: Pence; otherAssets: Pence; receivables: Pence; debts: Pence; held: Pence; businessAccounts: Pence;
}
export function netWorthAt(asOf: string, accounts: Account[], txns: Txn[], positions: Position[], vals: Valuation[], includeBusiness = false): NetWorthBreakdown {
  const r: NetWorthBreakdown = { total: 0, cash: 0, savings: 0, investments: 0, otherAssets: 0, receivables: 0, debts: 0, held: 0, businessAccounts: 0 };
  for (const a of accounts) {
    if (a.archived && !txns.some((t) => t.accountId === a.id)) continue;
    if (a.openingDate > asOf) continue;
    const bal = accountBalance(a, txns, asOf);
    if (a.ownership === 'held') continue; // someone else's money: never counted as mine
    if (a.ownership === 'business') { r.businessAccounts += bal; if (!includeBusiness) continue; }
    if (a.kind === 'savings') r.savings += bal;
    else if (a.kind === 'investment' || a.kind === 'pension') r.investments += bal;
    else if (a.kind === 'other') r.otherAssets += bal;
    else r.cash += bal;
  }
  for (const p of positions) {
    if (p.closed && p.valuationDate <= asOf && positionValueAt(p, vals, asOf) === 0) continue;
    const v = positionValueAt(p, vals, asOf);
    if (v === null) continue;
    if (p.kind === 'asset') r.otherAssets += v;
    else if (p.kind === 'receivable') r.receivables += v;
    else if (p.kind === 'debt') r.debts += v;
    else if (p.kind === 'held' && p.heldInPersonalAccount) r.held += v;
  }
  const incBusiness = includeBusiness ? 0 : 0;
  r.total = r.cash + r.savings + r.investments + r.otherAssets + r.receivables - r.debts - r.held + incBusiness;
  if (includeBusiness) r.total += 0; // business balance was already folded into the buckets above
  return r;
}

export interface NetWorthPoint { month: string; date: string; total: Pence; complete: boolean }
/** Month-end net worth series from the earliest tracked account. Includes only items that existed at each date. */
export function netWorthHistory(accounts: Account[], txns: Txn[], positions: Position[], vals: Valuation[], includeBusiness = false, now: string = today()): NetWorthPoint[] {
  const starts = [...accounts.filter((a) => a.ownership !== 'held').map((a) => a.openingDate), ...positions.map((p) => p.valuationDate)].filter(Boolean).sort();
  if (!starts.length) return [];
  const first = monthKey(starts[0]);
  const nowMk = monthKey(now);
  return monthsBetween(first, nowMk).map((mk) => {
    const date = mk === nowMk ? now : monthEnd(`${mk}-01`);
    return { month: mk, date, total: netWorthAt(date, accounts, txns, positions, vals, includeBusiness).total, complete: mk !== nowMk };
  });
}

export interface MonthFlow { month: string; income: Pence; expenses: Pence; net: Pence; savingsRate: number | null; txnCount: number }
export function monthlyFlow(txns: Txn[], accounts: Account[]): MonthFlow[] {
  const mine = personalTxns(txns, accounts);
  const map = new Map<string, MonthFlow>();
  for (const t of mine) {
    if (t.kind === 'transfer') continue;
    const mk = monthKey(t.date);
    const m = map.get(mk) ?? { month: mk, income: 0, expenses: 0, net: 0, savingsRate: null, txnCount: 0 };
    if (t.kind === 'income' || t.kind === 'drawing') m.income += t.amount;
    else m.expenses += -t.amount;
    m.txnCount++;
    map.set(mk, m);
  }
  const out = [...map.values()].sort((a, b) => a.month.localeCompare(b.month));
  for (const m of out) { m.net = m.income - m.expenses; m.savingsRate = m.income > 0 ? ((m.income - m.expenses) / m.income) * 100 : null; }
  return out;
}
export function flowForMonth(txns: Txn[], accounts: Account[], mk: string): MonthFlow {
  return monthlyFlow(txns, accounts).find((m) => m.month === mk) ?? { month: mk, income: 0, expenses: 0, net: 0, savingsRate: null, txnCount: 0 };
}

/** Expense totals by category for a month key (or all months when undefined). Splits are honoured. Refunds reduce spend. */
export function spendingByCategory(txns: Txn[], accounts: Account[], cats: Category[], mk?: string): { id: string; name: string; amount: Pence }[] {
  const names = new Map(cats.map((c) => [c.id, c.name]));
  const totals = new Map<string, Pence>();
  for (const t of personalTxns(txns, accounts)) {
    if (t.kind !== 'expense') continue;
    if (mk && monthKey(t.date) !== mk) continue;
    const parts = t.splits?.length ? t.splits : [{ categoryId: t.categoryId ?? null, amount: t.amount }];
    for (const p of parts) {
      const id = p.categoryId ?? 'uncategorised';
      totals.set(id, (totals.get(id) ?? 0) + -p.amount);
    }
  }
  return [...totals.entries()].map(([id, amount]) => ({ id, name: id === 'uncategorised' ? 'Uncategorised' : names.get(id) ?? 'Unknown', amount })).filter((x) => x.amount !== 0).sort((a, b) => b.amount - a.amount);
}

export function incomeBySource(txns: Txn[], accounts: Account[], mk?: string): { source: string; amount: Pence }[] {
  const m = new Map<string, Pence>();
  for (const t of personalTxns(txns, accounts)) {
    if (t.kind !== 'income' && t.kind !== 'drawing') continue;
    if (mk && monthKey(t.date) !== mk) continue;
    const s = t.kind === 'drawing' ? 'EXTERMA drawings' : t.incomeSource?.trim() || 'Other income';
    m.set(s, (m.get(s) ?? 0) + t.amount);
  }
  return [...m.entries()].map(([source, amount]) => ({ source, amount })).sort((a, b) => b.amount - a.amount);
}

export function splitsValid(amount: Pence, splits: { amount: Pence }[]): boolean {
  return sum(splits.map((s) => s.amount)) === amount;
}

/** Average monthly expenses over the last N complete months that have data. Null if there is no data. */
export function avgMonthlyExpenses(txns: Txn[], accounts: Account[], n = 3, now: string = today(), essentialIds?: Set<string>): { value: Pence; months: number } | null {
  const nowMk = monthKey(now);
  let flows = monthlyFlow(txns, accounts).filter((m) => m.month < nowMk && m.txnCount > 0);
  flows = flows.slice(-n);
  if (!flows.length) return null;
  if (essentialIds && essentialIds.size) {
    const mine = personalTxns(txns, accounts);
    const per = flows.map((f) => sum(mine.filter((t) => t.kind === 'expense' && monthKey(t.date) === f.month).flatMap((t) => (t.splits?.length ? t.splits : [{ categoryId: t.categoryId, amount: t.amount }])).filter((p) => p.categoryId && essentialIds.has(p.categoryId)).map((p) => -p.amount)));
    return { value: Math.round(sum(per) / flows.length), months: flows.length };
  }
  return { value: Math.round(sum(flows.map((f) => f.expenses)) / flows.length), months: flows.length };
}

export function liquidCash(accounts: Account[], txns: Txn[], asOf?: string): Pence {
  return sum(accounts.filter((a) => a.ownership === 'mine' && LIQUID_KINDS.has(a.kind) && !a.archived).map((a) => accountBalance(a, txns, asOf)));
}
export function runwayMonths(accounts: Account[], txns: Txn[], now: string = today()): number | null {
  const avg = avgMonthlyExpenses(txns, accounts, 3, now);
  if (!avg || avg.value <= 0) return null;
  return Math.max(0, liquidCash(accounts, txns)) / avg.value;
}

// ───────────── Recurring / due items ─────────────
export function stepDate(d: string, f: Frequency): string {
  switch (f) {
    case 'weekly': return addDays(d, 7);
    case 'fortnightly': return addDays(d, 14);
    case 'monthly': return addMonths(d, 1);
    case 'quarterly': return addMonths(d, 3);
    case 'yearly': return addMonths(d, 12);
  }
}
/** Day-of-month drift is avoided by stepping from the anchor, not from the previous clamped date. */
export function occurrences(r: Recurring, from: string, to: string): string[] {
  if (!r.active) return [];
  const out: string[] = [];
  const stepFrom = (i: number): string => {
    if (r.frequency === 'monthly') return addMonths(r.nextDue, i);
    if (r.frequency === 'quarterly') return addMonths(r.nextDue, i * 3);
    if (r.frequency === 'yearly') return addMonths(r.nextDue, i * 12);
    return addDays(r.nextDue, i * (r.frequency === 'weekly' ? 7 : 14));
  };
  for (let i = 0; i < 400; i++) {
    const d = stepFrom(i);
    if (d > to) break;
    if (r.endDate && d > r.endDate) break;
    if (d >= from) out.push(d);
  }
  return out;
}
export interface DueItem { id: string; title: string; date: string; amount: Pence; direction: 'out' | 'in'; source: 'recurring' | 'obligation' | 'debt'; overdue: boolean; refId: string; kind: string }
export function dueItems(recurring: Recurring[], obligations: Obligation[], positions: Position[], now: string = today(), horizonDays = 30): DueItem[] {
  const to = addDays(now, horizonDays);
  const items: DueItem[] = [];
  for (const r of recurring) {
    if (!r.active) continue;
    if (r.nextDue < now && (!r.endDate || r.nextDue <= r.endDate)) items.push({ id: `rec-${r.id}-${r.nextDue}`, title: r.name, date: r.nextDue, amount: r.amount, direction: r.direction, source: 'recurring', overdue: true, refId: r.id, kind: r.kind });
    for (const d of occurrences(r, now, to)) items.push({ id: `rec-${r.id}-${d}`, title: r.name, date: d, amount: r.amount, direction: r.direction, source: 'recurring', overdue: false, refId: r.id, kind: r.kind });
  }
  for (const o of obligations) {
    if (o.status === 'paid') continue;
    if (o.dueDate <= to) items.push({ id: `obl-${o.id}`, title: o.title, date: o.dueDate, amount: o.amount, direction: o.direction, source: 'obligation', overdue: o.dueDate < now, refId: o.id, kind: o.kind });
  }
  for (const p of positions) {
    if (p.kind === 'debt' && p.dueDate && !p.closed && p.dueDate <= to) items.push({ id: `debt-${p.id}`, title: `${p.name} payment`, date: p.dueDate, amount: p.amount, direction: 'out', source: 'debt', overdue: p.dueDate < now, refId: p.id, kind: 'debt' });
  }
  return items.sort((a, b) => a.date.localeCompare(b.date));
}

// ───────────── Projection (always labelled as a projection in the UI) ─────────────
export interface ProjectionPoint { month: string; value: Pence }
export function projectNetWorth(startNetWorth: Pence, a: ProjectionAssumptions, fromMonth: string, toMonth: string): ProjectionPoint[] {
  const out: ProjectionPoint[] = [];
  let nw = startNetWorth;
  let saving = a.monthlySaving;
  const mr = a.annualReturnPct / 100 / 12;
  const g = Math.pow(1 + a.monthlySavingGrowthPct / 100, 1 / 12) - 1;
  for (const mk of monthsBetween(fromMonth, toMonth)) {
    out.push({ month: mk, value: Math.round(nw) });
    nw = nw * (1 + mr) + saving;
    saving = saving * (1 + g);
  }
  return out;
}
/** Monthly saving required to reach a target from a start, assuming constant saving and the given return. */
export function requiredMonthlySaving(start: Pence, target: Pence, annualReturnPct: number, months: number): Pence | null {
  if (months <= 0) return null;
  const r = annualReturnPct / 100 / 12;
  const growth = Math.pow(1 + r, months);
  const need = target - start * growth;
  if (need <= 0) return 0;
  const factor = r === 0 ? months : (growth - 1) / r;
  return Math.round(need / factor);
}
export const nextMonthKey = (mk: string): string => addMonthKey(mk, 1);
