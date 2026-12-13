import { useMemo, useState } from 'react';
import { Building2, History, Plus, Trash2 } from 'lucide-react';
import { Button, Card, CardHeader, CardSkeleton, EmptyState, SectionTitle, Stat } from '@/ui/primitives';
import { MoneyBars, MoneyTrend, RankedBars } from '@/ui/charts';
import { Field, Input, MoneyInput, NumberInput, DateInput, Textarea } from '@/ui/forms';
import { Sheet, useConfirm, useToast } from '@/ui/overlay';
import { useBizData } from './data';
import { allTime, byChannel, byTreatment, monthMetrics, monthSeries, repeatCustomers, enquiryStats } from '@/domain/exterma';
import { fmtMoney, fmtPct, type Pence } from '@/lib/money';
import { fmtDate, fmtMonth, monthKey, monthEnd, today } from '@/lib/dates';
import { create, remove } from '@/db/db';

export default function ExtermaOverview() {
  const { loading, data } = useBizData();
  const confirm = useConfirm(); const toast = useToast();
  const [snapOpen, setSnapOpen] = useState(false);
  const now = today(); const mk = monthKey(now);
  const m = useMemo(() => {
    if (loading) return null;
    const cur = monthMetrics(mk, data); const at = allTime(data); const series = monthSeries(data, now);
    return { cur, at, series, treat: byTreatment(data), chan: byChannel(data), rep: repeatCustomers(data), enq: enquiryStats(data) };
  }, [data, loading, mk, now]);
  if (!m) return <div className="grid gap-4 md:grid-cols-2"><CardSkeleton /><CardSkeleton /></div>;
  const empty = !data.jobs.length && !data.snapshots.length && !data.expenses.length;
  if (empty) return (
    <Card><EmptyState icon={<Building2 className="size-5" />} title="No EXTERMA data yet" body="Record jobs and expenses as they happen, or enter the historical figures you already reported as a dated snapshot. Nothing is estimated or invented." action={<div className="flex gap-2"><Button variant="primary" to="/work/exterma/jobs">Add a job</Button><Button icon={<History className="size-4" />} onClick={() => setSnapOpen(true)}>Add historical snapshot</Button></div>} />
      <SnapshotSheet open={snapOpen} onClose={() => setSnapOpen(false)} /></Card>);
  const { cur, at } = m;
  const profitProv = cur.profit === null ? 'unavailable' : cur.profitEstimated ? 'estimated' : 'calculated';
  return (
    <div className="space-y-4">
      {data.snapshots.map((s) => (
        <div key={s.id} className="flex items-start gap-3 rounded-card border border-line bg-surface px-4 py-3 text-[13px]">
          <History className="size-4 mt-0.5 text-violet shrink-0" />
          <div className="flex-1 min-w-0"><p className="text-ink">Historical snapshot: <b>{s.label}</b>, as of {fmtDate(s.asOf)}</p>
            <p className="text-ink-3 text-xs mt-0.5">{s.provenance}. Covers {fmtDate(s.coversFrom)} to {fmtDate(s.coversThrough)}. Ledger records inside this window are excluded from totals to prevent double counting. Not a verified balance.</p></div>
          <button type="button" aria-label="Delete snapshot" className="size-9 grid place-items-center text-ink-3 hover:text-danger" onClick={async () => { if (await confirm({ title: 'Delete this snapshot?', body: 'Totals will then come only from your ledger of jobs and expenses. Restorable from Trash.', danger: true, confirmLabel: 'Delete' })) { await remove('snapshots', s.id); toast({ title: 'Snapshot deleted' }); } }}><Trash2 className="size-4" /></button>
        </div>))}

      <div className="grid gap-4 md:grid-cols-4">
        <Card><Stat label={`Revenue ${fmtMonth(mk)}`} value={fmtMoney(cur.revenue, { whole: true })} prov={cur.fromSnapshot ? 'historical' : 'calculated'} sub={cur.fromSnapshot && cur.jobs ? `Includes ${fmtMoney(cur.fromSnapshot, { whole: true })} from snapshot` : `${cur.jobs} completed jobs`} /></Card>
        <Card><Stat label="Est. profit this month" value={cur.profit === null ? 'No data' : fmtMoney(cur.profit, { whole: true })} prov={profitProv} sub={cur.profitEstimated ? 'Snapshot spend allocated by revenue' : cur.margin !== null ? `${fmtPct(cur.margin)} margin, before tax` : undefined} tone={cur.profit !== null && cur.profit < 0 ? 'bad' : undefined} /></Card>
        <Card><Stat label="All-time revenue" value={fmtMoney(at.revenue, { whole: true })} prov={at.hasSnapshot ? 'historical' : 'calculated'} /></Card>
        <Card><Stat label="Outstanding" value={fmtMoney(at.outstanding, { whole: true })} sub={at.received !== null ? `Received ${fmtMoney(at.received, { whole: true })}` : undefined} tone={at.outstanding > 0 ? 'warn' : undefined} /></Card>
      </div>
      <div className="grid gap-4 md:grid-cols-4">
        <Card><Stat label="Estimated pre-tax profit" value={fmtMoney(at.profit, { whole: true })} prov="estimated" sub={`Expenses ${fmtMoney(at.expenses, { whole: true })} · margin ${fmtPct(at.margin)}`} /></Card>
        <Card><Stat label="Properties serviced" value={String(at.properties)} sub={`${at.jobs} ledger jobs${at.hasSnapshot ? ' + snapshot' : ''}`} /></Card>
        <Card><Stat label="Avg revenue per job" value={at.avgRevenuePerJob === null ? 'No data' : fmtMoney(at.avgRevenuePerJob)} sub={at.avgProfitPerJob === null ? 'Needs ledger jobs' : `Job margin ${fmtMoney(at.avgProfitPerJob)} (est.)`} prov={at.avgRevenuePerJob === null ? 'unavailable' : 'calculated'} /></Card>
        <Card><Stat label="Revenue per working hour" value={at.revenuePerHour === null ? 'No data' : fmtMoney(at.revenuePerHour)} sub={at.revenuePerHour === null ? 'Log hours on jobs' : 'Job hours only, excludes admin'} prov={at.revenuePerHour === null ? 'unavailable' : 'calculated'} /></Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card><CardHeader title="Revenue by month" />{m.series.length === 0 ? <EmptyState title="No months yet" /> : <MoneyBars label="EXTERMA revenue by month" data={m.series.map((x) => ({ x: fmtMonth(x.month), Revenue: x.revenue }))} series={[{ key: 'Revenue', label: 'Revenue' }]} />}</Card>
        <Card><CardHeader title="Profit by month" sub="Estimated where snapshot spend is allocated" />{m.series.filter((x) => x.profit !== null).length === 0 ? <EmptyState title="Add expenses to see profit" /> : <MoneyTrend label="EXTERMA profit by month" data={m.series.map((x) => ({ x: fmtMonth(x.month), Profit: x.profit, Expenses: x.expenses }))} series={[{ key: 'Profit', label: 'Profit' }, { key: 'Expenses', label: 'Expenses', color: 'var(--c2)' }]} area={false} />}</Card>
        <Card><CardHeader title="Revenue by treatment" sub="Ledger jobs only" />{m.treat.length === 0 ? <EmptyState title="No ledger jobs yet" body="Snapshot figures have no treatment breakdown." /> : <RankedBars rows={m.treat.map((t) => ({ name: t.name, value: t.revenue, sub: `${t.jobs} jobs` }))} format={(v) => fmtMoney(v, { whole: true })} />}</Card>
        <Card><CardHeader title="Customer acquisition" sub="Ledger customers by channel" />{m.chan.length === 0 ? <EmptyState title="No data" /> : <RankedBars rows={m.chan.map((c) => ({ name: c.channel, value: c.revenue, sub: c.spend ? `ROI ${fmtPct(c.roi)}` : `${c.jobs} jobs` }))} format={(v) => fmtMoney(v, { whole: true })} />}</Card>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Card><Stat label="Repeat customers" value={m.rep.total ? `${m.rep.repeat} of ${m.rep.total}` : 'No data'} prov={m.rep.total ? 'calculated' : 'unavailable'} to="/work/exterma/customers" /></Card>
        <Card><Stat label="Enquiry conversion" value={fmtPct(m.enq.conversion)} sub={m.enq.total ? `${m.enq.total} enquiries, ${m.enq.open} open` : 'Log enquiries in Growth'} prov={m.enq.conversion === null ? 'unavailable' : 'calculated'} to="/work/exterma/growth" /></Card>
        <Card><Stat label="Marketing spend this month" value={fmtMoney(cur.marketing, { whole: true })} to="/work/exterma/money" /></Card>
      </div>
      <SectionTitle action={<Button size="sm" icon={<Plus className="size-3.5" />} onClick={() => setSnapOpen(true)}>Add historical snapshot</Button>}>Provenance</SectionTitle>
      <p className="text-xs text-ink-3 max-w-2xl leading-relaxed">Month figures come from your jobs and expenses ledger plus any dated historical snapshot. Profit is a pre-tax estimate and excludes income tax, National Insurance and your own labour. Not accounting or tax advice.</p>
      <SnapshotSheet open={snapOpen} onClose={() => setSnapOpen(false)} />
    </div>
  );
}

function SnapshotSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const [label, setLabel] = useState('Reported figures'); const [asOf, setAsOf] = useState(today()); const [from, setFrom] = useState(''); const [prov, setProv] = useState('Reported by owner');
  const [months, setMonths] = useState<{ month: string; amount: Pence | null }[]>([{ month: '', amount: null }]);
  const [received, setReceived] = useState<Pence | null>(null); const [outstanding, setOutstanding] = useState<Pence | null>(null); const [spend, setSpend] = useState<Pence | null>(null); const [props, setProps] = useState<number | null>(null); const [emps, setEmps] = useState<number | null>(0); const [err, setErr] = useState('');
  async function save() {
    const rows = months.filter((m) => m.month && m.amount !== null);
    if (!rows.length) { setErr('Add at least one month of revenue (YYYY-MM).'); return; }
    if (rows.some((r) => !/^\d{4}-\d{2}$/.test(r.month))) { setErr('Months must look like 2026-10.'); return; }
    const start = from || `${rows.map((r) => r.month).sort()[0]}-01`;
    await create('snapshots', { entity: 'exterma', asOf, coversFrom: start, coversThrough: asOf, label: label.trim() || 'Reported figures', provenance: prov.trim() || 'Reported by owner', revenueByMonth: Object.fromEntries(rows.map((r) => [r.month, r.amount as Pence])), received: received ?? undefined, outstanding: outstanding ?? undefined, expenditure: spend ?? undefined, propertiesServiced: props ?? undefined, employees: emps ?? undefined });
    toast({ title: 'Snapshot saved with provenance' }); onClose();
  }
  void monthEnd;
  return (
    <Sheet wide open={open} onClose={onClose} title="Historical snapshot" footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save snapshot</Button></>}>
      <div className="space-y-4 pb-2">
        <p className="text-[13px] text-ink-3 leading-relaxed">Use this for figures you reported before you started keeping a ledger. They are stored as dated history, never as fake jobs or customers. Jobs you later enter inside the covered window are excluded from totals so nothing is counted twice.</p>
        <div className="grid grid-cols-2 gap-3"><Field label="Label"><Input value={label} onChange={(e) => setLabel(e.target.value)} /></Field><Field label="Source / provenance"><Input value={prov} onChange={(e) => setProv(e.target.value)} /></Field>
          <Field label="Figures as of (inclusive)"><DateInput value={asOf} onChange={(e) => setAsOf(e.target.value)} /></Field><Field label="Window starts" hint="Blank = first day of earliest month"><DateInput value={from} onChange={(e) => setFrom(e.target.value)} /></Field></div>
        <div><div className="label mb-1.5">Revenue by month</div>
          {months.map((r, i) => <div key={i} className="grid grid-cols-2 gap-3 mb-2"><Input aria-label="Month" placeholder="2026-10" value={r.month} onChange={(e) => setMonths(months.map((x, j) => (j === i ? { ...x, month: e.target.value } : x)))} /><MoneyInput aria-label="Revenue" value={r.amount} onChange={(v) => setMonths(months.map((x, j) => (j === i ? { ...x, amount: v } : x)))} /></div>)}
          <Button size="sm" icon={<Plus className="size-3.5" />} onClick={() => setMonths([...months, { month: '', amount: null }])}>Add month</Button></div>
        <div className="grid grid-cols-2 gap-3"><Field label="Money received"><MoneyInput value={received} onChange={setReceived} /></Field><Field label="Outstanding invoices"><MoneyInput value={outstanding} onChange={setOutstanding} /></Field>
          <Field label="Total expenditure (whole window)"><MoneyInput value={spend} onChange={setSpend} /></Field><Field label="Properties serviced"><NumberInput value={props} onChange={setProps} min={0} /></Field><Field label="Employees"><NumberInput value={emps} onChange={setEmps} min={0} /></Field></div>
        {err && <p role="alert" className="text-sm text-danger">{err}</p>}
        <Field label="Notes"><Textarea rows={2} placeholder="Optional" /></Field>
      </div>
    </Sheet>
  );
}
