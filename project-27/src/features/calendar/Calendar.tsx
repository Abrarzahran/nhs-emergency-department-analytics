import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Plus, Upload } from 'lucide-react';
import { Badge, Button, Card, CardHeader, EmptyState, ListRow, PageHeader, ProgressBar, Segmented } from '@/ui/primitives';
import { ChipSelect, DateInput, Field, Input, NumberInput, Select, TimeInput, Textarea, Toggle, useDraft } from '@/ui/forms';
import { Sheet, useConfirm, useToast } from '@/ui/overlay';
import { useRows, useSetting } from '@/hooks/data';
import { useOpenParam } from '@/hooks/useOpenParam';
import { create, patch, remove } from '@/db/db';
import { addDays, addMonthKey, fmtDate, fmtDayShort, fmtMonthLong, fmtTime, inRange, londonToUtc, monthEnd, monthKey, monthStart, today, weekDays, weekStart, weekdayIndex, londonTimeToUtc } from '@/lib/dates';
import { guessKind, overlaps, parseIcs, toIcs } from '@/domain/ics';
import { TIME_LABELS } from '@/domain/settings';
import { cx } from '@/lib/cx';
import type { CalEvent, EventKind, TimeCategory, TimeEntry } from '@/db/types';

const KIND_LABEL: Record<EventKind, string> = { university: 'University', business: 'EXTERMA', interview: 'Interview', learning: 'Learning', exercise: 'Exercise', family: 'Family', personal: 'Personal', appointment: 'Appointment', faith: 'Faith' };
const KIND_DOT: Record<EventKind, string> = { university: 'bg-info', business: 'bg-accent', interview: 'bg-warn', learning: 'bg-violet', exercise: 'bg-accent', family: 'bg-ink-2', personal: 'bg-ink-3', appointment: 'bg-warn', faith: 'bg-violet' };

interface Item { key: string; title: string; date: string; time?: string; kind: 'event' | 'deadline'; event?: CalEvent; to?: string; tone?: EventKind }

export default function CalendarPage() {
  const [view, setView] = useState<'month' | 'week' | 'time'>('month');
  return (<>
    <PageHeader title="Calendar" sub="Local calendar. Deadlines from your other modules appear automatically." />
    <Segmented className="mb-4" label="View" value={view} onChange={setView} options={[{ value: 'month', label: 'Month' }, { value: 'week', label: 'Week' }, { value: 'time', label: 'Time' }]} />
    {view === 'time' ? <TimePanel /> : <Agenda view={view} />}
  </>);
}

function useItems(): { items: Item[]; events: CalEvent[]; loading: boolean } {
  const events = useRows('events'); const apps = useRows('applications'); const tasks = useRows('tasks'); const ass = useRows('assessments'); const obl = useRows('obligations'); const dates = useRows('importantDates'); const ms = useRows('milestones');
  return useMemo(() => {
    if (!events || !apps || !tasks || !ass || !obl || !dates || !ms) return { items: [], events: [], loading: true };
    const items: Item[] = events.map((e) => ({ key: e.id, title: e.title, date: e.startDate, time: e.allDay ? undefined : fmtTime(e.start), kind: 'event', event: e, tone: e.kind }));
    for (const e of events) if (e.endDate > e.startDate) for (let d = addDays(e.startDate, 1); d <= e.endDate && d <= addDays(e.startDate, 30); d = addDays(d, 1)) items.push({ key: `${e.id}-${d}`, title: e.title, date: d, kind: 'event', event: e, tone: e.kind });
    for (const a of apps) if (a.deadline && ['wishlist', 'preparing'].includes(a.stage)) items.push({ key: `a${a.id}`, title: `Apply: ${a.role}, ${a.company}`, date: a.deadline, kind: 'deadline', to: `/work/career?open=${a.id}` });
    for (const a of ass) if (a.dueDate && a.status !== 'marked' && a.status !== 'submitted') items.push({ key: `s${a.id}`, title: `Due: ${a.title}`, date: a.dueDate, kind: 'deadline', to: '/work/education/modules' });
    for (const t of tasks) if (t.dueDate && t.status === 'todo') items.push({ key: `t${t.id}`, title: `Task: ${t.title}`, date: t.dueDate, kind: 'deadline', to: '/goals' });
    for (const o of obl) if (o.dueDate && o.status === 'due' && o.direction === 'out') items.push({ key: `o${o.id}`, title: `Pay: ${o.title}`, date: o.dueDate, kind: 'deadline', to: '/finance/bills' });
    for (const m of ms) if (m.dueDate && !m.done) items.push({ key: `m${m.id}`, title: `Milestone: ${m.title}`, date: m.dueDate, kind: 'deadline', to: '/work/education' });
    const y = Number(today().slice(0, 4));
    for (const d of dates) for (const yy of d.yearly ? [y, y + 1] : [Number(d.date.slice(0, 4))]) items.push({ key: `d${d.id}${yy}`, title: d.title, date: `${yy}${d.date.slice(4)}`, kind: 'deadline', to: '/more/health' });
    return { items, events, loading: false };
  }, [events, apps, tasks, ass, obl, dates, ms]);
}

