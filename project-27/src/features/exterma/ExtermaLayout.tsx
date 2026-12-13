import { Outlet } from 'react-router';
import { PageHeader, TabNav } from '@/ui/primitives';

export default function ExtermaLayout() {
  return (
    <>
      <PageHeader title="EXTERMA" sub="Pest control business intelligence. Figures show where they came from." />
      <TabNav tabs={[{ to: '/work/exterma', label: 'Overview', end: true }, { to: '/work/exterma/jobs', label: 'Jobs' }, { to: '/work/exterma/customers', label: 'Customers' }, { to: '/work/exterma/money', label: 'Money' }, { to: '/work/exterma/documents', label: 'Documents' }, { to: '/work/exterma/growth', label: 'Growth' }, { to: '/work/exterma/scale', label: 'Scale' }]} />
      <Outlet />
    </>
  );
}
