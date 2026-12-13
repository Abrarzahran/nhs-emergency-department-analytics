import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Download, RotateCcw, Trash2, Upload } from 'lucide-react';
import { Badge, Button, Card, CardHeader, EmptyState, ListRow, PageHeader, Segmented } from '@/ui/primitives';
import { Field, Input, MoneyInput, NumberInput, Select, Toggle } from '@/ui/forms';
import { Sheet, useConfirm, useToast } from '@/ui/overlay';
import { useRows, useSetting } from '@/hooks/data';
import { db, RECORD_TABLES, create, patch, remove, restoreRecord, purge, alive, type RecordTable } from '@/db/db';
import { buildBackup, markBackedUp, restoreBackup, restoreFromSafety, toCsv, validateBackup, type BackupCheck } from '@/domain/backup';
import { WIDGET_DEFS, DEFAULT_WEEKLY_TARGETS, TIME_LABELS, type WeeklyTarget, type TimeTargets } from '@/domain/settings';
import { newSalt, hashPasscode, verifyPasscode } from '@/lib/lock';
import { fmtDate, fmtDayShort, today } from '@/lib/dates';
import { applyTheme } from '@/lib/theme';
import type { TimeCategory } from '@/db/types';

type Tab = 'general' | 'targets' | 'preferences' | 'categories' | 'data' | 'security';
export default function Settings() {
  const [tab, setTab] = useState<Tab>('general');
  return (<>
    <PageHeader title="Settings" />
    <div className="overflow-x-auto -mx-4 px-4 mb-4"><Segmented label="Settings section" value={tab} onChange={setTab} options={[{ value: 'general', label: 'General' }, { value: 'targets', label: 'Targets' }, { value: 'preferences', label: 'Preferences' }, { value: 'categories', label: 'Categories' }, { value: 'data', label: 'Data' }, { value: 'security', label: 'Security' }]} /></div>
    {tab === 'general' && <General />}{tab === 'targets' && <Targets />}{tab === 'preferences' && <Preferences />}{tab === 'categories' && <Categories />}{tab === 'data' && <DataTab />}{tab === 'security' && <Security />}
  </>);
}

function General() {
  const [p, setP] = useSetting('profile'); const [theme, setTheme] = useSetting('theme'); const [widgets, setWidgets] = useSetting('widgets'); const toast = useToast();
  const [d, setD] = useState(p); useEffect(() => setD(p), [p.name, p.birthDate, p.objectiveDate, p.careerFocus]); // eslint-disable-line react-hooks/exhaustive-deps
  const order = [...widgets, ...WIDGET_DEFS.filter((w) => !widgets.some((x) => x.id === w.id)).map((w) => ({ id: w.id, visible: true }))];
  const move = (i: number, dir: -1 | 1) => { const a = [...order]; const j = i + dir; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; setWidgets(a); };
  return (<div className="space-y-4">
    <Card><CardHeader title="Profile" sub="Stored only on this device." />
      <div className="space-y-4"><Field label="Name"><Input value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} /></Field>
        <Field label="Date of birth" hint="Used for your age and birthday countdown."><Input type="date" value={d.birthDate} onChange={(e) => setD({ ...d, birthDate: e.target.value })} /></Field>
        <Field label="Objective date" hint="The date your objectives are measured against. This is separate from your birthday."><Input type="date" value={d.objectiveDate} onChange={(e) => setD({ ...d, objectiveDate: e.target.value })} /></Field>
        <Field label="Career focus (optional)"><Input value={d.careerFocus} onChange={(e) => setD({ ...d, careerFocus: e.target.value })} /></Field>
        <Button variant="primary" onClick={async () => { await setP({ ...d, onboarded: true }); toast({ title: 'Profile saved', tone: 'good' }); }}>Save profile</Button></div></Card>
    <Card><CardHeader title="Appearance" /><Segmented label="Theme" value={theme} onChange={(t) => { applyTheme(t); setTheme(t); }} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]} /></Card>
    <Card><CardHeader title="Home widgets" sub="Show, hide and reorder." />
      <ul className="divide-y divide-line">{order.map((w, i) => { const def = WIDGET_DEFS.find((x) => x.id === w.id); if (!def) return null; return <li key={w.id} className="flex items-center gap-2 py-1.5"><div className="flex-1 min-w-0"><Toggle label={def.label} checked={w.visible} onChange={(v) => setWidgets(order.map((x) => (x.id === w.id ? { ...x, visible: v } : x)))} /></div><Button size="sm" variant="ghost" aria-label={`Move ${def.label} up`} disabled={i === 0} onClick={() => move(i, -1)}>Up</Button><Button size="sm" variant="ghost" aria-label={`Move ${def.label} down`} disabled={i === order.length - 1} onClick={() => move(i, 1)}>Down</Button></li>; })}</ul></Card>
  </div>);
}

