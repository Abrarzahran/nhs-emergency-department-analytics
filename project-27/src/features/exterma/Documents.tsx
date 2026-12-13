import { useEffect, useState } from 'react';
import { Plus, Printer } from 'lucide-react';
import { Badge, Button, Card, CardHeader, CardSkeleton, EmptyState, ListRow } from '@/ui/primitives';
import { DateInput, Field, Input, MoneyInput, Select, Textarea } from '@/ui/forms';
import { Sheet, useToast } from '@/ui/overlay';
import { useBizData, useMask } from './data';
import { useSetting } from '@/hooks/data';
import { create, patch } from '@/db/db';
import type { Invoice, Job, Quote } from '@/db/types';
import { fmtMoney, sum, type Pence } from '@/lib/money';
import { addDays, fmtDate, today } from '@/lib/dates';
import { jobOutstanding } from '@/domain/exterma';

type Doc = { kind: 'invoice'; invoice: Invoice } | { kind: 'quote'; quote: Quote } | { kind: 'report'; job: Job };

export default function Documents() {
  const { loading, data, quotes } = useBizData(); const [biz] = useSetting('business'); const toast = useToast(); const mask = useMask();
  const [doc, setDoc] = useState<Doc | null>(null); const [newInv, setNewInv] = useState(false); const [newQuote, setNewQuote] = useState(false);
  const cust = new Map(data.customers.map((c) => [c.id, c])); const job = new Map(data.jobs.map((j) => [j.id, j]));
  if (loading) return <CardSkeleton rows={4} />;
  const invStatus = (i: Invoice) => { const j = job.get(i.jobId); if (i.status === 'void') return 'Void'; if (i.status === 'draft') return 'Draft'; if (!j) return 'Sent'; return jobOutstanding(j, data.payments) === 0 ? 'Paid' : i.dueDate < today() ? 'Overdue' : 'Sent'; };
  const nextNumber = (prefix: string, existing: string[]) => { const n = Math.max(0, ...existing.map((x) => Number(x.replace(/\D/g, '')) || 0)) + 1; return `${prefix}${String(n).padStart(4, '0')}`; };
  return (
    <div className="space-y-4">
      <p className="text-[13px] text-ink-3 max-w-2xl">Create invoices, quotations and service reports from your jobs, then use Print / Save as PDF. Documents are generated on this device. Check VAT and legal wording with your accountant before sending.</p>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card><CardHeader title="Invoices" action={<Button size="sm" icon={<Plus className="size-3.5" />} onClick={() => setNewInv(true)}>New</Button>} />
          {!data.invoices.length ? <EmptyState title="No invoices" body="Create one from a completed job." /> : <div className="divide-y divide-line">{[...data.invoices].sort((a, b) => b.number.localeCompare(a.number)).map((i) => { const s = invStatus(i); return <ListRow key={i.id} title={`${i.number} · ${mask(cust.get(job.get(i.jobId)?.customerId ?? '')?.name) || 'No customer'}`} sub={`Issued ${fmtDate(i.issueDate)} · due ${fmtDate(i.dueDate)}`} right={<div className="text-right"><div className="num text-sm">{fmtMoney(sum(i.lines.map((l) => l.amount)))}</div><Badge tone={s === 'Paid' ? 'accent' : s === 'Overdue' ? 'danger' : 'neutral'}>{s}</Badge></div>} onClick={() => setDoc({ kind: 'invoice', invoice: i })} />; })}</div>}</Card>
        <Card><CardHeader title="Quotations" action={<Button size="sm" icon={<Plus className="size-3.5" />} onClick={() => setNewQuote(true)}>New</Button>} />
          {!quotes.length ? <EmptyState title="No quotations" /> : <div className="divide-y divide-line">{[...quotes].sort((a, b) => b.number.localeCompare(a.number)).map((q) => <ListRow key={q.id} title={`${q.number} · ${mask(cust.get(q.customerId ?? '')?.name) || 'No customer'}`} sub={`Valid until ${fmtDate(q.validUntil)}`} right={<div className="text-right"><div className="num text-sm">{fmtMoney(sum(q.lines.map((l) => l.amount)))}</div><Badge>{q.status}</Badge></div>} onClick={() => setDoc({ kind: 'quote', quote: q })} />)}</div>}</Card>
      </div>
      <Card><CardHeader title="Service reports" sub="From jobs that have a service report" />
        {!data.jobs.some((j) => j.report) ? <p className="text-[13px] text-ink-3">Open a job and switch on Service report to record findings and recommendations.</p> : <div className="divide-y divide-line">{data.jobs.filter((j) => j.report).sort((a, b) => b.date.localeCompare(a.date)).map((j) => <ListRow key={j.id} title={`${j.treatment} · ${mask(cust.get(j.customerId ?? '')?.name) || 'No customer'}`} sub={fmtDate(j.date)} onClick={() => setDoc({ kind: 'report', job: j })} />)}</div>}</Card>

      <NewInvoice open={newInv} onClose={() => setNewInv(false)} jobs={data.jobs.filter((j) => j.status === 'completed' && !data.invoices.some((i) => i.jobId === j.id && i.status !== 'void'))} cust={cust} number={nextNumber(biz.invoicePrefix, data.invoices.map((i) => i.number))} terms={biz.paymentTerms}
        onCreate={async (inv) => { const id = await create('invoices', inv); toast({ title: `Invoice ${inv.number} created` }); setNewInv(false); setDoc({ kind: 'invoice', invoice: { ...inv, id, createdAt: '', updatedAt: '' } as Invoice }); }} />
      <NewQuote open={newQuote} onClose={() => setNewQuote(false)} customers={data.customers} number={nextNumber(biz.quotePrefix, quotes.map((q) => q.number))} onCreate={async (q) => { const id = await create('quotes', q); toast({ title: `Quotation ${q.number} created` }); setNewQuote(false); setDoc({ kind: 'quote', quote: { ...q, id, createdAt: '', updatedAt: '' } as Quote }); }} />
      <DocViewer doc={doc} onClose={() => setDoc(null)} onStatus={async (st) => { if (doc?.kind === 'invoice') { await patch('invoices', doc.invoice.id, { status: st }); setDoc({ kind: 'invoice', invoice: { ...doc.invoice, status: st as Invoice['status'] } }); } if (doc?.kind === 'quote') { await patch('quotes', doc.quote.id, { status: st }); setDoc({ kind: 'quote', quote: { ...doc.quote, status: st as Quote['status'] } }); } }} />
    </div>
  );
}

