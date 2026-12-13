import { useEffect, useState, type ReactNode } from 'react';
import { Lock } from 'lucide-react';
import { Button } from '@/ui/primitives';
import { Input } from '@/ui/forms';
import { useSetting } from '@/hooks/data';
import { verifyPasscode } from '@/lib/lock';

/** UI lock only. Not encryption. See Settings > Security. */
export function LockGate({ children }: { children: ReactNode }) {
  const [lock, , loaded] = useSetting('lock'); const [locked, setLocked] = useState(true); const [pass, setPass] = useState(''); const [err, setErr] = useState(false); const [init, setInit] = useState(false);
  useEffect(() => { if (loaded && !init) { setLocked(lock.enabled); setInit(true); } }, [loaded, init, lock.enabled]);
  useEffect(() => {
    if (!lock.enabled || lock.autoLockMinutes <= 0) return; let t: ReturnType<typeof setTimeout>;
    const reset = () => { clearTimeout(t); t = setTimeout(() => setLocked(true), lock.autoLockMinutes * 60000); };
    const vis = () => { if (document.hidden) reset(); else reset(); };
    const ev = ['pointerdown', 'keydown', 'scroll'] as const; ev.forEach((e) => window.addEventListener(e, reset, { passive: true })); document.addEventListener('visibilitychange', vis); reset();
    return () => { clearTimeout(t); ev.forEach((e) => window.removeEventListener(e, reset)); document.removeEventListener('visibilitychange', vis); };
  }, [lock.enabled, lock.autoLockMinutes]);
  if (!loaded || !init) return <div className="min-h-dvh" aria-busy="true" />;
  if (!lock.enabled || !locked) return <>{children}</>;
  async function submit(e: React.FormEvent) { e.preventDefault(); if (await verifyPasscode(pass, lock.salt, lock.hash)) { setLocked(false); setPass(''); setErr(false); } else setErr(true); }
  return (<form onSubmit={submit} className="min-h-dvh grid place-items-center p-6"><div className="w-full max-w-xs space-y-4 text-center"><Lock className="size-8 mx-auto text-accent" aria-hidden /><h1 className="text-lg font-semibold">PROJECT 27 is locked</h1><Input autoFocus type="password" aria-label="Passcode" autoComplete="current-password" value={pass} onChange={(e) => setPass(e.target.value)} />{err && <p role="alert" className="text-sm text-danger">Wrong passcode.</p>}<Button variant="primary" full onClick={() => {}} type="submit">Unlock</Button></div></form>);
}
