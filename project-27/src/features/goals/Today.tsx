import { useMemo, useState } from 'react';
import { Check, ListChecks, Plus, Sparkles } from 'lucide-react';
import { Button, Card, CardHeader, CardSkeleton, EmptyState, ProgressBar } from '@/ui/primitives';
import { Checkbox, Field, Input, Scale, Select, Textarea } from '@/ui/forms';
import { Sheet, useToast } from '@/ui/overlay';
import { useRows } from '@/hooks/data';
import { create, patch } from '@/db/db';
import { useExecData } from './data';
import { TaskSheet } from './TaskSheet';
import { weekScore } from '@/domain/execution';
import type { ActionKind, Task } from '@/db/types';
import { addDays, fmtDateLong, fmtDayShort, today, weekStart, weekEnd, diffDays, fmtDate } from '@/lib/dates';
import { useOpenParam } from '@/hooks/useOpenParam';
import { cx } from '@/lib/cx';

const LOGGABLE: { kind: ActionKind; source: string; label: string }[] = [
  { kind: 'process_improvement', source: 'log_process_improvement', label: 'EXTERMA process improvement' }, { kind: 'growth_experiment', source: 'log_growth_experiment', label: 'Growth experiment' },
  { kind: 'financial_review', source: 'log_financial_review', label: 'Financial review' }, { kind: 'reflection', source: 'log_reflection', label: 'Personal reflection' },
];

export function DailyCheckIn() {
  const checkins = useRows('checkins'); const toast = useToast();
  const now = today(); const cur = checkins?.find((c) => c.date === now);
  const [open, setOpen] = useState(false); const [energy, setEnergy] = useState(3); const [focus, setFocus] = useState(3); const [win, setWin] = useState(''); const [blocker, setBlocker] = useState('');
  const start = () => { setEnergy(cur?.energy ?? 3); setFocus(cur?.focus ?? 3); setWin(cur?.win ?? ''); setBlocker(cur?.blocker ?? ''); setOpen(true); };
  return (
    <Card>
      <CardHeader title="Daily check-in" sub="Under two minutes. No streaks." action={<Button size="sm" variant={cur ? 'ghost' : 'primary'} onClick={start}>{cur ? 'Edit' : 'Check in'}</Button>} />
      {cur ? <div className="flex gap-6 text-sm"><span>Energy <b className="num">{cur.energy}</b>/5</span><span>Focus <b className="num">{cur.focus}</b>/5</span>{cur.win && <span className="text-ink-2 truncate">Win: {cur.win}</span>}</div> : <p className="text-[13px] text-ink-3">Two taps and one line. Skipping a day costs nothing.</p>}
      <Sheet open={open} onClose={() => setOpen(false)} title="Daily check-in" footer={<><Button onClick={() => setOpen(false)}>Cancel</Button><Button variant="primary" icon={<Check className="size-4" />} onClick={async () => { const row = { date: now, energy, focus, win: win.trim() || undefined, blocker: blocker.trim() || undefined }; if (cur) await patch('checkins', cur.id, row); else await create('checkins', row); toast({ title: 'Checked in' }); setOpen(false); }}>Done</Button></>}>
        <div className="space-y-4 pb-2"><Field label="Energy today"><Scale label="Energy" value={energy} onChange={setEnergy} /></Field><Field label="Focus today"><Scale label="Focus" value={focus} onChange={setFocus} /></Field>
          <Field label="One win (optional)"><Input value={win} onChange={(e) => setWin(e.target.value)} /></Field><Field label="One thing in the way (optional)"><Input value={blocker} onChange={(e) => setBlocker(e.target.value)} /></Field></div>
      </Sheet>
    </Card>
  );
}