function Targets() {
  const [targets, setTargets] = useSetting('weeklyTargets'); const [grading, setGrading] = useSetting('grading'); const [tt, setTT] = useSetting('timeTargets');
  const upd = (id: string, ch: Partial<WeeklyTarget>) => setTargets(targets.map((t) => (t.id === id ? { ...t, ...ch } : t)));
  return (<div className="space-y-4">
    <Card><CardHeader title="Weekly execution targets" sub="Controllable actions only. Targets scale automatically in paused or adjusted weeks." action={<Button size="sm" variant="ghost" icon={<RotateCcw className="size-4" />} onClick={() => setTargets(DEFAULT_WEEKLY_TARGETS)}>Defaults</Button>} />
      <ul className="space-y-4">{targets.map((t) => <li key={t.id} className="border-b border-line pb-4 last:border-0 last:pb-0"><div className="flex items-center justify-between gap-3 mb-2"><span className="text-sm">{t.label}</span><Toggle label="Active" checked={t.active} onChange={(v) => upd(t.id, { active: v })} /></div><div className="grid grid-cols-2 gap-3"><Field label="Per week"><NumberInput min={0} step={0.5} value={t.target} onChange={(v) => upd(t.id, { target: v ?? 0 })} /></Field><Field label="Weight 1-5"><NumberInput min={1} max={5} value={t.weight} onChange={(v) => upd(t.id, { weight: Math.min(5, Math.max(1, v ?? 1)) })} /></Field></div></li>)}</ul></Card>
    <Card><CardHeader title="MSc grading" sub="Check against your programme handbook." /><div className="grid grid-cols-2 gap-3"><Field label="Total credits"><NumberInput min={1} value={grading.totalCredits} onChange={(v) => setGrading({ ...grading, totalCredits: v ?? 180 })} /></Field><Field label="Target average %"><NumberInput min={0} max={100} value={grading.targetAverage} onChange={(v) => setGrading({ ...grading, targetAverage: v ?? 70 })} /></Field><Field label="Distinction %"><NumberInput value={grading.distinction} onChange={(v) => setGrading({ ...grading, distinction: v ?? 70 })} /></Field><Field label="Merit %"><NumberInput value={grading.merit} onChange={(v) => setGrading({ ...grading, merit: v ?? 60 })} /></Field><Field label="Pass %"><NumberInput value={grading.pass} onChange={(v) => setGrading({ ...grading, pass: v ?? 50 })} /></Field><Field label="Target label"><Input value={grading.targetLabel} onChange={(e) => setGrading({ ...grading, targetLabel: e.target.value })} /></Field></div></Card>
    <Card><CardHeader title="Weekly time targets (hours)" /><div className="grid grid-cols-2 gap-3">{(Object.keys(TIME_LABELS) as TimeCategory[]).map((c) => <Field key={c} label={TIME_LABELS[c]}><NumberInput min={0} step={0.5} value={tt[c]} onChange={(v) => setTT({ ...tt, [c]: v ?? 0 } as TimeTargets)} /></Field>)}</div></Card>
  </div>);
}