function NewInvoice({ open, onClose, jobs, cust, number, terms, onCreate }: { open: boolean; onClose: () => void; jobs: Job[]; cust: Map<string, any>; number: string; terms: number; onCreate: (i: Omit<Invoice, 'id' | 'createdAt' | 'updatedAt'>) => void }) {
  const [jobId, setJobId] = useState(''); const [desc, setDesc] = useState(''); const [amount, setAmount] = useState<Pence | null>(null); const [issue, setIssue] = useState(today());
  useEffect(() => { if (open) { setJobId(''); setDesc(''); setAmount(null); setIssue(today()); } }, [open]);
  const pick = (id: string) => { setJobId(id); const j = jobs.find((x) => x.id === id); if (j) { setDesc(`Pest control: ${j.treatment} (${fmtDate(j.date)})`); setAmount(j.price); } };
  return (
    <Sheet open={open} onClose={onClose} title="New invoice" footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!jobId || !amount} onClick={() => onCreate({ number, jobId, issueDate: issue, dueDate: addDays(issue, terms), lines: [{ description: desc, amount: amount ?? 0 }], status: 'sent' })}>Create {number}</Button></>}>
      <div className="space-y-4 pb-2">
        <Field label="Completed job" hint={jobs.length ? undefined : 'No completed, un-invoiced jobs.'}><Select value={jobId} onChange={(e) => pick(e.target.value)}><option value="">Choose job</option>{jobs.map((j) => <option key={j.id} value={j.id}>{fmtDate(j.date)} · {j.treatment} · {cust.get(j.customerId ?? '')?.name ?? 'No customer'}</option>)}</Select></Field>
        <Field label="Description"><Input value={desc} onChange={(e) => setDesc(e.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-3"><Field label="Amount"><MoneyInput value={amount} onChange={setAmount} /></Field><Field label="Issue date"><DateInput value={issue} onChange={(e) => setIssue(e.target.value)} /></Field></div>
      </div>
    </Sheet>
  );
}
function NewQuote({ open, onClose, customers, number, onCreate }: { open: boolean; onClose: () => void; customers: { id: string; name: string }[]; number: string; onCreate: (q: Omit<Quote, 'id' | 'createdAt' | 'updatedAt'>) => void }) {
  const [customerId, setCustomerId] = useState(''); const [desc, setDesc] = useState(''); const [amount, setAmount] = useState<Pence | null>(null); const [date, setDate] = useState(today()); const [notes, setNotes] = useState('');
  useEffect(() => { if (open) { setCustomerId(''); setDesc(''); setAmount(null); setDate(today()); setNotes(''); } }, [open]);
  return (
    <Sheet open={open} onClose={onClose} title="New quotation" footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!desc.trim() || !amount} onClick={() => onCreate({ number, customerId: customerId || null, date, validUntil: addDays(date, 30), lines: [{ description: desc.trim(), amount: amount ?? 0 }], status: 'sent', notes: notes || undefined })}>Create {number}</Button></>}>
      <div className="space-y-4 pb-2"><Field label="Customer"><Select value={customerId} onChange={(e) => setCustomerId(e.target.value)}><option value="">Not recorded</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
        <Field label="Description of work"><Input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="e.g. Rodent proofing and 3 visits" /></Field>
        <div className="grid grid-cols-2 gap-3"><Field label="Amount"><MoneyInput value={amount} onChange={setAmount} /></Field><Field label="Date"><DateInput value={date} onChange={(e) => setDate(e.target.value)} /></Field></div>
        <Field label="Notes"><Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field></div>
    </Sheet>
  );
}