export function WeekCard() {
  const { loading, data, targets } = useExecData(); const toast = useToast();
  const [logKind, setLogKind] = useState<ActionKind | null>(null); const [note, setNote] = useState(''); const [planOpen, setPlanOpen] = useState(false);
  const [status, setStatus] = useState<'normal' | 'paused' | 'adjusted'>('normal'); const [reason, setReason] = useState(''); const [scale, setScale] = useState(0.5);
  const ws = weekStart(); const ws2 = useMemo(() => (loading ? null : weekScore(ws, targets, data)), [loading, ws, targets, data]);
  if (!ws2) return <CardSkeleton rows={5} />;
  const plan = data.weekPlans.find((p) => p.weekStart === ws);
  const openPlan = () => { setStatus(plan?.status ?? 'normal'); setReason(plan?.reason ?? ''); setScale(plan?.scale ?? 0.5); setPlanOpen(true); };
  async function savePlan() { const row = { weekStart: ws, status, reason: reason.trim() || undefined, scale: status === 'adjusted' ? scale : undefined }; if (plan) await patch('weekPlans', plan.id, row); else await create('weekPlans', row); toast({ title: status === 'normal' ? 'Week reset to normal' : status === 'paused' ? 'Week paused. It will not affect your history.' : 'Targets adjusted for this week' }); setPlanOpen(false); }
  const sc = ws2.score;
  return (
    <Card>
      <CardHeader title="This week" sub={`${fmtDayShort(ws)} to ${fmtDayShort(weekEnd(ws))}`} action={<Button size="sm" variant="ghost" onClick={openPlan}>{ws2.status === 'normal' ? 'Pause or adjust' : ws2.status === 'paused' ? 'Paused' : `Adjusted ${Math.round(ws2.scale * 100)}%`}</Button>} />
      {ws2.status === 'paused' ? <p className="text-sm text-ink-2 py-2">This week is paused{ws2.reason ? `: ${ws2.reason}` : ''}. It is excluded from scores and averages. Rest well.</p> : (
        <>
          <div className="flex items-end gap-3 mb-4"><span className="text-4xl font-semibold num tracking-tight">{sc === null ? 'n/a' : Math.round(sc)}</span><span className="text-xs text-ink-3 pb-1.5">Execution score so far, of controllable actions{!ws2.complete && ` · ${Math.round(ws2.expectedByNow * 100)}% of the week has passed`}</span></div>
          <ul className="space-y-3">{ws2.rows.map((r) => { const logk = LOGGABLE.find((l) => l.source === r.target.source); const done = r.count >= r.goal; return (
            <li key={r.target.id}><div className="flex items-center justify-between gap-3 text-[13px] mb-1"><span className={cx('truncate', done ? 'text-ink' : 'text-ink-2')}>{done && <Check className="inline size-3.5 text-accent mr-1" />}{r.target.label}</span><span className="flex items-center gap-2 shrink-0"><span className="num text-ink-3">{r.count}/{Number.isInteger(r.goal) ? r.goal : r.goal.toFixed(1)}</span>{logk && <button type="button" onClick={() => { setLogKind(logk.kind); setNote(''); }} className="h-8 px-2.5 rounded-md bg-surface-3 text-xs hover:bg-line-strong transition-colors">Log</button>}</span></div><ProgressBar value={r.ratio * 100} tone={done ? 'accent' : 'info'} label={r.target.label} /></li>); })}</ul>
        </>)}
      <Sheet open={!!logKind} onClose={() => setLogKind(null)} title={LOGGABLE.find((l) => l.kind === logKind)?.label ?? 'Log'} footer={<><Button onClick={() => setLogKind(null)}>Cancel</Button><Button variant="primary" onClick={async () => { await create('actionLogs', { date: today(), kind: logKind!, note: note.trim() }); toast({ title: 'Logged' }); setLogKind(null); }}>Log it</Button></>}>
        <Field label="What did you do? (optional)"><Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </Sheet>
      <Sheet open={planOpen} onClose={() => setPlanOpen(false)} title="Adjust this week" footer={<><Button onClick={() => setPlanOpen(false)}>Cancel</Button><Button variant="primary" onClick={savePlan}>Save</Button></>}>
        <div className="space-y-4 pb-2"><p className="text-[13px] text-ink-3">Holidays, illness, exams or religious commitments are real reasons to ease off. A paused week is simply left out of your scores.</p>
          <Field label="This week is"><Select value={status} onChange={(e) => setStatus(e.target.value as typeof status)}><option value="normal">Normal</option><option value="adjusted">Adjusted (lighter targets)</option><option value="paused">Paused (not scored)</option></Select></Field>
          {status === 'adjusted' && <Field label={`Targets scaled to ${Math.round(scale * 100)}%`}><input type="range" min={0.25} max={1} step={0.25} value={scale} aria-label="Target scale" onChange={(e) => setScale(Number(e.target.value))} className="w-full accent-[var(--accent)] h-8" /></Field>}
          {status !== 'normal' && <Field label="Reason (optional)"><Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Exam week, holiday, unwell" /></Field>}</div>
      </Sheet>
    </Card>
  );
}

export default function Today() {
  const tasks = useRows('tasks'); const goals = useRows('goals');
  const [editing, setEditing] = useState<Task | null>(null); const [adding, setAdding] = useState(false); const [addFocus, setAddFocus] = useState(false);
  useOpenParam(tasks, setEditing);
  const now = today();
  const toast = useToast();
  if (!tasks || !goals) return <div className="space-y-4"><CardSkeleton /><CardSkeleton rows={4} /></div>;
  const open = tasks.filter((t) => t.status === 'todo');
  const focus = open.filter((t) => t.focusDate === now).sort((a, b) => a.priority - b.priority);
  const doneToday = tasks.filter((t) => t.status === 'done' && t.completedAt?.slice(0, 10) === now);
  const backlog = open.filter((t) => t.focusDate !== now).sort((a, b) => a.priority - b.priority || (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9'));
  const overdue = backlog.filter((t) => t.dueDate && t.dueDate < now);
  const gname = new Map(goals.map((g) => [g.id, g.title]));
  const complete = (t: Task) => patch('tasks', t.id, { status: 'done', completedAt: new Date().toISOString() });
  const suggest = async () => {
    const slots = 3 - focus.length; if (slots <= 0) return;
    const score = (t: Task) => (t.dueDate && t.dueDate <= now ? 0 : t.dueDate && t.dueDate <= addDays(now, 2) ? 1 : 2) * 10 + t.priority;
    const pick = [...backlog].sort((a, b) => score(a) - score(b)).slice(0, slots);
    for (const t of pick) await patch('tasks', t.id, { focusDate: now });
    toast({ title: pick.length ? `Added ${pick.length} to today, chosen by due date then priority.` : 'No open tasks to suggest. Add some first.', tone: pick.length ? 'good' : 'info' });
  };
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr] items-start">
        <div className="space-y-4">
          <Card>
            <CardHeader title="Today's three" sub={fmtDateLong(now)} action={<div className="flex gap-1.5">{focus.length < 3 && backlog.length > 0 && <Button size="sm" variant="ghost" icon={<Sparkles className="size-3.5" />} onClick={suggest}>Suggest</Button>}{focus.length < 3 && <Button size="sm" icon={<Plus className="size-3.5" />} onClick={() => { setAddFocus(true); setAdding(true); }}>Add</Button>}</div>} />
            {!focus.length ? <EmptyState icon={<ListChecks className="size-5" />} title="Choose up to three actions" body="Three, not thirty. Pick what moves your objectives most, or tap Suggest to pick from your list by due date and priority." />
              : <ul className="divide-y divide-line">{focus.map((t) => <li key={t.id} className="flex items-center gap-3 min-h-14 py-1"><Checkbox checked={false} onChange={() => complete(t)} label={`Complete ${t.title}`} className="ml-2.5" /><button type="button" className="flex-1 text-left py-2 ml-2" onClick={() => setEditing(t)}><span className="block text-sm">{t.title}</span>{(t.goalId || t.dueDate) && <span className="block text-xs text-ink-3 truncate">{t.goalId ? gname.get(t.goalId) : ''}{t.dueDate ? ` · due ${fmtDayShort(t.dueDate)}` : ''}</span>}</button></li>)}</ul>}
            {doneToday.length > 0 && <div className="mt-3 pt-3 border-t border-line"><div className="label mb-1.5">Done today</div>{doneToday.map((t) => <div key={t.id} className="flex items-center gap-2 text-sm text-ink-3 min-h-9"><Check className="size-4 text-accent" /><span className="line-through">{t.title}</span><button type="button" className="ml-auto text-xs hover:text-ink" onClick={() => patch('tasks', t.id, { status: 'todo', completedAt: null })}>Undo</button></div>)}</div>}
          </Card>
          <Card>
            <CardHeader title="Open tasks" sub={`${open.length} unresolved${overdue.length ? ` · ${overdue.length} overdue` : ''}`} action={<Button size="sm" icon={<Plus className="size-3.5" />} onClick={() => { setAddFocus(false); setAdding(true); }}>Task</Button>} />
            {!backlog.length ? <p className="text-[13px] text-ink-3">{open.length ? 'Everything open is in today\'s three.' : 'Nothing open.'}</p> : <div className="divide-y divide-line">{backlog.slice(0, 25).map((t) => <div key={t.id} className="flex items-center gap-3 min-h-14"><Checkbox checked={false} onChange={() => complete(t)} label={`Complete ${t.title}`} className="ml-2.5" /><button type="button" className="flex-1 text-left py-2 ml-2 min-w-0" onClick={() => setEditing(t)}><span className="block text-sm truncate">{t.title}</span><span className={cx('block text-xs', t.dueDate && t.dueDate < now ? 'text-danger' : 'text-ink-3')}>{t.dueDate ? `${t.dueDate < now ? `${-diffDays(now, t.dueDate)}d overdue` : `due ${fmtDate(t.dueDate)}`}` : 'No due date'}{t.priority === 1 ? ' · High' : ''}</span></button>{focus.length < 3 && <button type="button" onClick={() => patch('tasks', t.id, { focusDate: now })} className="h-8 px-2.5 text-xs rounded-md bg-surface-3 hover:bg-line-strong mr-1 shrink-0">Today</button>}</div>)}</div>}
          </Card>
        </div>
        <div className="space-y-4"><DailyCheckIn /><WeekCard /></div>
      </div>
      <TaskSheet open={adding || !!editing} editing={editing} focusToday={addFocus} onClose={() => { setAdding(false); setEditing(null); }} />
    </div>
  );
}

