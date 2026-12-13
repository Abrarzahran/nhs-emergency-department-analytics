import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { AppShell } from '@/layout/AppShell';
import { OverlayProvider } from '@/ui/overlay';
import { CardSkeleton } from '@/ui/primitives';
import { ErrorBoundary } from '@/app/ErrorBoundary';
import { VaultGate } from '@/app/VaultGate';
import { UpdatePrompt } from '@/app/UpdatePrompt';
import { useSetting } from '@/hooks/data';
import { applyTheme } from '@/lib/theme';
import Onboarding from '@/features/onboarding/Onboarding';
import Home from '@/features/home/Home';

const L = (f: () => Promise<any>, name?: string) => lazy(async () => { const m = await f(); return { default: name ? m[name] : m.default }; });
const FinanceLayout = L(() => import('@/features/finance/FinanceLayout')); const FinOverview = L(() => import('@/features/finance/Overview')); const Transactions = L(() => import('@/features/finance/Transactions')); const Accounts = L(() => import('@/features/finance/Accounts')); const Bills = L(() => import('@/features/finance/Bills')); const ImportPage = L(() => import('@/features/finance/Import')); const Connected = L(() => import('@/features/finance/Connected')); const ReviewPage = L(() => import('@/features/finance/Review')); const Plan = L(() => import('@/features/finance/Plan'));
const ExtermaLayout = L(() => import('@/features/exterma/ExtermaLayout')); const ExOverview = L(() => import('@/features/exterma/Overview')); const Jobs = L(() => import('@/features/exterma/Jobs')); const Customers = L(() => import('@/features/exterma/Customers')); const ExMoney = L(() => import('@/features/exterma/Money')); const Documents = L(() => import('@/features/exterma/Documents')); const Growth = L(() => import('@/features/exterma/Growth')); const Scale = L(() => import('@/features/exterma/Scale'));
const CareerLayout = L(() => import('@/features/career/Career'), 'CareerLayout'); const Pipeline = L(() => import('@/features/career/Career')); const Contacts = L(() => import('@/features/career/Contacts')); const Compare = L(() => import('@/features/career/Compare'));
const EducationLayout = L(() => import('@/features/education/Education'), 'EducationLayout'); const EduOverview = L(() => import('@/features/education/Education'), 'EducationOverview'); const Modules = L(() => import('@/features/education/Education'), 'ModulesPage'); const Timetable = L(() => import('@/features/education/Education'), 'TimetablePage');
const SkillsLayout = L(() => import('@/features/skills/Skills'), 'SkillsLayout'); const CompetencyMap = L(() => import('@/features/skills/Skills')); const Sessions = L(() => import('@/features/skills/Skills'), 'SessionsPage'); const Portfolio = L(() => import('@/features/skills/Skills'), 'PortfolioPage');
const GoalsLayout = L(() => import('@/features/goals/Goals'), 'GoalsLayout'); const Today = L(() => import('@/features/goals/Today')); const GoalsTree = L(() => import('@/features/goals/Goals'));
const Calendar = L(() => import('@/features/calendar/Calendar')); const Health = L(() => import('@/features/health/Health')); const Log = L(() => import('@/features/health/Log')); const Personal = L(() => import('@/features/personal/Personal')); const Reviews = L(() => import('@/features/reviews/Reviews')); const Integrations = L(() => import('@/features/integrations/Integrations')); const Settings = L(() => import('@/features/settings/Settings'));
const WorkHub = L(() => import('@/features/hubs/Hubs'), 'WorkHub'); const MoreHub = L(() => import('@/features/hubs/Hubs'), 'MoreHub');

const Fallback = <div className="space-y-4"><CardSkeleton /><CardSkeleton rows={4} /></div>;

function Gate() {
  const [profile, , loaded] = useSetting('profile'); const [theme] = useSetting('theme');
  useEffect(() => { applyTheme(theme); }, [theme]);
  if (!loaded) return <div className="min-h-dvh" aria-busy="true" />;
  if (!profile.onboarded) return <Onboarding onDone={() => { /* live query re-renders */ }} />;
  return (
    <Suspense fallback={Fallback}>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<Home />} />
          <Route path="finance" element={<FinanceLayout />}><Route index element={<FinOverview />} /><Route path="transactions" element={<Transactions />} /><Route path="accounts" element={<Accounts />} /><Route path="bills" element={<Bills />} /><Route path="connected" element={<Connected />} /><Route path="review" element={<ReviewPage />} /><Route path="import" element={<ImportPage />} /><Route path="plan" element={<Plan />} /></Route>
          <Route path="work" element={<WorkHub />} />
          <Route path="work/exterma" element={<ExtermaLayout />}><Route index element={<ExOverview />} /><Route path="jobs" element={<Jobs />} /><Route path="customers" element={<Customers />} /><Route path="money" element={<ExMoney />} /><Route path="documents" element={<Documents />} /><Route path="growth" element={<Growth />} /><Route path="scale" element={<Scale />} /></Route>
          <Route path="work/career" element={<CareerLayout />}><Route index element={<Pipeline />} /><Route path="contacts" element={<Contacts />} /><Route path="compare" element={<Compare />} /></Route>
          <Route path="work/education" element={<EducationLayout />}><Route index element={<EduOverview />} /><Route path="modules" element={<Modules />} /><Route path="timetable" element={<Timetable />} /></Route>
          <Route path="work/skills" element={<SkillsLayout />}><Route index element={<CompetencyMap />} /><Route path="sessions" element={<Sessions />} /><Route path="portfolio" element={<Portfolio />} /></Route>
          <Route path="goals" element={<GoalsLayout />}><Route index element={<Today />} /><Route path="tree" element={<GoalsTree />} /></Route>
          <Route path="more" element={<MoreHub />} />
          <Route path="more/calendar" element={<Calendar />} /><Route path="more/health" element={<Health />} /><Route path="more/personal" element={<Personal />} /><Route path="more/reviews" element={<Reviews />} /><Route path="more/integrations" element={<Integrations />} /><Route path="more/settings" element={<Settings />} />
          <Route path="log" element={<Log />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
export default function App() {
  return (<ErrorBoundary><BrowserRouter><OverlayProvider><VaultGate><Gate /></VaultGate><UpdatePrompt /></OverlayProvider></BrowserRouter></ErrorBoundary>);
}