function Preferences() {
  const [fin, setFin] = useSetting('finance'); const [al, setAl] = useSetting('alerts'); const [biz, setBiz] = useSetting('business'); const [proj, setProj] = useSetting('projection');
  const AL: [keyof typeof al, string][] = [['deadlines', 'Deadlines'], ['followUps', 'Contact follow-ups'], ['invoices', 'Unpaid invoices'], ['obligations', 'Bills and obligations'], ['review', 'Weekly review'], ['overdueTasks', 'Overdue tasks'], ['appointments', 'Appointments'], ['backup', 'Backup reminder']];
  return (<div className="space-y-4">
    <Card><CardHeader title="Finance" /><div className="space-y-4"><Field label="Emergency fund target (months of spending)"><NumberInput min={1} max={36} value={fin.emergencyMonths} onChange={(v) => setFin({ ...fin, emergencyMonths: v ?? 6 })} /></Field>
      <Field label="Projection: monthly saving"><MoneyInput value={proj.monthlySaving} onChange={(v) => setProj({ ...proj, monthlySaving: v ?? 0 })} /></Field>
      <div className="grid grid-cols-2 gap-3"><Field label="Annual return %"><NumberInput step={0.5} value={proj.annualReturnPct} onChange={(v) => setProj({ ...proj, annualReturnPct: v ?? 0 })} /></Field><Field label="Saving growth % / yr"><NumberInput step={0.5} value={proj.monthlySavingGrowthPct} onChange={(v) => setProj({ ...proj, monthlySavingGrowthPct: v ?? 0 })} /></Field></div>
      <p className="text-xs text-ink-3">Projections are assumptions, not forecasts. They are labelled as such wherever shown.</p></div></Card>
    <Card><CardHeader title="EXTERMA documents" /><div className="space-y-4"><Field label="Business name"><Input value={biz.name} onChange={(e) => setBiz({ ...biz, name: e.target.value })} /></Field><div className="grid grid-cols-2 gap-3"><Field label="Invoice prefix"><Input value={biz.invoicePrefix} onChange={(e) => setBiz({ ...biz, invoicePrefix: e.target.value })} /></Field><Field label="Quote prefix"><Input value={biz.quotePrefix} onChange={(e) => setBiz({ ...biz, quotePrefix: e.target.value })} /></Field></div><Field label="Payment terms (days)"><NumberInput min={0} value={biz.paymentTerms} onChange={(v) => setBiz({ ...biz, paymentTerms: v ?? 14 })} /></Field><Field label="Address"><Input value={biz.address} onChange={(e) => setBiz({ ...biz, address: e.target.value })} /></Field><Field label="Contact line"><Input value={biz.contact} onChange={(e) => setBiz({ ...biz, contact: e.target.value })} /></Field><Field label="Payment details" hint="Printed on invoices. Stored on this device only."><Input value={biz.paymentDetails} onChange={(e) => setBiz({ ...biz, paymentDetails: e.target.value })} /></Field><Field label="Weekly working hours capacity"><NumberInput min={1} value={biz.weeklyHoursCapacity} onChange={(v) => setBiz({ ...biz, weeklyHoursCapacity: v ?? 25 })} /></Field><Toggle label="Mask customer names on screen" hint="Shows initials only, useful when screen sharing." checked={biz.maskCustomers} onChange={(v) => setBiz({ ...biz, maskCustomers: v })} /></div></Card>
    <Card><CardHeader title="Alerts" /><div className="space-y-1">{AL.map(([k, l]) => <Toggle key={k} label={l} checked={al[k] as boolean} onChange={(v) => setAl({ ...al, [k]: v })} />)}</div><div className="grid grid-cols-2 gap-3 mt-4"><Field label="Look ahead (days)"><NumberInput min={1} max={60} value={al.leadDays} onChange={(v) => setAl({ ...al, leadDays: v ?? 7 })} /></Field><Field label="Backup every (days)"><NumberInput min={1} max={365} value={al.backupEveryDays} onChange={(v) => setAl({ ...al, backupEveryDays: v ?? 14 })} /></Field></div><p className="text-xs text-ink-3 mt-3">Alerts show inside the app. Phase 1 sends no push notifications or emails.</p></Card>
  </div>);
}

