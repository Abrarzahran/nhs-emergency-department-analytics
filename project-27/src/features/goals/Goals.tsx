import { useEffect, useMemo, useState } from 'react';
import { Outlet } from 'react-router';
import { ChevronRight, Plus, Target, Trash2 } from 'lucide-react';
import { Badge, Button, Card, CardSkeleton, EmptyState, PageHeader, ProgressBar, TabNav } from '@/ui/primitives';
import { ChipSelect, DateInput, Field, Input, NumberInput, Select, Textarea, useDraft } from '@/ui/forms';
import { Sheet, useConfirm, useToast } from '@/ui/overlay';
import { useRows, useSetting } from '@/hooks/data';
import { create, patch, remove } from '@/db/db';
import type { Goal, GoalLevel } from '@/db/types';
import { useFinanceData } from '@/features/finance/data';
import { liquidCash, netWorthAt } from '@/domain/finance';
import { fmtDate, today, addMonths } from '@/lib/dates';
import { useOpenParam } from '@/hooks/useOpenParam';
import { cx } from '@/lib/cx';
import { starterObjectives } from '@/seed/defaults';

export function GoalsLayout() {
  return (<><PageHeader title="Goals" sub="Vision to daily action. Measure what you control." />
    <TabNav tabs={[{ to: '/goals', label: 'Today and week', end: true }, { to: '/goals/tree', label: 'Objectives' }]} /><Outlet /></>);
}

export const LEVELS: { id: GoalLevel; label: string; child?: GoalLevel }[] = [
  { id: 'vision', label: 'Five-year vision', child: 'annual' }, { id: 'annual', label: 'Annual objective', child: 'quarterly' }, { id: 'quarterly', label: 'Quarterly mission', child: 'monthly' },
  { id: 'monthly', label: 'Monthly milestone', child: 'weekly' }, { id: 'weekly', label: 'Weekly commitment' },
];
const CATS = ['Money', 'Career', 'Business', 'Skills', 'Education', 'Health', 'Faith', 'Family', 'Network', 'Personal'];

export function useLinkedValues() {
  const f = useFinanceData();
  return useMemo(() => {
    if (f.loading) return { netWorth: null as number | null, savings: null as number | null };
    const nw = netWorthAt(today(), f.accounts, f.txns, f.positions, f.valuations);
    return { netWorth: f.accounts.length ? nw.total / 100 : null, savings: f.accounts.length ? liquidCash(f.accounts.filter((a) => a.kind === 'savings'), f.txns) / 100 : null };
  }, [f]);
}
export function currentValue(g: Goal, linked: { netWorth: number | null; savings: number | null }): number | null {
  if (!g.target) return null;
  if (g.target.link === 'netWorth') return linked.netWorth;
  if (g.target.link === 'savings') return linked.savings;
  return g.target.currentValue;
}
export function progressOf(g: Goal, all: Goal[], linked: { netWorth: number | null; savings: number | null }, depth = 0): number {
  if (g.target) { const c = currentValue(g, linked); return c === null || g.target.targetValue <= 0 ? 0 : Math.max(0, Math.min(100, (c / g.target.targetValue) * 100)); }
  const kids = all.filter((x) => x.parentId === g.id && x.status !== 'dropped');
  if (kids.length && depth < 6) return kids.reduce((a, k) => a + progressOf(k, all, linked, depth + 1), 0) / kids.length;
  return g.status === 'done' ? 100 : g.progress;
}

