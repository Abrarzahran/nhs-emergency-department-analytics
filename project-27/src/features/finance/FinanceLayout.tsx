import { Outlet } from 'react-router';
import { PageHeader, TabNav } from '@/ui/primitives';
import { useReviewItems } from '@/hooks/useReview';

export default function FinanceLayout() {
  const n = useReviewItems()?.length ?? 0;
  return (
    <>
      <PageHeader title="Finance" sub="Your personal money. Transfers and EXTERMA drawings are never double counted." />
      <TabNav tabs={[{ to: '/finance', label: 'Overview', end: true }, { to: '/finance/transactions', label: 'Transactions' }, { to: '/finance/accounts', label: 'Accounts' }, { to: '/finance/bills', label: 'Bills and dues' }, { to: '/finance/connected', label: 'Connected' }, { to: '/finance/review', label: n ? `Review (${n})` : 'Review' }, { to: '/finance/import', label: 'Import' }, { to: '/finance/plan', label: 'Projections' }]} />
      <Outlet />
    </>
  );
}
