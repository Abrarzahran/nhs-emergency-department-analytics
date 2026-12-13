import { useEffect, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { Button } from '@/ui/primitives';
export function UpdatePrompt() {
  const { needRefresh: [need], offlineReady: [offline], updateServiceWorker } = useRegisterSW();
  const [hide, setHide] = useState(false);
  useEffect(() => { if (offline && !need) { const t = setTimeout(() => setHide(true), 4000); return () => clearTimeout(t); } }, [offline, need]);
  if (!need && (!offline || hide)) return null;
  return (<div role="status" className="fixed z-[70] left-3 right-3 bottom-24 md:bottom-4 md:left-auto md:right-4 md:w-80 bg-surface-3 border border-line-strong rounded-card p-3 shadow-pop flex items-center gap-3 text-sm"><span className="flex-1">{need ? 'A new version is ready.' : 'Ready to work offline.'}</span>{need && <Button size="sm" variant="primary" onClick={() => updateServiceWorker(true)}>Update</Button>}</div>);
}
