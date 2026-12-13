import { useMemo, useState } from 'react';
import { ArrowLeftRight, Plus, Search, Split } from 'lucide-react';
import { Badge, Button, Card, CardSkeleton, EmptyState, Segmented } from '@/ui/primitives';
import { Input, Select } from '@/ui/forms';
import { useFinanceData } from './data';
import { TxnSheet } from './forms';
import { fmtMoney, sum } from '@/lib/money';
import { fmtDayShort, monthKey, fmtMonthLong } from '@/lib/dates';
import type { Txn, TxnKind } from '@/db/types';
import { useOpenParam } from '@/hooks/useOpenParam';
import { cx } from '@/lib/cx';

const KIND_LABEL: Record<TxnKind, string> = { income: 'Income', expense: 'Expense', transfer: 'Transfer', drawing: 'EXTERMA drawing' };

export default function Transactions() {
  const { loading, accounts, txns, categories } = useFinanceData();
  const [editing, setEditing] = useState<Txn | null>(null);
  const [adding, setAdding] = useState(false);
  const [q, setQ] = useState(''); const [acc, setAcc] = useState(''); const [cat, setCat] = useState(''); const [kind, setKind] = useState<'all' | TxnKind>('all'); const [limit, setLimit] = useState(60);
  useOpenParam(txns.length ? txns : undefined, (t) => setEditing(t));
  const accName = useMemo(() => new Map(accounts.map((a) => [a.id, a.name])), [accounts]);
  const catName = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return txns.filter((t) => (!acc || t.accountId === acc) && (kind === 'all' || t.kind === kind) && (!cat || (cat === 'none' ? !t.categoryId && !t.splits?.length : t.categoryId === cat || t.splits?.some((x) => x.categoryId === cat)))
      && (!s || `${t.description} ${t.notes ?? ''} ${t.incomeSource ?? ''}`.toLowerCase().includes(s))).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  }, [txns, q, acc, cat, kind]);
  if (loading) return <CardSkeleton rows={6} />;
  const shown = filtered.slice(0, limit);
  const groups = new Map<string, Txn[]>();
  for (const t of shown) groups.set(monthKey(t.date), [...(groups.get(monthKey(t.date)) ?? []), t]);
  const totalIn = sum(filtered.filter((t) => t.kind === 'income' || t.kind === 'drawing').map((t) => t.amount));
  const totalOut = sum(filtered.filter((t) => t.kind === 'expense').map((t) => t.amount));

  return (
    <div className="space-y-4">
      <div className="flex flex-col md:flex-row gap-2.5">
        <div className="relative flex-1"><Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-ink-3" /><Input className="pl-9" placeholder="Search description or notes" aria-label="Search transactions" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <Select aria-label="Account" className="md:w-44" value={acc} onChange={(e) => setAcc(e.target.value)}><option value="">All accounts</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select>
        <Select aria-label="Category" className="md:w-44" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">All categories</option><option value="none">Uncategorised</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
        <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setAdding(true)} disabled={!accounts.length}>Add</Button>
      </div>
      <Segmented label="Type" value={kind} onChange={setKind} options={[{ value: 'all', label: 'All' }, { value: 'expense', label: 'Expenses' }, { value: 'income', label: 'Income' }, { value: 'transfer', label: 'Transfers' }, { value: 'drawing', label: 'Drawings' }]} />
      {!accounts.length ? <Card><EmptyState title="Add an account first" body="Transactions belong to an account." action={<Button variant="primary" to="/finance/accounts">Add account</Button>} /></Card>
        : !txns.length ? <Card><EmptyState title="No transactions yet" body="Add one by hand or import a bank CSV." action={<div className="flex gap-2"><Button variant="primary" onClick={() => setAdding(true)}>Add transaction</Button><Button to="/finance/import">Import CSV</Button></div>} /></Card>
        : !filtered.length ? <Card><EmptyState title="Nothing matches those filters" /></Card>
        : <>
          <p className="text-xs text-ink-3 num">{filtered.length} transactions · In {fmtMoney(totalIn)} · Out {fmtMoney(-totalOut)} (transfers excluded)</p>
          {[...groups.entries()].map(([mk, rows]) => (
            <Card key={mk} pad={false}>
              <div className="px-4 pt-3 pb-1 label">{fmtMonthLong(mk)}</div>
              <ul className="divide-y divide-line">{rows.map((t) => (
                <li key={t.id}><button type="button" onClick={() => setEditing(t)} className="w-full flex items-center gap-3 px-4 min-h-14 py-2 text-left hover:bg-surface-2 transition-colors">
                  <span className={cx('size-8 rounded-full grid place-items-center shrink-0', t.kind === 'transfer' ? 'bg-info-soft text-info' : t.amount > 0 ? 'bg-accent-soft text-accent' : 'bg-surface-3 text-ink-3')}>{t.kind === 'transfer' ? <ArrowLeftRight className="size-4" /> : t.splits?.length ? <Split className="size-4" /> : <span className="text-sm font-semibold">{t.amount > 0 ? '+' : '−'}</span>}</span>
                  <span className="min-w-0 flex-1"><span className="block text-sm truncate">{t.description}</span>
                    <span className="block text-xs text-ink-3 truncate">{fmtDayShort(t.date)} · {accName.get(t.accountId) ?? 'Unknown account'}{t.kind === 'transfer' ? ' · Transfer' : t.kind === 'drawing' ? ' · EXTERMA drawing' : t.splits?.length ? ' · Split' : ` · ${(t.categoryId && catName.get(t.categoryId)) || 'Uncategorised'}`}</span></span>
                  <span className={cx('num text-sm font-medium shrink-0', t.kind === 'transfer' ? 'text-ink-2' : t.amount > 0 ? 'text-accent' : 'text-ink')}>{fmtMoney(t.amount, { sign: true })}</span>
                </button></li>))}</ul>
            </Card>))}
          {filtered.length > limit && <div className="text-center"><Button onClick={() => setLimit(limit + 100)}>Show more ({filtered.length - limit} remaining)</Button></div>}
        </>}
      <TxnSheet open={adding || !!editing} editing={editing} onClose={() => { setAdding(false); setEditing(null); }} />
      {editing && <span className="sr-only">{KIND_LABEL[editing.kind]}</span>}
      {txns.some((t) => t.source === 'import') && <Badge tone="info">Includes imported transactions</Badge>}
    </div>
  );
}