function DocViewer({ doc, onClose, onStatus }: { doc: Doc | null; onClose: () => void; onStatus: (s: string) => void }) {
  const { data } = useBizData(); const [biz] = useSetting('business');
  if (!doc) return <Sheet open={false} onClose={onClose} title="Document">{null}</Sheet>;
  const job = doc.kind === 'invoice' ? data.jobs.find((j) => j.id === doc.invoice.jobId) : doc.kind === 'report' ? doc.job : undefined;
  const customer = data.customers.find((c) => c.id === (doc.kind === 'quote' ? doc.quote.customerId : job?.customerId));
  const property = data.properties.find((p) => p.id === job?.propertyId);
  const lines = doc.kind === 'invoice' ? doc.invoice.lines : doc.kind === 'quote' ? doc.quote.lines : [];
  const title = doc.kind === 'invoice' ? 'Invoice' : doc.kind === 'quote' ? 'Quotation' : 'Service report';
  return (
    <Sheet wide open onClose={onClose} title={title} footer={<>{doc.kind === 'invoice' && doc.invoice.status !== 'void' && <Button onClick={() => onStatus('void')}>Void</Button>}{doc.kind === 'quote' && <><Button onClick={() => onStatus('accepted')}>Mark accepted</Button><Button onClick={() => onStatus('declined')}>Declined</Button></>}<div className="flex-1" /><Button variant="primary" icon={<Printer className="size-4" />} onClick={() => window.print()}>Print / Save as PDF</Button></>}>
      <article className="print-sheet bg-white text-black rounded-lg p-6 md:p-8 text-sm leading-relaxed" style={{ color: '#111', background: '#fff' }}>
        <header className="flex justify-between gap-6 border-b pb-4 mb-4" style={{ borderColor: '#ddd' }}>
          <div><h2 className="text-lg font-semibold">{biz.name}</h2><p className="whitespace-pre-line text-xs" style={{ color: '#555' }}>{biz.address}{biz.contact ? `\n${biz.contact}` : ''}</p></div>
          <div className="text-right"><p className="text-xl font-semibold uppercase tracking-wide">{title}</p>{doc.kind !== 'report' && <p className="text-xs">{doc.kind === 'invoice' ? doc.invoice.number : doc.quote.number}</p>}
            <p className="text-xs" style={{ color: '#555' }}>{doc.kind === 'invoice' ? `Issued ${fmtDate(doc.invoice.issueDate)}` : doc.kind === 'quote' ? `Dated ${fmtDate(doc.quote.date)}` : fmtDate(doc.job.date)}</p></div>
        </header>
        <section className="mb-4"><p className="text-xs uppercase" style={{ color: '#777' }}>For</p><p className="font-medium">{customer?.name ?? 'Customer'}</p>{(property || customer?.email) && <p className="text-xs" style={{ color: '#555' }}>{property ? `${property.address}${property.postcode ? ', ' + property.postcode : ''}` : customer?.email}</p>}</section>
        {doc.kind !== 'report' ? (<>
          <table className="w-full mb-4"><thead><tr className="text-left text-xs uppercase" style={{ color: '#777' }}><th className="py-2">Description</th><th className="py-2 text-right">Amount</th></tr></thead><tbody>{lines.map((l, i) => <tr key={i} className="border-t" style={{ borderColor: '#eee' }}><td className="py-2">{l.description}</td><td className="py-2 text-right num">{fmtMoney(l.amount)}</td></tr>)}</tbody>
            <tfoot><tr className="border-t font-semibold" style={{ borderColor: '#999' }}><td className="py-2">Total</td><td className="py-2 text-right num">{fmtMoney(sum(lines.map((l) => l.amount)))}</td></tr></tfoot></table>
          {doc.kind === 'invoice' ? <p className="text-xs" style={{ color: '#444' }}>Payment due by {fmtDate(doc.invoice.dueDate)}.{biz.paymentDetails ? ` ${biz.paymentDetails}` : ' Add your bank details in Settings to show them here.'}</p> : <p className="text-xs" style={{ color: '#444' }}>Valid until {fmtDate(doc.quote.validUntil)}.{doc.quote.notes ? ` ${doc.quote.notes}` : ''}</p>}
          <p className="text-[11px] mt-4" style={{ color: '#888' }}>No VAT is charged unless stated. Add VAT details only if you are VAT registered.</p>
        </>) : (<div className="space-y-3">{[['Findings', doc.job.report?.findings], ['Treatment carried out', doc.job.report?.treatment], ['Products used', doc.job.report?.products], ['Recommendations', doc.job.report?.recommendations], ['Follow-up', doc.job.report?.followUpDate ? fmtDate(doc.job.report.followUpDate) : undefined]].filter(([, v]) => v).map(([k, v]) => <div key={k as string}><p className="text-xs uppercase" style={{ color: '#777' }}>{k}</p><p className="whitespace-pre-line">{v}</p></div>)}</div>)}
      </article>
    </Sheet>
  );
}
