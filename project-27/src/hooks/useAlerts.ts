import { useMemo } from 'react';
import { useRows, useSetting } from './data';
import { bankAlerts, computeAlerts, type Alert } from '@/domain/alerts';
import { useReviewItems } from './useReview';
import { db } from '@/db/db';
import { useLiveQuery } from 'dexie-react-hooks';
import { today } from '@/lib/dates';

/** Alerts after removing dismissed/snoozed ones. `undefined` while loading. */
export function useAlerts(): { alerts: Alert[] | undefined; dismiss: (id: string) => Promise<void>; snooze: (id: string, days: number) => Promise<void> } {
  const apps = useRows('applications'), assessments = useRows('assessments'), tasks = useRows('tasks'), contacts = useRows('contacts'), invoices = useRows('invoices'), jobs = useRows('jobs'), payments = useRows('bizPayments'), obligations = useRows('obligations'), recurring = useRows('recurring'), positions = useRows('positions'), events = useRows('events'), weeklyReviews = useRows('weeklyReviews'), accounts = useRows('accounts');
  const [prefs] = useSetting('alerts'); const [backup] = useSetting('backup');
  const states = useLiveQuery(() => db.alertStates.toArray(), []);
  const conns = useRows('connections'); const review = useReviewItems();
  const alerts = useMemo(() => {
    if (!apps || !assessments || !tasks || !contacts || !invoices || !jobs || !payments || !obligations || !recurring || !positions || !events || !weeklyReviews || !accounts || !states || !conns || !review) return undefined;
    const now = today();
    const extra = prefs.banking ? bankAlerts(conns, review.length, Date.now()) : [];
    return [...computeAlerts({ apps, assessments, tasks, contacts, invoices, jobs, payments, obligations, recurring, positions, events, weeklyReviews, lastBackupAt: backup.lastBackupAt, hasData: accounts.length + jobs.length + apps.length + tasks.length > 0 }, prefs, now), ...extra]
      .filter((a) => { const s = states.find((x) => x.id === a.id); return !s || (s.state === 'snoozed' && !!s.until && s.until <= now); });
  }, [apps, assessments, tasks, contacts, invoices, jobs, payments, obligations, recurring, positions, events, weeklyReviews, accounts, states, prefs, backup, conns, review]);
  return {
    alerts,
    dismiss: async (id) => { await db.alertStates.put({ id, state: 'dismissed' }); },
    snooze: async (id, days) => { const d = new Date(); d.setDate(d.getDate() + days); await db.alertStates.put({ id, state: 'snoozed', until: d.toISOString().slice(0, 10) }); },
  };
}
