import { useEffect, useState } from 'react';
import { Plus, Star } from 'lucide-react';
import { Badge, Button, Card, CardHeader, CardSkeleton, EmptyState, ListRow, Stat } from '@/ui/primitives';
import { RankedBars } from '@/ui/charts';
import { ChipSelect, DateInput, Field, Input, MoneyInput, Scale, Select, Textarea, useDraft } from '@/ui/forms';
import { Sheet, useConfirm, useToast } from '@/ui/overlay';
import { useBizData, CHANNELS } from './data';
import { byChannel, enquiryStats, avgRating } from '@/domain/exterma';
import { create, patch, remove } from '@/db/db';
import type { Enquiry, Review } from '@/db/types';
import { fmtMoney, fmtPct, type Pence } from '@/lib/money';
import { fmtDate, today } from '@/lib/dates';

function EnquirySheet({ open, onClose, editing }: { open: boolean; onClose: () => void; editing: Enquiry | null }) {
  const toast = useToast(); const confirm = useConfirm();
  const [d, set, setD] = useDraft({ date: today(), channel: CHANNELS[0], name: '', status: 'new' as Enquiry['status'], value: null as Pence | null, notes: '' });
  useEffect(() => { if (open) setD(editing ? { date: editing.date, channel: editing.channel, name: editing.name ?? '', status: editing.status, value: editing.value ?? null, notes: editing.notes ?? '' } : { date: today(), channel: CHANNELS[0], name: '', status: 'new', value: null, notes: '' }); }, [open, editing?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  async function save() { const row = { ...d, name: d.name.trim() || undefined, value: d.value ?? undefined, notes: d.notes.trim() || undefined }; if (editing) await patch('enquiries', editing.id, row); else await create('enquiries', row); toast({ title: 'Enquiry saved' }); onClose(); }
  return (
    <Sheet open={open} onClose={onClose} title={editing ? 'Edit enquiry' : 'Log enquiry'} footer={<>{editing && <Button variant="danger" onClick={async () => { if (await confirm({ title: 'Delete enquiry?', danger: true, confirmLabel: 'Delete' })) { await remove('enquiries', editing.id); onClose(); } }}>Delete</Button>}<div className="flex-1" /><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
      <div className="space-y-4 pb-2"><div className="grid grid-cols-2 gap-3"><Field label="Date"><DateInput value={d.date} onChange={(e) => set('date', e.target.value)} /></Field><Field label="Channel"><Select value={d.channel} onChange={(e) => set('channel', e.target.value)}>{CHANNELS.map((c) => <option key={c}>{c}</option>)}</Select></Field></div>
        <Field label="Who"><Input value={d.name} onChange={(e) => set('name', e.target.value)} /></Field>
        <ChipSelect label="Status" value={d.status} onChange={(v) => set('status', v)} options={[{ value: 'new', label: 'New' }, { value: 'quoted', label: 'Quoted' }, { value: 'won', label: 'Won' }, { value: 'lost', label: 'Lost' }]} />
        <Field label="Quoted value"><MoneyInput value={d.value} onChange={(v) => set('value', v)} /></Field><Field label="Notes"><Textarea rows={2} value={d.notes} onChange={(e) => set('notes', e.target.value)} /></Field></div>
    </Sheet>
  );
}
function ReviewSheet({ open, onClose, editing }: { open: boolean; onClose: () => void; editing: Review | null }) {
  const toast = useToast(); const confirm = useConfirm();
  const [d, set, setD] = useDraft({ date: today(), platform: 'Google', rating: 5, text: '' });
  useEffect(() => { if (open) setD(editing ? { date: editing.date, platform: editing.platform, rating: editing.rating, text: editing.text ?? '' } : { date: today(), platform: 'Google', rating: 5, text: '' }); }, [open, editing?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  async function save() { const row = { ...d, text: d.text.trim() || undefined }; if (editing) await patch('reviews', editing.id, row); else await create('reviews', row); toast({ title: 'Review saved' }); onClose(); }
  return (
    <Sheet open={open} onClose={onClose} title={editing ? 'Edit review' : 'Log customer review'} footer={<>{editing && <Button variant="danger" onClick={async () => { if (await confirm({ title: 'Delete review?', danger: true, confirmLabel: 'Delete' })) { await remove('reviews', editing.id); onClose(); } }}>Delete</Button>}<div className="flex-1" /><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
      <div className="space-y-4 pb-2"><div className="grid grid-cols-2 gap-3"><Field label="Date"><DateInput value={d.date} onChange={(e) => set('date', e.target.value)} /></Field><Field label="Platform"><Input value={d.platform} onChange={(e) => set('platform', e.target.value)} /></Field></div>
        <Field label="Rating"><Scale label="Rating" value={d.rating} onChange={(n) => set('rating', n)} /></Field><Field label="Review text"><Textarea rows={3} value={d.text} onChange={(e) => set('text', e.target.value)} /></Field></div>
    </Sheet>
  );
}

export default function Growth() {
  const { loading, data } = useBizData();
  const [enq, setEnq] = useState<{ open: boolean; editing: Enquiry | null }>({ open: false, editing: null }); const [rev, setRev] = useState<{ open: boolean; editing: Review | null }>({ open: false, editing: null });
  if (loading) return <CardSkeleton rows={4} />;
  const st = enquiryStats(data); const ch = byChannel(data); const rating = avgRating(data.reviews);
  const chEnq = new Map<string, { n: number; won: number }>(); data.enquiries.forEach((e) => { const x = chEnq.get(e.channel) ?? { n: 0, won: 0 }; x.n++; if (e.status === 'won') x.won++; chEnq.set(e.channel, x); });
  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-3">
        <Card><Stat label="Enquiries" value={String(st.total)} sub={`${st.open} open`} /></Card>
        <Card><Stat label="Conversion" value={fmtPct(st.conversion)} sub={st.conversion === null ? 'Needs won or lost enquiries' : `${st.won} won`} prov={st.conversion === null ? 'unavailable' : 'calculated'} /></Card>
        <Card><Stat label="Average rating" value={rating === null ? 'No reviews' : rating.toFixed(2)} sub={`${data.reviews.length} reviews logged`} prov={rating === null ? 'unavailable' : 'manual'} /></Card>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card><CardHeader title="Enquiries" action={<Button size="sm" icon={<Plus className="size-3.5" />} onClick={() => setEnq({ open: true, editing: null })}>Log</Button>} />
          {!data.enquiries.length ? <EmptyState title="No enquiries logged" body="Log each enquiry with its channel to see which channels convert." /> : <div className="divide-y divide-line">{[...data.enquiries].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 15).map((e) => <ListRow key={e.id} title={e.name || e.channel} sub={`${fmtDate(e.date)} · ${e.channel}`} right={<div className="text-right">{e.value ? <div className="num text-sm">{fmtMoney(e.value)}</div> : null}<Badge tone={e.status === 'won' ? 'accent' : e.status === 'lost' ? 'danger' : 'info'}>{e.status}</Badge></div>} onClick={() => setEnq({ open: true, editing: e })} />)}</div>}</Card>
        <Card><CardHeader title="Channel performance" sub="Revenue per channel from ledger jobs" />{!ch.length && !chEnq.size ? <EmptyState title="No data" /> : <>
          {ch.length > 0 && <RankedBars rows={ch.map((c) => ({ name: c.channel, value: c.revenue, sub: c.spend ? `spend ${fmtMoney(c.spend, { whole: true })} · ROI ${fmtPct(c.roi)}` : undefined }))} format={(v) => fmtMoney(v, { whole: true })} />}
          {chEnq.size > 0 && <ul className="mt-4 text-[13px] text-ink-2 space-y-1">{[...chEnq.entries()].map(([c, v]) => <li key={c} className="flex justify-between"><span>{c}</span><span className="num">{v.won}/{v.n} won</span></li>)}</ul>}</>}</Card>
      </div>
      <Card><CardHeader title="Customer reviews" action={<Button size="sm" icon={<Plus className="size-3.5" />} onClick={() => setRev({ open: true, editing: null })}>Log</Button>} />
        {!data.reviews.length ? <p className="text-[13px] text-ink-3">Log reviews from Google Business Profile and others. Automatic import needs the Business Profile API (Phase 2).</p> : <div className="divide-y divide-line">{[...data.reviews].sort((a, b) => b.date.localeCompare(a.date)).map((r) => <ListRow key={r.id} title={<span className="inline-flex items-center gap-1"><Star className="size-3.5 text-warn fill-warn" />{r.rating} · {r.platform}</span>} sub={r.text || fmtDate(r.date)} right={<span className="text-xs text-ink-3">{fmtDate(r.date)}</span>} onClick={() => setRev({ open: true, editing: r })} />)}</div>}</Card>
      <EnquirySheet open={enq.open} editing={enq.editing} onClose={() => setEnq({ open: false, editing: null })} />
      <ReviewSheet open={rev.open} editing={rev.editing} onClose={() => setRev({ open: false, editing: null })} />
    </div>
  );
}
