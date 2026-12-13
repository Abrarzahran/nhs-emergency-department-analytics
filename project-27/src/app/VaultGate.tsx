import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { Fingerprint, Lock } from 'lucide-react';
import { Button } from '@/ui/primitives';
import { Input } from '@/ui/forms';
import { Logo } from '@/layout/Logo';
import { passwordProblem } from '@/security/crypto';
import * as V from '@/security/vault';

const useStatus = () => useSyncExternalStore(V.subscribeVault, V.getStatus);

function Shell({ children, title, sub }: { children: ReactNode; title: string; sub?: string }) {
  return (
    <main className="min-h-dvh grid place-items-center px-6 py-10 bg-bg text-ink">
      <div className="w-full max-w-sm">
        <Logo className="size-12 mx-auto mb-6" />
        <h1 className="text-xl font-semibold tracking-tight text-center">{title}</h1>
        {sub && <p className="text-sm text-ink-2 text-center mt-2">{sub}</p>}
        <div className="mt-7">{children}</div>
      </div>
    </main>
  );
}

/** Shown while the app is in the background or switching apps, so the OS app-switcher snapshot contains nothing sensitive. */
function PrivacyCover() {
  return <div data-testid="privacy-cover" className="fixed inset-0 z-[1000] bg-bg grid place-items-center"><Logo className="size-14 opacity-90" /></div>;
}

function useCountdown() {
  const [left, setLeft] = useState(V.lockoutSecondsLeft());
  useEffect(() => { if (left <= 0) return; const t = setTimeout(() => setLeft(V.lockoutSecondsLeft()), 1000); return () => clearTimeout(t); }, [left]);
  return [left, () => setLeft(V.lockoutSecondsLeft())] as const;
}

// ───────────── First run: create the password ─────────────
function Setup({ onCreated }: { onCreated: (recoveryKey: string) => void }) {
  const [pw, setPw] = useState(''); const [pw2, setPw2] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr('');
    const problem = passwordProblem(pw); if (problem) return setErr(problem);
    if (pw !== pw2) return setErr('The passwords do not match.');
    setBusy(true);
    try { const { recoveryKey } = await V.createVault(pw); onCreated(recoveryKey); }
    catch (e2) { setErr(e2 instanceof Error ? e2.message : 'Could not create the vault.'); setBusy(false); }
  }
  return (
    <Shell title="Protect your data" sub="Everything stays on this device, encrypted with a key that only your password can unlock.">
      <form onSubmit={submit} className="space-y-3">
        <label className="block text-[13px] text-ink-2">Password
          <Input autoFocus type="password" autoComplete="new-password" aria-label="New password" value={pw} onChange={(e) => setPw(e.target.value)} className="mt-1.5" /></label>
        <label className="block text-[13px] text-ink-2">Repeat password
          <Input type="password" autoComplete="new-password" aria-label="Repeat password" value={pw2} onChange={(e) => setPw2(e.target.value)} className="mt-1.5" /></label>
        <p className="text-xs text-ink-3">At least 12 characters. A passphrase of four or more random words is strong and easy to remember.</p>
        {err && <p role="alert" className="text-sm text-danger">{err}</p>}
        <Button variant="primary" full type="submit" disabled={busy}>{busy ? 'Creating…' : 'Create vault'}</Button>
        <p className="text-xs text-ink-3 leading-relaxed">There is no password reset. If you lose both this password and the recovery key you are about to receive, the data cannot be recovered by anyone, including me.</p>
      </form>
    </Shell>
  );
}

