import { Check, Inbox, Link2, X } from 'lucide-react';
import { Badge, Button, Card, CardHeader, EmptyState, PageHeader } from '@/ui/primitives';
import { Select } from '@/ui/forms';
import { useToast } from '@/ui/overlay';
import { useRows } from '@/hooks/data';
import { dismissReviewItem, useReviewItems } from '@/hooks/useReview';
import { db, create, patch, alive } from '@/db/db';
import { learnRule } from '@/domain/rules';
import { detectRecurring } from '@/domain/recurring';
import type { Classification, Txn } from '@/db/types';
import type { ReviewItem, ReviewKind } from '@/domain/review';
import { fmtMoney } from '@/lib/money';
import { fmtDayShort, uid } from '@/lib/dates';
import { useMemo, useState } from 'react';

const LABEL: Record<ReviewKind, string> = { needs_category: 'Needs a category', needs_income_source: 'Income source', possible_duplicate: 'Possible duplicate', possible_transfer: 'Possible transfer', exterma_match: 'EXTERMA match', balance_drift: 'Balance mismatch' };
const INCOME_CLASSES: [Classification, string][] = [['personal_income', 'Personal income'], ['exterma_income', 'EXTERMA income'], ['student_finance', 'Student finance'], ['family_contribution', 'Family contribution'], ['owed_to_me', 'Money owed to me, repaid'], ['held_for_others', 'Held for someone else']];

