import { useLiveQuery } from 'dexie-react-hooks';
import { db, alive } from '@/db/db';
import { buildReviewInbox, type ReviewItem } from '@/domain/review';

/** Live review inbox. `undefined` while loading. */
export function useReviewItems(): ReviewItem[] | undefined {
  return useLiveQuery(async () => {
    const [txns, accounts, payments, jobs, states] = await Promise.all([db.txns.toArray(), db.accounts.toArray(), db.bizPayments.toArray(), db.jobs.toArray(), db.alertStates.toArray()]);
    const dismissed = new Set(states.filter((s) => s.id.startsWith('review:') && s.state === 'dismissed').map((s) => s.id.slice(7)));
    return buildReviewInbox({ txns: alive(txns), accounts: alive(accounts), payments: alive(payments), jobs: alive(jobs), dismissed });
  }, []);
}
export const dismissReviewItem = (id: string) => db.alertStates.put({ id: `review:${id}`, state: 'dismissed' });
