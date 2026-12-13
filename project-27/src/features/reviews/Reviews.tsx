import { useEffect, useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { Badge, Button, Card, CardHeader, CardSkeleton, EmptyState, ListRow, PageHeader, ProgressBar, Segmented, Stat } from '@/ui/primitives';
import { Field, Input, Textarea } from '@/ui/forms';
import { useToast } from '@/ui/overlay';
import { useRows } from '@/hooks/data';
import { create, patch } from '@/db/db';
import { useExecData } from '@/features/goals/data';
import { weekScore } from '@/domain/execution';
import { useFinanceData } from '@/features/finance/data';
import { flowForMonth, netWorthAt, dueItems } from '@/domain/finance';
import { useBizData } from '@/features/exterma/data';
import { monthMetrics } from '@/domain/exterma';
import { contactNudges, funnel } from '@/domain/career';
import { addDays, addMonthKey, fmtDate, fmtDayShort, fmtMonthLong, inRange, monthKey, quarterOf, today, weekEnd, weekStart } from '@/lib/dates';
import { fmtMoney } from '@/lib/money';
import { MoneyBars } from '@/ui/charts';
import { Link } from 'react-router';

export default function Reviews() {
  const [mode, setMode] = useState<'week' | 'month' | 'quarter'>('week');
  return (<>
    <PageHeader title="Reviews" sub="Look back, learn, decide the next three things." actions={<Segmented label="Period" value={mode} onChange={setMode} options={[{ value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }, { value: 'quarter', label: 'Quarter' }]} />} />
    {mode === 'week' ? <WeekReview /> : <PeriodReview kind={mode} />}</>);
}

function WeekReview() {
  const { loading, data, targets } = useExecData(); const reviews = useRows('weeklyReviews'); const fin = useFinanceData(); const biz = useBizData(); const apps = useRows('applications'); const contacts = useRows('contacts'); const tasks = useRows('tasks'); const assessments = useRows('assessments'); const events = useRows('events');
  const toast = useToast();
  const now = today(); const isSunday = weekStart(now) === addDays(now, -6);
  const [ws, setWs] = useState(weekStart(now));
  const review = reviews?.find((r) => r.weekStart === ws);
  const [f, setF] = useState({ accomplished: '', closer: '', wasted: '', avoiding: '', t1: '', t2: '', t3: '' });
  useEffect(() => { setF({ accomplished: review?.accomplished ?? '', closer: review?.closer ?? '', wasted: review?.wasted ?? '', avoiding: review?.avoiding ?? '', t1: review?.topThree?.[0] ?? '', t2: review?.topThree?.[1] ?? '', t3: review?.topThree?.[2] ?? '' }); }, [review?.id, ws]); // eslint-disable-line react-hooks/exhaustive-deps
  const we = weekEnd(ws); const current = ws === weekStart(now);
  const summary = useMemo(() => {
    if (loading || fin.loading || biz.loading || !apps || !contacts || !tasks || !assessments || !events) return null;
    const sc = weekScore(ws, targets, data, now);
    const start = ws; const end = we > now ? now : we;
    const mk = monthKey(ws);
    const nwStart = netWorthAt(addDays(ws, -1), fin.accounts, fin.txns, fin.positions, fin.valuations).total; const nwEnd = netWorthAt(end, fin.accounts, fin.txns, fin.positions, fin.valuations).total;
    const spent = -fin.txns.filter((t) => t.kind === 'expense' && inRange(t.date, start, end) && fin.accounts.find((a) => a.id === t.accountId)?.ownership === 'mine').reduce((a, t) => a + t.amount, 0);
    const earned = fin.txns.filter((t) => (t.kind === 'income' || t.kind === 'drawing') && inRange(t.date, start, end) && fin.accounts.find((a) => a.id === t.accountId)?.ownership === 'mine').reduce((a, t) => a + t.amount, 0);
    const jobs = biz.data.jobs.filter((j) => j.status === 'completed' && inRange(j.date, start, end) && !(biz.data.snapshots.some((s) => j.date >= s.coversFrom && j.date <= s.coversThrough)));
    const nextW = { from: addDays(we, 1), to: addDays(we, 14) };
    const deadlines = [...apps.filter((a) => a.deadline && inRange(a.deadline, nextW.from, nextW.to) && ['wishlist', 'preparing'].includes(a.stage)).map((a) => ({ t: `Application: ${a.role}, ${a.company}`, d: a.deadline! })), ...assessments.filter((a) => a.dueDate && inRange(a.dueDate, nextW.from, nextW.to) && a.status !== 'marked' && a.status !== 'submitted').map((a) => ({ t: `Assessment: ${a.title}`, d: a.dueDate! })), ...tasks.filter((t) => t.status === 'todo' && t.dueDate && inRange(t.dueDate, nextW.from, nextW.to)).map((t) => ({ t: `Task: ${t.title}`, d: t.dueDate! }))].sort((a, b) => a.d.localeCompare(b.d));
    const done = tasks.filter((t) => t.status === 'done' && t.completedAt && inRange(t.completedAt.slice(0, 10), start, end));
    const missed = sc.rows.filter((r) => r.count < r.goal).map((r) => `${r.target.label}: ${r.count} of ${Number.isInteger(r.goal) ? r.goal : r.goal.toFixed(1)}`);
    const weekBiz = monthMetrics(mk, biz.data);
    const evCount = events.filter((e) => inRange(e.startDate, start, end)).length;
    return { sc, nwChange: nwEnd - nwStart, spent, earned, jobs, jobsRevenue: jobs.reduce((a, j) => a + j.price, 0), deadlines, done, missed, followUps: contactNudges(contacts, end), funnel: funnel(apps), weekBiz, evCount, hasFinance: fin.accounts.length > 0, due: dueItems(fin.recurring, fin.obligations, fin.positions, now, 14).filter((d) => d.direction === 'out') };
  }, [loading, fin, biz, apps, contacts, tasks, assessments, events, ws, data, targets, now, we]);
  if (!summary || !reviews) return <div className="space-y-4"><CardSkeleton /><CardSkeleton rows={5} /></div>;
  const s = summary;
  const risks: string[] = [];
  if (s.sc.score !== null && s.sc.score < 40 && s.sc.complete) risks.push('Execution was low this week. Check whether targets fit your real capacity before blaming effort.');
  if (s.followUps.length > 2) risks.push(`${s.followUps.length} professional relationships are due a check-in.`);
  if (s.deadlines.some((d) => d.d <= addDays(we, 7))) risks.push('Deadlines land in the coming week.');
  if (s.due.some((d) => d.overdue)) risks.push('A payment is overdue.');
  const priorities = [...s.deadlines.slice(0, 2).map((d) => d.t), ...(s.sc.rows.filter((r) => r.count < r.goal).sort((a, b) => b.target.weight - a.target.weight).slice(0, 2).map((r) => `Complete: ${r.target.label}`))].slice(0, 3);
  async function save(complete: boolean) {
    const row = { weekStart: ws, accomplished: f.accomplished, closer: f.closer, wasted: f.wasted, avoiding: f.avoiding, topThree: [f.t1, f.t2, f.t3].filter(Boolean), completedAt: complete ? new Date().toISOString() : review?.completedAt ?? null, scoreAtReview: complete ? s.sc.score : review?.scoreAtReview ?? null };
    if (review) await patch('weeklyReviews', review.id, row); else await create('weeklyReviews', row);
    toast({ title: complete ? 'Review completed' : 'Draft saved' });
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-1"><button type="button" aria-label="Previous week" className="size-11 grid place-items-center rounded-ctl hover:bg-surface-2" onClick={() => setWs(addDays(ws, -7))}><ChevronLeft className="size-5" /></button><div className="text-center min-w-44"><div className="text-sm font-medium">{fmtDayShort(ws)} to {fmtDayShort(we)}</div><div className="text-xs text-ink-3">{current ? 'This week (in progress)' : 'Complete week'}</div></div><button type="button" aria-label="Next week" disabled={ws >= weekStart(now)} className="size-11 grid place-items-center rounded-ctl hover:bg-surface-2 disabled:opacity-30" onClick={() => setWs(addDays(ws, 7))}><ChevronRight className="size-5" /></button></div>{review?.completedAt ? <Badge tone="accent">Completed</Badge> : isSunday && current ? <Badge tone="info">Sunday review is ready</Badge> : null}</div>
      {current && <p className="text-xs text-ink-3 bg-surface border border-line rounded-ctl px-3 py-2">This week is not over, so figures are partial and are not comparable with complete weeks. {isSunday ? '' : 'The full review is best written on Sunday.'}</p>}
      <div className="grid gap-4 md:grid-cols-4">
        <Card><Stat label="Execution score" value={s.sc.score === null ? 'Paused' : String(Math.round(s.sc.score))} sub={s.sc.status === 'paused' ? 'Excluded from averages' : s.sc.complete ? 'Final' : 'Provisional'} prov="calculated" /></Card>
        <Card><Stat label="Net worth change" value={s.hasFinance ? fmtMoney(s.nwChange, { sign: true, whole: true }) : 'No data'} sub={s.hasFinance ? `In ${fmtMoney(s.earned, { whole: true })} · out ${fmtMoney(s.spent, { whole: true })}` : 'No accounts yet'} prov={s.hasFinance ? 'calculated' : 'unavailable'} /></Card>
        <Card><Stat label="EXTERMA jobs" value={String(s.jobs.length)} sub={`${fmtMoney(s.jobsRevenue, { whole: true })} revenue (ledger)`} prov="calculated" /></Card>
        <Card><Stat label="Tasks completed" value={String(s.done.length)} sub={`${s.evCount} calendar events`} /></Card>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card><CardHeader title="Targets" sub="Controllable actions, not outcomes" />{s.sc.status === 'paused' ? <p className="text-sm text-ink-2">Paused week{s.sc.reason ? `: ${s.sc.reason}` : ''}.</p> : <ul className="space-y-2.5">{s.sc.rows.map((r) => <li key={r.target.id}><div className="flex justify-between text-[13px] mb-1"><span>{r.target.label}</span><span className="num text-ink-3">{r.count}/{Number.isInteger(r.goal) ? r.goal : r.goal.toFixed(1)}</span></div><ProgressBar value={r.ratio * 100} label={r.target.label} /></li>)}</ul>}</Card>
        <Card><CardHeader title="Looking ahead" sub="Next two weeks" />
          {s.deadlines.length === 0 ? <p className="text-[13px] text-ink-3">No dated deadlines found.</p> : <ul className="space-y-1.5 mb-3">{s.deadlines.slice(0, 6).map((d, i) => <li key={i} className="flex justify-between gap-3 text-sm"><span className="truncate">{d.t}</span><span className="text-ink-3 text-xs shrink-0 pt-0.5">{fmtDayShort(d.d)}</span></li>)}</ul>}
          {s.followUps.length > 0 && <><div className="label mt-3 mb-1">People to follow up</div><ul className="text-sm space-y-1">{s.followUps.slice(0, 4).map((n) => <li key={n.contact.id}><Link to={`/work/career/contacts?open=${n.contact.id}`} className="hover:text-accent">{n.contact.name}</Link></li>)}</ul></>}
          {risks.length > 0 && <><div className="label mt-3 mb-1">Emerging risks</div><ul className="text-sm text-warn space-y-1">{risks.map((r) => <li key={r}>{r}</li>)}</ul></>}</Card>
      </div>
      {s.missed.length > 0 && s.sc.status !== 'paused' && <Card><CardHeader title="Missed commitments" /><ul className="text-sm text-ink-2 space-y-1">{s.missed.map((m) => <li key={m}>{m}</li>)}</ul></Card>}
      {priorities.length > 0 && !f.t1 && <Card><CardHeader title="Suggested priorities for next week" sub="From deadlines and unmet targets. Edit freely." /><ul className="text-sm space-y-1">{priorities.map((p) => <li key={p}>{p}</li>)}</ul><Button size="sm" className="mt-3" onClick={() => setF({ ...f, t1: priorities[0] ?? '', t2: priorities[1] ?? '', t3: priorities[2] ?? '' })}>Use as my three</Button></Card>}
      <Card><CardHeader title="Your reflection" sub="Short answers are fine" />
        <div className="space-y-4">
          <Field label="What did I accomplish?"><Textarea rows={2} value={f.accomplished} onChange={(e) => setF({ ...f, accomplished: e.target.value })} /></Field>
          <Field label="What moved me closer to financial independence?"><Textarea rows={2} value={f.closer} onChange={(e) => setF({ ...f, closer: e.target.value })} /></Field>
          <Field label="Where did I waste time?"><Textarea rows={2} value={f.wasted} onChange={(e) => setF({ ...f, wasted: e.target.value })} /></Field>
          <Field label="What am I avoiding because it is difficult?"><Textarea rows={2} value={f.avoiding} onChange={(e) => setF({ ...f, avoiding: e.target.value })} /></Field>
          <div className="space-y-2"><div className="text-xs font-medium text-ink-2">My three most important objectives next week</div><Input aria-label="Priority 1" value={f.t1} onChange={(e) => setF({ ...f, t1: e.target.value })} placeholder="1" /><Input aria-label="Priority 2" value={f.t2} onChange={(e) => setF({ ...f, t2: e.target.value })} placeholder="2" /><Input aria-label="Priority 3" value={f.t3} onChange={(e) => setF({ ...f, t3: e.target.value })} placeholder="3" /></div>
          <div className="flex justify-end gap-2"><Button onClick={() => save(false)}>Save draft</Button><Button variant="primary" icon={<Check className="size-4" />} onClick={() => save(true)}>{review?.completedAt ? 'Update review' : 'Complete review'}</Button></div></div></Card>
      <HistoryList />
    </div>
  );
}
function HistoryList() {
  const reviews = useRows('weeklyReviews');
  if (!reviews?.length) return null;
  const list = [...reviews].filter((r) => r.completedAt).sort((a, b) => b.weekStart.localeCompare(a.weekStart)).slice(0, 8);
  if (!list.length) return null;
  return <Card><CardHeader title="Past reviews" /><div className="divide-y divide-line">{list.map((r) => <ListRow key={r.id} title={`Week of ${fmtDate(r.weekStart)}`} sub={r.topThree.join(' · ') || r.accomplished.slice(0, 80)} right={r.scoreAtReview !== null && r.scoreAtReview !== undefined ? <span className="num text-sm">{Math.round(r.scoreAtReview)}</span> : undefined} />)}</div></Card>;
}

function PeriodReview({ kind }: { kind: 'month' | 'quarter' }) {
  const fin = useFinanceData(); const biz = useBizData(); const exec = useExecData(); const reviews = useRows('periodReviews'); const toast = useToast();
  const now = today(); const nowMk = monthKey(now);
  const [offset, setOffset] = useState(-1);
  const period = kind === 'month' ? addMonthKey(nowMk, offset) : (() => { const q = quarterOf(addDays(quarterOf(now).start, offset * 92 + (offset < 0 ? 0 : 0))); return `${q.start}`; })();
  const months = kind === 'month' ? [period] : [monthKey(period), addMonthKey(monthKey(period), 1), addMonthKey(monthKey(period), 2)];
  const label = kind === 'month' ? fmtMonthLong(period) : quarterOf(period).label;
  const complete = months[months.length - 1] < nowMk;
  const prevMonths = months.map((m) => addMonthKey(m, kind === 'month' ? -1 : -3));
  const prevComplete = prevMonths[prevMonths.length - 1] < nowMk;
  const rv = reviews?.find((r) => r.kind === kind && r.period === (kind === 'month' ? period : quarterOf(period).label));
  const [notes, setNotes] = useState(''); useEffect(() => setNotes(rv?.notes ?? ''), [rv?.id, rv?.notes, period]);
  const rows = useMemo(() => {
    if (fin.loading || biz.loading || exec.loading) return null;
    const f = (ms: string[]) => ({ income: ms.reduce((a, m) => a + flowForMonth(fin.txns, fin.accounts, m).income, 0), exp: ms.reduce((a, m) => a + flowForMonth(fin.txns, fin.accounts, m).expenses, 0) });
    const b = (ms: string[]) => ({ rev: ms.reduce((a, m) => a + monthMetrics(m, biz.data).revenue, 0), prof: ms.map((m) => monthMetrics(m, biz.data).profit) });
    const scores = (ms: string[]) => { const out: number[] = []; for (let w = weekStart(`${ms[0]}-01`); w <= `${ms[ms.length - 1]}-31`; w = addDays(w, 7)) { if (!ms.includes(monthKey(w))) continue; const s = weekScore(w, exec.targets, exec.data, now); if (s.score !== null && s.complete) out.push(s.score); } return out; };
    const cur = { f: f(months), b: b(months), s: scores(months) }; const prev = { f: f(prevMonths), b: b(prevMonths), s: scores(prevMonths) };
    return { cur, prev };
  }, [fin, biz, exec, months.join(), now]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!rows) return <CardSkeleton rows={5} />;
  const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  const can = complete && prevComplete;
  const delta = (a: number, b: number) => (b === 0 ? 'n/a' : `${a >= b ? '+' : ''}${(((a - b) / Math.abs(b)) * 100).toFixed(0)}%`);
  const hasProfit = !rows.cur.b.prof.includes(null);
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-1"><button type="button" aria-label="Previous period" className="size-11 grid place-items-center rounded-ctl hover:bg-surface-2" onClick={() => setOffset(offset - 1)}><ChevronLeft className="size-5" /></button><div className="text-center min-w-40"><div className="text-sm font-medium">{label}</div><div className="text-xs text-ink-3">{complete ? 'Complete period' : 'In progress'}</div></div><button type="button" aria-label="Next period" disabled={offset >= 0} className="size-11 grid place-items-center rounded-ctl hover:bg-surface-2 disabled:opacity-30" onClick={() => setOffset(offset + 1)}><ChevronRight className="size-5" /></button></div>
      {!complete && <p className="text-xs text-warn bg-warn-soft rounded-ctl px-3 py-2">This period is still in progress. Figures are partial, so comparisons with the previous period are hidden.</p>}
      {complete && !prevComplete && null}
      <Card><CardHeader title="Period summary" sub={can ? 'Compared with the previous complete period' : 'No comparison shown'} />
        <div className="overflow-x-auto -mx-1"><table className="w-full text-sm num"><thead><tr className="text-left text-xs text-ink-3"><th className="py-2 pr-3 font-medium">Measure</th><th className="py-2 px-3 font-medium text-right">{label}</th>{can && <><th className="py-2 px-3 font-medium text-right">Previous</th><th className="py-2 pl-3 font-medium text-right">Change</th></>}</tr></thead><tbody className="divide-y divide-line">
          <tr><td className="py-2.5 pr-3">Personal income</td><td className="px-3 text-right">{fmtMoney(rows.cur.f.income, { whole: true })}</td>{can && <><td className="px-3 text-right text-ink-3">{fmtMoney(rows.prev.f.income, { whole: true })}</td><td className="pl-3 text-right">{delta(rows.cur.f.income, rows.prev.f.income)}</td></>}</tr>
          <tr><td className="py-2.5 pr-3">Personal spending</td><td className="px-3 text-right">{fmtMoney(rows.cur.f.exp, { whole: true })}</td>{can && <><td className="px-3 text-right text-ink-3">{fmtMoney(rows.prev.f.exp, { whole: true })}</td><td className="pl-3 text-right">{delta(rows.cur.f.exp, rows.prev.f.exp)}</td></>}</tr>
          <tr><td className="py-2.5 pr-3">EXTERMA revenue</td><td className="px-3 text-right">{fmtMoney(rows.cur.b.rev, { whole: true })}</td>{can && <><td className="px-3 text-right text-ink-3">{fmtMoney(rows.prev.b.rev, { whole: true })}</td><td className="pl-3 text-right">{delta(rows.cur.b.rev, rows.prev.b.rev)}</td></>}</tr>
          <tr><td className="py-2.5 pr-3">EXTERMA profit (est.)</td><td className="px-3 text-right">{hasProfit ? fmtMoney(rows.cur.b.prof.reduce((a: number, x) => a + (x ?? 0), 0), { whole: true }) : 'No data'}</td>{can && <><td className="px-3 text-right text-ink-3">{!rows.prev.b.prof.includes(null) ? fmtMoney(rows.prev.b.prof.reduce((a: number, x) => a + (x ?? 0), 0), { whole: true }) : 'No data'}</td><td className="pl-3 text-right">{hasProfit && !rows.prev.b.prof.includes(null) ? delta(rows.cur.b.prof.reduce((a: number, x) => a + (x ?? 0), 0), rows.prev.b.prof.reduce((a: number, x) => a + (x ?? 0), 0)) : 'n/a'}</td></>}</tr>
          <tr><td className="py-2.5 pr-3">Avg weekly execution</td><td className="px-3 text-right">{avg(rows.cur.s) === null ? 'No data' : Math.round(avg(rows.cur.s)!)}</td>{can && <><td className="px-3 text-right text-ink-3">{avg(rows.prev.s) === null ? 'No data' : Math.round(avg(rows.prev.s)!)}</td><td className="pl-3 text-right">{avg(rows.cur.s) !== null && avg(rows.prev.s) !== null ? `${Math.round(avg(rows.cur.s)! - avg(rows.prev.s)!)} pts` : 'n/a'}</td></>}</tr>
        </tbody></table></div>
        <p className="text-xs text-ink-3 mt-3">Paused weeks are excluded from execution averages. Profit may include allocated snapshot spend, see EXTERMA.</p></Card>
      {kind === 'quarter' && (fin.txns.length > 0) && <Card><CardHeader title="Months in this quarter" /><MoneyBars label="Monthly income and spending in this quarter" data={months.map((m) => { const fl = flowForMonth(fin.txns, fin.accounts, m); return { x: fmtMonthLong(m).split(' ')[0], Income: fl.income, Spending: fl.expenses }; })} series={[{ key: 'Income', label: 'Income' }, { key: 'Spending', label: 'Spending', color: 'var(--c2)' }]} height={180} /></Card>}
      <Card><CardHeader title={`${kind === 'month' ? 'Monthly' : 'Quarterly'} reflection`} />
        <Field label="What worked, what did not, and what changes next period?"><Textarea rows={5} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        <div className="flex justify-end mt-3"><Button variant="primary" onClick={async () => { const key = kind === 'month' ? period : quarterOf(period).label; const row = { kind, period: key, notes, completedAt: new Date().toISOString() }; if (rv) await patch('periodReviews', rv.id, row); else await create('periodReviews', row); toast({ title: 'Saved' }); }}>Save</Button></div></Card>
      {!fin.txns.length && !biz.data.jobs.length && !biz.data.snapshots.length && <EmptyState title="Reviews fill in as you use the app" />}
    </div>
  );
}

