import { useMemo } from 'react';
import { AlertTriangle, ArrowRight, Info, X } from 'lucide-react';
import { Link } from 'react-router';
import { Badge, Button, Card, CardHeader, CardSkeleton, EmptyState, ListRow, PageHeader, ProgressBar, ProvBadge, Stat } from '@/ui/primitives';
import { useRows, useSetting } from '@/hooks/data';
import { useAlerts } from '@/hooks/useAlerts';
import { useFinanceData } from '@/features/finance/data';
import { useBizData } from '@/features/exterma/data';
import { useExecData } from '@/features/goals/data';
import { useEducation } from '@/features/education/Education';
import { DailyCheckIn } from '@/features/goals/Today';
import { currentValue, progressOf, useLinkedValues } from '@/features/goals/Goals';
import { weekScore } from '@/domain/execution';
import { netWorthAt, flowForMonth, dueItems } from '@/domain/finance';
import { monthMetrics } from '@/domain/exterma';
import { programme } from '@/domain/education';
import { WIDGET_DEFS, type WidgetPref } from '@/domain/settings';
import { STAGES } from '@/domain/career';
import { ageOn, diffDays, fmtDate, fmtDayShort, fmtMonthLong, fmtTime, greeting, monthKey, nextBirthday, today, addDays, weekStart } from '@/lib/dates';
import { fmtMoney } from '@/lib/money';
import { patch } from '@/db/db';
import { cx } from '@/lib/cx';

export default function Home() {
  const [profile] = useSetting('profile'); const [widgets] = useSetting('widgets');
  const now = today();
  const order: WidgetPref[] = [...widgets, ...WIDGET_DEFS.filter((w) => !widgets.some((x) => x.id === w.id)).map((w) => ({ id: w.id, visible: true }))];
  const age = profile.birthDate ? ageOn(profile.birthDate, now) : null;
  const nb = profile.birthDate && age !== null ? nextBirthday(profile.birthDate, age + 1) : null;
  const days = nb ? diffDays(now, nb) : null;
  return (<>
    <PageHeader title={`${greeting()}${profile.name ? `, ${profile.name.split(' ')[0]}` : ''}`} sub={<span>{fmtDate(now)}{age !== null && days !== null ? ` · ${age} years old, ${days === 0 ? 'birthday today' : `${age + 1} in ${days} days`}` : ''}</span>} />
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3 items-start">
      {order.filter((w) => w.visible).map((w) => <div key={w.id} className={cx('min-w-0', ['alerts', 'focus'].includes(w.id) && 'md:col-span-2 xl:col-span-1')}><Widget id={w.id} /></div>)}
    </div>
    {order.every((w) => !w.visible) && <EmptyState title="All widgets are hidden" body="Turn some back on in Settings." action={<Button to="/more/settings">Open settings</Button>} />}
  </>);
}

function Widget({ id }: { id: string }) {
  switch (id) {
    case 'focus': return <Focus />; case 'score': return <Score />; case 'alerts': return <Alerts />; case 'agenda': return <Agenda />; case 'deadlines': return <Deadlines />;
    case 'money': return <Money />; case 'exterma': return <Exterma />; case 'pipeline': return <Pipeline />; case 'academic': return <Academic />; case 'obligations': return <Obligations />;
    case 'objectives': return <Objectives />; case 'review': return <ReviewW />; default: return null;
  }
}

function Focus() {
  const tasks = useRows('tasks'); const now = today();
  if (!tasks) return <CardSkeleton rows={3} />;
  const focus = tasks.filter((t) => t.status === 'todo' && t.focusDate === now).sort((a, b) => a.priority - b.priority);
  return (<div className="space-y-4"><Card><CardHeader title="Today's focus" to="/goals" />
    {focus.length === 0 ? <p className="text-[13px] text-ink-3">No priorities chosen for today. <Link className="text-accent" to="/goals">Choose up to three.</Link></p> : <ul className="divide-y divide-line">{focus.map((t) => <li key={t.id} className="flex items-center gap-3 min-h-12"><button type="button" aria-label={`Complete ${t.title}`} className="size-6 rounded-md border border-line-strong hover:border-accent shrink-0" onClick={() => patch('tasks', t.id, { status: 'done', completedAt: new Date().toISOString() })} /><span className="text-sm">{t.title}</span></li>)}</ul>}</Card><DailyCheckIn /></div>);
}

