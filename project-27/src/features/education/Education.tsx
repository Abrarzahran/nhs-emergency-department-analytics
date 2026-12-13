import { useMemo, useState } from 'react';
import { Outlet } from 'react-router';
import { Check, GraduationCap, Plus, Trash2 } from 'lucide-react';
import { Badge, Button, Card, CardHeader, CardSkeleton, EmptyState, ListRow, PageHeader, ProgressBar, Stat, TabNav } from '@/ui/primitives';
import { Checkbox, DateInput, Field, Input, NumberInput, Select, Textarea, TimeInput, useDraft } from '@/ui/forms';
import { Sheet, useConfirm, useToast } from '@/ui/overlay';
import { useRows, useSetting } from '@/hooks/data';
import { create, patch, remove } from '@/db/db';
import { moduleResult, programme } from '@/domain/education';
import type { Assessment, Milestone, Module, TimetableEntry } from '@/db/types';
import { fmtDate, relDay, today, diffDays } from '@/lib/dates';
import { useEffect } from 'react';
import { cx } from '@/lib/cx';

export function EducationLayout() {
  return (<><PageHeader title="Education" sub="MSc Artificial Intelligence in the Biosciences, Queen Mary University of London" />
    <TabNav tabs={[{ to: '/work/education', label: 'Overview', end: true }, { to: '/work/education/modules', label: 'Modules and assessments' }, { to: '/work/education/timetable', label: 'Timetable' }]} /><Outlet /></>);
}

export function useEducation() {
  const modules = useRows('modules'), assessments = useRows('assessments'), milestones = useRows('milestones'), timetable = useRows('timetable'); const [grading] = useSetting('grading');
  return { loading: !modules || !assessments || !milestones || !timetable, modules: modules ?? [], assessments: assessments ?? [], milestones: milestones ?? [], timetable: timetable ?? [], grading };
}

