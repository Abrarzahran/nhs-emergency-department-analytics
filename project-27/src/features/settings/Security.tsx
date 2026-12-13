import { useEffect, useState, useSyncExternalStore } from 'react';
import { Fingerprint, KeyRound, Lock } from 'lucide-react';
import { Badge, Button, Card, CardHeader } from '@/ui/primitives';
import { Field, Input, Select } from '@/ui/forms';
import { useConfirm, useToast } from '@/ui/overlay';
import { fmtDate } from '@/lib/dates';
import * as V from '@/security/vault';

const LABEL = (s: number) => (s === 0 ? 'As soon as I leave the app' : s < 60 ? `${s} seconds` : `${s / 60} minute${s === 60 ? '' : 's'}`);

export function Security() {
  const toast = useToast(); const confirm = useConfirm();
  useSyncExternalStore(V.subscribeVault, () => localStorage.getItem('p27-vault'));
  const meta = V.readMeta();
  const [cur, setCur] = useState(''); const [n1, setN1] = useState(''); const [n2, setN2] = useState(''); const [pwErr, setPwErr] = useState('');
  const [support, setSupport] = useState<V.PasskeySupport | null>(null); const [pkLabel, setPkLabel] = useState('This phone'); const [pkBusy, setPkBusy] = useState(false); const [pkErr, setPkErr] = useState('');
  const [rkPw, setRkPw] = useState(''); const [newKey, setNewKey] = useState<string | null>(null); const [rkErr, setRkErr] = useState('');
  useEffect(() => { void V.passkeySupport().then(setSupport); }, []);
  if (!meta) return null;

  async function change() {
    setPwErr('');
    if (n1 !== n2) return setPwErr('The new passwords do not match.');
    try { await V.changePassword(cur, n1); setCur(''); setN1(''); setN2(''); toast({ title: 'Password changed', tone: 'good' }); }
    catch (e) { setPwErr(e instanceof Error ? e.message : 'Could not change the password'); }
  }
  async function addPasskey() {
    setPkBusy(true); setPkErr('');
    try { await V.registerPasskey(pkLabel); toast({ title: 'Passkey added', tone: 'good' }); }
    catch (e) { setPkErr(e instanceof Error ? (e.name === 'NotAllowedError' ? 'Cancelled or not allowed.' : e.message) : 'Could not add a passkey'); } finally { setPkBusy(false); }
  }
  async function regen() {
    setRkErr('');
    try { setNewKey(await V.regenerateRecoveryKey(rkPw)); setRkPw(''); } catch (e) { setRkErr(e instanceof Error ? e.message : 'Failed'); }
  }

  return (<div className="space-y-4">
    <Card><CardHeader title="Vault" action={<Badge tone="accent">Encrypted</Badge>} />
      <p className="text-[13px] text-ink-2 mb-4">Your records are encrypted on this device with AES-256-GCM. The data key is held in memory only while the app is unlocked and is wiped when it locks.</p>
      <div className="space-y-4">
        <Field label="Auto-lock after" hint="Applies to time in the background and, while the app is open, to inactivity (at least 15 seconds; 60 seconds if set to immediately).">
          <Select aria-label="Auto-lock after" value={String(meta.autoLockSec)} onChange={(e) => V.setAutoLockSec(Number(e.target.value))}>{V.AUTO_LOCK_OPTIONS.map((s) => <option key={s} value={s}>{LABEL(s)}</option>)}</Select></Field>
        <Button icon={<Lock className="size-4" />} onClick={() => V.lock('Locked')}>Lock now</Button>
      </div></Card>

    <Card><CardHeader title="Change password" />
      <div className="space-y-3">
        <Field label="Current password"><Input type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} /></Field>
        <Field label="New password"><Input type="password" autoComplete="new-password" value={n1} onChange={(e) => setN1(e.target.value)} /></Field>
        <Field label="Repeat new password" error={pwErr}><Input type="password" autoComplete="new-password" value={n2} onChange={(e) => setN2(e.target.value)} /></Field>
        <Button variant="primary" disabled={!cur || !n1} onClick={change}>Change password</Button>
      </div></Card>

    <Card><CardHeader title="Passkey" action={<Badge tone={meta.passkeys.length ? 'accent' : 'neutral'}>{meta.passkeys.length ? `${meta.passkeys.length} added` : 'None'}</Badge>} />
      <p className="text-[13px] text-ink-2 mb-3">A passkey lets Face ID, Touch ID or your device PIN unlock the vault in place of typing the password. It uses the browser's WebAuthn passkey feature with the PRF extension, which releases a secret only after the biometric check. <b>This is not the native iOS Face ID API</b> that a store app would use, and it only works where your browser and device support PRF. Your password always remains as the fallback.</p>
      {support && !support.available && <p className="text-[13px] text-warn mb-3">{support.reason}</p>}
      {meta.passkeys.length > 0 && <ul className="divide-y divide-line mb-3">{meta.passkeys.map((p) => <li key={p.id} className="flex items-center gap-3 py-2 text-sm"><Fingerprint className="size-4 text-ink-3" /><span className="flex-1">{p.label}<span className="block text-xs text-ink-3">Added {fmtDate(p.createdAt.slice(0, 10))}</span></span><Button size="sm" variant="ghost" onClick={async () => { if (await confirm({ title: 'Remove this passkey?', body: 'You can still unlock with your password.', danger: true, confirmLabel: 'Remove' })) V.removePasskey(p.id); }}>Remove</Button></li>)}</ul>}
      {support?.available && <div className="space-y-3"><Field label="Name" error={pkErr}><Input value={pkLabel} onChange={(e) => setPkLabel(e.target.value)} /></Field><Button icon={<Fingerprint className="size-4" />} disabled={pkBusy} onClick={addPasskey}>{pkBusy ? 'Waiting for biometric…' : 'Add a passkey'}</Button></div>}
      <p className="text-xs text-ink-3 mt-3">If the passkey is deleted from the device (new phone, reset), only the password or recovery key can unlock. Whether iOS exposes PRF to an installed Home Screen app is something I could not test without a physical iPhone.</p></Card>

    <Card><CardHeader title="Recovery key" />
      <p className="text-[13px] text-ink-2 mb-3">Needed only if you forget your password. Creating a new one makes the old key stop working.</p>
      {newKey ? <div className="space-y-3"><div className="rounded-ctl border border-line bg-surface p-3 font-mono text-sm tracking-wider break-words select-all" data-testid="new-recovery-key">{newKey}</div><p className="text-xs text-ink-3">Shown once. Store it in a password manager or print it.</p><Button onClick={() => setNewKey(null)}>I have saved it</Button></div>
        : <div className="space-y-3"><Field label="Password" error={rkErr}><Input type="password" autoComplete="current-password" value={rkPw} onChange={(e) => setRkPw(e.target.value)} /></Field><Button icon={<KeyRound className="size-4" />} disabled={!rkPw} onClick={regen}>Create a new recovery key</Button></div>}</Card>

    <Card><CardHeader title="What this protects" />
      <ul className="text-[13px] text-ink-2 space-y-2 list-disc pl-4">
        <li><b>Protected:</b> record contents (amounts, names, notes, reflections, contacts, settings, audit log, safety copies) are ciphertext in IndexedDB. Without the password, recovery key or passkey, a copy of the browser storage is not readable.</li>
        <li><b>Visible without the password:</b> record ids, dates, account ids, categories, stages and import hashes, because the database needs them to search. Amounts and text are not among them.</li>
        <li><b>Lost or stolen phone:</b> the data stays encrypted at rest and locks after the timeout. The phone's own passcode is your first barrier, and strong passwords matter because an attacker with the device can try guesses offline, where the retry delay in this app does not apply.</li>
        <li><b>While unlocked:</b> the key is in memory and anyone using the unlocked app sees everything. Lock when you put the phone down.</li>
        <li><b>No server:</b> nothing is sent anywhere. There is no remote reset, so the recovery key matters.</li>
      </ul></Card>

    <Card><CardHeader title="Privacy" /><ul className="text-[13px] text-ink-2 space-y-2 list-disc pl-4"><li>No analytics, trackers, adverts or third-party scripts.</li><li>Fonts are bundled with the app, not loaded from a font service.</li><li>Personal reflections and decisions are excluded from search and from any AI feature.</li><li>The service worker caches only the app's own static files, never your data or any API response.</li></ul></Card>
  </div>);
}
