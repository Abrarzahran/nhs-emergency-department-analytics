import { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, FileText } from 'lucide-react';
import { Badge, Button, Card, CardSkeleton, EmptyState, Segmented } from '@/ui/primitives';
import { ChipSelect, DateInput, Field, Input, MoneyInput, NumberInput, Select, Textarea, Toggle, useDraft } from '@/ui/forms';
import { Sheet, useConfirm, useToast } from '@/ui/overlay';
import { useBizData, useMask, TREATMENTS, CHANNELS } from './data';
import { create, patch, remove } from '@/db/db';
import type { Customer, Job } from '@/db/types';
import { fmtMoney, type Pence } from '@/lib/money';
import { fmtDayShort, today } from '@/lib/dates';
import { jobOutstanding, paidFor, isCovered } from '@/domain/exterma';
import { useOpenParam } from '@/hooks/useOpenParam';

interface Draft {
  date: string; status: Job['status']; customerId: string; newName: string; newPhone: string; newSource: string; propertyId: string; newAddress: string; newPostcode: string;
  treatment: string; price: Pence | null; materialsCost: Pence | null; travelCost: Pence | null; hours: number | null; ownerRequired: boolean; technician: string; notes: string;
  findings: string; rtreatment: string; products: string; recommendations: string; followUpDate: string; paidAmount: Pence | null; paidDate: string;
}
const blank = (): Draft => ({ date: today(), status: 'completed', customerId: '', newName: '', newPhone: '', newSource: '', propertyId: '', newAddress: '', newPostcode: '', treatment: '', price: null, materialsCost: null, travelCost: null, hours: null, ownerRequired: true, technician: '', notes: '', findings: '', rtreatment: '', products: '', recommendations: '', followUpDate: '', paidAmount: null, paidDate: today() });

