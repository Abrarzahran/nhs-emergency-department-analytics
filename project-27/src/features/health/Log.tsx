import { useSearchParams, useNavigate } from 'react-router';
import { Button, Card, EmptyState, PageHeader } from '@/ui/primitives';
import { create } from '@/db/db';
import { isValidDateKey, today, fmtDate } from '@/lib/dates';
import { useToast } from '@/ui/overlay';

/** Deep link target for Apple Shortcuts: /log?type=workout&kind=Run&minutes=40. Nothing is saved until you confirm. */
export default function Log() {
  const [q] = useSearchParams(); const nav = useNavigate(); const toast = useToast();
  const type = q.get('type'); const date = q.get('date') && isValidDateKey(q.get('date')!) ? q.get('date')! : today();
  const num = (k: string) => { const n = Number(q.get(k)); return Number.isFinite(n) && n > 0 ? n : null; };
  let summary: string | null = null; let save: (() => Promise<void>) | null = null;
  if (type === 'workout' && num('minutes') && num('minutes')! <= 1440) { const kind = (q.get('kind') ?? 'Workout').slice(0, 60); const minutes = Math.round(num('minutes')!); summary = `Workout: ${kind}, ${minutes} min, ${fmtDate(date)}`; save = async () => { await create('workouts', { date, kind, minutes }); }; }
  else if (type === 'sleep' && num('hours') && num('hours')! <= 24) { const hours = num('hours')!; summary = `Sleep: ${hours} h, night of ${fmtDate(date)}`; save = async () => { await create('sleepLogs', { date, hours }); }; }
  else if (type === 'time' && num('minutes') && num('minutes')! <= 1440) { const category = (['exterma', 'study', 'career', 'learning', 'exercise', 'faith', 'family', 'admin', 'rest', 'other'] as const).find((c) => c === q.get('category')) ?? 'other'; const minutes = Math.round(num('minutes')!); summary = `Time: ${category}, ${minutes} min, ${fmtDate(date)}`; save = async () => { await create('timeEntries', { date, minutes, category }); }; }
  return (<>
    <PageHeader title="Confirm log entry" sub="Opened from a link or Shortcut. Nothing is saved until you confirm." />
    {summary && save ? <Card><p className="text-sm mb-4">{summary}</p><div className="flex gap-2"><Button variant="primary" onClick={async () => { await save!(); toast({ title: 'Logged', tone: 'good' }); nav('/'); }}>Save</Button><Button onClick={() => nav('/')}>Cancel</Button></div></Card>
      : <Card><EmptyState title="Nothing to log" body={<>Supported links: <code className="num">/log?type=workout&amp;kind=Run&amp;minutes=40</code>, <code className="num">/log?type=sleep&amp;hours=7.5</code>, <code className="num">/log?type=time&amp;category=study&amp;minutes=90</code>. Optional <code className="num">date=YYYY-MM-DD</code>.</>} /></Card>}
  </>);
}
