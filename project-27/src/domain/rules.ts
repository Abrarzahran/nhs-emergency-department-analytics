import type { Category, CategoryRule, Classification, Txn, TxnKind } from '@/db/types';

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

/** The longest matching enabled rule wins, so a specific rule beats a broad one. Ties go to the oldest rule. */
export function matchRule(rules: CategoryRule[], text: string): CategoryRule | null {
  const t = norm(text); let best: CategoryRule | null = null;
  for (const r of rules) {
    if (r.disabled || r.deletedAt || !r.pattern.trim()) continue;
    const p = norm(r.pattern);
    if (t.includes(p) && (!best || p.length > norm(best.pattern).length || (p.length === norm(best.pattern).length && r.createdAt < best.createdAt))) best = r;
  }
  return best;
}

/** Starling's own spending categories mapped to the default categories by name. Anything ambiguous is left for review, not guessed. */
const STARLING_MAP: Record<string, string> = {
  GROCERIES: 'Groceries', EATING_OUT: 'Eating out', TRANSPORT: 'Transport', BILLS_AND_SERVICES: 'Bills and utilities', ENTERTAINMENT: 'Entertainment',
  SHOPPING: 'Shopping', HOLIDAYS: 'Travel', CHARITY: 'Giving and charity', HEALTH: 'Health and fitness',
};
export function mapBankCategory(bankCategory: string | undefined, cats: Category[]): string | null {
  const name = bankCategory ? STARLING_MAP[bankCategory.toUpperCase()] : undefined; if (!name) return null;
  return cats.find((c) => !c.archived && !c.deletedAt && c.kind === 'expense' && c.name === name)?.id ?? null;
}

/** A short, stable pattern from a merchant or description: drops digits, reference noise and card suffixes. */
export function patternFor(text: string): string {
  return norm(text).replace(/\b\d[\d*x/-]*\b/g, ' ').replace(/[^a-z0-9&' ]+/g, ' ').replace(/\s+/g, ' ').trim().split(' ').slice(0, 3).join(' ');
}

/**
 * Learning from a manual correction. Proposes a rule only when the pattern is distinctive (3+ characters) and no existing rule already says
 * the same. It never edits existing rules or past transactions. The caller decides whether to store it, and stored rules can be disabled.
 */
export function learnRule(txn: Pick<Txn, 'description' | 'merchant'>, change: { categoryId?: string | null; kind?: TxnKind; classification?: Classification }, existing: CategoryRule[]): Omit<CategoryRule, 'id' | 'createdAt' | 'updatedAt'> | null {
  const pattern = patternFor(txn.merchant || txn.description);
  if (pattern.length < 3) return null;
  if (!change.categoryId && !change.kind && !change.classification) return null;
  const dup = existing.find((r) => !r.deletedAt && norm(r.pattern) === pattern && (r.categoryId ?? null) === (change.categoryId ?? r.categoryId) && (r.kind ?? null) === (change.kind ?? r.kind ?? null) && (r.classification ?? null) === (change.classification ?? r.classification ?? null));
  if (dup) return null;
  return { pattern, categoryId: change.categoryId ?? '', origin: 'learned', hits: 0, kind: change.kind, classification: change.classification };
}