function Categories() {
  const cats = useRows('categories'); const rules = useRows('categoryRules'); const toast = useToast(); const confirm = useConfirm();
  const [name, setName] = useState(''); const [kind, setKind] = useState<'expense' | 'income'>('expense'); const [pattern, setPattern] = useState(''); const [ruleCat, setRuleCat] = useState('');
  return (<div className="space-y-4">
    <Card><CardHeader title="Categories" sub="Archive instead of deleting to keep history intact." />
      <div className="flex gap-2 mb-4"><Input aria-label="New category name" placeholder="New category" value={name} onChange={(e) => setName(e.target.value)} /><Select aria-label="Category kind" className="w-32" value={kind} onChange={(e) => setKind(e.target.value as 'expense' | 'income')}><option value="expense">Expense</option><option value="income">Income</option></Select><Button variant="primary" disabled={!name.trim()} onClick={async () => { await create('categories', { name: name.trim(), kind }); setName(''); }}>Add</Button></div>
      {!cats ? null : <ul className="divide-y divide-line">{[...cats].sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name)).map((c) => <li key={c.id} className="flex items-center gap-3 py-2"><span className={`flex-1 text-sm ${c.archived ? 'text-ink-3 line-through' : ''}`}>{c.name}</span><Badge>{c.kind}</Badge><Button size="sm" variant="ghost" onClick={() => patch('categories', c.id, { archived: !c.archived })}>{c.archived ? 'Restore' : 'Archive'}</Button></li>)}</ul>}</Card>
    <Card><CardHeader title="Auto-categorise rules" sub="When imported text contains the pattern, assign the category." />
      <div className="flex flex-wrap gap-2 mb-4"><Input aria-label="Rule pattern" className="flex-1 min-w-32" placeholder="e.g. TESCO" value={pattern} onChange={(e) => setPattern(e.target.value)} /><Select aria-label="Rule category" className="flex-1 min-w-32" value={ruleCat} onChange={(e) => setRuleCat(e.target.value)}><option value="">Category…</option>{(cats ?? []).filter((c) => !c.archived).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select><Button variant="primary" disabled={!pattern.trim() || !ruleCat} onClick={async () => { await create('categoryRules', { pattern: pattern.trim(), categoryId: ruleCat }); setPattern(''); toast({ title: 'Rule added', tone: 'good' }); }}>Add</Button></div>
      {rules && rules.length === 0 ? <EmptyState title="No rules yet" /> : <ul className="divide-y divide-line">{(rules ?? []).map((r) => <li key={r.id} className="flex items-center gap-3 py-2 text-sm"><span className="flex-1 num">{r.pattern}</span><span className="text-ink-3">{cats?.find((c) => c.id === r.categoryId)?.name ?? 'Unknown'}</span><Button size="sm" variant="ghost" onClick={async () => { if (await confirm({ title: 'Delete rule?', danger: true, confirmLabel: 'Delete' })) await remove('categoryRules', r.id); }}>Delete</Button></li>)}</ul>}</Card>
  </div>);
}