export function EducationOverview() {
  const e = useEducation(); const toast = useToast();
  const [ms, setMs] = useState<{ open: boolean; editing: Milestone | null }>({ open: false, editing: null });
  const p = useMemo(() => programme(e.modules, e.assessments, e.grading), [e.modules, e.assessments, e.grading]);
  if (e.loading) return <CardSkeleton rows={5} />;
  const now = today();
  const upcoming = e.assessments.filter((a) => a.dueDate && a.status !== 'marked' && a.status !== 'submitted').sort((a, b) => a.dueDate!.localeCompare(b.dueDate!));
  const modName = new Map(e.modules.map((m) => [m.id, m.name]));
  const outstanding = e.assessments.filter((a) => a.status === 'todo' || a.status === 'in_progress').length;
  if (!e.modules.length) return <Card><EmptyState icon={<GraduationCap className="size-5" />} title="Set up your modules" body="Add each module with its credits, then its assessments with their real weightings. Nothing is assumed equal." action={<Button variant="primary" to="/work/education/modules">Add modules</Button>} /></Card>;
  const statusText = { secured: `${e.grading.targetLabel} secured`, achievable: 'Achievable', stretch: 'Stretch: needs consistently high marks', unreachable: 'Not reachable with remaining credits', unknown: 'Needs marked work' }[p.targetStatus];
  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-3">
        <Card><Stat label="Weighted average" value={p.average === null ? 'No marks yet' : `${p.average.toFixed(1)}%`} sub={p.band ? `${p.band} range on marked work` : 'Enter marks as they arrive'} prov={p.average === null ? 'unavailable' : 'calculated'} size="lg" /></Card>
        <Card><Stat label={`Needed for ${e.grading.targetLabel} (${e.grading.targetAverage}%)`} value={p.requiredOnRemaining === null ? 'n/a' : p.requiredOnRemaining <= 0 ? 'Secured' : `${p.requiredOnRemaining.toFixed(1)}%`} sub={p.requiredOnRemaining === null ? 'No remaining credits' : `on the remaining ${p.remainingCredits.toFixed(0)} credits`} tone={p.targetStatus === 'unreachable' ? 'bad' : p.targetStatus === 'stretch' ? 'warn' : undefined} /><p className="text-xs text-ink-3 mt-2">{statusText}</p></Card>
        <Card><Stat label="Credits assessed" value={`${p.markedCredits.toFixed(0)} / ${p.totalCredits}`} /><ProgressBar className="mt-2" value={(p.markedCredits / p.totalCredits) * 100} label="Credits assessed" />{p.bestCase !== null && <p className="text-xs text-ink-3 mt-2">Final range: {p.worstCase!.toFixed(1)}% to {p.bestCase.toFixed(1)}% (all remaining at 0 or 100)</p>}</Card>
      </div>
      <p className="text-xs text-ink-3">Classification bands (Distinction {e.grading.distinction}, Merit {e.grading.merit}, Pass {e.grading.pass}) and total credits are editable in Settings. Check them against your programme handbook. This is a planning aid, not an official result.</p>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card><CardHeader title="Upcoming deadlines" sub={`${outstanding} outstanding assessments`} to="/work/education/modules" />
          {!upcoming.length ? <p className="text-[13px] text-ink-3">No dated assessments outstanding.</p> : <div className="divide-y divide-line">{upcoming.slice(0, 6).map((a) => { const d = diffDays(now, a.dueDate!); return <ListRow key={a.id} title={a.title} sub={`${modName.get(a.moduleId) ?? ''} · ${a.weight}%`} right={<span className={cx('text-xs', d < 0 ? 'text-danger' : d <= 7 ? 'text-warn' : 'text-ink-3')}>{d < 0 ? `${-d} days overdue` : relDay(a.dueDate!)}</span>} />; })}</div>}</Card>
        <Card><CardHeader title="Dissertation milestones" action={<Button size="sm" icon={<Plus className="size-3.5" />} onClick={() => setMs({ open: true, editing: null })}>Add</Button>} />
          {!e.milestones.length ? <p className="text-[13px] text-ink-3">Add proposal, ethics, literature review, data, draft and submission dates.</p> : <ul className="divide-y divide-line">{[...e.milestones].sort((a, b) => (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9')).map((m) => <li key={m.id} className="flex items-center gap-3 min-h-12"><Checkbox checked={m.done} label={`Mark ${m.title} done`} onChange={(v) => patch('milestones', m.id, { done: v, doneDate: v ? now : undefined })} className="ml-2.5" /><button type="button" className="flex-1 text-left py-2 ml-2" onClick={() => setMs({ open: true, editing: m })}><span className={cx('block text-sm', m.done && 'line-through text-ink-3')}>{m.title}</span>{m.dueDate && <span className="block text-xs text-ink-3">{fmtDate(m.dueDate)}</span>}</button></li>)}</ul>}</Card>
      </div>
      <MilestoneSheet state={ms} onClose={() => setMs({ open: false, editing: null })} toast={toast} />
    </div>
  );
}
function MilestoneSheet({ state, onClose, toast }: { state: { open: boolean; editing: Milestone | null }; onClose: () => void; toast: (t: { title: string }) => void }) {
  const [t, setT] = useState(''); const [due, setDue] = useState('');
  useEffect(() => { if (state.open) { setT(state.editing?.title ?? ''); setDue(state.editing?.dueDate ?? ''); } }, [state.open, state.editing]);
  const confirm = useConfirm();
  return (
    <Sheet open={state.open} onClose={onClose} title={state.editing ? 'Edit milestone' : 'Add milestone'} footer={<>{state.editing && <Button variant="danger" onClick={async () => { if (await confirm({ title: 'Delete milestone?', danger: true, confirmLabel: 'Delete' })) { await remove('milestones', state.editing!.id); onClose(); } }}>Delete</Button>}<div className="flex-1" /><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!t.trim()} onClick={async () => { const row = { title: t.trim(), dueDate: due || undefined }; if (state.editing) await patch('milestones', state.editing.id, row); else await create('milestones', { ...row, done: false }); toast({ title: 'Saved' }); onClose(); }}>Save</Button></>}>
      <div className="space-y-4 pb-2"><Field label="Milestone"><Input value={t} onChange={(e) => setT(e.target.value)} placeholder="e.g. Project proposal submitted" /></Field><Field label="Due date"><DateInput value={due} onChange={(e) => setDue(e.target.value)} /></Field></div>
    </Sheet>
  );
}

export function ModulesPage() {
  const e = useEducation();
  const [mod, setMod] = useState<{ open: boolean; editing: Module | null }>({ open: false, editing: null }); const [asm, setAsm] = useState<{ open: boolean; editing: Assessment | null; moduleId: string }>({ open: false, editing: null, moduleId: '' });
  if (e.loading) return <CardSkeleton rows={4} />;
  const credits = e.modules.reduce((a, m) => a + m.credits, 0);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between"><p className="text-[13px] text-ink-3">{e.modules.length} modules · {credits} of {e.grading.totalCredits} credits entered</p><Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setMod({ open: true, editing: null })}>Module</Button></div>
      {!e.modules.length && <Card><EmptyState title="No modules yet" body="Add each module and its credit value from your programme handbook." /></Card>}
      {e.modules.map((m) => { const as = e.assessments.filter((a) => a.moduleId === m.id).sort((a, b) => (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9')); const r = moduleResult(as);
        return (
          <Card key={m.id}>
            <CardHeader title={<span>{m.code ? `${m.code} · ` : ''}{m.name}</span>} sub={`${m.credits} credits${m.term ? ` · ${m.term}` : ''}${m.isDissertation ? ' · Dissertation' : ''}`} action={<div className="flex items-center gap-2">{r.mark !== null && <Badge tone="accent" className="num">{r.mark.toFixed(1)}%{r.complete ? '' : ' provisional'}</Badge>}<Button size="sm" onClick={() => setMod({ open: true, editing: m })}>Edit</Button></div>} />
            {as.length > 0 && !r.weightOk && <p className="text-xs text-warn mb-2">Assessment weights add up to {r.totalWeight}%, not 100%. Check the module handbook.</p>}
            {as.length ? <div className="divide-y divide-line">{as.map((a) => <ListRow key={a.id} title={a.title} sub={`${a.weight}% · ${a.kind}${a.dueDate ? ` · due ${fmtDate(a.dueDate)}` : ''}`} right={a.mark !== null && a.mark !== undefined && a.status === 'marked' ? <span className="num text-sm font-medium">{a.mark}%</span> : <Badge tone={a.status === 'submitted' ? 'info' : a.status === 'in_progress' ? 'warn' : 'neutral'}>{a.status.replace('_', ' ')}</Badge>} onClick={() => setAsm({ open: true, editing: a, moduleId: m.id })} />)}</div> : <p className="text-[13px] text-ink-3">No assessments yet.</p>}
            <Button size="sm" className="mt-3" icon={<Plus className="size-3.5" />} onClick={() => setAsm({ open: true, editing: null, moduleId: m.id })}>Assessment</Button>
          </Card>); })}
      <ModuleSheet state={mod} onClose={() => setMod({ open: false, editing: null })} />
      <AssessmentSheet state={asm} onClose={() => setAsm({ ...asm, open: false })} />
    </div>
  );
}
function ModuleSheet({ state, onClose }: { state: { open: boolean; editing: Module | null }; onClose: () => void }) {
  const toast = useToast(); const confirm = useConfirm();
  const [d, set, setD] = useDraft({ code: '', name: '', credits: 15 as number | null, term: '', status: 'active' as Module['status'], isDissertation: false, link: '', notes: '' }); const [err, setErr] = useState<Record<string, string>>({});
  useEffect(() => { if (state.open) { setErr({}); const m = state.editing; setD(m ? { code: m.code ?? '', name: m.name, credits: m.credits, term: m.term ?? '', status: m.status, isDissertation: !!m.isDissertation, link: m.link ?? '', notes: m.notes ?? '' } : { code: '', name: '', credits: 15, term: '', status: 'active', isDissertation: false, link: '', notes: '' }); } }, [state.open, state.editing]); // eslint-disable-line react-hooks/exhaustive-deps
  async function save() { const e: Record<string, string> = {}; if (!d.name.trim()) e.name = 'Name is required.'; if (!d.credits || d.credits <= 0) e.credits = 'Credits must be above 0.'; if (d.link && !/^https?:\/\//.test(d.link)) e.link = 'Use a full link starting with https://'; setErr(e); if (Object.keys(e).length) return;
    const row = { code: d.code.trim() || undefined, name: d.name.trim(), credits: d.credits!, term: d.term.trim() || undefined, status: d.status, isDissertation: d.isDissertation, link: d.link.trim() || undefined, notes: d.notes.trim() || undefined };
    if (state.editing) await patch('modules', state.editing.id, row); else await create('modules', row); toast({ title: 'Module saved' }); onClose(); }
  return (
    <Sheet open={state.open} onClose={onClose} title={state.editing ? 'Edit module' : 'Add module'} footer={<>{state.editing && <Button variant="danger" onClick={async () => { if (await confirm({ title: 'Delete module?', body: 'Its assessments are kept in the trash and can be restored.', danger: true, confirmLabel: 'Delete' })) { await remove('modules', state.editing!.id); onClose(); } }}>Delete</Button>}<div className="flex-1" /><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
      <div className="space-y-4 pb-2"><div className="grid grid-cols-2 gap-3"><Field label="Code"><Input value={d.code} onChange={(e) => set('code', e.target.value)} placeholder="e.g. ECS7xxx" /></Field><Field label="Credits" error={err.credits}><NumberInput value={d.credits} onChange={(v) => set('credits', v)} min={0} /></Field></div>
        <Field label="Module name" error={err.name}><Input value={d.name} onChange={(e) => set('name', e.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-3"><Field label="Term"><Input value={d.term} onChange={(e) => set('term', e.target.value)} placeholder="e.g. Semester A" /></Field><Field label="Status"><Select value={d.status} onChange={(e) => set('status', e.target.value as Module['status'])}><option value="upcoming">Upcoming</option><option value="active">Active</option><option value="complete">Complete</option></Select></Field></div>
        <label className="flex items-center gap-3 min-h-11 text-sm"><Checkbox checked={d.isDissertation} onChange={(v) => set('isDissertation', v)} label="Dissertation or project" /><span className="ml-3">Dissertation or project module</span></label>
        <Field label="Document link" error={err.link}><Input type="url" value={d.link} onChange={(e) => set('link', e.target.value)} placeholder="https://" /></Field><Field label="Notes"><Textarea rows={2} value={d.notes} onChange={(e) => set('notes', e.target.value)} /></Field></div>
    </Sheet>
  );
}
function AssessmentSheet({ state, onClose }: { state: { open: boolean; editing: Assessment | null; moduleId: string }; onClose: () => void }) {
  const toast = useToast(); const confirm = useConfirm();
  const [d, set, setD] = useDraft({ title: '', kind: 'coursework' as Assessment['kind'], weight: null as number | null, dueDate: '', status: 'todo' as Assessment['status'], mark: null as number | null, link: '', notes: '' }); const [err, setErr] = useState<Record<string, string>>({});
  useEffect(() => { if (state.open) { setErr({}); const a = state.editing; setD(a ? { title: a.title, kind: a.kind, weight: a.weight, dueDate: a.dueDate ?? '', status: a.status, mark: a.mark ?? null, link: a.link ?? '', notes: a.notes ?? '' } : { title: '', kind: 'coursework', weight: null, dueDate: '', status: 'todo', mark: null, link: '', notes: '' }); } }, [state.open, state.editing]); // eslint-disable-line react-hooks/exhaustive-deps
  async function save() { const e: Record<string, string> = {}; if (!d.title.trim()) e.title = 'Title is required.'; if (d.weight === null || d.weight <= 0 || d.weight > 100) e.weight = 'Weight must be between 1 and 100.'; if (d.status === 'marked' && (d.mark === null || d.mark < 0 || d.mark > 100)) e.mark = 'Enter a mark from 0 to 100.'; if (d.link && !/^https?:\/\//.test(d.link)) e.link = 'Use a full link.'; setErr(e); if (Object.keys(e).length) return;
    const row = { moduleId: state.editing?.moduleId ?? state.moduleId, title: d.title.trim(), kind: d.kind, weight: d.weight!, dueDate: d.dueDate || undefined, status: d.status, mark: d.status === 'marked' ? d.mark : null, link: d.link.trim() || undefined, notes: d.notes.trim() || undefined };
    if (state.editing) await patch('assessments', state.editing.id, row); else await create('assessments', row); toast({ title: 'Assessment saved' }); onClose(); }
  return (
    <Sheet open={state.open} onClose={onClose} title={state.editing ? 'Edit assessment' : 'Add assessment'} footer={<>{state.editing && <Button variant="danger" icon={<Trash2 className="size-4" />} onClick={async () => { if (await confirm({ title: 'Delete assessment?', danger: true, confirmLabel: 'Delete' })) { await remove('assessments', state.editing!.id); onClose(); } }}>Delete</Button>}<div className="flex-1" /><Button onClick={onClose}>Cancel</Button><Button variant="primary" icon={<Check className="size-4" />} onClick={save}>Save</Button></>}>
      <div className="space-y-4 pb-2"><Field label="Title" error={err.title}><Input value={d.title} onChange={(e) => set('title', e.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-3"><Field label="Weight in module (%)" error={err.weight}><NumberInput value={d.weight} onChange={(v) => set('weight', v)} min={0} max={100} /></Field><Field label="Type"><Select value={d.kind} onChange={(e) => set('kind', e.target.value as Assessment['kind'])}><option value="coursework">Coursework</option><option value="exam">Exam</option><option value="presentation">Presentation</option><option value="project">Project</option><option value="other">Other</option></Select></Field>
          <Field label="Due date"><DateInput value={d.dueDate} onChange={(e) => set('dueDate', e.target.value)} /></Field><Field label="Status"><Select value={d.status} onChange={(e) => set('status', e.target.value as Assessment['status'])}><option value="todo">To do</option><option value="in_progress">In progress</option><option value="submitted">Submitted</option><option value="marked">Marked</option></Select></Field></div>
        {d.status === 'marked' && <Field label="Mark (%)" error={err.mark}><NumberInput value={d.mark} onChange={(v) => set('mark', v)} min={0} max={100} step={0.5} /></Field>}
        <Field label="Document link" error={err.link}><Input type="url" value={d.link} onChange={(e) => set('link', e.target.value)} /></Field><Field label="Notes"><Textarea rows={2} value={d.notes} onChange={(e) => set('notes', e.target.value)} /></Field></div>
    </Sheet>
  );
}

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export function TimetablePage() {
  const e = useEducation(); const toast = useToast(); const confirm = useConfirm();
  const [st, setSt] = useState<{ open: boolean; editing: TimetableEntry | null }>({ open: false, editing: null });
  const [d, set, setD] = useDraft({ title: '', moduleId: '', weekday: 0, start: '10:00', end: '12:00', location: '' });
  useEffect(() => { if (st.open) { const t = st.editing; setD(t ? { title: t.title, moduleId: t.moduleId ?? '', weekday: t.weekday, start: t.start, end: t.end, location: t.location ?? '' } : { title: '', moduleId: '', weekday: 0, start: '10:00', end: '12:00', location: '' }); } }, [st.open, st.editing]); // eslint-disable-line react-hooks/exhaustive-deps
  if (e.loading) return <CardSkeleton rows={4} />;
  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center"><p className="text-[13px] text-ink-3">Weekly teaching pattern. It appears in your Calendar and counts towards available time.</p><Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setSt({ open: true, editing: null })}>Session</Button></div>
      {!e.timetable.length ? <Card><EmptyState title="No teaching sessions yet" body="Add your lectures, labs and seminars once. Term dates and one-off changes can be added as calendar events." /></Card> : DAYS.map((day, i) => { const list = e.timetable.filter((t) => t.weekday === i).sort((a, b) => a.start.localeCompare(b.start)); return list.length ? <Card key={day}><CardHeader title={day} /><div className="divide-y divide-line">{list.map((t) => <ListRow key={t.id} title={t.title} sub={`${t.start} to ${t.end}${t.location ? ` · ${t.location}` : ''}`} onClick={() => setSt({ open: true, editing: t })} />)}</div></Card> : null; })}
      <Sheet open={st.open} onClose={() => setSt({ open: false, editing: null })} title={st.editing ? 'Edit session' : 'Add teaching session'} footer={<>{st.editing && <Button variant="danger" onClick={async () => { if (await confirm({ title: 'Delete session?', danger: true, confirmLabel: 'Delete' })) { await remove('timetable', st.editing!.id); setSt({ open: false, editing: null }); } }}>Delete</Button>}<div className="flex-1" /><Button onClick={() => setSt({ open: false, editing: null })}>Cancel</Button><Button variant="primary" disabled={!d.title.trim() || d.end <= d.start} onClick={async () => { const row = { title: d.title.trim(), moduleId: d.moduleId || null, weekday: d.weekday, start: d.start, end: d.end, location: d.location.trim() || undefined }; if (st.editing) await patch('timetable', st.editing.id, row); else await create('timetable', row); toast({ title: 'Saved' }); setSt({ open: false, editing: null }); }}>Save</Button></>}>
        <div className="space-y-4 pb-2"><Field label="Title"><Input value={d.title} onChange={(e) => set('title', e.target.value)} placeholder="e.g. Machine Learning lecture" /></Field>
          <div className="grid grid-cols-2 gap-3"><Field label="Day"><Select value={d.weekday} onChange={(e) => set('weekday', Number(e.target.value))}>{DAYS.map((x, i) => <option key={x} value={i}>{x}</option>)}</Select></Field><Field label="Module"><Select value={d.moduleId} onChange={(e) => set('moduleId', e.target.value)}><option value="">None</option>{e.modules.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
            <Field label="Start"><TimeInput value={d.start} onChange={(ev) => set('start', ev.target.value)} /></Field><Field label="End" error={d.end <= d.start ? 'End must be after start.' : undefined}><TimeInput value={d.end} onChange={(ev) => set('end', ev.target.value)} /></Field></div>
          <Field label="Location"><Input value={d.location} onChange={(e) => set('location', e.target.value)} /></Field></div>
      </Sheet>
    </div>
  );
}

