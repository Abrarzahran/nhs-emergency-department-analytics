import { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button, Card, CardHeader, CardSkeleton, EmptyState, ProgressBar, ProvBadge, Stat } from '@/ui/primitives';
import { Checkbox, Field, Input, MoneyInput, NumberInput, Select, useDraft, DateInput } from '@/ui/forms';
import { Sheet, useConfirm, useToast } from '@/ui/overlay';
import { useBizData } from './data';
import { useRows } from '@/hooks/data';
import { create, patch, remove } from '@/db/db';
import { jobsDone, runScenario, DEFAULT_SCENARIO, allTime, monthMetrics } from '@/domain/exterma';
import type { Scenario, ScenarioAssumptions } from '@/db/types';
import { fmtMoney, fmtPct, sum, type Pence } from '@/lib/money';
import { addDays, monthKey, today, fmtDate } from '@/lib/dates';

export default function Scale() {
  const { loading, data } = useBizData(); const processes = useRows('processes'); const logs = useRows('scaleLogs'); const scenarios = useRows('scenarios'); const timeEntries = useRows('timeEntries');
  const toast = useToast(); const confirm = useConfirm();
  const [newProc, setNewProc] = useState(''); const [logOpen, setLogOpen] = useState(false);
  const [active, setActive] = useState<string>('');
  const [a, setA] = useState<ScenarioAssumptions>(DEFAULT_SCENARIO); const [name, setName] = useState('Hire a technician');
  const [oncost, setOncost] = useState(20);

  const m = useMemo(() => {
    if (loading || !processes || !logs || !timeEntries) return null;
    const done = jobsDone(data); const last90 = done.filter((j) => j.date >= addDays(today(), -90));
    const owner = last90.length ? (last90.filter((j) => j.ownerRequired).length / last90.length) * 100 : null;
    const jobHours = sum(last90.map((j) => (j.ownerRequired ? j.hours : 0)));
    const adminMins = sum(timeEntries.filter((t) => t.category === 'exterma' && t.date >= addDays(today(), -90)).map((t) => t.minutes));
    const ownerHours = jobHours + adminMins / 60;
    const latest = [...logs].sort((x, y) => y.date.localeCompare(x.date))[0];
    const rev90 = sum(last90.map((j) => j.price));
    const at = allTime(data); const cur = monthMetrics(monthKey(today()), data);
    return { done: last90.length, owner, ownerHours, rev90, revPerOwnerHour: ownerHours > 0 && rev90 > 0 ? Math.round(rev90 / ownerHours) : null, latest, documented: processes.filter((p) => p.documented).length, automated: processes.filter((p) => p.automated).length, at, cur };
  }, [data, processes, logs, timeEntries, loading]);

  // seed scenario defaults from real data where available (never overwrites what the user types)
  useEffect(() => {
    if (!m?.at.avgRevenuePerJob) return;
    setA((p) => (p === DEFAULT_SCENARIO ? { ...p, avgPrice: m.at.avgRevenuePerJob! } : p));
  }, [m?.at.avgRevenuePerJob]);
  useEffect(() => { if (scenarios?.length && !active) { const s = scenarios[0]; setActive(s.id); setA({ ...DEFAULT_SCENARIO, ...s.assumptions }); setName(s.name); } }, [scenarios, active]);
  const res = useMemo(() => runScenario(a), [a]);
  if (!m || !processes || !logs || !scenarios) return <CardSkeleton rows={5} />;
  const set = <K extends keyof ScenarioAssumptions>(k: K, v: ScenarioAssumptions[K]) => setA({ ...a, [k]: v });
  const monthlyOwnerHours = m.ownerHours / 3;
  const replacement = Math.round(monthlyOwnerHours * a.replacementHourly * (1 + oncost / 100));
  const profitAfter = m.cur.profit !== null ? m.cur.profit - replacement : null;

  async function saveScenario() {
    if (active) await patch('scenarios', active, { name, assumptions: a }); else { const id = await create('scenarios', { name, assumptions: a }); setActive(id); }
    toast({ title: 'Scenario saved' });
  }
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="Scalability" sub="Is the business becoming independent of your personal labour?" />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Stat label="Jobs needing me" value={m.owner === null ? 'No data' : fmtPct(m.owner)} sub={`Last 90 days, ${m.done} jobs`} prov={m.owner === null ? 'unavailable' : 'calculated'} />
          <Stat label="Owner hours (90d)" value={m.ownerHours ? `${m.ownerHours.toFixed(0)} h` : 'No data'} sub="Job hours + logged EXTERMA time" prov={m.ownerHours ? 'calculated' : 'unavailable'} />
          <Stat label="Revenue per owner hour" value={m.revPerOwnerHour === null ? 'No data' : fmtMoney(m.revPerOwnerHour)} prov={m.revPerOwnerHour === null ? 'unavailable' : 'calculated'} />
          <Stat label="Technician readiness" value={m.latest ? `${m.latest.technicianReadiness}%` : 'Not set'} sub={m.latest ? `Updated ${fmtDate(m.latest.date)}` : 'Self-assessed'} prov={m.latest ? 'manual' : 'unavailable'} />
        </div>
        {m.latest && <div className="mt-3"><ProgressBar value={m.latest.technicianReadiness} label="Technician readiness" /></div>}
        <div className="grid md:grid-cols-2 gap-4 mt-5 pt-4 border-t border-line">
          <div><div className="text-[13px] text-ink-2 mb-2">Replacement labour (estimate)</div>
            <div className="grid grid-cols-2 gap-3"><Field label="Hourly rate for a technician"><MoneyInput value={a.replacementHourly} onChange={(v) => set('replacementHourly', v ?? 0)} /></Field><Field label="Employer on-cost %"><NumberInput value={oncost} onChange={(v) => setOncost(v ?? 0)} /></Field></div></div>
          <div className="space-y-2 text-sm num"><div className="flex justify-between"><span className="text-ink-3">Est. replacement cost / month</span><span>{replacement ? fmtMoney(replacement) : 'No data'}</span></div>
            <div className="flex justify-between"><span className="text-ink-3">Profit this month</span><span>{m.cur.profit === null ? 'No data' : fmtMoney(m.cur.profit)}</span></div>
            <div className="flex justify-between font-semibold"><span>Profit after replacement labour</span><span className={profitAfter !== null && profitAfter < 0 ? 'text-danger' : ''}>{profitAfter === null ? 'No data' : fmtMoney(profitAfter)}</span></div>
            <ProvBadge kind="estimated" /></div></div>
        <div className="flex justify-end mt-3"><Button size="sm" icon={<Plus className="size-3.5" />} onClick={() => setLogOpen(true)}>Update readiness</Button></div>
      </Card>

      <Card>
        <CardHeader title="Processes" sub={`${m.documented} of ${processes.length} documented · ${m.automated} automated`} />
        {processes.length > 0 && <div className="mb-3"><ProgressBar value={processes.length ? (m.documented / processes.length) * 100 : 0} label="Processes documented" /></div>}
        {!processes.length ? <p className="text-[13px] text-ink-3 mb-3">List the repeatable steps of the business (booking, quoting, surveys, treatment, reporting, invoicing). Mark each when it is written down well enough for someone else to follow.</p> : null}
        <ul className="divide-y divide-line">{processes.map((p) => (
          <li key={p.id} className="flex items-center gap-3 min-h-12 py-1"><span className="flex-1 text-sm">{p.name}</span>
            <label className="flex items-center gap-1.5 text-xs text-ink-3"><Checkbox checked={p.documented} onChange={(v) => patch('processes', p.id, { documented: v })} label={`${p.name} documented`} /> <span className="ml-3">Documented</span></label>
            <label className="flex items-center gap-1.5 text-xs text-ink-3"><Checkbox checked={p.automated} onChange={(v) => patch('processes', p.id, { automated: v })} label={`${p.name} automated`} /><span className="ml-3">Automated</span></label>
            <button type="button" aria-label={`Delete ${p.name}`} className="size-9 grid place-items-center text-ink-3 hover:text-danger" onClick={() => remove('processes', p.id)}><Trash2 className="size-4" /></button></li>))}</ul>
        <form className="flex gap-2 mt-3" onSubmit={async (e) => { e.preventDefault(); if (!newProc.trim()) return; await create('processes', { name: newProc.trim(), documented: false, automated: false, ownerRequired: true }); setNewProc(''); }}>
          <Input aria-label="New process" placeholder="Add a process, e.g. Quote a rodent job" value={newProc} onChange={(e) => setNewProc(e.target.value)} /><Button type="submit" variant="primary">Add</Button></form>
      </Card>

      <Card>
        <CardHeader title="Scenario model: employer-operated EXTERMA" sub="Assumptions only. Sole-trader margins are not assumed to carry over." action={<ProvBadge kind="estimated" />} />
        <div className="flex gap-2 mb-4 items-end">
          <Field label="Saved scenarios" className="flex-1"><Select value={active} onChange={(e) => { const s = scenarios.find((x) => x.id === e.target.value); setActive(e.target.value); if (s) { setA({ ...DEFAULT_SCENARIO, ...s.assumptions }); setName(s.name); } else { setA(DEFAULT_SCENARIO); } }}><option value="">New scenario</option>{scenarios.map((s: Scenario) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
          <Field label="Name" className="flex-1"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Button variant="primary" onClick={saveScenario}>Save</Button>
          {active && <Button variant="danger" onClick={async () => { if (await confirm({ title: 'Delete scenario?', danger: true, confirmLabel: 'Delete' })) { await remove('scenarios', active); setActive(''); setA(DEFAULT_SCENARIO); } }}>Delete</Button>}
        </div>
        <p className="text-xs text-warn bg-warn-soft rounded-ctl p-2.5 mb-4 leading-relaxed">Starting values are placeholders for illustration, not your results or tax advice. Replace them with your own numbers. Check employer National Insurance, pension and minimum wage rates against current GOV.UK guidance.</p>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Field label="Jobs per month"><NumberInput value={a.jobsPerMonth} onChange={(v) => set('jobsPerMonth', v ?? 0)} min={0} /></Field>
          <Field label="Average price"><MoneyInput value={a.avgPrice} onChange={(v) => set('avgPrice', v ?? 0)} /></Field>
          <Field label="Materials % of revenue"><NumberInput value={a.materialsPct} onChange={(v) => set('materialsPct', v ?? 0)} /></Field>
          <Field label="Price change %"><NumberInput value={a.pricingChangePct} onChange={(v) => set('pricingChangePct', v ?? 0)} /></Field>
          <Field label="Job volume change %"><NumberInput value={a.volumeChangePct} onChange={(v) => set('volumeChangePct', v ?? 0)} /></Field>
          <Field label="Technician salary (annual)"><MoneyInput value={a.technicianAnnualSalary} onChange={(v) => set('technicianAnnualSalary', v ?? 0)} /></Field>
          <Field label="Employer NI rate %"><NumberInput step={0.1} value={a.employerNiRate} onChange={(v) => set('employerNiRate', v ?? 0)} /></Field>
          <Field label="NI threshold (annual)"><MoneyInput value={a.employerNiThreshold} onChange={(v) => set('employerNiThreshold', v ?? 0)} /></Field>
          <Field label="Employer pension %"><NumberInput step={0.5} value={a.pensionPct} onChange={(v) => set('pensionPct', v ?? 0)} /></Field>
          <Field label="Holiday cover %"><NumberInput value={a.holidayPct} onChange={(v) => set('holidayPct', v ?? 0)} /></Field>
          <Field label="Insurance (annual)"><MoneyInput value={a.insurance} onChange={(v) => set('insurance', v ?? 0)} /></Field>
          <Field label="Equipment (one-off)" hint="Spread over 24 months"><MoneyInput value={a.equipment} onChange={(v) => set('equipment', v ?? 0)} /></Field>
          <Field label="Vehicle and travel / mo"><MoneyInput value={a.vehicleMonthly} onChange={(v) => set('vehicleMonthly', v ?? 0)} /></Field>
          <Field label="Marketing / mo"><MoneyInput value={a.marketingMonthly} onChange={(v) => set('marketingMonthly', v ?? 0)} /></Field>
          <Field label="Other fixed / mo"><MoneyInput value={a.otherFixedMonthly} onChange={(v) => set('otherFixedMonthly', v ?? 0)} /></Field>
          <Field label="Jobs the technician does / mo"><NumberInput value={a.technicianJobsPerMonth} onChange={(v) => set('technicianJobsPerMonth', v ?? 0)} /></Field>
          <Field label="Your hours / mo today"><NumberInput value={a.ownerHoursPerMonth} onChange={(v) => set('ownerHoursPerMonth', v ?? 0)} /></Field>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-5 pt-4 border-t border-line">
          <Stat label="Revenue / mo" value={fmtMoney(res.revenue, { whole: true })} />
          <Stat label="Operating profit / mo" value={fmtMoney(res.operatingProfit, { whole: true })} tone={res.operatingProfit < 0 ? 'bad' : 'good'} sub={`Margin ${fmtPct(res.margin)}`} />
          <Stat label="Break-even jobs / mo" value={res.breakEvenJobs === null ? 'n/a' : String(res.breakEvenJobs)} sub={res.breakEvenJobs !== null && res.breakEvenJobs > res.jobsPerMonth ? 'Above your assumed volume' : 'Within assumed volume'} />
          <Stat label="Your hours saved" value={`${res.ownerHoursSaved} h / mo`} sub={`${res.ownerHoursAfter} h still yours`} />
        </div>
        <ul className="text-xs text-ink-3 mt-4 space-y-0.5 num"><li>Technician salary {fmtMoney(res.technicianCost)} + employer NI {fmtMoney(res.employerNi)} + pension {fmtMoney(res.pension)} per month</li><li>Fixed costs {fmtMoney(res.fixed)} per month (includes equipment {fmtMoney(res.equipmentMonthly)})</li><li>Profit after valuing your remaining hours at the replacement rate: {fmtMoney(res.profitAfterOwnerLabour, { whole: true })} / month</li></ul>
      </Card>
      <LogSheet open={logOpen} onClose={() => setLogOpen(false)} />
      {!processes.length && !data.jobs.length && <EmptyState title="Metrics fill in as you log jobs" body="Jobs with hours and the 'I attended personally' switch drive these numbers." />}
      <p className="text-xs text-ink-3">Time logged against EXTERMA in the Calendar module counts toward owner hours</p>
    </div>
  );
}
function LogSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const [d, set] = useDraft({ date: today(), readiness: 0 as number | null, notes: '' });
  return (
    <Sheet open={open} onClose={onClose} title="Technician readiness" footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={async () => { await create('scaleLogs', { date: d.date, ownerAdminHours: 0, technicianReadiness: Math.max(0, Math.min(100, d.readiness ?? 0)), notes: d.notes || undefined }); toast({ title: 'Saved' }); onClose(); }}>Save</Button></>}>
      <div className="space-y-4 pb-2"><p className="text-[13px] text-ink-3">How ready is a future technician to run jobs without you? Consider written processes, training material, tools, pricing rules and quality checks. This is your own assessment.</p>
        <div className="grid grid-cols-2 gap-3"><Field label="Date"><DateInput value={d.date} onChange={(e) => set('date', e.target.value)} /></Field><Field label="Readiness 0 to 100"><NumberInput min={0} max={100} value={d.readiness} onChange={(v) => set('readiness', v)} /></Field></div></div>
    </Sheet>
  );
}
export type { Pence };
