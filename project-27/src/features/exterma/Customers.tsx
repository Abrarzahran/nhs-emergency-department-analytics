import { useEffect, useMemo, useState } from 'react';
import { Plus, Users } from 'lucide-react';
import { Badge, Button, Card, CardSkeleton, EmptyState, ListRow } from '@/ui/primitives';
import { Field, Input, Select, Textarea, Toggle, useDraft } from '@/ui/forms';
import { Sheet, useConfirm, useToast } from '@/ui/overlay';
import { useBizData, useMask, CHANNELS } from './data';
import { create, patch, remove } from '@/db/db';
import type { Customer } from '@/db/types';
import { fmtMoney, sum } from '@/lib/money';
import { useOpenParam } from '@/hooks/useOpenParam';

export function CustomerSheet({ open, onClose, editing }: { open: boolean; onClose: () => void; editing?: Customer | null }) {
  const { data } = useBizData(); const toast = useToast(); const confirm = useConfirm();
  const [d, set, setD] = useDraft({ name: '', phone: '', email: '', source: '', kind: 'domestic' as Customer['kind'], notes: '', marketingConsent: false, address: '', postcode: '' });
  const [err, setErr] = useState('');
  useEffect(() => { if (open) { setErr(''); setD(editing ? { name: editing.name, phone: editing.phone ?? '', email: editing.email ?? '', source: editing.source, kind: editing.kind, notes: editing.notes ?? '', marketingConsent: !!editing.marketingConsent, address: '', postcode: '' } : { name: '', phone: '', email: '', source: '', kind: 'domestic', notes: '', marketingConsent: false, address: '', postcode: '' }); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing?.id]);
  const props = editing ? data.properties.filter((p) => p.customerId === editing.id) : [];
  async function save() {
    if (!d.name.trim()) { setErr('Enter a name.'); return; }
    if (d.email && !/^\S+@\S+\.\S+$/.test(d.email)) { setErr('That email address does not look right.'); return; }
    const row = { name: d.name.trim(), phone: d.phone.trim() || undefined, email: d.email.trim() || undefined, source: d.source || 'Unknown', kind: d.kind, notes: d.notes.trim() || undefined, marketingConsent: d.marketingConsent };
    const id = editing ? (await patch('customers', editing.id, row), editing.id) : await create('customers', row);
    if (d.address.trim()) await create('properties', { customerId: id, address: d.address.trim(), postcode: d.postcode.trim() || undefined });
    toast({ title: 'Saved' }); onClose();
  }
  return (
    <Sheet open={open} onClose={onClose} title={editing ? 'Edit customer' : 'Add customer'} footer={<>{editing && <Button variant="danger" onClick={async () => { if (await confirm({ title: 'Delete customer?', body: 'Jobs stay but lose the customer link. Restorable from Trash.', danger: true, confirmLabel: 'Delete' })) { await remove('customers', editing.id); onClose(); } }}>Delete</Button>}<div className="flex-1" /><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
      <div className="space-y-4 pb-2">
        <Field label="Name" error={err}><Input value={d.name} onChange={(e) => set('name', e.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-3"><Field label="Phone"><Input inputMode="tel" value={d.phone} onChange={(e) => set('phone', e.target.value)} /></Field><Field label="Email"><Input type="email" value={d.email} onChange={(e) => set('email', e.target.value)} /></Field></div>
        <div className="grid grid-cols-2 gap-3"><Field label="Type"><Select value={d.kind} onChange={(e) => set('kind', e.target.value as Customer['kind'])}><option value="domestic">Domestic</option><option value="commercial">Commercial</option><option value="landlord">Landlord or agent</option><option value="other">Other</option></Select></Field>
          <Field label="How they found you"><Select value={d.source} onChange={(e) => set('source', e.target.value)}><option value="">Unknown</option>{CHANNELS.map((c) => <option key={c}>{c}</option>)}</Select></Field></div>
        {props.length > 0 && <div><div className="label mb-1">Properties</div><ul className="text-sm text-ink-2 space-y-1">{props.map((p) => <li key={p.id}>{p.address}{p.postcode ? `, ${p.postcode}` : ''}</li>)}</ul></div>}
        <div className="grid grid-cols-2 gap-3"><Field label={props.length ? 'Add another property' : 'Property address'} className="col-span-2"><Input value={d.address} onChange={(e) => set('address', e.target.value)} /></Field>{d.address && <Field label="Postcode"><Input value={d.postcode} onChange={(e) => set('postcode', e.target.value.toUpperCase())} /></Field>}</div>
        <Toggle checked={d.marketingConsent} onChange={(v) => set('marketingConsent', v)} label="Consented to marketing contact" hint="Record consent only if the customer actually gave it (UK GDPR / PECR)." />
        <Field label="Notes"><Textarea rows={2} value={d.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
      </div>
    </Sheet>
  );
}

export default function Customers() {
  const { loading, data } = useBizData(); const mask = useMask();
  const [editing, setEditing] = useState<Customer | null>(null); const [adding, setAdding] = useState(false); const [q, setQ] = useState('');
  useOpenParam(data.customers.length ? data.customers : undefined, setEditing);
  const rows = useMemo(() => data.customers.filter((c) => !q || `${c.name} ${c.phone ?? ''} ${c.email ?? ''}`.toLowerCase().includes(q.toLowerCase())).map((c) => {
    const jobs = data.jobs.filter((j) => j.customerId === c.id && j.status === 'completed');
    return { c, jobs: jobs.length, revenue: sum(jobs.map((j) => j.price)), props: data.properties.filter((p) => p.customerId === c.id).length };
  }).sort((a, b) => b.revenue - a.revenue), [data, q]);
  if (loading) return <CardSkeleton rows={4} />;
  return (
    <div className="space-y-4">
      <div className="flex gap-2.5"><Input aria-label="Search customers" placeholder="Search customers" value={q} onChange={(e) => setQ(e.target.value)} /><Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setAdding(true)}>Customer</Button></div>
      <p className="text-xs text-ink-3">Customer details are personal data. They stay on this device and are only included in exports you create. Turn on privacy mode in Settings to mask names on screen.</p>
      {!data.customers.length ? <Card><EmptyState icon={<Users className="size-5" />} title="No customers yet" body="Customers are created when you add a job, or here." action={<Button variant="primary" onClick={() => setAdding(true)}>Add customer</Button>} /></Card>
        : <Card><div className="divide-y divide-line">{rows.map(({ c, jobs, revenue, props }) => <ListRow key={c.id} title={mask(c.name)} sub={`${c.source} · ${props} ${props === 1 ? 'property' : 'properties'}`} right={<div><div className="num text-sm">{fmtMoney(revenue)}</div><div className="text-xs text-ink-3">{jobs} {jobs === 1 ? 'job' : 'jobs'}{jobs > 1 && <Badge tone="accent" className="ml-1.5">Repeat</Badge>}</div></div>} onClick={() => setEditing(c)} />)}</div></Card>}
      <CustomerSheet open={adding || !!editing} editing={editing} onClose={() => { setAdding(false); setEditing(null); }} />
    </div>
  );
}
