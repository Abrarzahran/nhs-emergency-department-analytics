import { Outlet } from 'react-router';
import { PageHeader, TabNav } from '@/ui/primitives';

export default function FinanceLayout() {
  return (
    <>
      <PageHeader title="Finance" sub="Your personal money. Transfers and EXTERMA drawings are never double counted." />
      <TabNav tabs={[{ to: '/finance', label: 'Overview', end: true }, { to: '/finance/transactions', label: 'Transactions' }, { to: '/finance/accounts', label: 'Accounts' }, { to: '/finance/bills', label: 'Bills and dues' }, { to: '/finance/import', label: 'Import' }, { to: '/finance/plan', label: 'Projections' }]} />
      <Outlet />
    </>
  );
}
