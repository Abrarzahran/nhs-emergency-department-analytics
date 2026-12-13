import { useEffect, useRef, useState } from 'react';
import { isEncryptedBackup, restoreBackup, validateBackup, type EncryptedBackupFile } from '@/domain/backup';
import { DecryptBackupSheet } from '@/features/settings/BackupPassphrase';
import { useSetting } from '@/hooks/data';
import { Button, Card } from '@/ui/primitives';
import { Field, Input, Toggle, DateInput } from '@/ui/forms';
import { Logo } from '@/layout/Logo';
import { db, create, setSetting } from '@/db/db';
import { DEFAULT_CATEGORIES, DEFAULT_SKILLS, starterObjectives } from '@/seed/defaults';
import { addDays, isValidDateKey, nextBirthday, ageOn, today } from '@/lib/dates';
import { DEFAULT_PROFILE } from '@/domain/settings';

/** First-run setup. Seeds only generic defaults. No personal data ships in the app bundle. */
export default function Onboarding({ onDone }: { onDone: () => void }) {
  const [existing] = useSetting('profile'); // prefilled when a backup was restored before first run
  const [name, setName] = useState(existing.name); const [dob, setDob] = useState(existing.birthDate); const [obj, setObj] = useState(existing.objectiveDate); const [starter, setStarter] = useState(true); const [err, setErr] = useState('');
  useEffect(() => { setName(existing.name); setDob(existing.birthDate); setObj(existing.objectiveDate); }, [existing.name, existing.birthDate, existing.objectiveDate]);
  const fileRef = useRef<HTMLInputElement>(null); const [encFile, setEncFile] = useState<EncryptedBackupFile | null>(null);
  async function apply(c: ReturnType<typeof validateBackup>) { if (!c.ok || !c.file) return setErr(c.errors[0] ?? 'Invalid backup.'); await restoreBackup(c.file); setErr(''); }
  async function restore(f: File) { try { const raw = JSON.parse(await f.text()); if (isEncryptedBackup(raw)) return setEncFile(raw); await apply(validateBackup(raw)); } catch { setErr('This file is not valid JSON.'); } }
  const suggested = dob && isValidDateKey(dob) ? nextBirthday(dob, ageOn(dob, today()) + 6) : '';
  async function go() {
    if (dob && !isValidDateKey(dob)) return setErr('Enter a valid date of birth.');
    if (obj && !isValidDateKey(obj)) return setErr('Enter a valid objective date.');
    const objective = obj || suggested || addDays(today(), 365 * 5);
    if ((await db.categories.count()) === 0) for (const c of DEFAULT_CATEGORIES) await create('categories', c);
    if ((await db.skills.count()) === 0) for (const s of DEFAULT_SKILLS) await create('skills', s);
    if (starter && (await db.goals.count()) === 0) for (const g of starterObjectives(objective)) await create('goals', g);
    await setSetting('profile', { ...DEFAULT_PROFILE, name: name.trim(), birthDate: dob, objectiveDate: objective, onboarded: true });
    onDone();
  }
  return (<div className="min-h-dvh grid place-items-center p-4"><Card className="w-full max-w-md" pad>
    <div className="flex items-center gap-3 mb-5"><Logo className="size-9" /><div><h1 className="text-lg font-semibold">PROJECT 27</h1><p className="text-xs text-ink-3">Your private operating system</p></div></div>
    <p className="text-[13px] text-ink-2 mb-5">Everything you enter is stored only in this browser on this device. There are no accounts and nothing is uploaded. Export backups regularly in Settings.</p>
    <div className="space-y-4">
      <Field label="Your name"><Input autoFocus value={name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" /></Field>
      <Field label="Date of birth (optional)" hint="For your age and birthday countdown."><DateInput value={dob} onChange={(e) => setDob(e.target.value)} /></Field>
      <Field label="Objective date" hint={suggested ? `Blank uses your 27th birthday (${suggested}). Change it if your deadline differs.` : 'The date your objectives are measured against. Blank uses five years from today.'}><DateInput value={obj} onChange={(e) => setObj(e.target.value)} /></Field>
      <Toggle label="Add suggested starter objectives" hint="Editable examples such as net worth and EXTERMA targets. Delete any you do not want." checked={starter} onChange={setStarter} />
      {err && <p role="alert" className="text-sm text-danger">{err}</p>}
      <Button variant="primary" size="lg" full onClick={go}>Start</Button>
      <Button full variant="ghost" onClick={() => fileRef.current?.click()}>Restore from a backup file instead</Button>
      <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" aria-label="Choose backup file" onChange={(e) => { const f = e.target.files?.[0]; if (f) restore(f); e.target.value = ''; }} />
      <DecryptBackupSheet file={encFile} onClose={() => setEncFile(null)} onChecked={(c) => { setEncFile(null); void apply(c); }} />
    </div></Card></div>);
}