function Agenda({ view }: { view: 'month' | 'week' }) {
  const { items, events, loading } = useItems(); const now = today(); const [anchor, setAnchor] = useState(now); const [sel, setSel] = useState(now); const [edit, setEdit] = useState<CalEvent | null | 'new'>(null);
  const toast = useToast(); const fileRef = useRef<HTMLInputElement>(null);
  useOpenParam(events, (e) => setEdit(e));
  const byDay = useMemo(() => { const m = new Map<string, Item[]>(); for (const i of items) { const a = m.get(i.date) ?? []; a.push(i); m.set(i.date, a); } for (const a of m.values()) a.sort((x, y) => (x.time ?? '').localeCompare(y.time ?? '')); return m; }, [items]);
  const days = view === 'month' ? (() => { const first = monthStart(anchor); const start = weekStart(first); const end = monthEnd(anchor); const n = Math.ceil((weekdayIndex(first) + Number(end.slice(8))) / 7) * 7; return Array.from({ length: n }, (_, i) => addDays(start, i)); })() : weekDays(weekStart(anchor));
  const step = (n: number) => { const a = view === 'month' ? addMonthKey(monthKey(anchor), n) + '-01' : addDays(anchor, 7 * n); setAnchor(a); setSel(a === monthStart(now) ? now : a); };
  const clashes = useMemo(() => { const out = new Set<string>(); const timed = events.filter((e) => !e.allDay); for (let i = 0; i < timed.length; i++) for (let j = i + 1; j < timed.length; j++) if (overlaps(timed[i], timed[j])) { out.add(timed[i].id); out.add(timed[j].id); } return out; }, [events]);
  const dayItems = byDay.get(sel) ?? [];
  async function importFile(f: File) {
    const { events: parsed, skipped } = parseIcs(await f.text());
    const have = new Set(events.map((e) => e.uid).filter(Boolean).flatMap((u) => [u!, u!.replace(/@project27$/, '')]));
    let added = 0, dupes = 0, recurring = 0;
    for (const p of parsed) { if (have.has(p.uid) || have.has(p.uid.replace(/@project27$/, ''))) { dupes++; continue; } have.add(p.uid); if (p.recurring) recurring++; await create('events', { title: p.title, kind: guessKind(p.title), allDay: p.allDay, start: p.start, end: p.end, startDate: p.startDate, endDate: p.endDate, location: p.location, notes: p.notes, uid: p.uid, source: 'ics' }); added++; }
    toast({ title: `Imported ${added}, skipped ${dupes} duplicates${skipped ? `, ${skipped} unreadable` : ''}`, tone: added ? 'good' : 'info' });
    if (recurring) toast({ title: `${recurring} recurring events were imported once only. Repeats are not expanded.`, tone: 'info' });
  }
  function exportIcs() { const blob = new Blob([toIcs(events)], { type: 'text/calendar' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'project27-calendar.ics'; a.click(); URL.revokeObjectURL(a.href); }
  return (<div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-1"><button type="button" aria-label="Previous" className="size-11 grid place-items-center rounded-ctl hover:bg-surface-2" onClick={() => step(-1)}><ChevronLeft className="size-5" /></button><div className="min-w-40 text-center text-sm font-medium">{view === 'month' ? fmtMonthLong(monthKey(anchor)) : `${fmtDayShort(weekStart(anchor))} to ${fmtDayShort(addDays(weekStart(anchor), 6))}`}</div><button type="button" aria-label="Next" className="size-11 grid place-items-center rounded-ctl hover:bg-surface-2" onClick={() => step(1)}><ChevronRight className="size-5" /></button><Button size="sm" variant="ghost" onClick={() => { setAnchor(now); setSel(now); }}>Today</Button></div>
      <div className="flex gap-2"><Button size="sm" icon={<Upload className="size-4" />} onClick={() => fileRef.current?.click()}>Import .ics</Button><Button size="sm" icon={<Download className="size-4" />} onClick={exportIcs} disabled={!events.length}>Export</Button><Button size="sm" variant="primary" icon={<Plus className="size-4" />} onClick={() => setEdit('new')}>Event</Button></div>
      <input ref={fileRef} type="file" accept=".ics,text/calendar" className="hidden" aria-label="Import calendar file" onChange={(e) => { const f = e.target.files?.[0]; if (f) importFile(f); e.target.value = ''; }} />
    </div>
    <Card pad={false} className="p-2 md:p-3">
      <div className="grid grid-cols-7 text-center text-[11px] text-ink-3 pb-1">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d}>{d}</div>)}</div>
      <div className="grid grid-cols-7 gap-px bg-line rounded-ctl overflow-hidden">
        {days.map((d) => { const its = byDay.get(d) ?? []; const out = view === 'month' && monthKey(d) !== monthKey(anchor);
          return <button key={d} type="button" onClick={() => setSel(d)} aria-label={`${fmtDate(d)}, ${its.length} items`} aria-pressed={sel === d} className={cx('bg-surface text-left p-1.5 flex flex-col gap-1 hover:bg-surface-2', view === 'month' ? 'min-h-[64px] md:min-h-[88px]' : 'min-h-[140px]', out && 'opacity-40', sel === d && 'ring-2 ring-inset ring-accent')}>
            <span className={cx('text-xs num size-6 grid place-items-center rounded-full', d === now && 'bg-accent text-accent-ink font-semibold')}>{Number(d.slice(8))}</span>
            <span className="hidden md:flex flex-col gap-0.5 min-w-0">{its.slice(0, view === 'month' ? 2 : 6).map((i) => <span key={i.key} className="truncate text-[11px] text-ink-2 flex items-center gap-1"><span className={cx('size-1.5 rounded-full shrink-0', i.kind === 'deadline' ? 'bg-warn' : KIND_DOT[i.tone!])} />{i.title}</span>)}{its.length > (view === 'month' ? 2 : 6) && <span className="text-[11px] text-ink-3">+{its.length - 2}</span>}</span>
            <span className="md:hidden flex gap-0.5 flex-wrap">{its.slice(0, 4).map((i) => <span key={i.key} className={cx('size-1.5 rounded-full', i.kind === 'deadline' ? 'bg-warn' : KIND_DOT[i.tone!])} />)}</span>
          </button>; })}
      </div>
    </Card>
    <Card><CardHeader title={fmtDate(sel)} sub={dayItems.length ? `${dayItems.length} item${dayItems.length > 1 ? 's' : ''}` : undefined} />
      {loading ? null : dayItems.length === 0 ? <EmptyState title="Nothing scheduled" body={events.length === 0 ? 'Add an event or import a calendar file. Nothing is synced with Google Calendar in Phase 1.' : undefined} /> :
        <div className="divide-y divide-line">{dayItems.map((i) => <ListRow key={i.key} title={i.title} sub={i.kind === 'deadline' ? 'Deadline' : `${i.time ?? 'All day'} · ${KIND_LABEL[i.tone!]}${i.event?.location ? ` · ${i.event.location}` : ''}`} right={i.event && clashes.has(i.event.id) ? <Badge tone="warn">Overlap</Badge> : undefined} leading={<span className={cx('size-2 rounded-full', i.kind === 'deadline' ? 'bg-warn' : KIND_DOT[i.tone!])} />} to={i.kind === 'deadline' ? i.to : undefined} onClick={i.event ? () => setEdit(i.event!) : undefined} />)}</div>}</Card>
    <p className="text-xs text-ink-3">Google Calendar sync needs Phase 2 (OAuth credentials). Imported .ics events are copied here; nothing is changed or deleted in your other calendars. TZID other than Europe/London is read as London time.</p>
    <EventSheet open={edit !== null} editing={edit === 'new' ? null : edit} day={sel} onClose={() => setEdit(null)} />
  </div>);
}

