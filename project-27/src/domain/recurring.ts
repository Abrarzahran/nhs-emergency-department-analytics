import type { Account, Recurring, Txn, Frequency } from '@/db/types';
import { diffDays, addDays } from '@/lib/dates';
import { personalTxns, stepDate } from './finance';
import { patternFor } from './rules';
import type { Pence } from '@/lib/money';

export interface DetectedRecurring {
  key: string; label: string; frequency: Frequency; typicalAmount: Pence; count: number; lastDate: string; nextDue: string;
  /** Amounts vary by more than 10% (energy, phone usage). Still recurring, but not a fixed subscription. */
  variable: boolean; annualCost: Pence; tracked: boolean;
}
const BANDS: [Frequency, number, number][] = [['weekly', 6, 8], ['fortnightly', 13, 15], ['monthly', 27, 34], ['quarterly', 85, 96], ['yearly', 355, 376]];
const PER_YEAR: Record<Frequency, number> = { weekly: 52, fortnightly: 26, monthly: 12, quarterly: 4, yearly: 1 };
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/**
 * Looks for payments that repeat on a steady rhythm. It needs at least 3 occurrences and says "Estimate": a pattern in past data is not a commitment.
 * Pending items, transfers and drawings are ignored. Nothing is added to Bills until a person chooses to.
 */
export function detectRecurring(txns: Txn[], accounts: Account[], tracked: Recurring[] = []): DetectedRecurring[] {
  const groups = new Map<string, Txn[]>();
  for (const t of personalTxns(txns, accounts)) {
    if (t.deletedAt || t.pending || t.kind !== 'expense' || t.amount >= 0) continue;
    const key = patternFor(t.merchant || t.description); if (key.length < 3) continue;
    (groups.get(key) ?? groups.set(key, []).get(key)!).push(t);
  }
  const trackedKeys = new Set(tracked.filter((r) => !r.deletedAt).map((r) => patternFor(r.name)));
  const out: DetectedRecurring[] = [];
  for (const [key, list] of groups) {
    if (list.length < 3) continue;
    const sorted = [...list].sort((a, b) => a.date.localeCompare(b.date));
    const gaps = sorted.slice(1).map((t, i) => diffDays(sorted[i].date, t.date)).filter((g) => g > 0);
    if (gaps.length < 2) continue;
    const med = median(gaps); const band = BANDS.find(([, lo, hi]) => med >= lo && med <= hi); if (!band) continue;
    const inBand = gaps.filter((g) => g >= band[1] - 2 && g <= band[2] + 2).length / gaps.length; if (inBand < 0.7) continue;
    const amounts = sorted.map((t) => -t.amount); const typical = Math.round(median(amounts));
    const variable = amounts.some((a) => Math.abs(a - typical) > typical * 0.1);
    const last = sorted[sorted.length - 1];
    out.push({ key, label: last.merchant || last.description, frequency: band[0], typicalAmount: typical, count: sorted.length, lastDate: last.date, nextDue: stepDate(last.date, band[0]), variable, annualCost: typical * PER_YEAR[band[0]], tracked: trackedKeys.has(key) });
  }
  return out.sort((a, b) => b.annualCost - a.annualCost);
}
export const upcomingFromDetected = (d: DetectedRecurring[], from: string, days: number) => d.filter((x) => !x.tracked && x.nextDue >= from && x.nextDue <= addDays(from, days));
