import { useMemo, useState } from 'react';
import { Outlet } from 'react-router';
import { Plus, UserRoundSearch, ExternalLink, ChevronRight } from 'lucide-react';
import { Badge, Button, Card, CardHeader, CardSkeleton, EmptyState, PageHeader, Stat, TabNav } from '@/ui/primitives';
import { useRows } from '@/hooks/data';
import { ApplicationSheet } from './forms';
import { STAGES, funnel, stageLabel } from '@/domain/career';
import type { AppStage, Application } from '@/db/types';
import { fmtDate, fmtDayShort, today, diffDays } from '@/lib/dates';
import { fmtMoneyCompact } from '@/lib/money';
import { patch } from '@/db/db';
import { useOpenParam } from '@/hooks/useOpenParam';
import { cx } from '@/lib/cx';

export function CareerLayout() {
  return (<><PageHeader title="Career" sub="Applications, relationships and decisions. You make the decisions." />
    <TabNav tabs={[{ to: '/work/career', label: 'Pipeline', end: true }, { to: '/work/career/contacts', label: 'Contacts' }, { to: '/work/career/compare', label: 'Compare offers' }]} /><Outlet /></>);
}

const PIPELINE: AppStage[] = ['wishlist', 'preparing', 'applied', 'screening', 'interview', 'final', 'offer'];

