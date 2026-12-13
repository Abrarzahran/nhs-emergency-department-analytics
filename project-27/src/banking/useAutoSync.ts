import { useEffect } from 'react';
import { db, alive } from '@/db/db';
import { syncConnection, getBankingConfig } from './sync';

const EVERY_MS = 15 * 60_000; const MIN_GAP_MS = 15 * 60_000;
/**
 * Syncs connections while the app is open and unlocked: on start, when it returns to the foreground, and every 15 minutes.
 * A web app cannot sync in the background on iPhone, so freshness depends on opening the app. Failed syncs are not retried in a tight loop.
 */
export function useAutoSync() {
  useEffect(() => {
    let stopped = false;
    async function tick() {
      if (stopped || document.visibilityState === 'hidden' || !navigator.onLine) return;
      const cfg = await getBankingConfig(); if (!cfg.apiKey) return;
      for (const c of alive(await db.connections.toArray())) {
        if (!c.autoSync || c.status === 'disconnected' || c.status === 'needs_reauth') continue;
        if (c.lastAttemptAt && Date.now() - Date.parse(c.lastAttemptAt) < MIN_GAP_MS) continue;
        try { await syncConnection(c.id, 'auto'); } catch { /* already running or removed: the next tick decides */ }
      }
    }
    const first = setTimeout(() => void tick(), 2000); const iv = setInterval(() => void tick(), EVERY_MS);
    const onVis = () => { if (document.visibilityState === 'visible') void tick(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { stopped = true; clearTimeout(first); clearInterval(iv); document.removeEventListener('visibilitychange', onVis); };
  }, []);
}
