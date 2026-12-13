import { useEffect, useMemo, useState } from 'react';
import { Outlet } from 'react-router';
import { Clock, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { Badge, Button, Card, CardHeader, CardSkeleton, EmptyState, ListRow, PageHeader, Stat, TabNav } from '@/ui/primitives';
import { Checkbox, ChipSelect, DateInput, Field, Input, NumberInput, Select, Textarea, useDraft } from '@/ui/forms';
import { Sheet, useConfirm, useToast } from '@/ui/overlay';
import { useRows } from '@/hooks/data';
import { create, patch, remove } from '@/db/db';
import { EVIDENCE_LABEL, LEVELS, evidencedLevel } from '@/domain/skills';
import type { Evidence, EvidenceKind, LearningSession, PortfolioProject, Skill } from '@/db/types';
import { fmtDate, today, weekStart, weekEnd } from '@/lib/dates';
import { useOpenParam } from '@/hooks/useOpenParam';
import { cx } from '@/lib/cx';
import { sum } from '@/lib/money';

export function SkillsLayout() {
  return (<><PageHeader title="Skills" sub="Technical and commercial competency. Claims need evidence." />
    <TabNav tabs={[{ to: '/work/skills', label: 'Competency map', end: true }, { to: '/work/skills/sessions', label: 'Learning sessions' }, { to: '/work/skills/portfolio', label: 'Portfolio' }]} /><Outlet /></>);
}

export function LevelPips({ level, evidenced, target }: { level: number; evidenced: number; target: number }) {
  return (
    <div className="flex gap-1" role="img" aria-label={`Claimed level ${level} of 6, evidenced level ${evidenced}, target ${target}`}>
      {[1, 2, 3, 4, 5, 6].map((n) => (<span key={n} className={cx('h-1.5 flex-1 rounded-full', n <= Math.min(level, evidenced) ? 'bg-accent' : n <= level ? 'bg-warn/70' : 'bg-surface-3', n === target && 'ring-1 ring-ink-3 ring-offset-1 ring-offset-surface')} />))}
    </div>
  );
}

export default function CompetencyMap() {
  const skills = useRows('skills'); const evidence = useRows('evidence'); const sessions = useRows('sessions');
  const [open, setOpen] = useState<Skill | null>(null);
  useOpenParam(skills, setOpen);
  const byGroup = useMemo(() => { const m = new Map<string, Skill[]>(); (skills ?? []).forEach((s) => m.set(s.group, [...(m.get(s.group) ?? []), s])); return [...m.entries()]; }, [skills]);
  if (!skills || !evidence || !sessions) return <CardSkeleton rows={6} />;
  const ev = (id: string) => evidence.filter((e) => e.skillId === id);
  const avgEv = skills.length ? sum(skills.map((s) => Math.min(s.level, evidencedLevel(ev(s.id))))) / skills.length : 0;
  const unevidenced = skills.filter((s) => s.level > evidencedLevel(ev(s.id)) && s.level > 2).length;
  const below = skills.filter((s) => Math.min(s.level, evidencedLevel(ev(s.id))) < s.target).length;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-4">
        <Card><Stat label="Skills" value={String(skills.length)} sub={`${below} below target`} /></Card>
        <Card><Stat label="Avg evidenced level" value={avgEv.toFixed(1)} sub="Out of 6" prov="calculated" /></Card>
        <Card><Stat label="Claims lacking evidence" value={String(unevidenced)} tone={unevidenced ? 'warn' : undefined} /></Card>
      </div>
      <p className="text-xs text-ink-3 leading-relaxed flex gap-2"><ShieldCheck className="size-4 shrink-0 mt-0.5" />Levels above "can explain" need real evidence: something you built, applied or taught. AI-generated summaries are recorded but never count. Level 5 needs independent evidence (no AI doing the work). Level 6 needs teaching or real troubleshooting. A pip turns amber when your claim is ahead of your evidence.</p>
      {byGroup.map(([g, list]) => (
        <Card key={g}><CardHeader title={g} sub={`${list.length} skills`} />
          <ul className="divide-y divide-line">{list.map((s) => { const e = evidencedLevel(ev(s.id)); return (
            <li key={s.id}><button type="button" onClick={() => setOpen(s)} className="w-full text-left py-3 flex items-center gap-4 min-h-14 hover:bg-surface-2 rounded-ctl px-2 -mx-2 transition-colors">
              <span className="min-w-0 flex-1"><span className="block text-sm truncate">{s.name}</span><span className="block text-xs text-ink-3">{LEVELS[s.level - 1]}{s.level > e && s.level > 2 ? ' · needs evidence' : ''} · {ev(s.id).length} evidence</span></span>
              <span className="w-28 shrink-0"><LevelPips level={s.level} evidenced={e} target={s.target} /></span></button></li>); })}</ul></Card>))}
      <SkillSheet skill={open} onClose={() => setOpen(null)} />
    </div>
  );
}