export default function Pipeline() {
  const apps = useRows('applications');
  const [editing, setEditing] = useState<Application | null>(null); const [adding, setAdding] = useState<AppStage | null>(null); const [showClosed, setShowClosed] = useState(false); const [drag, setDrag] = useState<string | null>(null);
  useOpenParam(apps, setEditing);
  const f = useMemo(() => funnel(apps ?? []), [apps]);
  if (!apps) return <CardSkeleton rows={5} />;
  const closed = apps.filter((a) => ['rejected', 'withdrawn', 'accepted'].includes(a.stage));
  const move = (id: string, stage: AppStage) => patch('applications', id, { stage, ...(['applied'].includes(stage) && !apps.find((a) => a.id === id)?.appliedDate ? { appliedDate: today() } : {}) });
  const next = (a: Application): AppStage | null => { const i = PIPELINE.indexOf(a.stage); return i >= 0 && i < PIPELINE.length - 1 ? PIPELINE[i + 1] : null; };

  const Card1 = ({ a }: { a: Application }) => {
    const urgent = a.deadline && a.stage !== 'applied' && diffDays(today(), a.deadline) <= 3 && diffDays(today(), a.deadline) >= 0 && ['wishlist', 'preparing'].includes(a.stage);
    const nextInterview = a.interviews.map((i) => i.date).filter((d) => d >= today()).sort()[0];
    const n = next(a);
    return (
      <div draggable onDragStart={() => setDrag(a.id)} onDragEnd={() => setDrag(null)} className={cx('rounded-ctl bg-surface-2 border border-line p-3 hover:border-line-strong transition-colors', drag === a.id && 'opacity-40')}>
        <button type="button" onClick={() => setEditing(a)} className="text-left w-full min-h-11"><div className="text-sm font-medium leading-snug">{a.role}</div><div className="text-xs text-ink-3 mt-0.5">{a.company}{a.location ? ` · ${a.location}` : ''}</div>
          <div className="flex flex-wrap gap-1.5 mt-2">{a.deadline && <Badge tone={urgent ? 'danger' : 'neutral'}>Due {fmtDayShort(a.deadline)}</Badge>}{nextInterview && <Badge tone="warn">Interview {fmtDayShort(nextInterview)}</Badge>}{a.followUpDate && a.followUpDate <= today() && <Badge tone="info">Follow up</Badge>}{(a.salaryMin || a.salaryMax) && <Badge>{fmtMoneyCompact(a.salaryMin ?? a.salaryMax!)}{a.salaryMax && a.salaryMin ? `-${fmtMoneyCompact(a.salaryMax)}` : ''}</Badge>}</div></button>
        {n && <button type="button" onClick={() => move(a.id, n)} className="mt-2 text-[12px] text-accent inline-flex items-center gap-0.5 min-h-8">Move to {stageLabel(n)}<ChevronRight className="size-3" /></button>}
        {a.url && <a href={a.url} target="_blank" rel="noreferrer noopener" aria-label="Open posting" className="float-right mt-2 text-ink-3 hover:text-ink"><ExternalLink className="size-3.5" /></a>}
      </div>);
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <Card><Stat label="Active" value={String(f.active)} sub="In progress" /></Card>
        <Card><Stat label="Applied" value={String(f.applied)} sub="All time" /></Card>
        <Card><Stat label="To screening" value={f.toScreening === null ? 'No data' : `${f.toScreening.toFixed(0)}%`} sub={`${f.screening} of ${f.applied}`} prov={f.toScreening === null ? 'unavailable' : 'calculated'} /></Card>
        <Card><Stat label="To interview" value={f.toInterview === null ? 'No data' : `${f.toInterview.toFixed(0)}%`} sub={`${f.interview} of ${f.applied}`} prov={f.toInterview === null ? 'unavailable' : 'calculated'} /></Card>
        <Card className="col-span-2 md:col-span-1"><Stat label="To offer" value={f.toOffer === null ? 'No data' : `${f.toOffer.toFixed(0)}%`} sub={`${f.offer} of ${f.applied}`} prov={f.toOffer === null ? 'unavailable' : 'calculated'} /></Card>
      </div>
      {f.applied > 0 && f.applied < 10 && <p className="text-xs text-ink-3">Small sample ({f.applied} applications). Treat percentages as indicative only.</p>}
      <div className="flex justify-between items-center"><h2 className="label">Pipeline</h2><Button variant="primary" size="sm" icon={<Plus className="size-4" />} onClick={() => setAdding('wishlist')}>Application</Button></div>
      {!apps.length ? <Card><EmptyState icon={<UserRoundSearch className="size-5" />} title="No applications yet" body="Add roles you are considering, even before you apply. Drag cards between columns on desktop, or use the move button." action={<Button variant="primary" onClick={() => setAdding('wishlist')}>Add first application</Button>} /></Card> : (
        <div className="scroll-x -mx-4 px-4 md:mx-0 md:px-0 snap-x snap-mandatory">
          <div className="flex gap-3 min-w-max pb-2">
            {PIPELINE.map((s) => { const list = apps.filter((a) => a.stage === s); const meta = STAGES.find((x) => x.id === s)!;
              return (
                <section key={s} aria-label={meta.label} className="w-[272px] shrink-0 snap-start rounded-card bg-surface border border-line p-2.5 flex flex-col gap-2" onDragOver={(e) => e.preventDefault()} onDrop={() => { if (drag) move(drag, s); setDrag(null); }}>
                  <div className="flex items-center justify-between px-1.5 pt-1"><h3 className="text-[13px] font-semibold">{meta.label}</h3><span className="text-xs text-ink-3 num">{list.length}</span></div>
                  <div className="space-y-2 min-h-16">{list.map((a) => <Card1 key={a.id} a={a} />)}{!list.length && <p className="text-xs text-ink-3 px-1.5 py-3">{drag ? 'Drop here' : 'Empty'}</p>}</div>
                  <button type="button" onClick={() => setAdding(s)} className="h-9 rounded-ctl text-xs text-ink-3 hover:text-ink hover:bg-surface-2 transition-colors inline-flex items-center justify-center gap-1"><Plus className="size-3.5" />Add</button>
                </section>); })}
          </div>
        </div>)}
      {closed.length > 0 && <Card><CardHeader title={`Closed (${closed.length})`} action={<Button size="sm" variant="ghost" onClick={() => setShowClosed(!showClosed)}>{showClosed ? 'Hide' : 'Show'}</Button>} />
        {showClosed && <ul className="divide-y divide-line">{closed.map((a) => <li key={a.id}><button type="button" onClick={() => setEditing(a)} className="w-full flex items-center justify-between gap-3 min-h-12 py-2 text-left"><span className="min-w-0"><span className="block text-sm truncate">{a.role}</span><span className="block text-xs text-ink-3">{a.company}{a.appliedDate ? ` · applied ${fmtDate(a.appliedDate)}` : ''}</span></span><Badge tone={a.stage === 'accepted' ? 'accent' : a.stage === 'rejected' ? 'danger' : 'neutral'}>{stageLabel(a.stage)}</Badge></button></li>)}</ul>}</Card>}
      <ApplicationSheet open={!!adding || !!editing} editing={editing} defaultStage={adding ?? 'wishlist'} onClose={() => { setAdding(null); setEditing(null); }} />
    </div>
  );
}
