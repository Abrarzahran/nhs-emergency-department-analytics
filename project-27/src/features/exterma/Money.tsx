import { useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { Badge, Button, Card, CardHeader, CardSkeleton, EmptyState, ListRow, Stat } from '@/ui/primitives';
import { MoneyBars, RankedBars } from '@/ui/charts';
import { ChipSelect, DateInput, Field, Input, MoneyInput, Select, Toggle, useDraft } from '@/ui/forms';
import { Sheet, useConfirm, useToast } from '@/ui/overlay';
import { useBizData, useMask, CHANNELS } from './data';
import { create, patch, remove } from '@/db/db';
import type { BizExpense, BizExpenseCategory } from '@/db/types';
import { fmtMoney, sum, type Pence } from '@/lib/money';
import { fmtDate, fmtMonth, today } from '@/lib/dates';
import { jobOutstanding, monthSeries, paidFor, isCovered } from '@/domain/exterma';

const CATS: BizExpenseCategory[] = ['materials', 'equipment', 'marketing', 'insurance', 'vehicle', 'software', 'training', 'professional', 'other'];

export function BizExpenseSheet({ open, onClose, editing }: { open: boolean; onClose: () => void; editing?: BizExpense | null }) {
  const toast = useToast(); const confirm = useConfirm();
  const [d, set, setD] = useDraft({ date: today(), amount: null as Pence | null, category: 'materials' as BizExpenseCategory, supplier: '', description: '', channel: '', stock: false });
  const [err, setErr] = useState('');
  useEffect(() => { if (open) { setErr(''); setD(editing ? { date: editing.date, amount: editing.amount, category: editing.category, supplier: editing.supplier ?? '', description: editing.description ?? '', channel: editing.channel ?? '', stock: !!editing.stock } : { date: today(), amount: null, category: 'materials', supplier: '', description: '', channel: '', stock: false }); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing?.id]);
  async function save() {
    if (!d.amount || d.amount <= 0) { setErr('Enter an amount above £0.00.'); return; }
    const row = { date: d.date, amount: d.amount, category: d.category, supplier: d.supplier.trim() || undefined, description: d.description.trim() || undefined, channel: d.category === 'marketing' ? d.channel || undefined : undefined, stock: d.category === 'materials' || d.category === 'equipment' ? d.stock : undefined };
    if (editing) await patch('bizExpenses', editing.id, row); else await create('bizExpenses', row);
    toast({ title: 'EXTERMA expense saved' }); onClose();
  }
  return (
    <Sheet open={open} onClose={onClose} title={editing ? 'Edit EXTERMA expense' : 'Add EXTERMA expense'} footer={<>{editing && <Button variant="danger" onClick={async () => { if (await confirm({ title: 'Delete expense?', danger: true, confirmLabel: 'Delete' })) { await remove('bizExpenses', editing.id); onClose(); } }}>Delete</Button>}<div className="flex-1" /><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
      <div className="space-y-4 pb-2">
        <div className="grid grid-cols-2 gap-3"><Field label="Amount" error={err}><MoneyInput value={d.amount} onChange={(v) => set('amount', v)} /></Field><Field label="Date"><DateInput value={d.date} onChange={(e) => set('date', e.target.value)} /></Field></div>
        <Field label="Category"><Select value={d.category} onChange={(e) => set('category', e.target.value as BizExpenseCategory)}>{CATS.map((c) => <option key={c} value={c}>{c[0].toUpperCase() + c.slice(1)}</option>)}</Select></Field>
        {d.category === 'marketing' && <Field label="Channel" hint="Links spend to customers from the same channel for return on marketing."><Select value={d.channel} onChange={(e) => set('channel', e.target.value)}><option value="">Choose channel</option>{CHANNELS.map((c) => <option key={c}>{c}</option>)}</Select></Field>}
        <div className="grid grid-cols-2 gap-3"><Field label="Supplier"><Input value={d.supplier} onChange={(e) => set('supplier', e.target.value)} /></Field><Field label="Description"><Input value={d.description} onChange={(e) => set('description', e.target.value)} /></Field></div>
        {(d.category === 'materials' || d.category === 'equipment') && <Toggle checked={d.stock} onChange={(v) => set('stock', v)} label="Stock or equipment purchase" />}
        <p className="text-xs text-ink-3">Personal spending on your own card is a personal transaction unless you intend to claim it as a business cost. Check with an accountant or HMRC guidance for what is allowable.</p>
      </div>
    </Sheet>
  );
}

export function PaymentSheet({ jobId, onClose }: { jobId: string | null; onClose: () => void }) {
  const { data } = useBizData(); const toast = useToast();
  const job = data.jobs.find((j) => j.id === jobId);
  const [amount, setAmount] = useState<Pence | null>(null); const [date, setDate] = useState(today()); const [method, setMethod] = useState<'bank' | 'cash' | 'card' | 'other'>('bank'); const [err, setErr] = useState('');
  useEffect(() => { if (job) { setAmount(jobOutstanding(job, data.payments)); setDate(today()); setErr(''); } }, [jobId]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!job) return <Sheet open={false} onClose={onClose} title="Record payment">{null}</Sheet>;
  const due = jobOutstanding(job, data.payments);
  async function save() {
    if (!amount || amount <= 0) { setErr('Enter an amount.'); return; }
    if (amount > due) { setErr(`That is more than the ${fmtMoney(due)} outstanding.`); return; }
    await create('bizPayments', { jobId: job!.id, date, amount, method }); toast({ title: 'Payment recorded' }); onClose();
  }
  return (
    <Sheet open onClose={onClose} title="Record payment" footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
      <div className="space-y-4 pb-2"><p className="text-sm text-ink-2">{job.treatment} · {fmtDate(job.date)} · {fmtMoney(job.price)} · outstanding <b className="num">{fmtMoney(due)}</b></p>
        <div className="grid grid-cols-2 gap-3"><Field label="Amount received" error={err}><MoneyInput value={amount} onChange={setAmount} /></Field><Field label="Date"><DateInput value={date} onChange={(e) => setDate(e.target.value)} /></Field></div>
        <ChipSelect label="Method" value={method} onChange={setMethod} options={[{ value: 'bank', label: 'Bank' }, { value: 'cash', label: 'Cash' }, { value: 'card', label: 'Card' }, { value: 'other', label: 'Other' }]} />
        <p className="text-xs text-ink-3">If this money is moved into a personal account later, record that as an EXTERMA drawing in Finance. It is not counted as revenue again.</p></div>
    </Sheet>
  );
}

export default function Money() {
  const { loading, data } = useBizData(); const mask = useMask();
  const [exp, setExp] = useState<{ open: boolean; editing: BizExpense | null }>({ open: false, editing: null }); const [pay, setPay] = useState<string | null>(null);
  const series = useMemo(() => monthSeries(data), [data]);
  const unpaid = useMemo(() => data.jobs.filter((j) => j.status === 'completed' && !isCovered(j.date, data.snapshots) && jobOutstanding(j, data.payments) > 0).sort((a, b) => a.date.localeCompare(b.date)), [data]);
  const cust = new Map(data.customers.map((c) => [c.id, c.name]));
  const cat = useMemo(() => { const m = new Map<string, number>(); data.expenses.filter((e) => !isCovered(e.date, data.snapshots)).forEach((e) => m.set(e.category, (m.get(e.category) ?? 0) + e.amount)); return [...m.entries()].map(([name, value]) => ({ name: name[0].toUpperCase() + name.slice(1), value })).sort((a, b) => b.value - a.value); }, [data]);
  if (loading) return <CardSkeleton rows={5} />;
  const snapOut = sum(data.snapshots.map((s) => s.outstanding ?? 0));
  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-3">
        <Card><Stat label="Outstanding (ledger)" value={fmtMoney(sum(unpaid.map((j) => jobOutstanding(j, data.payments))))} sub={`${unpaid.length} unpaid ${unpaid.length === 1 ? 'job' : 'jobs'}`} prov="calculated" /></Card>
        <Card><Stat label="Outstanding (snapshot)" value={snapOut ? fmtMoney(snapOut) : 'None'} sub={snapOut ? 'Reported figure, no underlying invoices' : undefined} prov={snapOut ? 'historical' : undefined} /></Card>
        <Card><Stat label="Expenses (ledger)" value={fmtMoney(sum(data.expenses.filter((e) => !isCovered(e.date, data.snapshots)).map((e) => e.amount)))} prov="calculated" /></Card>
      </div>
      <Card><CardHeader title="Revenue and expenses by month" sub="Months with snapshot spending use an allocated estimate" />
        {series.length === 0 ? <EmptyState title="No data yet" /> : <MoneyBars label="EXTERMA revenue and expenses by month" data={series.map((m) => ({ x: fmtMonth(m.month), Revenue: m.revenue, Expenses: m.expenses }))} series={[{ key: 'Revenue', label: 'Revenue' }, { key: 'Expenses', label: 'Expenses', color: 'var(--c2)' }]} />}</Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card><CardHeader title="Awaiting payment" />
          {!unpaid.length ? <p className="text-[13px] text-ink-3">No unpaid jobs in the ledger.</p> : <div className="divide-y divide-line">{unpaid.map((j) => { const od = Math.floor((Date.parse(today()) - Date.parse(j.date)) / 86400000); return <ListRow key={j.id} title={`${j.treatment}${j.customerId ? ` · ${mask(cust.get(j.customerId))}` : ''}`} sub={`${fmtDate(j.date)} · ${od} days ago · paid ${fmtMoney(paidFor(j.id, data.payments))}`} right={<div className="flex items-center gap-2"><span className="num text-sm text-warn">{fmtMoney(jobOutstanding(j, data.payments))}</span><Button size="sm" onClick={() => setPay(j.id)}>Paid</Button></div>} />; })}</div>}</Card>
        <Card><CardHeader title="Expenses" action={<Button size="sm" icon={<Plus className="size-3.5" />} onClick={() => setExp({ open: true, editing: null })}>Add</Button>} />
          {cat.length > 0 && <div className="mb-4"><RankedBars rows={cat} format={(v) => fmtMoney(v)} /></div>}
          {!data.expenses.length ? <p className="text-[13px] text-ink-3">No expenses recorded.</p> : <div className="divide-y divide-line">{[...data.expenses].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 12).map((e) => <ListRow key={e.id} title={e.description || e.supplier || e.category} sub={`${fmtDate(e.date)} · ${e.category}${isCovered(e.date, data.snapshots) ? ' · covered by snapshot' : ''}`} right={<span className="num text-sm">{fmtMoney(e.amount)}</span>} onClick={() => setExp({ open: true, editing: e })} />)}</div>}</Card>
      </div>
      {data.payments.length > 0 && <Badge tone="neutral">{data.payments.length} payments recorded</Badge>}
      <BizExpenseSheet open={exp.open} editing={exp.editing} onClose={() => setExp({ open: false, editing: null })} />
      <PaymentSheet jobId={pay} onClose={() => setPay(null)} />
    </div>
  );
}