function DataTab() {
  const [backup] = useSetting('backup'); const toast = useToast(); const confirm = useConfirm(); const fileRef = useRef<HTMLInputElement>(null);
  const [check, setCheck] = useState<BackupCheck | null>(null); const [trashOpen, setTrashOpen] = useState(false);
  const safeties = useLiveQuery(() => db.safetyBackups.orderBy('createdAt').reverse().toArray(), []);
  const [storage, setStorage] = useState<{ persisted: boolean | null; usage: number | null; quota: number | null }>({ persisted: null, usage: null, quota: null });
  useEffect(() => { (async () => { const s = navigator.storage; if (!s) return; const est = s.estimate ? await s.estimate() : null; setStorage({ persisted: s.persisted ? await s.persisted() : null, usage: est?.usage ?? null, quota: est?.quota ?? null }); })(); }, []);
  const download = (name: string, text: string, type: string) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  async function exportJson() { const b = await buildBackup(); download(`project27-backup-${today()}.json`, JSON.stringify(b), 'application/json'); await markBackedUp(); toast({ title: 'Backup downloaded', tone: 'good' }); }
  async function exportCsv() { const out: string[] = []; for (const t of ['txns', 'accounts', 'jobs', 'bizExpenses', 'applications', 'contacts'] as RecordTable[]) { const rows = alive(await (db as any)[t].toArray()); if (rows.length) out.push(`# ${t}\r\n${toCsv(rows)}`); } download(`project27-export-${today()}.csv.txt`, out.join('\r\n\r\n') || 'No data', 'text/plain'); }
  async function onFile(f: File) { try { setCheck(validateBackup(JSON.parse(await f.text()))); } catch { setCheck({ ok: false, errors: ['This file is not valid JSON.'], warnings: [], counts: {} }); } }
  async function persist() { const ok = await navigator.storage?.persist?.(); setStorage((s) => ({ ...s, persisted: !!ok })); toast({ title: ok ? 'Storage will be kept' : 'The browser declined. Install to Home Screen and try again.', tone: ok ? 'good' : 'info' }); }
  const mb = (n: number | null) => (n === null ? 'unknown' : `${(n / 1048576).toFixed(1)} MB`);
  return (<div className="space-y-4">
    <Card><CardHeader title="Backup" sub={backup.lastBackupAt ? `Last exported ${fmtDate(backup.lastBackupAt.slice(0, 10))}` : 'Never exported'} />
      <p className="text-[13px] text-ink-2 mb-3">Your data exists only in this browser. Clearing site data or losing the phone loses it. Export regularly and keep the file somewhere private. The file contains all your financial and personal data, unencrypted.</p>
      <div className="flex flex-wrap gap-2"><Button variant="primary" icon={<Download className="size-4" />} onClick={exportJson}>Export JSON backup</Button><Button icon={<Download className="size-4" />} onClick={exportCsv}>Export key tables as CSV</Button><Button icon={<Upload className="size-4" />} onClick={() => fileRef.current?.click()}>Restore from file</Button></div>
      <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" aria-label="Choose backup file" onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ''; }} /></Card>
    <Card><CardHeader title="Storage" /><dl className="text-sm space-y-1.5"><div className="flex justify-between"><dt className="text-ink-3">Persistent storage</dt><dd>{storage.persisted === null ? 'Unsupported' : storage.persisted ? 'Granted' : 'Not granted'}</dd></div><div className="flex justify-between"><dt className="text-ink-3">Used</dt><dd className="num">{mb(storage.usage)} of {mb(storage.quota)}</dd></div></dl>{storage.persisted === false && <Button className="mt-3" onClick={persist}>Request persistent storage</Button>}<p className="text-xs text-ink-3 mt-3">On iPhone, installing to the Home Screen gives the most durable storage. Safari can still clear data for sites unused for a long time when not installed.</p></Card>
    <Card><CardHeader title="Safety copies" sub="Taken automatically before a restore. The last 3 are kept on this device." />{!safeties?.length ? <p className="text-[13px] text-ink-3">None yet.</p> : <div className="divide-y divide-line">{safeties.map((s) => <ListRow key={s.id} title={s.reason} sub={fmtDate(s.createdAt.slice(0, 10))} right={<Button size="sm" onClick={async () => { if (await confirm({ title: 'Restore this safety copy?', body: 'Current data is replaced. A new safety copy is taken first.', confirmLabel: 'Restore', danger: true })) { await restoreFromSafety(s.id); toast({ title: 'Restored', tone: 'good' }); } }}>Restore</Button>} />)}</div>}</Card>
    <Card><CardHeader title="Trash" sub="Deleted records are kept until you empty the trash." /><Button icon={<Trash2 className="size-4" />} onClick={() => setTrashOpen(true)}>Open trash</Button></Card>
    <DangerZone />
    <Sheet open={check !== null} onClose={() => setCheck(null)} title="Restore backup" footer={<><Button onClick={() => setCheck(null)}>Cancel</Button><Button variant="danger" disabled={!check?.ok} onClick={async () => { await restoreBackup(check!.file!); setCheck(null); toast({ title: 'Backup restored', tone: 'good' }); setTimeout(() => location.assign('/'), 600); }}>Replace my data</Button></>}>
      {check && <div className="space-y-3 text-sm">{check.errors.map((e) => <p key={e} className="text-danger">{e}</p>)}{check.warnings.map((e) => <p key={e} className="text-warn">{e}</p>)}{check.ok && <><p>This replaces <b>all</b> current data with the file. A safety copy is taken first.</p><ul className="num text-ink-2 grid grid-cols-2 gap-x-4">{Object.entries(check.counts).filter(([, n]) => n > 0).map(([k, n]) => <li key={k} className="flex justify-between"><span>{k}</span><span>{n}</span></li>)}</ul></>}</div>}</Sheet>
    <TrashSheet open={trashOpen} onClose={() => setTrashOpen(false)} />
  </div>);
}

const TRASH_LABEL = (r: any) => String(r.name ?? r.title ?? r.description ?? r.company ?? r.topic ?? r.number ?? r.date ?? r.id).slice(0, 60);
function TrashSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const confirm = useConfirm();
  const items = useLiveQuery(async () => { if (!open) return []; const out: { table: RecordTable; row: any }[] = []; for (const t of RECORD_TABLES) for (const row of await (db as any)[t].toArray()) if (row.deletedAt) out.push({ table: t, row }); return out.sort((a, b) => b.row.deletedAt.localeCompare(a.row.deletedAt)); }, [open]);
  return <Sheet open={open} onClose={onClose} title="Trash" footer={<><Button onClick={onClose}>Close</Button><Button variant="danger" disabled={!items?.length} onClick={async () => { if (await confirm({ title: 'Permanently delete everything in Trash?', body: 'This cannot be undone.', danger: true, confirmLabel: 'Delete forever' })) for (const i of items!) await purge(i.table, i.row.id); }}>Empty trash</Button></>}>
    {!items?.length ? <EmptyState title="Trash is empty" /> : <div className="divide-y divide-line">{items.map(({ table, row }) => <ListRow key={`${table}${row.id}`} title={TRASH_LABEL(row)} sub={`${table} · deleted ${fmtDayShort(row.deletedAt.slice(0, 10))}`} right={<Button size="sm" onClick={() => restoreRecord(table, row.id)}>Restore</Button>} />)}</div>}</Sheet>;
}