function Score() {
  const { loading, data, targets } = useExecData(); const ws = weekStart();
  const s = useMemo(() => (loading ? null : weekScore(ws, targets, data)), [loading, ws, targets, data]);
  if (!s) return <CardSkeleton rows={4} />;
  return (<Card><CardHeader title="Weekly execution" to="/goals" action={<ProvBadge kind="calculated" />} />
    {s.status === 'paused' ? <p className="text-sm text-ink-2">Paused this week. Not scored.</p> : s.rows.length === 0 ? <p className="text-[13px] text-ink-3">No active targets. Set them in Settings.</p> : <>
      <div className="flex items-end gap-2 mb-3"><span className="text-3xl font-semibold num">{s.score === null ? 'n/a' : Math.round(s.score)}</span><span className="text-xs text-ink-3 pb-1">out of 100{s.complete ? '' : ', week in progress'}</span></div>
      <ul className="space-y-2">{s.rows.slice(0, 5).map((r) => <li key={r.target.id}><div className="flex justify-between text-xs mb-1 text-ink-2"><span className="truncate pr-2">{r.target.label}</span><span className="num">{r.count}/{Number.isInteger(r.goal) ? r.goal : r.goal.toFixed(1)}</span></div><ProgressBar value={r.ratio * 100} label={r.target.label} /></li>)}</ul></>}</Card>);
}

function Alerts() {
  const { alerts, dismiss } = useAlerts();
  if (!alerts) return <CardSkeleton rows={3} />;
  return (<Card><CardHeader title="Needs attention" sub={alerts.length ? `${alerts.length} item${alerts.length > 1 ? 's' : ''}` : undefined} />
    {alerts.length === 0 ? <p className="text-[13px] text-ink-3">Nothing needs attention.</p> : <ul className="divide-y divide-line">{alerts.slice(0, 6).map((a) => <li key={a.id} className="flex items-center gap-2 py-2"><span className={cx('shrink-0', a.severity === 'critical' ? 'text-danger' : a.severity === 'warn' ? 'text-warn' : 'text-info')}>{a.severity === 'info' ? <Info className="size-4" aria-label="Information" /> : <AlertTriangle className="size-4" aria-label={a.severity === 'critical' ? 'Critical' : 'Warning'} />}</span><Link to={a.to} className="flex-1 min-w-0"><div className="text-sm truncate">{a.title}</div>{a.detail && <div className="text-xs text-ink-3">{a.detail}</div>}</Link><button type="button" aria-label={`Dismiss ${a.title}`} className="size-9 grid place-items-center text-ink-3 hover:text-ink" onClick={() => dismiss(a.id)}><X className="size-4" /></button></li>)}</ul>}</Card>);
}

function Agenda() {
  const events = useRows('events'); const now = today();
  if (!events) return <CardSkeleton rows={3} />;
  const list = events.filter((e) => e.endDate >= now && e.startDate <= addDays(now, 7)).sort((a, b) => a.start.localeCompare(b.start)).slice(0, 5);
  return (<Card><CardHeader title="Upcoming appointments" to="/more/calendar" />{list.length === 0 ? <p className="text-[13px] text-ink-3">Nothing in the next 7 days.</p> : <div className="divide-y divide-line">{list.map((e) => <ListRow key={e.id} title={e.title} sub={`${e.startDate === now ? 'Today' : fmtDayShort(e.startDate)}${e.allDay ? ', all day' : ` ${fmtTime(e.start)}`}`} to={`/more/calendar?open=${e.id}`} />)}</div>}</Card>);
}

