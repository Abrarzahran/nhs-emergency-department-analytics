import { useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { Button, Card, CardHeader, EmptyState, ListRow, PageHeader, Segmented, Stat } from '@/ui/primitives';
import { Checkbox, DateInput, Field, Input, NumberInput, Scale, Textarea, Toggle, useDraft } from '@/ui/forms';
import { Sheet, useConfirm, useToast } from '@/ui/overlay';
import { useRows, useSetting } from '@/hooks/data';
import { create, patch, remove } from '@/db/db';
import { addDays, diffDays, fmtDate, fmtDayShort, today, weekStart, inRange } from '@/lib/dates';
import { Sparkbars } from '@/ui/charts';
import type { ImportantDate, SleepLog, Workout } from '@/db/types';

export default function Health() {
  const [w] = useSetting('wellbeing'); const [tab, setTab] = useState<'workouts' | 'sleep' | 'prayer' | 'dates'>('workouts');
  const tabs = [{ value: 'workouts' as const, label: 'Workouts' }, { value: 'sleep' as const, label: 'Sleep' }, ...(w.prayer ? [{ value: 'prayer' as const, label: 'Prayer' }] : []), { value: 'dates' as const, label: 'Important dates' }];
  return (<>
    <PageHeader title="Health" sub="Logged by you. This app cannot read Apple Health: a web app has no HealthKit access." />
    <Segmented className="mb-4" label="Section" value={tab} onChange={setTab} options={tabs} />
    {tab === 'workouts' && <Workouts />}{tab === 'sleep' && <Sleep />}{tab === 'prayer' && w.prayer && <Prayer />}{tab === 'dates' && <Dates />}
    <Card className="mt-4"><CardHeader title="Prefer less tracking?" sub="Sleep and workouts can be hidden, and prayer tracking is off until you turn it on." />
      <Prefs /></Card>
  </>);
}
function Prefs() { const [w, setW] = useSetting('wellbeing'); return <div className="space-y-3"><Toggle label="Track sleep" checked={w.sleep} onChange={(v) => setW({ ...w, sleep: v })} /><Toggle label="Track workouts" checked={w.workouts} onChange={(v) => setW({ ...w, workouts: v })} /><Toggle label="Track prayer (private, optional)" checked={w.prayer} onChange={(v) => setW({ ...w, prayer: v })} /></div>; }

function Workouts() {
  const rows = useRows('workouts'); const [edit, setEdit] = useState<Workout | null | 'new'>(null);
  const list = [...(rows ?? [])].sort((a, b) => b.date.localeCompare(a.date)); const ws = weekStart(); const now = today();
  const thisWeek = list.filter((r) => inRange(r.date, ws, now));
  const bars = Array.from({ length: 8 }, (_, i) => { const s = addDays(ws, -7 * (7 - i)); return list.filter((r) => inRange(r.date, s, addDays(s, 6))).length; });
  return <div className="space-y-4">
    <div className="grid grid-cols-2 gap-4"><Card><Stat label="This week" value={String(thisWeek.length)} sub="sessions" prov="manual" /></Card><Card><Stat label="Minutes this week" value={String(thisWeek.reduce((a, r) => a + r.minutes, 0))} prov="manual" /></Card></div>
    {list.length > 0 && <Card><CardHeader title="Sessions per week" sub="Last 8 weeks" /><Sparkbars values={bars} /></Card>}
    <Card><CardHeader title="Log" action={<Button size="sm" variant="primary" icon={<Plus className="size-4" />} onClick={() => setEdit('new')}>Log workout</Button>} />
      {!rows ? null : list.length === 0 ? <EmptyState title="No workouts logged" /> : <div className="divide-y divide-line">{list.slice(0, 30).map((r) => <ListRow key={r.id} title={r.kind} sub={`${fmtDayShort(r.date)} · ${r.minutes} min${r.intensity ? ` · intensity ${r.intensity}/5` : ''}`} onClick={() => setEdit(r)} />)}</div>}</Card>
    <WorkoutSheet open={edit !== null} editing={edit === 'new' ? null : edit} onClose={() => setEdit(null)} /></div>;
}
function WorkoutSheet({ open, onClose, editing }: { open: boolean; onClose: () => void; editing: Workout | null }) {
  const toast = useToast(); const confirm = useConfirm(); const blank = { date: today(), kind: '', minutes: 45 as number | null, intensity: 3, note: '' };
  const [d, set, setD] = useDraft(blank); const [err, setErr] = useState('');
  useEffect(() => { if (open) { setErr(''); setD(editing ? { date: editing.date, kind: editing.kind, minutes: editing.minutes, intensity: editing.intensity ?? 3, note: editing.note ?? '' } : blank); } }, [open, editing?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  async function save() { if (!d.kind.trim() || !d.minutes || d.minutes <= 0) return setErr('Enter a type and minutes.'); const row = { ...d, minutes: d.minutes }; if (editing) await patch('workouts', editing.id, row); else await create('workouts', row); toast({ title: 'Workout logged', tone: 'good' }); onClose(); }
  return <Sheet open={open} onClose={onClose} title={editing ? 'Edit workout' : 'Log workout'} footer={<>{editing && <Button variant="danger" onClick={async () => { if (await confirm({ title: 'Delete workout?', danger: true, confirmLabel: 'Delete' })) { await remove('workouts', editing.id); onClose(); } }}>Delete</Button>}<div className="flex-1" /><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
    <div className="space-y-4"><Field label="Type" error={err}><Input value={d.kind} onChange={(e) => set('kind', e.target.value)} placeholder="Run, gym, swim" /></Field><div className="grid grid-cols-2 gap-3"><Field label="Date"><DateInput value={d.date} onChange={(e) => set('date', e.target.value)} /></Field><Field label="Minutes"><NumberInput min={1} value={d.minutes} onChange={(v) => set('minutes', v)} /></Field></div><Field label="Intensity"><Scale label="Intensity" value={d.intensity} onChange={(n) => set('intensity', n)} /></Field><Field label="Note"><Textarea rows={2} value={d.note} onChange={(e) => set('note', e.target.value)} /></Field></div></Sheet>;
}

function Sleep() {
  const rows = useRows('sleepLogs'); const [edit, setEdit] = useState<SleepLog | null | 'new'>(null);
  const list = [...(rows ?? [])].sort((a, b) => b.date.localeCompare(a.date)); const now = today();
  const last7 = list.filter((r) => inRange(r.date, addDays(now, -6), now)); const avg = last7.length ? last7.reduce((a, r) => a + r.hours, 0) / last7.length : null;
  return <div className="space-y-4">
    <Card><Stat label="7-day average" value={avg === null ? 'No data' : `${avg.toFixed(1)} h`} sub={`${last7.length} of 7 nights logged`} prov={avg === null ? 'unavailable' : 'calculated'} /></Card>
    <Card><CardHeader title="Log" action={<Button size="sm" variant="primary" icon={<Plus className="size-4" />} onClick={() => setEdit('new')}>Log sleep</Button>} />
      {!rows ? null : list.length === 0 ? <EmptyState title="No sleep logged" /> : <div className="divide-y divide-line">{list.slice(0, 30).map((r) => <ListRow key={r.id} title={`${r.hours} h`} sub={`${fmtDayShort(r.date)}${r.quality ? ` · quality ${r.quality}/5` : ''}`} onClick={() => setEdit(r)} />)}</div>}</Card>
    <SleepSheet open={edit !== null} editing={edit === 'new' ? null : edit} onClose={() => setEdit(null)} /></div>;
}
function SleepSheet({ open, onClose, editing }: { open: boolean; onClose: () => void; editing: SleepLog | null }) {
  const toast = useToast(); const confirm = useConfirm(); const blank = { date: today(), hours: 7.5 as number | null, quality: 3, note: '' };
  const [d, set, setD] = useDraft(blank); const [err, setErr] = useState('');
  useEffect(() => { if (open) { setErr(''); setD(editing ? { date: editing.date, hours: editing.hours, quality: editing.quality ?? 3, note: editing.note ?? '' } : blank); } }, [open, editing?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  async function save() { if (d.hours === null || d.hours <= 0 || d.hours > 24) return setErr('Hours must be between 0 and 24.'); const row = { ...d, hours: d.hours }; if (editing) await patch('sleepLogs', editing.id, row); else await create('sleepLogs', row); toast({ title: 'Saved', tone: 'good' }); onClose(); }
  return <Sheet open={open} onClose={onClose} title="Sleep" footer={<>{editing && <Button variant="danger" onClick={async () => { if (await confirm({ title: 'Delete entry?', danger: true, confirmLabel: 'Delete' })) { await remove('sleepLogs', editing.id); onClose(); } }}>Delete</Button>}<div className="flex-1" /><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
    <div className="space-y-4"><div className="grid grid-cols-2 gap-3"><Field label="Night of"><DateInput value={d.date} onChange={(e) => set('date', e.target.value)} /></Field><Field label="Hours" error={err}><NumberInput min={0} max={24} step={0.25} value={d.hours} onChange={(v) => set('hours', v)} /></Field></div><Field label="Quality"><Scale label="Quality" value={d.quality} onChange={(n) => set('quality', n)} /></Field></div></Sheet>;
}

const PRAYERS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'] as const;
function Prayer() {
  const rows = useRows('prayerLogs'); const now = today(); const row = rows?.find((r) => r.date === now);
  const state = row?.prayers ?? { fajr: false, dhuhr: false, asr: false, maghrib: false, isha: false };
  async function toggle(p: (typeof PRAYERS)[number], v: boolean) { const prayers = { ...state, [p]: v }; if (row) await patch('prayerLogs', row.id, { prayers }); else await create('prayerLogs', { date: now, prayers }); }
  const last7 = useMemo(() => Array.from({ length: 7 }, (_, i) => { const k = addDays(now, -6 + i); const r = rows?.find((x) => x.date === k); return r ? PRAYERS.filter((p) => r.prayers[p]).length : 0; }), [rows, now]);
  return <div className="space-y-4"><Card><CardHeader title="Today" sub="Private. No streaks, no scores." /><div className="space-y-1">{PRAYERS.map((p) => <Checkbox key={p} className="min-h-11" label={p[0].toUpperCase() + p.slice(1)} checked={state[p]} onChange={(v) => toggle(p, v)} />)}</div></Card><Card><CardHeader title="Last 7 days" /><Sparkbars values={last7} /></Card></div>;
}

function Dates() {
  const rows = useRows('importantDates'); const [edit, setEdit] = useState<ImportantDate | null | 'new'>(null); const now = today();
  const next = (r: ImportantDate) => { if (!r.yearly) return r.date; const y = Number(now.slice(0, 4)); const c = `${y}${r.date.slice(4)}`; return c >= now ? c : `${y + 1}${r.date.slice(4)}`; };
  const list = [...(rows ?? [])].map((r) => ({ r, n: next(r) })).sort((a, b) => a.n.localeCompare(b.n));
  return <div className="space-y-4"><Card><CardHeader title="Important dates" action={<Button size="sm" variant="primary" icon={<Plus className="size-4" />} onClick={() => setEdit('new')}>Add</Button>} />
    {!rows ? null : list.length === 0 ? <EmptyState title="No dates saved" body="Birthdays, anniversaries and religious dates you want to remember." /> : <div className="divide-y divide-line">{list.map(({ r, n }) => { const dd = diffDays(now, n); return <ListRow key={r.id} title={r.title} sub={`${fmtDate(n)}${r.yearly ? ' · yearly' : ''}`} right={<span className="text-xs text-ink-3 num">{dd < 0 ? 'Past' : dd === 0 ? 'Today' : `${dd} d`}</span>} onClick={() => setEdit(r)} />; })}</div>}</Card>
    <DateSheet open={edit !== null} editing={edit === 'new' ? null : edit} onClose={() => setEdit(null)} /></div>;
}
function DateSheet({ open, onClose, editing }: { open: boolean; onClose: () => void; editing: ImportantDate | null }) {
  const toast = useToast(); const confirm = useConfirm(); const blank = { title: '', date: today(), yearly: true, kind: 'personal' as ImportantDate['kind'] };
  const [d, set, setD] = useDraft(blank); const [err, setErr] = useState('');
  useEffect(() => { if (open) { setErr(''); setD(editing ? { title: editing.title, date: editing.date, yearly: editing.yearly, kind: editing.kind } : blank); } }, [open, editing?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  async function save() { if (!d.title.trim()) return setErr('Required'); if (editing) await patch('importantDates', editing.id, d); else await create('importantDates', d); toast({ title: 'Saved', tone: 'good' }); onClose(); }
  return <Sheet open={open} onClose={onClose} title="Important date" footer={<>{editing && <Button variant="danger" onClick={async () => { if (await confirm({ title: 'Delete date?', danger: true, confirmLabel: 'Delete' })) { await remove('importantDates', editing.id); onClose(); } }}>Delete</Button>}<div className="flex-1" /><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
    <div className="space-y-4"><Field label="Title" error={err}><Input value={d.title} onChange={(e) => set('title', e.target.value)} /></Field><Field label="Date"><DateInput value={d.date} onChange={(e) => set('date', e.target.value)} /></Field><Toggle label="Repeats every year" checked={d.yearly} onChange={(v) => set('yearly', v)} /></div></Sheet>;
}