function RecoveryKeyScreen({ recoveryKey, onDone }: { recoveryKey: string; onDone: () => void }) {
  const [ok, setOk] = useState(false); const [copied, setCopied] = useState(false);
  const download = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([`PROJECT 27 recovery key\n\n${recoveryKey}\n\nAnyone with this key and access to this device's data can unlock it. Keep it private.\n`], { type: 'text/plain' })); a.download = 'project27-recovery-key.txt'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  return (
    <Shell title="Save your recovery key" sub="This is the only way back in if you forget your password. It is shown once.">
      <div className="rounded-ctl border border-line bg-surface p-4 text-center font-mono text-[15px] tracking-wider leading-relaxed select-all break-words" data-testid="recovery-key">{recoveryKey}</div>
      <div className="flex gap-2 mt-3">
        <Button full onClick={async () => { try { await navigator.clipboard.writeText(recoveryKey); setCopied(true); } catch { /* clipboard blocked */ } }}>{copied ? 'Copied' : 'Copy'}</Button>
        <Button full onClick={download}>Download</Button>
      </div>
      <p className="text-xs text-ink-3 mt-3 leading-relaxed">Store it in a password manager or print it and keep it somewhere safe. Do not keep it only on this phone.</p>
      <label className="flex items-start gap-2.5 mt-5 text-sm"><input type="checkbox" className="mt-0.5 size-4 accent-[var(--color-accent)]" checked={ok} onChange={(e) => setOk(e.target.checked)} /><span>I have stored my recovery key somewhere safe.</span></label>
      <Button variant="primary" full className="mt-4" disabled={!ok} onClick={onDone}>Continue</Button>
    </Shell>
  );
}

// ───────────── Locked ─────────────
function Unlock() {
  const meta = V.readMeta(); const hasPasskey = (meta?.passkeys.length ?? 0) > 0;
  const [pw, setPw] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [mode, setMode] = useState<'password' | 'recovery'>('password');
  const [rk, setRk] = useState(''); const [np, setNp] = useState(''); const [left, refresh] = useCountdown();
  const reason = V.getLockReason();

  async function run(fn: () => Promise<void>) {
    setBusy(true); setErr('');
    try { await fn(); } catch (e) {
      setErr(e instanceof V.LockoutError ? e.message : e instanceof V.WrongSecretError ? `${e.message}.` : e instanceof Error ? e.message : 'Could not unlock.');
    } finally { setBusy(false); refresh(); }
  }
  const submit = (e: FormEvent) => { e.preventDefault(); void run(() => (mode === 'password' ? V.unlockWithPassword(pw) : V.recoverWithKey(rk, np))); };

  if (mode === 'recovery') return (
    <Shell title="Use recovery key" sub="Enter your recovery key and choose a new password.">
      <form onSubmit={submit} className="space-y-3">
        <Input autoFocus aria-label="Recovery key" autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="XXXX-XXXX-…" value={rk} onChange={(e) => setRk(e.target.value)} className="font-mono" />
        <Input type="password" aria-label="New password" autoComplete="new-password" placeholder="New password (12+ characters)" value={np} onChange={(e) => setNp(e.target.value)} />
        {left > 0 && <p role="alert" className="text-sm text-danger">Too many attempts. Try again in {left}s.</p>}
        {err && left === 0 && <p role="alert" className="text-sm text-danger">{err}</p>}
        <Button variant="primary" full type="submit" disabled={busy || left > 0}>Recover and unlock</Button>
        <Button variant="ghost" full type="button" onClick={() => { setMode('password'); setErr(''); }}>Back</Button>
      </form>
    </Shell>
  );
  return (
    <Shell title="PROJECT 27" sub={reason ?? 'Locked'}>
      <form onSubmit={submit} className="space-y-3">
        <Input autoFocus type="password" aria-label="Password" autoComplete="current-password" placeholder="Password" value={pw} onChange={(e) => setPw(e.target.value)} />
        {left > 0 && <p role="alert" className="text-sm text-danger">Too many attempts. Try again in {left}s.</p>}
        {err && left === 0 && <p role="alert" className="text-sm text-danger">{err}</p>}
        <Button variant="primary" full type="submit" disabled={busy || left > 0 || pw.length === 0} icon={<Lock className="size-4" />}>Unlock</Button>
        {hasPasskey && <Button full type="button" disabled={busy || left > 0} icon={<Fingerprint className="size-4" />} onClick={() => void run(async () => { await V.unlockWithPasskey(); })}>Unlock with passkey</Button>}
        <button type="button" className="block mx-auto text-[13px] text-ink-3 underline underline-offset-4 pt-2" onClick={() => { setMode('recovery'); setErr(''); }}>Forgot password? Use recovery key</button>
      </form>
    </Shell>
  );
}