function Deadlines() {
  const apps = useRows('applications'); const ass = useRows('assessments'); const tasks = useRows('tasks'); const now = today();
  if (!apps || !ass || !tasks) return <CardSkeleton rows={3} />;
  const to = addDays(now, 21);
  const list = [...apps.filter((a) => a.deadline && ['wishlist', 'preparing'].includes(a.stage) && a.deadline <= to).map((a) => ({ id: a.id, t: `${a.role}, ${a.company}`, d: a.deadline!, k: 'Application', to: `/work/career?open=${a.id}` })), ...ass.filter((a) => a.dueDate && !['submitted', 'marked'].includes(a.status) && a.dueDate <= to).map((a) => ({ id: a.id, t: a.title, d: a.dueDate!, k: 'Assessment', to: '/work/education/modules' })), ...tasks.filter((t) => t.status === 'todo' && t.dueDate && t.dueDate <= to).map((t) => ({ id: t.id, t: t.title, d: t.dueDate!, k: 'Task', to: `/goals?open=${t.id}` }))].sort((a, b) => a.d.localeCompare(b.d)).slice(0, 6);
  return (<Card><CardHeader title="Upcoming deadlines" sub="Next 3 weeks" />{list.length === 0 ? <p className="text-[13px] text-ink-3">No dated deadlines.</p> : <div className="divide-y divide-line">{list.map((i) => <ListRow key={i.k + i.id} title={i.t} sub={i.k} right={<span className={cx('text-xs num', i.d < now ? 'text-danger' : 'text-ink-3')}>{i.d < now ? 'Overdue' : fmtDayShort(i.d)}</span>} to={i.to} />)}</div>}</Card>);
}

function Money() {
  const f = useFinanceData(); const now = today();
  if (f.loading) return <CardSkeleton rows={3} />;
  if (!f.accounts.length) return <Card><CardHeader title="Net worth" to="/finance" /><EmptyState title="No accounts yet" body="Add an account to see net worth and cash flow." action={<Button size="sm" to="/finance/accounts">Add account</Button>} /></Card>;
  const nw = netWorthAt(now, f.accounts, f.txns, f.positions, f.valuations); const fl = flowForMonth(f.txns, f.accounts, monthKey(now));
  return (<Card><CardHeader title="Net worth" to="/finance" action={<ProvBadge kind="calculated" />} /><div className="grid grid-cols-2 gap-4"><Stat label="Net worth" value={fmtMoney(nw.total, { whole: true })} size="lg" /><Stat label={`${fmtMonthLong(monthKey(now)).split(' ')[0]} income`} value={fmtMoney(fl.income, { whole: true })} sub={`Spent ${fmtMoney(fl.expenses, { whole: true })}`} /></div></Card>);
}

function Exterma() {
  const biz = useBizData(); const now = today();
  if (biz.loading) return <CardSkeleton rows={3} />;
  const m = monthMetrics(monthKey(now), biz.data); const empty = !biz.data.jobs.length && !biz.data.snapshots.length;
  return (<Card><CardHeader title={`EXTERMA, ${fmtMonthLong(monthKey(now)).split(' ')[0]}`} to="/work/exterma" action={<ProvBadge kind={m.fromSnapshot ? 'historical' : empty ? 'unavailable' : 'calculated'} />} />
    {empty ? <p className="text-[13px] text-ink-3">No jobs or historical snapshot recorded.</p> : <div className="grid grid-cols-2 gap-4"><Stat label="Revenue" value={fmtMoney(m.revenue, { whole: true })} sub={`${m.jobs} jobs${m.fromSnapshot ? ', includes snapshot' : ''}`} /><Stat label="Profit (pre-tax)" value={m.profit === null ? 'No data' : fmtMoney(m.profit, { whole: true })} sub={m.profitEstimated ? 'Estimate' : undefined} /></div>}</Card>);
}

function Pipeline() {
  const apps = useRows('applications');
  if (!apps) return <CardSkeleton rows={3} />;
  const active = apps.filter((a) => !['rejected', 'withdrawn', 'accepted'].includes(a.stage));
  return (<Card><CardHeader title="Career pipeline" to="/work/career" />{apps.length === 0 ? <p className="text-[13px] text-ink-3">No applications tracked yet.</p> : <><div className="text-sm mb-2"><span className="num font-semibold">{active.length}</span> active of {apps.length}</div><div className="flex flex-wrap gap-1.5">{STAGES.filter((s) => active.some((a) => a.stage === s.id)).map((s) => <Badge key={s.id}>{s.label} {active.filter((a) => a.stage === s.id).length}</Badge>)}</div></>}</Card>);
}

