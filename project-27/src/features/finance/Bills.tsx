import { useState } from 'react';
import { Check, Plus } from 'lucide-react';
import { Badge, Button, Card, CardHeader, CardSkeleton, EmptyState, ListRow, SectionTitle } from '@/ui/primitives';
import { useFinanceData } from './data';
import { ObligationSheet, RecurringSheet } from './forms';
import { dueItems, stepDate } from '@/domain/finance';
import { fmtMoney, sum } from '@/lib/money';
import { today, relDay, fmtDate } from '@/lib/dates';
import { patch } from '@/db/db';
import type { Obligation, Recurring } from '@/db/types';
import { useToast } from '@/ui/overlay';

export default function Bills() {
  const f = useFinanceData(); const toast = useToast();
  const [rec, setRec] = useState<{ open: boolean; editing: Recurring | null }>({ open: false, editing: null });
  const [obl, setObl] = useState<{ open: boolean; editing: Obligation | null }>({ open: false, editing: null });
  if (f.loading) return <CardSkeleton rows={5} />;
  const now = today();
  const upcoming = dueItems(f.recurring, f.obligations, f.positions, now, 30);
  const outTotal = sum(upcoming.filter((d) => d.direction === 'out').map((d) => d.amount));
  const paid = f.obligations.filter((o) => o.status === 'paid').sort((a, b) => (b.paidDate ?? '').localeCompare(a.paidDate ?? '')).slice(0, 5);

  async function markRecurringPaid(id: string) { const r = f.recurring.find((x) => x.id === id); if (!r) return; await patch('recurring', id, { nextDue: stepDate(r.nextDue, r.frequency) }); toast({ title: `${r.name} marked paid. Next due ${fmtDate(stepDate(r.nextDue, r.frequency))}.`, action: { label: 'Undo', onClick: () => patch('recurring', id, { nextDue: r.nextDue }) } }); }
  async function markObligation(o: Obligation) { await patch('obligations', o.id, { status: 'paid', paidDate: now }); toast({ title: 'Marked as paid', action: { label: 'Undo', onClick: () => patch('obligations', o.id, { status: 'due', paidDate: undefined }) } }); }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="Next 30 days" sub={`${fmtMoney(outTotal, { whole: true })} going out`} />
        {!upcoming.length ? <EmptyState title="Nothing due" body="Add recurring bills and one-off obligations such as tuition instalments, student finance payments or family responsibilities." /> : (
          <div className="divide-y divide-line">{upcoming.map((d) => (
            <ListRow key={d.id} title={d.title} sub={<span className={d.overdue ? 'text-danger' : ''}>{d.overdue ? 'Overdue · ' : ''}{relDay(d.date)} · {d.kind.replace('_', ' ')}</span>}
              right={<div className="flex items-center gap-2"><span className={`num text-sm font-medium ${d.direction === 'in' ? 'text-accent' : ''}`}>{d.direction === 'in' ? '+' : ''}{fmtMoney(d.amount)}</span>
                {d.source !== 'debt' && d.date <= now && <Button size="sm" variant="quiet" icon={<Check className="size-3.5" />} onClick={() => { if (d.source === 'recurring') markRecurringPaid(d.refId); else { const o = f.obligations.find((x) => x.id === d.refId); if (o) markObligation(o); } }}>Paid</Button>}</div>} />))}</div>)}
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card><CardHeader title="Recurring" sub="Bills, subscriptions, rent, regular income" action={<Button size="sm" icon={<Plus className="size-3.5" />} onClick={() => setRec({ open: true, editing: null })}>Add</Button>} />
          {!f.recurring.length ? <p className="text-[13px] text-ink-3">None yet.</p> : <div className="divide-y divide-line">{f.recurring.map((r) => <ListRow key={r.id} title={r.name} sub={`${r.frequency} · next ${fmtDate(r.nextDue)}`} right={<span className="num text-sm">{r.direction === 'in' ? '+' : ''}{fmtMoney(r.amount)}</span>} onClick={() => setRec({ open: true, editing: r })} />)}</div>}</Card>
        <Card><CardHeader title="One-off obligations" sub="Tuition, student finance, family, tax" action={<Button size="sm" icon={<Plus className="size-3.5" />} onClick={() => setObl({ open: true, editing: null })}>Add</Button>} />
          {!f.obligations.length ? <p className="text-[13px] text-ink-3">None yet.</p> : <div className="divide-y divide-line">{f.obligations.filter((o) => o.status === 'due').sort((a, b) => a.dueDate.localeCompare(b.dueDate)).map((o) => <ListRow key={o.id} title={o.title} sub={`${o.kind.replace('_', ' ')} · due ${fmtDate(o.dueDate)}`} right={<span className="num text-sm">{o.direction === 'in' ? '+' : ''}{fmtMoney(o.amount)}</span>} onClick={() => setObl({ open: true, editing: o })} />)}</div>}
          {paid.length > 0 && <><SectionTitle>Recently paid</SectionTitle>{paid.map((o) => <ListRow key={o.id} title={o.title} sub={`Paid ${fmtDate(o.paidDate)}`} right={<Badge tone="accent">Paid</Badge>} onClick={() => setObl({ open: true, editing: o })} />)}</>}</Card>
      </div>
      <RecurringSheet open={rec.open} editing={rec.editing} onClose={() => setRec({ open: false, editing: null })} />
      <ObligationSheet open={obl.open} editing={obl.editing} onClose={() => setObl({ open: false, editing: null })} />
    </div>
  );
}
