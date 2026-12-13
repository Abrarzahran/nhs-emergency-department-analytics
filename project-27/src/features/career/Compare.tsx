import { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button, Card, CardHeader, CardSkeleton, EmptyState, ProgressBar } from '@/ui/primitives';
import { Field, Input, Scale, Select } from '@/ui/forms';
import { useRows } from '@/hooks/data';
import { create, patch, remove } from '@/db/db';
import { DEFAULT_FACTORS, weightedScore } from '@/domain/career';
import { uid } from '@/lib/dates';
import { useConfirm } from '@/ui/overlay';

export default function Compare() {
  const comps = useRows('comparisons'); const apps = useRows('applications'); const confirm = useConfirm();
  const [activeId, setActiveId] = useState('');
  useEffect(() => { if (comps?.length && !comps.find((c) => c.id === activeId)) setActiveId(comps[0].id); }, [comps, activeId]);
  const comp = comps?.find((c) => c.id === activeId);
  const results = useMemo(() => (comp ? comp.options.map((o) => ({ o, r: weightedScore(comp.weights, o.scores, DEFAULT_FACTORS) })) : []), [comp]);
  if (!comps || !apps) return <CardSkeleton rows={4} />;
  if (!comp) return <Card><EmptyState title="Compare opportunities side by side" body="Score each option from 1 to 10 on the factors that matter to you, and set how much each factor matters. The tool shows the weighted result, but the decision stays with you." action={<Button variant="primary" onClick={async () => { const id = await create('comparisons', { name: 'Opportunity comparison', weights: {}, options: [] }); setActiveId(id); }}>Start a comparison</Button>} /></Card>;
  const best = results.filter((x) => x.r.score !== null).sort((a, b) => (b.r.score ?? 0) - (a.r.score ?? 0));
  type Opt = NonNullable<typeof comp>['options'][number];
  const setOpt = (id: string, fn: (o: Opt) => Opt) => patch('comparisons', comp.id, { options: comp.options.map((o) => (o.id === id ? fn(o) : o)) });
  return (
    <div className="space-y-4">
      <div className="flex gap-2.5 items-end"><Field label="Comparison" className="flex-1"><Select value={comp.id} onChange={(e) => setActiveId(e.target.value)}>{comps.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
        <Button onClick={async () => setActiveId(await create('comparisons', { name: 'New comparison', weights: {}, options: [] }))} icon={<Plus className="size-4" />}>New</Button>
        <Button variant="danger" onClick={async () => { if (await confirm({ title: 'Delete comparison?', danger: true, confirmLabel: 'Delete' })) await remove('comparisons', comp.id); }}><Trash2 className="size-4" /></Button></div>
      <Field label="Name"><Input value={comp.name} onChange={(e) => patch('comparisons', comp.id, { name: e.target.value })} /></Field>
      <Card><CardHeader title="What matters to you" sub="Weight each factor 0 to 10. 0 ignores it." />
        <div className="grid sm:grid-cols-2 gap-x-6 gap-y-3">{DEFAULT_FACTORS.map((f) => { const w = comp.weights[f.id] ?? f.weight; return <label key={f.id} className="block"><div className="flex justify-between text-[13px] mb-1"><span>{f.label}</span><span className="num text-ink-3">{w}</span></div><input type="range" min={0} max={10} value={w} aria-label={`${f.label} weight`} className="w-full accent-[var(--accent)] h-8" onChange={(e) => patch('comparisons', comp.id, { weights: { ...comp.weights, [f.id]: Number(e.target.value) } })} /></label>; })}</div></Card>
      <div className="flex items-center justify-between"><h2 className="label">Options</h2>
        <div className="flex gap-2"><Select aria-label="Add from applications" className="w-48 h-9 text-[13px]" value="" onChange={(e) => { const a = apps.find((x) => x.id === e.target.value); if (a) patch('comparisons', comp.id, { options: [...comp.options, { id: uid(), name: `${a.role}, ${a.company}`, scores: {} }] }); }}><option value="">Add from applications</option>{apps.map((a) => <option key={a.id} value={a.id}>{a.role}, {a.company}</option>)}</Select>
          <Button size="sm" icon={<Plus className="size-3.5" />} onClick={() => patch('comparisons', comp.id, { options: [...comp.options, { id: uid(), name: `Option ${comp.options.length + 1}`, scores: {} }] })}>Option</Button></div></div>
      {!comp.options.length ? <Card><EmptyState title="Add two or more options" /></Card> : <div className="grid gap-4 lg:grid-cols-2">{results.map(({ o, r }) => (
        <Card key={o.id}>
          <div className="flex items-start gap-2 mb-3"><Input aria-label="Option name" value={o.name} onChange={(e) => setOpt(o.id, (x) => ({ ...x, name: e.target.value }))} className="font-medium" /><button type="button" aria-label="Remove option" className="size-11 grid place-items-center text-ink-3 hover:text-danger" onClick={() => patch('comparisons', comp.id, { options: comp.options.filter((x) => x.id !== o.id) })}><Trash2 className="size-4" /></button></div>
          <div className="flex items-baseline gap-2 mb-1"><span className="text-2xl font-semibold num">{r.score === null ? 'Not scored' : r.score.toFixed(0)}</span>{r.score !== null && <span className="text-xs text-ink-3">/ 100 weighted · {r.scored} of {r.total} factors scored</span>}</div>
          <ProgressBar value={r.score ?? 0} className="mb-4" label={`${o.name} weighted score`} />
          <div className="space-y-3">{DEFAULT_FACTORS.filter((f) => (comp.weights[f.id] ?? f.weight) > 0).map((f) => (<div key={f.id}><div className="text-xs text-ink-2 mb-1">{f.label}</div><Scale max={10} label={`${o.name} ${f.label}`} value={o.scores[f.id] ?? 0} onChange={(n) => setOpt(o.id, (x) => ({ ...x, scores: { ...x.scores, [f.id]: n } }))} /></div>))}</div>
        </Card>))}</div>}
      {best.length > 1 && <p className="text-xs text-ink-3 leading-relaxed">Highest weighted score: <b className="text-ink-2">{best[0].o.name}</b> ({best[0].r.score?.toFixed(0)}). These scores come from your own ratings and weights. They are an aid to thinking, not a recommendation, and they do not capture anything you have not scored.</p>}
    </div>
  );
}
