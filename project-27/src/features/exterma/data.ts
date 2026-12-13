import { useRows, useSetting } from '@/hooks/data';
import type { BizData } from '@/domain/exterma';

export function useBizData() {
  const jobs = useRows('jobs'), payments = useRows('bizPayments'), expenses = useRows('bizExpenses'), snapshots = useRows('snapshots'), customers = useRows('customers'), properties = useRows('properties');
  const enquiries = useRows('enquiries'), invoices = useRows('invoices'), reviews = useRows('reviews'), quotes = useRows('quotes');
  const loading = !jobs || !payments || !expenses || !snapshots || !customers || !properties || !enquiries || !invoices || !reviews || !quotes;
  const data: BizData = { jobs: jobs ?? [], payments: payments ?? [], expenses: expenses ?? [], snapshots: snapshots ?? [], customers: customers ?? [], properties: properties ?? [], enquiries: enquiries ?? [], invoices: invoices ?? [], reviews: reviews ?? [] };
  return { loading, data, quotes: quotes ?? [] };
}
/** Optional privacy mode: masks customer identity on screen (e.g. when screen sharing). */
export function useMask() {
  const [b] = useSetting('business');
  return (name?: string | null) => {
    if (!name) return '';
    if (!b.maskCustomers) return name;
    const parts = name.trim().split(/\s+/);
    return parts.map((p, i) => (i === 0 ? p : `${p[0]}.`)).join(' ');
  };
}
export const TREATMENTS = ['Rats', 'Mice', 'Cockroaches', 'Bed bugs', 'Fleas', 'Ants', 'Wasps', 'Moths', 'Pigeon proofing', 'Squirrels', 'Inspection', 'Other'];
export const CHANNELS = ['Google Business Profile', 'Google search', 'Website', 'Referral', 'Repeat customer', 'Facebook', 'Checkatrade', 'Leaflets', 'Landlord or agent', 'Other'];