export default function Review() {
  const items = useReviewItems(); const cats = useRows('categories'); const txns = useRows('txns'); const accounts = useRows('accounts'); const recurring = useRows('recurring');
  const toast = useToast();
  const byId = useMemo(() => new Map((txns ?? []).map((t) => [t.id, t])), [txns]);
  const expenseCats = alive(cats ?? []).filter((c) => c.kind === 'expense' && !c.archived);
  const detected = useMemo(() => detectRecurring(txns ?? [], accounts ?? [], recurring ?? []), [txns, accounts, recurring]);

  async function setCategory(t: Txn, categoryId: string) {
    await patch('txns', t.id, { categoryId, userConfirmed: true, needsReview: false, reviewReason: null });
    const rule = learnRule(t, { categoryId }, await db.categoryRules.toArray());
    toast(rule ? { title: 'Categorised', action: { label: `Always file “${rule.pattern}” here`, onClick: async () => { await create('categoryRules', rule); toast({ title: 'Rule added' }); } } } : { title: 'Categorised' });
  }
  async function setClass(t: Txn, classification: Classification) {
    const kind = classification === 'exterma_income' || classification === 'personal_income' || classification === 'student_finance' || classification === 'family_contribution' ? 'income' : t.kind;
    await patch('txns', t.id, { classification, kind, userConfirmed: true, needsReview: false, reviewReason: null, incomeSource: classification === 'exterma_income' ? 'EXTERMA' : classification === 'student_finance' ? 'Student finance' : classification === 'family_contribution' ? 'Family' : t.incomeSource });
    const rule = learnRule(t, { classification }, await db.categoryRules.toArray());
    toast(rule ? { title: 'Saved', action: { label: `Always treat “${rule.pattern}” this way`, onClick: async () => { await create('categoryRules', { ...rule, categoryId: '' }); toast({ title: 'Rule added' }); } } } : { title: 'Saved' });
  }
  async function pairTransfer(a: Txn, b: Txn) {
    const gid = uid(); await db.transaction('rw', db.txns, async () => { for (const t of [a, b]) await patch('txns', t.id, { kind: 'transfer', classification: 'internal_transfer', transferGroupId: gid, categoryId: null, userConfirmed: true, needsReview: false, reviewReason: null }); });
    toast({ title: 'Marked as a transfer. No longer counted as spend or income.', tone: 'good' });
  }
  async function linkPayment(t: Txn, paymentId: string) {
    await patch('txns', t.id, { matchedPaymentId: paymentId, classification: 'exterma_income', incomeSource: 'EXTERMA', userConfirmed: true, needsReview: false, reviewReason: null });
    toast({ title: 'Linked to the EXTERMA payment', tone: 'good' });
  }

  return (<>
    <PageHeader title="Review" sub="Suggestions from automation. Nothing here changes your records until you confirm it." back="/finance" />
    {!items ? null : items.length === 0 ? <Card><EmptyState icon={<Inbox className="size-5" />} title="Nothing to review" body="Uncertain bank transactions, possible transfers and possible duplicates show up here." /></Card> :
      <div className="space-y-3">{items.map((i) => <ItemCard key={i.id} i={i} />)}</div>}
    <Card className="mt-6"><CardHeader title="Detected recurring payments" sub="Patterns in your past spending. Estimates, not commitments." />
      {detected.length === 0 ? <p className="text-[13px] text-ink-3">Needs at least three payments on a steady rhythm.</p> : <ul className="divide-y divide-line">{detected.slice(0, 12).map((d) => <li key={d.key} className="py-2.5 flex items-center gap-3 text-sm"><span className="flex-1 min-w-0"><span className="block truncate">{d.label}</span><span className="block text-xs text-ink-3">{d.frequency}, {d.count} payments, next around {fmtDayShort(d.nextDue)}{d.variable ? ', amount varies' : ''}</span></span><span className="text-right"><span className="num block">{fmtMoney(d.typicalAmount)}</span><span className="text-xs text-ink-3">{fmtMoney(d.annualCost, { whole: true })} / yr</span></span>
        {d.tracked ? <Badge>In Bills</Badge> : <Button size="sm" onClick={async () => { await create('recurring', { name: d.label, amount: d.typicalAmount, direction: 'out', frequency: d.frequency, nextDue: d.nextDue, kind: 'subscription', active: true } as any); toast({ title: 'Added to Bills and dues', tone: 'good' }); }}>Track</Button>}</li>)}</ul>}</Card>
  </>);

  function ItemCard({ i }: { i: ReviewItem }) {
    const t = i.txnId ? byId.get(i.txnId) : undefined; const o = i.otherTxnId ? byId.get(i.otherTxnId) : undefined; const [pick, setPick] = useState('');
    return (<Card><div className="flex items-start gap-3"><div className="flex-1 min-w-0"><div className="flex flex-wrap items-center gap-2 mb-0.5"><Badge tone={i.kind === 'balance_drift' ? 'warn' : 'info'}>{LABEL[i.kind]}</Badge>{i.date && <span className="text-xs text-ink-3">{fmtDayShort(i.date)}</span>}</div><div className="text-sm font-medium truncate">{i.title}</div><p className="text-[13px] text-ink-3 mt-0.5">{i.detail}</p></div><div className={`num text-sm font-semibold ${i.amount < 0 ? '' : 'text-accent'}`}>{fmtMoney(i.amount)}</div></div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {t && i.kind === 'needs_category' && <><Select aria-label="Category" className="h-9 w-auto text-[13px]" value={pick} onChange={(e) => setPick(e.target.value)}><option value="">Choose category</option>{expenseCats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select><Button size="sm" variant="primary" disabled={!pick} icon={<Check className="size-3.5" />} onClick={() => setCategory(t, pick)}>Confirm</Button></>}
        {t && i.kind === 'needs_income_source' && <><Select aria-label="Income type" className="h-9 w-auto text-[13px]" value={pick} onChange={(e) => setPick(e.target.value)}><option value="">What is this?</option>{INCOME_CLASSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select><Button size="sm" variant="primary" disabled={!pick} icon={<Check className="size-3.5" />} onClick={() => setClass(t, pick as Classification)}>Confirm</Button></>}
        {t && i.kind === 'possible_duplicate' && <><Button size="sm" onClick={async () => { await patch('txns', t.id, { userConfirmed: true, needsReview: false, reviewReason: null }); }}>It is a separate transaction</Button><Button size="sm" variant="danger" onClick={async () => { await patch('txns', t.id, { deletedAt: new Date().toISOString() }); toast({ title: 'Moved to Trash' }); }}>Remove this copy</Button></>}
        {t && o && i.kind === 'possible_transfer' && <Button size="sm" variant="primary" icon={<Link2 className="size-3.5" />} onClick={() => pairTransfer(t, o)}>Yes, it is a transfer</Button>}
        {t && i.paymentId && i.kind === 'exterma_match' && <Button size="sm" variant="primary" icon={<Link2 className="size-3.5" />} onClick={() => linkPayment(t, i.paymentId!)}>Link to EXTERMA payment</Button>}
        {i.kind === 'balance_drift' && <Button size="sm" to="/finance/connected">Open connected accounts</Button>}
        <Button size="sm" variant="ghost" icon={<X className="size-3.5" />} onClick={() => dismissReviewItem(i.id)}>Not now</Button>
      </div></Card>);
  }
}