function EventSheet({ open, onClose, editing, day }: { open: boolean; onClose: () => void; editing: CalEvent | null; day: string }) {
  const toast = useToast(); const confirm = useConfirm();
  const blank = () => ({ title: '', kind: 'personal' as EventKind, allDay: false, startDate: day, endDate: day, startTime: '09:00', endTime: '10:00', location: '', notes: '' });
  const [d, set, setD] = useDraft(blank); const [err, setErr] = useState('');
  useEffect(() => { if (open) { setErr(''); setD(editing ? { title: editing.title, kind: editing.kind, allDay: editing.allDay, startDate: editing.startDate, endDate: editing.endDate, startTime: editing.allDay ? '09:00' : fmtTime(editing.start), endTime: editing.allDay ? '10:00' : fmtTime(editing.end), location: editing.location ?? '', notes: editing.notes ?? '' } : blank()); } }, [open, editing?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  async function save() {
    if (!d.title.trim()) return setErr('Title is required.'); if (d.endDate < d.startDate) return setErr('End date is before the start date.');
    const start = d.allDay ? londonToUtc(d.startDate, 0, 0) : londonTimeToUtc(d.startDate, d.startTime); const end = d.allDay ? londonToUtc(addDays(d.endDate, 1), 0, 0) : londonTimeToUtc(d.endDate, d.endTime);
    if (end < start) return setErr('The event ends before it starts.');
    const row = { title: d.title.trim(), kind: d.kind, allDay: d.allDay, start, end, startDate: d.startDate, endDate: d.endDate, location: d.location || undefined, notes: d.notes || undefined };
    if (editing) await patch('events', editing.id, row); else await create('events', { ...row, source: 'manual' });
    toast({ title: 'Event saved', tone: 'good' }); onClose();
  }
  return <Sheet open={open} onClose={onClose} title={editing ? 'Edit event' : 'New event'} footer={<>{editing && <Button variant="danger" onClick={async () => { if (await confirm({ title: 'Delete event?', body: 'Only the copy in this app is deleted.', danger: true, confirmLabel: 'Delete' })) { await remove('events', editing.id); onClose(); } }}>Delete</Button>}<div className="flex-1" /><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
    <div className="space-y-4"><Field label="Title" error={err}><Input value={d.title} onChange={(e) => set('title', e.target.value)} /></Field>
      <Field label="Type"><Select value={d.kind} onChange={(e) => set('kind', e.target.value as EventKind)}>{(Object.keys(KIND_LABEL) as EventKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</Select></Field>
      <Toggle label="All day" checked={d.allDay} onChange={(v) => set('allDay', v)} />
      <div className="grid grid-cols-2 gap-3"><Field label="Starts"><DateInput value={d.startDate} onChange={(e) => { set('startDate', e.target.value); if (d.endDate < e.target.value) set('endDate', e.target.value); }} /></Field>{!d.allDay && <Field label="Time"><TimeInput value={d.startTime} onChange={(e) => set('startTime', e.target.value)} /></Field>}<Field label="Ends"><DateInput value={d.endDate} onChange={(e) => set('endDate', e.target.value)} /></Field>{!d.allDay && <Field label="Time"><TimeInput value={d.endTime} onChange={(e) => set('endTime', e.target.value)} /></Field>}</div>
      <Field label="Location"><Input value={d.location} onChange={(e) => set('location', e.target.value)} /></Field><Field label="Notes"><Textarea rows={3} value={d.notes} onChange={(e) => set('notes', e.target.value)} /></Field></div></Sheet>;
}

// ───────────── Time tracking ─────────────
const CATS = Object.keys(TIME_LABELS) as TimeCategory[];
function TimePanel() {
  const entries = useRows('timeEntries'); const events = useRows('events'); const [targets] = useSetting('timeTargets'); const [edit, setEdit] = useState<TimeEntry | null | 'new'>(null);
  const ws = weekStart(); const now = today(); const we = addDays(ws, 6);
  const wk = (entries ?? []).filter((e) => inRange(e.date, ws, we));
  const minsBy = (c: TimeCategory) => wk.filter((e) => e.category === c).reduce((a, e) => a + e.minutes, 0);
  const total = wk.reduce((a, e) => a + e.minutes, 0);
  const scheduled = (events ?? []).filter((e) => !e.allDay && inRange(e.startDate, ws, we) && e.startDate <= now).reduce((a, e) => a + (new Date(e.end).getTime() - new Date(e.start).getTime()) / 60000, 0);
  const rows = CATS.filter((c) => targets[c] > 0 || minsBy(c) > 0);
  return (<div className="space-y-4">
    <Card><CardHeader title="This week: actual versus target" sub="Targets are editable in Settings. Logged time only, nothing inferred." action={<Button size="sm" variant="primary" icon={<Plus className="size-4" />} onClick={() => setEdit('new')}>Log time</Button>} />
      {!entries ? null : total === 0 && !rows.length ? <EmptyState title="No time logged this week" /> : <ul className="space-y-3">{rows.map((c) => { const h = minsBy(c) / 60; const t = targets[c]; return <li key={c}><div className="flex justify-between text-[13px] mb-1"><span>{TIME_LABELS[c]}</span><span className="num text-ink-3">{h.toFixed(1)} h{t > 0 ? ` of ${t} h` : ''}</span></div><ProgressBar value={t > 0 ? (h / t) * 100 : 0} label={TIME_LABELS[c]} tone={t > 0 && h < t * 0.5 ? 'warn' : 'accent'} /></li>; })}</ul>}
      {total > 0 && <p className="text-xs text-ink-3 mt-3">Logged {(total / 60).toFixed(1)} h. Calendar events so far this week: {(scheduled / 60).toFixed(1)} h scheduled.</p>}</Card>
    <Card><CardHeader title="Recent entries" />{!entries ? null : entries.length === 0 ? <EmptyState title="Nothing logged yet" /> : <div className="divide-y divide-line">{[...entries].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 25).map((e) => <ListRow key={e.id} title={`${TIME_LABELS[e.category]} · ${(e.minutes / 60).toFixed(2).replace(/\.?0+$/, '')} h`} sub={`${fmtDayShort(e.date)}${e.note ? ` · ${e.note}` : ''}`} onClick={() => setEdit(e)} />)}</div>}</Card>
    <TimeSheet open={edit !== null} editing={edit === 'new' ? null : edit} onClose={() => setEdit(null)} /></div>);
}
function TimeSheet({ open, onClose, editing }: { open: boolean; onClose: () => void; editing: TimeEntry | null }) {
  const toast = useToast(); const confirm = useConfirm(); const blank = { date: today(), hours: 1 as number | null, category: 'study' as TimeCategory, note: '' };
  const [d, set, setD] = useDraft(blank); const [err, setErr] = useState('');
  useEffect(() => { if (open) { setErr(''); setD(editing ? { date: editing.date, hours: editing.minutes / 60, category: editing.category, note: editing.note ?? '' } : blank); } }, [open, editing?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  async function save() { if (!d.hours || d.hours <= 0 || d.hours > 24) return setErr('Enter hours between 0 and 24.'); const row = { date: d.date, minutes: Math.round(d.hours * 60), category: d.category, note: d.note || undefined }; if (editing) await patch('timeEntries', editing.id, row); else await create('timeEntries', row); toast({ title: 'Time logged', tone: 'good' }); onClose(); }
  return <Sheet open={open} onClose={onClose} title="Log time" footer={<>{editing && <Button variant="danger" onClick={async () => { if (await confirm({ title: 'Delete entry?', danger: true, confirmLabel: 'Delete' })) { await remove('timeEntries', editing.id); onClose(); } }}>Delete</Button>}<div className="flex-1" /><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
    <div className="space-y-4"><Field label="Category"><ChipSelect label="Category" value={d.category} onChange={(v) => set('category', v)} options={CATS.map((c) => ({ value: c, label: TIME_LABELS[c] }))} /></Field><div className="grid grid-cols-2 gap-3"><Field label="Date"><DateInput value={d.date} onChange={(e) => set('date', e.target.value)} /></Field><Field label="Hours" error={err}><NumberInput min={0.25} max={24} step={0.25} value={d.hours} onChange={(v) => set('hours', v)} /></Field></div><Field label="Note"><Input value={d.note} onChange={(e) => set('note', e.target.value)} /></Field></div></Sheet>;
}