function DangerZone() {
  const confirm = useConfirm(); const toast = useToast(); const [typed, setTyped] = useState(''); const [open, setOpen] = useState(false);
  return (<Card className="border-danger/30"><CardHeader title="Reset" sub="Erases everything on this device." /><Button variant="danger" onClick={() => setOpen(true)}>Erase all data</Button>
    <Sheet open={open} onClose={() => setOpen(false)} title="Erase all data" footer={<><Button onClick={() => setOpen(false)}>Cancel</Button><Button variant="danger" disabled={typed !== 'ERASE'} onClick={async () => { if (!(await confirm({ title: 'Last check', body: 'Export a backup first if there is anything you want to keep.', danger: true, confirmLabel: 'Erase' }))) return; await db.delete(); localStorage.clear(); toast({ title: 'Erased' }); location.assign('/'); }}>Erase everything</Button></>}>
      <p className="text-sm mb-3">This removes every record, setting and safety copy from this device. It cannot be undone. Type <b>ERASE</b> to continue.</p><Input aria-label="Type ERASE" value={typed} onChange={(e) => setTyped(e.target.value)} /></Sheet></Card>);
}

function Security() {
  const [lock, setLock] = useSetting('lock'); const toast = useToast(); const [p1, setP1] = useState(''); const [p2, setP2] = useState(''); const [err, setErr] = useState('');
  async function enable() { if (p1.length < 4) return setErr('Use at least 4 characters.'); if (p1 !== p2) return setErr('The passcodes do not match.'); const salt = newSalt(); await setLock({ ...lock, enabled: true, salt, hash: await hashPasscode(p1, salt) }); setP1(''); setP2(''); setErr(''); toast({ title: 'Screen lock enabled', tone: 'good' }); }
  async function disable() { const cur = prompt('Enter your current passcode to turn the lock off'); if (cur === null) return; if (await verifyPasscode(cur, lock.salt, lock.hash)) { await setLock({ ...lock, enabled: false, salt: '', hash: '' }); toast({ title: 'Screen lock disabled' }); } else toast({ title: 'Wrong passcode', tone: 'bad' }); }
  return (<div className="space-y-4">
    <Card><CardHeader title="Screen lock" action={<Badge tone={lock.enabled ? 'accent' : 'neutral'}>{lock.enabled ? 'On' : 'Off'}</Badge>} />
      <p className="text-[13px] text-ink-2 mb-4">Hides the app behind a passcode on this device. <b>This is not encryption.</b> Anyone with technical access to the browser's storage could still read the data. Use your phone's own passcode and Face ID for real protection.</p>
      {lock.enabled ? <div className="space-y-4"><Field label="Lock after inactivity (minutes)"><NumberInput min={0} max={120} value={lock.autoLockMinutes} onChange={(v) => setLock({ ...lock, autoLockMinutes: v ?? 5 })} /></Field><Button variant="danger" onClick={disable}>Turn off screen lock</Button></div>
        : <div className="space-y-4"><Field label="New passcode"><Input type="password" autoComplete="new-password" value={p1} onChange={(e) => setP1(e.target.value)} /></Field><Field label="Repeat passcode" error={err}><Input type="password" autoComplete="new-password" value={p2} onChange={(e) => setP2(e.target.value)} /></Field><Button variant="primary" onClick={enable}>Enable screen lock</Button><p className="text-xs text-ink-3">If you forget it, restore from a backup in a fresh browser profile. There is no recovery.</p></div>}</Card>
    <Card><CardHeader title="Privacy" /><ul className="text-[13px] text-ink-2 space-y-2 list-disc pl-4"><li>All data is stored in this browser's IndexedDB. Nothing is sent to any server in Phase 1.</li><li>No analytics, trackers, adverts or third-party scripts.</li><li>Fonts are bundled with the app, not loaded from a font service.</li><li>Personal reflections and decisions are excluded from search and from any future AI feature.</li></ul></Card>
  </div>);
}