export default function GoalsTree() {
  const goals = useRows('goals'); const [profile] = useSetting('profile'); const linked = useLinkedValues(); const toast = useToast();
  const [st, setSt] = useState<{ open: boolean; editing: Goal | null; level: GoalLevel; parentId: string | null }>({ open: false, editing: null, level: 'vision', parentId: null });
  const [filter, setFilter] = useState<'active' | 'all'>('active');
  useOpenParam(goals, (g) => setSt({ open: true, editing: g, level: g.level, parentId: g.parentId ?? null }));
  if (!goals) return <CardSkeleton rows={5} />;
  const shown = goals.filter((g) => filter === 'all' || g.status === 'active' || g.status === 'paused');
  const ids = new Set(shown.map((g) => g.id));
  const roots = shown.filter((g) => !g.parentId || !ids.has(g.parentId)).sort((a, b) => LEVELS.findIndex((l) => l.id === a.level) - LEVELS.findIndex((l) => l.id === b.level) || a.priority - b.priority);
  const Node = ({ g, depth }: { g: Goal; depth: number }) => {
    const p = progressOf(g, goals, linked); const kids = shown.filter((x) => x.parentId === g.id); const cur = currentValue(g, linked); const lvl = LEVELS.find((l) => l.id === g.level)!;
    return (
      <div className={cx(depth > 0 && 'ml-3 pl-3 border-l border-line')}>
        <div className="rounded-ctl hover:bg-surface-2 transition-colors -mx-2 px-2 py-2">
          <button type="button" className="w-full text-left" onClick={() => setSt({ open: true, editing: g, level: g.level, parentId: g.parentId ?? null })}>
            <div className="flex items-start justify-between gap-3"><div className="min-w-0"><div className="text-sm font-medium leading-snug">{g.title}</div><div className="text-xs text-ink-3 mt-0.5">{lvl.label} · {g.category}{g.deadline ? ` · by ${fmtDate(g.deadline)}` : ''}{g.status !== 'active' ? ` · ${g.status}` : ''}</div></div><span className="num text-sm text-ink-2 shrink-0">{Math.round(p)}%</span></div>
            {g.target && <div className="text-xs text-ink-3 mt-1 num">{cur === null ? 'Not available yet' : `${g.target.unit === '£' ? '£' : ''}${Math.round(cur).toLocaleString('en-GB')}${g.target.unit !== '£' ? ` ${g.target.unit}` : ''}`} of {g.target.unit === '£' ? '£' : ''}{g.target.targetValue.toLocaleString('en-GB')}{g.target.unit !== '£' ? ` ${g.target.unit}` : ''} {g.target.link && g.target.link !== 'manual' ? <Badge className="ml-1">live from Finance</Badge> : null}</div>}
            <ProgressBar value={p} className="mt-2" label={g.title} tone={g.status === 'paused' ? 'warn' : 'accent'} /></button>
          {lvl.child && <button type="button" onClick={() => setSt({ open: true, editing: null, level: lvl.child!, parentId: g.id })} className="mt-1 text-xs text-ink-3 hover:text-accent inline-flex items-center gap-1 min-h-8"><Plus className="size-3" />Add {LEVELS.find((l) => l.id === lvl.child)!.label.toLowerCase()}</button>}
        </div>
        {kids.map((k) => <Node key={k.id} g={k} depth={depth + 1} />)}
      </div>);
  };
  async function loadStarter() {
    const base = profile.objectiveDate || addMonths(today(), 60);
    for (const g of starterObjectives(base)) await create('goals', g);
    toast({ title: '11 suggested objectives added. Edit or delete any of them.' });
  }
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3"><ChipSelect label="Filter" value={filter} onChange={setFilter} options={[{ value: 'active', label: 'Active' }, { value: 'all', label: 'All' }]} /><Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setSt({ open: true, editing: null, level: 'vision', parentId: null })}>Goal</Button></div>
      {!goals.length ? <Card><EmptyState icon={<Target className="size-5" />} title="No goals yet" body="Start with a handful of long-term objectives, then break them into annual objectives, quarterly missions, monthly milestones and weekly commitments. Daily actions are tasks." action={<div className="flex gap-2"><Button variant="primary" onClick={loadStarter}>Add suggested objectives</Button><Button onClick={() => setSt({ open: true, editing: null, level: 'vision', parentId: null })}>Write my own</Button></div>} /></Card>
        : <Card className="space-y-1">{roots.map((g) => <Node key={g.id} g={g} depth={0} />)}</Card>}
      <p className="text-xs text-ink-3 leading-relaxed">Objectives are adjustable aspirations, not predictions. Progress comes from a measurable target when one is set, otherwise from the average of the goals beneath it, otherwise from your own estimate.</p>
      <GoalSheet st={st} onClose={() => setSt({ ...st, open: false, editing: null })} goals={goals} />
    </div>
  );
}