export function JobSheet({ open, onClose, editing }: { open: boolean; onClose: () => void; editing?: Job | null }) {
  const { data } = useBizData(); const toast = useToast(); const confirm = useConfirm(); const mask = useMask();
  const [d, set, setD] = useDraft<Draft>(blank);
  const [err, setErr] = useState<Record<string, string>>({});
  const [showReport, setShowReport] = useState(false);
  useEffect(() => {
    if (!open) return; setErr({});
    if (editing) {
      setD({ ...blank(), date: editing.date, status: editing.status, customerId: editing.customerId ?? '', propertyId: editing.propertyId ?? '', treatment: editing.treatment, price: editing.price, materialsCost: editing.materialsCost, travelCost: editing.travelCost, hours: editing.hours || null,
        ownerRequired: editing.ownerRequired, technician: editing.technician ?? '', notes: editing.notes ?? '', findings: editing.report?.findings ?? '', rtreatment: editing.report?.treatment ?? '', products: editing.report?.products ?? '', recommendations: editing.report?.recommendations ?? '', followUpDate: editing.report?.followUpDate ?? '' });
      setShowReport(!!editing.report);
    } else { setD(blank()); setShowReport(false); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing?.id]);
  const props = data.properties.filter((p) => p.customerId === d.customerId);
  const covered = isCovered(d.date, data.snapshots);

  async function save() {
    const e: Record<string, string> = {};
    if (!d.treatment.trim()) e.treatment = 'What was the treatment?';
    if (d.price === null) e.price = 'Enter the price (0 if free).';
    if (d.customerId === '__new' && !d.newName.trim()) e.newName = 'Enter the customer name.';
    if (d.paidAmount !== null && d.paidAmount > (d.price ?? 0) * 1) e.paidAmount = 'Payment is more than the price.';
    setErr(e); if (Object.keys(e).length) return;
    let customerId: string | null = d.customerId && d.customerId !== '__new' ? d.customerId : null;
    let propertyId: string | null = d.propertyId && d.propertyId !== '__new' ? d.propertyId : null;
    if (d.customerId === '__new') customerId = await create('customers', { name: d.newName.trim(), phone: d.newPhone.trim() || undefined, source: d.newSource || 'Unknown', kind: 'domestic' });
    if (customerId && (d.propertyId === '__new' || (d.customerId === '__new' && d.newAddress.trim())) && d.newAddress.trim()) propertyId = await create('properties', { customerId, address: d.newAddress.trim(), postcode: d.newPostcode.trim() || undefined });
    const report = showReport ? { findings: d.findings || undefined, treatment: d.rtreatment || undefined, products: d.products || undefined, recommendations: d.recommendations || undefined, followUpDate: d.followUpDate || undefined } : undefined;
    const row = { date: d.date, status: d.status, customerId, propertyId, treatment: d.treatment.trim(), price: d.price ?? 0, materialsCost: d.materialsCost ?? 0, travelCost: d.travelCost ?? 0, hours: d.hours ?? 0, ownerRequired: d.ownerRequired, technician: d.technician.trim() || undefined, notes: d.notes.trim() || undefined, report };
    let id = editing?.id;
    if (editing) await patch('jobs', editing.id, row); else id = await create('jobs', row);
    if (d.paidAmount && d.paidAmount > 0 && id) await create('bizPayments', { jobId: id, date: d.paidDate, amount: d.paidAmount, method: 'bank' });
    toast({ title: editing ? 'Job updated' : 'Job added' }); onClose();
  }
  async function del() { if (editing && (await confirm({ title: 'Delete this job?', body: 'Its payments stay in the trash and can be restored.', danger: true, confirmLabel: 'Delete' }))) { await remove('jobs', editing.id); onClose(); } }

  return (
    <Sheet wide open={open} onClose={onClose} title={editing ? 'Edit job' : 'Add job'} footer={<>{editing && <Button variant="danger" icon={<Trash2 className="size-4" />} onClick={del}>Delete</Button>}<div className="flex-1" /><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
      <div className="space-y-4 pb-2">
        {covered && <p className="text-xs text-warn bg-warn-soft rounded-ctl p-2.5 leading-relaxed">This date is inside a historical snapshot window, so this job is stored but excluded from totals to avoid double counting. Delete the snapshot in the EXTERMA overview if you want the ledger to take over.</p>}
        <ChipSelect label="Status" value={d.status} onChange={(v) => set('status', v)} options={[{ value: 'completed', label: 'Completed' }, { value: 'booked', label: 'Booked' }, { value: 'cancelled', label: 'Cancelled' }]} />
        <div className="grid grid-cols-2 gap-3"><Field label="Date"><DateInput value={d.date} onChange={(e) => set('date', e.target.value)} /></Field>
          <Field label="Treatment" error={err.treatment}><Input list="treatments" value={d.treatment} onChange={(e) => set('treatment', e.target.value)} placeholder="e.g. Mice" /><datalist id="treatments">{TREATMENTS.map((t) => <option key={t} value={t} />)}</datalist></Field></div>
        <Field label="Customer"><Select value={d.customerId} onChange={(e) => { set('customerId', e.target.value); set('propertyId', ''); }}><option value="">No customer recorded</option><option value="__new">+ New customer</option>{data.customers.map((c) => <option key={c.id} value={c.id}>{mask(c.name)}</option>)}</Select></Field>
        {d.customerId === '__new' && <div className="grid grid-cols-2 gap-3 p-3 rounded-ctl bg-surface-2 border border-line">
          <Field label="Name" error={err.newName}><Input value={d.newName} onChange={(e) => set('newName', e.target.value)} /></Field>
          <Field label="Phone"><Input inputMode="tel" value={d.newPhone} onChange={(e) => set('newPhone', e.target.value)} /></Field>
          <Field label="How they found you"><Select value={d.newSource} onChange={(e) => set('newSource', e.target.value)}><option value="">Unknown</option>{CHANNELS.map((c) => <option key={c}>{c}</option>)}</Select></Field>
          <Field label="Postcode"><Input value={d.newPostcode} onChange={(e) => set('newPostcode', e.target.value.toUpperCase())} /></Field>
          <Field label="Property address" className="col-span-2"><Input value={d.newAddress} onChange={(e) => set('newAddress', e.target.value)} /></Field></div>}
        {d.customerId && d.customerId !== '__new' && <Field label="Property"><Select value={d.propertyId} onChange={(e) => set('propertyId', e.target.value)}><option value="">Not recorded</option>{props.map((p) => <option key={p.id} value={p.id}>{p.address}</option>)}<option value="__new">+ New property</option></Select></Field>}
        {d.propertyId === '__new' && <div className="grid grid-cols-2 gap-3"><Field label="Address" className="col-span-2"><Input value={d.newAddress} onChange={(e) => set('newAddress', e.target.value)} /></Field><Field label="Postcode"><Input value={d.newPostcode} onChange={(e) => set('newPostcode', e.target.value.toUpperCase())} /></Field></div>}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Field label="Price" error={err.price}><MoneyInput value={d.price} onChange={(v) => set('price', v)} /></Field>
          <Field label="Materials cost" hint="Est. for this job"><MoneyInput value={d.materialsCost} onChange={(v) => set('materialsCost', v)} /></Field>
          <Field label="Travel cost" hint="Est. for this job"><MoneyInput value={d.travelCost} onChange={(v) => set('travelCost', v)} /></Field>
          <Field label="Hours worked"><NumberInput step={0.25} min={0} value={d.hours} onChange={(v) => set('hours', v)} /></Field>
        </div>
        <p className="text-xs text-ink-3 -mt-2">Job-level costs only estimate per-job margin. Business expenses are recorded under Money, so nothing is counted twice.</p>
        {!editing && d.status === 'completed' && <div className="grid grid-cols-2 gap-3 p-3 rounded-ctl bg-surface-2 border border-line"><Field label="Payment received (optional)" error={err.paidAmount}><MoneyInput value={d.paidAmount} onChange={(v) => set('paidAmount', v)} /></Field><Field label="Payment date"><DateInput value={d.paidDate} onChange={(e) => set('paidDate', e.target.value)} /></Field></div>}
        <Toggle checked={d.ownerRequired} onChange={(v) => set('ownerRequired', v)} label="I had to attend personally" hint="Feeds the scalability metrics." />
        <Field label="Notes"><Textarea rows={2} value={d.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
        <Toggle checked={showReport} onChange={setShowReport} label="Service report" hint="Findings, treatment and recommendations for the customer." />
        {showReport && <div className="space-y-3"><Field label="Findings"><Textarea rows={2} value={d.findings} onChange={(e) => set('findings', e.target.value)} /></Field><Field label="Treatment carried out"><Textarea rows={2} value={d.rtreatment} onChange={(e) => set('rtreatment', e.target.value)} /></Field>
          <div className="grid grid-cols-2 gap-3"><Field label="Products used"><Input value={d.products} onChange={(e) => set('products', e.target.value)} /></Field><Field label="Follow-up date"><DateInput value={d.followUpDate} onChange={(e) => set('followUpDate', e.target.value)} /></Field></div>
          <Field label="Recommendations"><Textarea rows={2} value={d.recommendations} onChange={(e) => set('recommendations', e.target.value)} /></Field></div>}
      </div>
    </Sheet>
  );
}

export default function Jobs() {
  const { loading, data } = useBizData(); const mask = useMask();
  const [editing, setEditing] = useState<Job | null>(null); const [adding, setAdding] = useState(false);
  const [filter, setFilter] = useState<'all' | 'completed' | 'booked' | 'unpaid'>('all'); const [q, setQ] = useState('');
  useOpenParam(data.jobs.length ? data.jobs : undefined, setEditing);
  const cust = useMemo(() => new Map(data.customers.map((c) => [c.id, c.name])), [data.customers]);
  const prop = useMemo(() => new Map(data.properties.map((p) => [p.id, p.address])), [data.properties]);
  const rows = useMemo(() => data.jobs.filter((j) => (filter === 'all' || (filter === 'unpaid' ? j.status === 'completed' && jobOutstanding(j, data.payments) > 0 : j.status === filter)) && (!q || `${j.treatment} ${cust.get(j.customerId ?? '') ?? ''} ${prop.get(j.propertyId ?? '') ?? ''}`.toLowerCase().includes(q.toLowerCase()))).sort((a, b) => b.date.localeCompare(a.date)), [data, filter, q, cust, prop]);
  if (loading) return <CardSkeleton rows={5} />;
  return (
    <div className="space-y-4">
      <div className="flex gap-2.5"><Input aria-label="Search jobs" placeholder="Search jobs" value={q} onChange={(e) => setQ(e.target.value)} /><Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setAdding(true)}>Job</Button></div>
      <Segmented label="Filter" value={filter} onChange={setFilter} options={[{ value: 'all', label: 'All' }, { value: 'completed', label: 'Completed' }, { value: 'booked', label: 'Booked' }, { value: 'unpaid', label: 'Unpaid' }]} />
      {!data.jobs.length ? <Card><EmptyState icon={<FileText className="size-5" />} title="No jobs recorded yet" body="Record each treatment as you complete it. Revenue, profit, customers, properties and documents all build from this one entry." action={<Button variant="primary" onClick={() => setAdding(true)}>Add first job</Button>} /></Card>
        : !rows.length ? <Card><EmptyState title="No jobs match" /></Card>
        : <Card pad={false}><ul className="divide-y divide-line">{rows.map((j) => {
          const out = j.status === 'completed' ? jobOutstanding(j, data.payments) : 0; const cov = isCovered(j.date, data.snapshots);
          return (<li key={j.id}><button type="button" onClick={() => setEditing(j)} className="w-full text-left px-4 min-h-[60px] py-2.5 flex items-center gap-3 hover:bg-surface-2 transition-colors">
            <span className="min-w-0 flex-1"><span className="block text-sm truncate">{j.treatment}{j.customerId ? ` · ${mask(cust.get(j.customerId))}` : ''}</span>
              <span className="block text-xs text-ink-3 truncate">{fmtDayShort(j.date)}{j.propertyId ? ` · ${prop.get(j.propertyId) ?? ''}` : ''}{cov ? ' · Covered by snapshot' : ''}</span></span>
            <span className="text-right shrink-0"><span className="block num text-sm font-medium">{fmtMoney(j.price)}</span>
              {j.status !== 'completed' ? <Badge tone={j.status === 'booked' ? 'info' : 'neutral'}>{j.status}</Badge> : out > 0 ? <Badge tone="warn">{fmtMoney(out)} due</Badge> : paidFor(j.id, data.payments) >= j.price ? <Badge tone="accent">Paid</Badge> : null}</span>
          </button></li>); })}</ul></Card>}
      <JobSheet open={adding || !!editing} editing={editing} onClose={() => { setAdding(false); setEditing(null); }} />
    </div>
  );
}
export type { Customer };