// ───────────── Gate: auto-lock, backgrounding, inactivity ─────────────
const MIN_IDLE_SEC = 15; const IDLE_WHEN_IMMEDIATE_SEC = 60;
export function VaultGate({ children }: { children: ReactNode }) {
  const status = useStatus(); const [covered, setCovered] = useState(false); const [recovery, setRecovery] = useState<string | null>(null);
  const hiddenAt = useRef<number | null>(null); const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null); const lastBump = useRef(0);

  const lockNow = useCallback((reason: string) => { flushSync(() => V.lock(reason)); }, []);

  useEffect(() => {
    if (status !== 'unlocked') return;
    const idleMs = () => { const s = V.autoLockSec(); return (s === 0 ? IDLE_WHEN_IMMEDIATE_SEC : Math.max(MIN_IDLE_SEC, s)) * 1000; };
    const arm = () => { if (idleTimer.current) clearTimeout(idleTimer.current); idleTimer.current = setTimeout(() => lockNow('Locked after inactivity'), idleMs()); };
    const bump = () => { const n = Date.now(); if (n - lastBump.current > 1000) { lastBump.current = n; arm(); } };
    const hide = () => {
      if (hiddenAt.current !== null) return; hiddenAt.current = Date.now();
      if (idleTimer.current) clearTimeout(idleTimer.current); // the background-duration check on return replaces the idle timer
      flushSync(() => setCovered(true));
      if (V.autoLockSec() === 0) lockNow('Locked when you left the app');
    };
    const show = () => {
      const t = hiddenAt.current; hiddenAt.current = null;
      if (t !== null && V.getStatus() === 'unlocked' && Date.now() - t >= V.autoLockSec() * 1000) lockNow('Locked after time in the background');
      else { flushSync(() => setCovered(false)); arm(); }
    };
    const onVis = () => (document.visibilityState === 'hidden' ? hide() : show());
    const onPageShow = (e: PageTransitionEvent) => { if (e.persisted) show(); };
    const events = ['pointerdown', 'keydown', 'touchstart', 'scroll', 'wheel'] as const;
    events.forEach((e) => window.addEventListener(e, bump, { passive: true, capture: true }));
    document.addEventListener('visibilitychange', onVis); window.addEventListener('pagehide', hide); window.addEventListener('pageshow', onPageShow);
    arm();
    const unsub = V.subscribeVault(() => { if (hiddenAt.current === null) arm(); }); // a changed timeout applies immediately
    return () => {
      unsub();
      if (idleTimer.current) clearTimeout(idleTimer.current);
      events.forEach((e) => window.removeEventListener(e, bump, { capture: true })); document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', hide); window.removeEventListener('pageshow', onPageShow);
    };
  }, [status, lockNow]);

  useEffect(() => { if (status !== 'unlocked') { hiddenAt.current = null; setCovered(false); } }, [status]);
  // The lock screen must follow the saved theme even though settings are still encrypted.
  useEffect(() => { try { const t = localStorage.getItem('p27-theme'); if (t) { document.documentElement.classList.toggle('light', t === 'light'); document.documentElement.classList.toggle('dark', t !== 'light'); } } catch { /* ignore */ } }, []);

  if (status === 'uninitialised') return <Setup onCreated={setRecovery} />;
  if (recovery && status === 'unlocked') return <RecoveryKeyScreen recoveryKey={recovery} onDone={() => setRecovery(null)} />;
  if (status === 'locked') return <Unlock />;
  return <>{children}{covered && <PrivacyCover />}</>;
}