function SkillSheet({ skill, onClose }: { skill: Skill | null; onClose: () => void }) {
  const evidence = useRows('evidence'); const toast = useToast(); const confirm = useConfirm();
  const [adding, setAdding] = useState(false);
  const [e, setE, setED] = useDraft({ kind: 'project' as EvidenceKind, title: '', url: '', date: today(), independent: true, notes: '' }); const [err, setErr] = useState('');
  const list = (evidence ?? []).filter((x) => x.skillId === skill?.id).sort((a, b) => b.date.localeCompare(a.date));
  const ev = evidencedLevel(list);
  useEffect(() => { setAdding(false); setErr(''); }, [skill?.id]);
  if (!skill) return <Sheet open={false} onClose={onClose} title="Skill">{null}</Sheet>;
  async function setLevel(n: number) {
    if (n > 2 && n > ev) { toast({ title: `Add evidence first. Evidence currently supports level ${ev}.`, tone: 'info' }); return; }
    await patch('skills', skill!.id, { level: n });
  }
  async function addEv() {
    if (!e.title.trim()) { setErr('Describe the evidence.'); return; }
    if (e.url && !/^https?:\/\//.test(e.url)) { setErr('Link must start with https://'); return; }
    await create('evidence', { skillId: skill!.id, kind: e.kind, title: e.title.trim(), url: e.url.trim() || undefined, date: e.date, independent: e.kind === 'ai_summary' ? false : e.independent, notes: e.notes.trim() || undefined });
    setED({ kind: 'project', title: '', url: '', date: today(), independent: true, notes: '' }); setAdding(false); setErr('');
    toast({ title: e.kind === 'ai_summary' ? 'Recorded. AI summaries do not count towards your level.' : 'Evidence added', tone: e.kind === 'ai_summary' ? 'info' : 'good' });
  }
  return (
    <Sheet wide open onClose={onClose} title={skill.name}>
      <div className="space-y-5 pb-2">
        <div><div className="label mb-2">Claimed level</div>
          <div className="grid grid-cols-6 gap-1.5">{[1, 2, 3, 4, 5, 6].map((n) => <button key={n} type="button" onClick={() => setLevel(n)} aria-pressed={skill.level === n} className={cx('h-11 rounded-ctl border text-sm num', skill.level === n ? 'bg-accent-soft border-accent/60 text-accent font-semibold' : n > 2 && n > ev ? 'border-line text-ink-3 opacity-60' : 'bg-surface-2 border-line text-ink-2')}>{n}</button>)}</div>
          <p className="text-sm mt-2">{LEVELS[skill.level - 1]}</p><p className="text-xs text-ink-3 mt-1">Evidence supports up to level {ev}: {LEVELS[ev - 1]}.</p></div>
        <Field label="Target level"><Select value={skill.target} onChange={(x) => patch('skills', skill.id, { target: Number(x.target.value) })}>{[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}. {LEVELS[n - 1]}</option>)}</Select></Field>
        <div><div className="flex items-center justify-between mb-2"><div className="label">Evidence</div>{!adding && <Button size="sm" icon={<Plus className="size-3.5" />} onClick={() => setAdding(true)}>Add</Button>}</div>
          {adding && <div className="space-y-3 p-3 rounded-ctl bg-surface-2 border border-line mb-3">
            <Field label="Type"><Select value={e.kind} onChange={(x) => setE('kind', x.target.value as EvidenceKind)}>{(Object.keys(EVIDENCE_LABEL) as EvidenceKind[]).map((k) => <option key={k} value={k}>{EVIDENCE_LABEL[k]}</option>)}</Select></Field>
            <Field label="What did you do?" error={err}><Input value={e.title} onChange={(x) => setE('title', x.target.value)} placeholder="e.g. Built a RAG pipeline over my own notes and measured recall" /></Field>
            <div className="grid grid-cols-2 gap-3"><Field label="Link (repo, document)"><Input type="url" value={e.url} onChange={(x) => setE('url', x.target.value)} /></Field><Field label="Date"><DateInput value={e.date} onChange={(x) => setE('date', x.target.value)} /></Field></div>
            {e.kind !== 'ai_summary' && <label className="flex items-center gap-3 text-sm min-h-11"><Checkbox checked={e.independent} onChange={(v) => setE('independent', v)} label="Done independently" /><span className="ml-3">I did this independently, without AI writing the solution</span></label>}
            {e.kind === 'ai_summary' && <p className="text-xs text-warn">AI summaries are saved for reference only and do not count as demonstrated competency.</p>}
            <div className="flex justify-end gap-2"><Button size="sm" onClick={() => setAdding(false)}>Cancel</Button><Button size="sm" variant="primary" onClick={addEv}>Save evidence</Button></div></div>}
          {!list.length ? <p className="text-[13px] text-ink-3">No evidence yet. Claims up to "can explain" need none.</p> : <ul className="divide-y divide-line">{list.map((x: Evidence) => <li key={x.id} className="py-2.5 flex gap-3 items-start"><div className="min-w-0 flex-1"><div className="text-sm">{x.url ? <a href={x.url} target="_blank" rel="noreferrer noopener" className="text-accent hover:underline">{x.title}</a> : x.title}</div><div className="text-xs text-ink-3 mt-0.5">{EVIDENCE_LABEL[x.kind]} · {fmtDate(x.date)}</div></div>{x.kind === 'ai_summary' ? <Badge tone="warn">Not counted</Badge> : x.independent ? <Badge tone="accent">Independent</Badge> : <Badge>Assisted</Badge>}<button type="button" aria-label="Delete evidence" className="size-9 grid place-items-center text-ink-3 hover:text-danger" onClick={async () => { if (await confirm({ title: 'Delete evidence?', danger: true, confirmLabel: 'Delete' })) await remove('evidence', x.id); }}><Trash2 className="size-4" /></button></li>)}</ul>}</div>
      </div>
    </Sheet>
  );
}