function Academic() {
  const e = useEducation(); const now = today();
  if (e.loading) return <CardSkeleton rows={3} />;
  const p = programme(e.modules, e.assessments, e.grading);
  const next = e.assessments.filter((a) => a.dueDate && !['submitted', 'marked'].includes(a.status)).sort((a, b) => a.dueDate!.localeCompare(b.dueDate!)).slice(0, 2);
  return (<Card><CardHeader title="Academic progress" to="/work/education" />{e.modules.length === 0 ? <p className="text-[13px] text-ink-3">No modules added.</p> : <><div className="grid grid-cols-2 gap-4 mb-3"><Stat label="Average so far" value={p.average === null ? 'No marks' : `${p.average.toFixed(1)}%`} sub={p.band ?? undefined} prov="calculated" /><Stat label="Credits marked" value={`${p.markedCredits}/${p.totalCredits}`} /></div>{next.map((a) => <div key={a.id} className="text-xs text-ink-2 flex justify-between"><span className="truncate pr-2">{a.title}</span><span className="num">{a.dueDate! < now ? 'Overdue' : fmtDayShort(a.dueDate!)}</span></div>)}</>}</Card>);
}

function Obligations() {
  const f = useFinanceData(); const now = today();
  if (f.loading) return <CardSkeleton rows={3} />;
  const items = dueItems(f.recurring, f.obligations, f.positions, now, 30).filter((d) => d.direction === 'out').slice(0, 5);
  return (<Card><CardHeader title="Upcoming payments" sub="Next 30 days" to="/finance/bills" />{items.length === 0 ? <p className="text-[13px] text-ink-3">Nothing due.</p> : <div className="divide-y divide-line">{items.map((d) => <ListRow key={d.id} title={d.title} sub={d.overdue ? 'Overdue' : fmtDayShort(d.date)} right={<span className="num text-sm">{fmtMoney(d.amount)}</span>} />)}</div>}</Card>);
}

function Objectives() {
  const goals = useRows('goals'); const linked = useLinkedValues(); const now = today();
  if (!goals) return <CardSkeleton rows={3} />;
  const act = goals.filter((g) => g.status === 'active' && ['annual', 'quarterly'].includes(g.level)).sort((a, b) => (a.deadline ?? '9').localeCompare(b.deadline ?? '9')).slice(0, 4);
  return (<Card><CardHeader title="Objectives" to="/goals/tree" />{act.length === 0 ? <p className="text-[13px] text-ink-3">No annual or quarterly objectives yet.</p> : <ul className="space-y-3">{act.map((g) => { const p = progressOf(g, goals, linked); const cv = currentValue(g, linked); return <li key={g.id}><div className="flex justify-between text-[13px] mb-1"><span className="truncate pr-2">{g.title}</span><span className="num text-ink-3">{Math.round(p)}%</span></div><ProgressBar value={p} label={g.title} tone={g.deadline && g.deadline < now && p < 100 ? 'danger' : 'accent'} />{g.target && cv === null && <p className="text-[11px] text-ink-3 mt-1">No linked data yet</p>}</li>; })}</ul>}</Card>);
}

function ReviewW() {
  const reviews = useRows('weeklyReviews'); const ws = weekStart();
  if (!reviews) return <CardSkeleton rows={2} />;
  const cur = reviews.find((r) => r.weekStart === ws && r.completedAt); const last = [...reviews].filter((r) => r.completedAt).sort((a, b) => b.weekStart.localeCompare(a.weekStart))[0];
  return (<Card><CardHeader title="Weekly review" to="/more/reviews" /><p className="text-sm">{cur ? 'This week is reviewed.' : 'Not yet reviewed this week.'}</p>{last && <p className="text-xs text-ink-3 mt-1">Last completed: week of {fmtDate(last.weekStart)}</p>}<Button size="sm" className="mt-3" to="/more/reviews" icon={<ArrowRight className="size-4" />}>{cur ? 'View' : 'Start review'}</Button></Card>);
}