function GoalSheet({ st, onClose, goals }: { st: { open: boolean; editing: Goal | null; level: GoalLevel; parentId: string | null }; onClose: () => void; goals: Goal[] }) {
  const toast = useToast(); const confirm = useConfirm();
  const tasks = useRows('tasks') ?? [];
  const [d, set, setD] = useDraft({ level: 'vision' as GoalLevel, parentId: '', title: '', description: '', motivation: '', deadline: '', category: 'Money', priority: 2 as 1 | 2 | 3, status: 'active' as Goal['status'], progress: 0 as number | null,
    hasTarget: false, tLabel: '', tUnit: '£', tTarget: null as number | null, tCurrent: null as number | null, tLink: 'manual' as 'manual' | 'netWorth' | 'savings', dependencies: [] as string[] });
  const [err, setErr] = useState<Record<string, string>>({}); const [review, setReview] = useState('');
  useEffect(() => { if (!st.open) return; setErr({}); setReview(''); const g = st.editing;
    setD(g ? { level: g.level, parentId: g.parentId ?? '', title: g.title, description: g.description ?? '', motivation: g.motivation ?? '', deadline: g.deadline ?? '', category: g.category, priority: g.priority, status: g.status, progress: g.progress, hasTarget: !!g.target, tLabel: g.target?.label ?? '', tUnit: g.target?.unit ?? '£', tTarget: g.target?.targetValue ?? null, tCurrent: g.target?.currentValue ?? null, tLink: (g.target?.link === 'personalIncome' ? 'manual' : g.target?.link) ?? 'manual', dependencies: g.dependencies }
      : { level: st.level, parentId: st.parentId ?? '', title: '', description: '', motivation: '', deadline: '', category: st.parentId ? goals.find((x) => x.id === st.parentId)?.category ?? 'Money' : 'Money', priority: 2, status: 'active', progress: 0, hasTarget: false, tLabel: '', tUnit: '£', tTarget: null, tCurrent: null, tLink: 'manual', dependencies: [] }); }, [st.open, st.editing?.id, st.level, st.parentId]); // eslint-disable-line react-hooks/exhaustive-deps
  const related = st.editing ? tasks.filter((t) => t.goalId === st.editing!.id) : [];
  async function save() {
    const e: Record<string, string> = {}; if (!d.title.trim()) e.title = 'Give the goal a title.'; if (d.hasTarget && (!d.tTarget || d.tTarget <= 0)) e.tTarget = 'Enter a target above 0.'; if (d.dependencies.includes(st.editing?.id ?? '')) e.dep = 'A goal cannot depend on itself.';
    setErr(e); if (Object.keys(e).length) return;
    const target = d.hasTarget ? { label: d.tLabel.trim() || d.title.trim(), unit: d.tUnit.trim(), targetValue: d.tTarget!, currentValue: d.tCurrent ?? 0, link: d.tLink } : undefined;
    const reviews = [...(st.editing?.reviews ?? [])]; if (review.trim()) reviews.push({ date: today(), note: review.trim(), progress: Math.round(d.progress ?? 0) });
    const row = { level: d.level, parentId: d.parentId || null, title: d.title.trim(), description: d.description.trim() || undefined, motivation: d.motivation.trim() || undefined, deadline: d.deadline || undefined, category: d.category, priority: d.priority, status: d.status, progress: Math.max(0, Math.min(100, d.progress ?? 0)), target, dependencies: d.dependencies, reviews };
    if (st.editing) await patch('goals', st.editing.id, { ...row, target: target ?? null }); else await create('goals', row);
    toast({ title: 'Goal saved' }); onClose();
  }
  const candidates = goals.filter((g) => g.id !== st.editing?.id);
  return (
    <Sheet wide open={st.open} onClose={onClose} title={st.editing ? 'Edit goal' : 'Add goal'} footer={<>{st.editing && <Button variant="danger" icon={<Trash2 className="size-4" />} onClick={async () => { if (await confirm({ title: 'Delete goal?', body: 'Goals beneath it are kept. Restorable from Trash.', danger: true, confirmLabel: 'Delete' })) { await remove('goals', st.editing!.id); onClose(); } }}>Delete</Button>}<div className="flex-1" /><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
      <div className="space-y-4 pb-2">
        <Field label="Title" error={err.title}><Input value={d.title} onChange={(e) => set('title', e.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-3"><Field label="Level"><Select value={d.level} onChange={(e) => set('level', e.target.value as GoalLevel)}>{LEVELS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}</Select></Field>
          <Field label="Parent goal"><Select value={d.parentId} onChange={(e) => set('parentId', e.target.value)}><option value="">None (top level)</option>{candidates.map((g) => <option key={g.id} value={g.id}>{g.title.slice(0, 50)}</option>)}</Select></Field>
          <Field label="Category"><Select value={d.category} onChange={(e) => set('category', e.target.value)}>{CATS.map((c) => <option key={c}>{c}</option>)}</Select></Field><Field label="Deadline"><DateInput value={d.deadline} onChange={(e) => set('deadline', e.target.value)} /></Field></div>
        <ChipSelect label="Priority" value={d.priority} onChange={(v) => set('priority', v as 1 | 2 | 3)} options={[{ value: 1, label: 'High' }, { value: 2, label: 'Normal' }, { value: 3, label: 'Low' }]} />
        <ChipSelect label="Status" value={d.status} onChange={(v) => set('status', v)} options={[{ value: 'active', label: 'Active' }, { value: 'paused', label: 'Paused' }, { value: 'done', label: 'Done' }, { value: 'dropped', label: 'Dropped' }]} />
        <Field label="Description"><Textarea rows={2} value={d.description} onChange={(e) => set('description', e.target.value)} /></Field>
        <Field label="Why it matters (motivation)"><Textarea rows={2} value={d.motivation} onChange={(e) => set('motivation', e.target.value)} /></Field>
        <div className="p-3 rounded-ctl bg-surface-2 border border-line space-y-3">
          <label className="flex items-center gap-2 text-sm min-h-9"><input type="checkbox" className="size-4 accent-[var(--accent)]" checked={d.hasTarget} onChange={(e) => set('hasTarget', e.target.checked)} />Has a measurable target</label>
          {d.hasTarget ? <div className="grid grid-cols-2 gap-3"><Field label="What is measured"><Input value={d.tLabel} onChange={(e) => set('tLabel', e.target.value)} placeholder="e.g. Net worth" /></Field><Field label="Unit"><Input value={d.tUnit} onChange={(e) => set('tUnit', e.target.value)} placeholder="£, sessions, %" /></Field>
            <Field label="Target" error={err.tTarget}><NumberInput value={d.tTarget} onChange={(v) => set('tTarget', v)} /></Field>
            <Field label="Current value source"><Select value={d.tLink} onChange={(e) => set('tLink', e.target.value as typeof d.tLink)}><option value="manual">I update it manually</option><option value="netWorth">Net worth (from Finance, £)</option><option value="savings">Savings accounts (from Finance, £)</option></Select></Field>
            {d.tLink === 'manual' && <Field label="Current value"><NumberInput value={d.tCurrent} onChange={(v) => set('tCurrent', v)} /></Field>}</div>
            : <Field label={`Progress ${Math.round(d.progress ?? 0)}%`} hint="Used when there is no target and no goals beneath it."><input type="range" min={0} max={100} step={5} value={d.progress ?? 0} aria-label="Progress" onChange={(e) => set('progress', Number(e.target.value))} className="w-full accent-[var(--accent)] h-8" /></Field>}</div>
        <Field label="Depends on" error={err.dep} hint="Hold ctrl or cmd to pick more than one."><select multiple aria-label="Depends on" className="w-full min-h-20 bg-surface-2 border border-line rounded-ctl p-2 text-sm" value={d.dependencies} onChange={(e) => set('dependencies', [...e.target.selectedOptions].map((o) => o.value))}>{candidates.map((g) => <option key={g.id} value={g.id}>{g.title.slice(0, 70)}</option>)}</select></Field>
        {st.editing && (<>
          <Field label="Add a review note" hint="Records today's progress against this goal."><Textarea rows={2} value={review} onChange={(e) => setReview(e.target.value)} /></Field>
          {st.editing.reviews.length > 0 && <div><div className="label mb-1.5">Review history</div><ul className="space-y-1.5 text-sm">{[...st.editing.reviews].reverse().map((r, i) => <li key={i} className="flex gap-3"><span className="text-xs text-ink-3 w-24 shrink-0 pt-0.5">{fmtDate(r.date)} · {r.progress}%</span><span className="text-ink-2">{r.note}</span></li>)}</ul></div>}
          {related.length > 0 && <div><div className="label mb-1.5">Related actions</div><ul className="text-sm space-y-1">{related.slice(0, 8).map((t) => <li key={t.id} className="flex items-center gap-2 text-ink-2"><ChevronRight className="size-3 text-ink-3" /><span className={t.status === 'done' ? 'line-through text-ink-3' : ''}>{t.title}</span></li>)}</ul></div>}</>)}
        
      </div>
    </Sheet>
  );
}