export function SessionSheet({ open, onClose, editing }: { open: boolean; onClose: () => void; editing?: LearningSession | null }) {
  const skills = useRows('skills') ?? []; const toast = useToast(); const confirm = useConfirm();
  const [d, set, setD] = useDraft({ date: today(), minutes: 45 as number | null, topic: '', kind: 'study' as LearningSession['kind'], independent: true, skillIds: [] as string[], notes: '' }); const [err, setErr] = useState<Record<string, string>>({});
  useEffect(() => { if (open) { setErr({}); setD(editing ? { date: editing.date, minutes: editing.minutes, topic: editing.topic, kind: editing.kind, independent: editing.independent, skillIds: editing.skillIds, notes: editing.notes ?? '' } : { date: today(), minutes: 45, topic: '', kind: 'study', independent: true, skillIds: [], notes: '' }); } }, [open, editing?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  async function save() { const e: Record<string, string> = {}; if (!d.topic.trim()) e.topic = 'What did you work on?'; if (!d.minutes || d.minutes <= 0 || d.minutes > 1440) e.minutes = 'Enter minutes between 1 and 1440.'; setErr(e); if (Object.keys(e).length) return;
    const row = { date: d.date, minutes: d.minutes!, topic: d.topic.trim(), kind: d.kind, independent: d.independent, skillIds: d.skillIds, notes: d.notes.trim() || undefined };
    if (editing) await patch('sessions', editing.id, row); else await create('sessions', row); toast({ title: 'Learning session logged' }); onClose(); }
  return (
    <Sheet open={open} onClose={onClose} title={editing ? 'Edit learning session' : 'Log learning session'} footer={<>{editing && <Button variant="danger" onClick={async () => { if (await confirm({ title: 'Delete session?', danger: true, confirmLabel: 'Delete' })) { await remove('sessions', editing.id); onClose(); } }}>Delete</Button>}<div className="flex-1" /><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
      <div className="space-y-4 pb-2"><Field label="Topic" error={err.topic}><Input value={d.topic} onChange={(e) => set('topic', e.target.value)} placeholder="e.g. SQL window functions" /></Field>
        <div className="grid grid-cols-2 gap-3"><Field label="Minutes" error={err.minutes}><NumberInput value={d.minutes} onChange={(v) => set('minutes', v)} min={1} /></Field><Field label="Date"><DateInput value={d.date} onChange={(e) => set('date', e.target.value)} /></Field></div>
        <ChipSelect label="Kind" value={d.kind} onChange={(v) => set('kind', v)} options={[{ value: 'study', label: 'Study' }, { value: 'exercise', label: 'Exercise' }, { value: 'project', label: 'Project' }, { value: 'case_study', label: 'Case study' }, { value: 'revision', label: 'MSc revision' }]} />
        <label className="flex items-start gap-3 text-sm min-h-11"><Checkbox checked={d.independent} onChange={(v) => set('independent', v)} label="Independent session" /><span className="ml-3 leading-snug">Independent: I worked it out myself, without AI producing the answer.<span className="block text-xs text-ink-3 mt-0.5">Only independent sessions count towards the weekly technical target.</span></span></label>
        <Field label="Skills practised"><select multiple aria-label="Skills practised" className="w-full min-h-28 bg-surface-2 border border-line rounded-ctl p-2 text-sm" value={d.skillIds} onChange={(e) => set('skillIds', [...e.target.selectedOptions].map((o) => o.value))}>{skills.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
        <Field label="Notes"><Textarea rows={2} value={d.notes} onChange={(e) => set('notes', e.target.value)} /></Field></div>
    </Sheet>
  );
}

export function SessionsPage() {
  const sessions = useRows('sessions'); const skills = useRows('skills');
  const [editing, setEditing] = useState<LearningSession | null>(null); const [adding, setAdding] = useState(false);
  if (!sessions || !skills) return <CardSkeleton rows={4} />;
  const ws = weekStart(), we = weekEnd();
  const week = sessions.filter((s) => s.date >= ws && s.date <= we);
  const sk = new Map(skills.map((s) => [s.id, s.name]));
  const sorted = [...sessions].sort((a, b) => b.date.localeCompare(a.date));
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-4">
        <Card><Stat label="This week" value={`${week.filter((s) => s.independent).length} independent`} sub={`${week.length} total sessions`} /></Card>
        <Card><Stat label="Time this week" value={`${(sum(week.map((s) => s.minutes)) / 60).toFixed(1)} h`} /></Card>
        <Card><Stat label="All time" value={`${(sum(sessions.map((s) => s.minutes)) / 60).toFixed(0)} h`} sub={`${sessions.length} sessions`} /></Card>
      </div>
      <div className="flex justify-end"><Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setAdding(true)}>Log session</Button></div>
      {!sorted.length ? <Card><EmptyState icon={<Clock className="size-5" />} title="No learning sessions yet" body="Log each focused session: topic, minutes, and whether you did it independently." action={<Button variant="primary" onClick={() => setAdding(true)}>Log first session</Button>} /></Card>
        : <Card><div className="divide-y divide-line">{sorted.slice(0, 60).map((s) => <ListRow key={s.id} title={s.topic} sub={`${fmtDate(s.date)} · ${s.skillIds.map((i) => sk.get(i)).filter(Boolean).join(', ') || s.kind}`} right={<div className="text-right"><div className="num text-sm">{s.minutes} min</div>{s.independent ? <Badge tone="accent">Independent</Badge> : <Badge>Assisted</Badge>}</div>} onClick={() => setEditing(s)} />)}</div></Card>}
      <SessionSheet open={adding || !!editing} editing={editing} onClose={() => { setAdding(false); setEditing(null); }} />
    </div>
  );
}

export function PortfolioPage() {
  const projects = useRows('projects'); const skills = useRows('skills'); const toast = useToast(); const confirm = useConfirm();
  const [st, setSt] = useState<{ open: boolean; editing: PortfolioProject | null }>({ open: false, editing: null });
  const [d, set, setD] = useDraft({ title: '', type: 'project' as PortfolioProject['type'], status: 'idea' as PortfolioProject['status'], url: '', description: '', skillIds: [] as string[], completedDate: '' });
  useEffect(() => { if (st.open) { const p = st.editing; setD(p ? { title: p.title, type: p.type, status: p.status, url: p.url ?? '', description: p.description ?? '', skillIds: p.skillIds, completedDate: p.completedDate ?? '' } : { title: '', type: 'project', status: 'idea', url: '', description: '', skillIds: [], completedDate: '' }); } }, [st.open, st.editing]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!projects || !skills) return <CardSkeleton rows={3} />;
  const done = projects.filter((p) => p.status === 'done').length;
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between"><p className="text-[13px] text-ink-3">{done} completed of {projects.length}. Finished, shareable work is what employers can verify.</p><Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setSt({ open: true, editing: null })}>Project</Button></div>
      {!projects.length ? <Card><EmptyState title="No portfolio items yet" body="Projects, case studies and write-ups with a link someone can open." /></Card> : <div className="grid gap-4 md:grid-cols-2">{projects.map((p) => <Card key={p.id}><div className="flex justify-between gap-3"><div className="min-w-0"><h3 className="text-sm font-semibold truncate">{p.title}</h3><p className="text-xs text-ink-3 mt-0.5">{p.type.replace('_', ' ')}{p.completedDate ? ` · ${fmtDate(p.completedDate)}` : ''}</p></div><Badge tone={p.status === 'done' ? 'accent' : p.status === 'building' ? 'warn' : 'neutral'}>{p.status}</Badge></div>{p.description && <p className="text-[13px] text-ink-2 mt-2 line-clamp-3">{p.description}</p>}<div className="flex items-center justify-between mt-3">{p.url ? <a href={p.url} target="_blank" rel="noreferrer noopener" className="text-xs text-accent hover:underline">Open link</a> : <span className="text-xs text-ink-3">No link yet</span>}<Button size="sm" onClick={() => setSt({ open: true, editing: p })}>Edit</Button></div></Card>)}</div>}
      <Sheet open={st.open} onClose={() => setSt({ open: false, editing: null })} title={st.editing ? 'Edit project' : 'Add project'} footer={<>{st.editing && <Button variant="danger" onClick={async () => { if (await confirm({ title: 'Delete project?', danger: true, confirmLabel: 'Delete' })) { await remove('projects', st.editing!.id); setSt({ open: false, editing: null }); } }}>Delete</Button>}<div className="flex-1" /><Button onClick={() => setSt({ open: false, editing: null })}>Cancel</Button><Button variant="primary" disabled={!d.title.trim() || (!!d.url && !/^https?:\/\//.test(d.url))} onClick={async () => { const row = { title: d.title.trim(), type: d.type, status: d.status, url: d.url.trim() || undefined, description: d.description.trim() || undefined, skillIds: d.skillIds, completedDate: d.status === 'done' ? d.completedDate || today() : undefined }; if (st.editing) await patch('projects', st.editing.id, row); else await create('projects', row); toast({ title: 'Saved' }); setSt({ open: false, editing: null }); }}>Save</Button></>}>
        <div className="space-y-4 pb-2"><Field label="Title"><Input value={d.title} onChange={(e) => set('title', e.target.value)} /></Field>
          <div className="grid grid-cols-2 gap-3"><Field label="Type"><Select value={d.type} onChange={(e) => set('type', e.target.value as PortfolioProject['type'])}><option value="project">Project</option><option value="case_study">Case study</option><option value="portfolio">Portfolio piece</option></Select></Field><Field label="Status"><Select value={d.status} onChange={(e) => set('status', e.target.value as PortfolioProject['status'])}><option value="idea">Idea</option><option value="building">Building</option><option value="done">Done</option></Select></Field></div>
          <Field label="Link" error={d.url && !/^https?:\/\//.test(d.url) ? 'Must start with https://' : undefined}><Input type="url" value={d.url} onChange={(e) => set('url', e.target.value)} /></Field>
          <Field label="Description"><Textarea rows={3} value={d.description} onChange={(e) => set('description', e.target.value)} /></Field>
          <Field label="Skills demonstrated"><select multiple aria-label="Skills demonstrated" className="w-full min-h-28 bg-surface-2 border border-line rounded-ctl p-2 text-sm" value={d.skillIds} onChange={(e) => set('skillIds', [...e.target.selectedOptions].map((o) => o.value))}>{skills.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field></div>
      </Sheet>
    </div>
  );
}

