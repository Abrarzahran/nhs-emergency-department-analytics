import type { TimeCategory } from '@/db/types';

export interface WeeklyTarget {
  id: string; label: string; target: number; weight: number; active: boolean;
  /** auto = counted from module data. manual = counted from the action log. */
  source: 'learning' | 'applications' | 'networking' | 'exercise' | 'log_process_improvement' | 'log_growth_experiment' | 'log_financial_review' | 'log_reflection';
  hint: string; link: string;
}

export const DEFAULT_WEEKLY_TARGETS: WeeklyTarget[] = [
  { id: 'learning', label: 'Independent technical learning sessions', target: 5, weight: 3, active: true, source: 'learning', hint: 'Logged learning sessions marked as done without AI doing the work.', link: '/work/skills' },
  { id: 'applications', label: 'Targeted job applications', target: 3, weight: 3, active: true, source: 'applications', hint: 'Applications with an applied date this week.', link: '/work/career' },
  { id: 'networking', label: 'Meaningful professional conversation', target: 1, weight: 2, active: true, source: 'networking', hint: 'A logged conversation in the professional CRM.', link: '/work/career' },
  { id: 'process', label: 'EXTERMA process improvement', target: 1, weight: 2, active: true, source: 'log_process_improvement', hint: 'Log it from the weekly commitments card.', link: '/goals' },
  { id: 'experiment', label: 'Business growth experiment', target: 1, weight: 2, active: true, source: 'log_growth_experiment', hint: 'Log it from the weekly commitments card.', link: '/goals' },
  { id: 'exercise', label: 'Exercise sessions', target: 3, weight: 2, active: true, source: 'exercise', hint: 'Workouts logged in Health.', link: '/more/health' },
  { id: 'finance', label: 'Financial review', target: 1, weight: 1, active: true, source: 'log_financial_review', hint: 'Log it when you have reviewed your finances.', link: '/finance' },
  { id: 'reflection', label: 'Personal reflection session', target: 1, weight: 1, active: true, source: 'log_reflection', hint: 'Log it, or write a reflection in Personal.', link: '/more/personal' },
];

export interface Profile { name: string; birthDate: string; objectiveDate: string; onboarded: boolean; careerFocus: string }
export const DEFAULT_PROFILE: Profile = { name: '', birthDate: '', objectiveDate: '', onboarded: false, careerFocus: '' };

export interface WidgetPref { id: string; visible: boolean }
export const WIDGET_DEFS: { id: string; label: string; description: string }[] = [
  { id: 'focus', label: 'Today’s focus', description: 'Your three priority actions and daily check-in.' },
  { id: 'score', label: 'Weekly execution', description: 'Score and targets for this week.' },
  { id: 'alerts', label: 'Alerts', description: 'Deadlines, follow-ups and things needing attention.' },
  { id: 'agenda', label: 'Upcoming appointments', description: 'Calendar events in the next days.' },
  { id: 'deadlines', label: 'Upcoming deadlines', description: 'Applications, assessments and tasks due.' },
  { id: 'money', label: 'Net worth and income', description: 'Personal net worth and this month’s income.' },
  { id: 'exterma', label: 'EXTERMA this month', description: 'Revenue and profit with provenance.' },
  { id: 'pipeline', label: 'Career pipeline', description: 'Applications by stage.' },
  { id: 'academic', label: 'Academic progress', description: 'MSc average and next assessments.' },
  { id: 'obligations', label: 'Upcoming financial obligations', description: 'Bills, tuition and payments due.' },
  { id: 'objectives', label: 'Quarterly and annual objectives', description: 'Progress against current objectives.' },
  { id: 'review', label: 'Weekly review', description: 'Review status and last week summary.' },
];
export const DEFAULT_WIDGETS: WidgetPref[] = WIDGET_DEFS.map((w) => ({ id: w.id, visible: true }));

export interface GradingConfig { totalCredits: number; distinction: number; merit: number; pass: number; targetAverage: number; targetLabel: string }
export const DEFAULT_GRADING: GradingConfig = { totalCredits: 180, distinction: 70, merit: 60, pass: 50, targetAverage: 70, targetLabel: 'Distinction' };

export interface ProjectionAssumptions { monthlySaving: number; annualReturnPct: number; monthlySavingGrowthPct: number; startNetWorthOverride: number | null }
export const DEFAULT_PROJECTION: ProjectionAssumptions = { monthlySaving: 30000, annualReturnPct: 4, monthlySavingGrowthPct: 1, startNetWorthOverride: null };

export interface FinancePrefs { emergencyMonths: number; includeBusinessAccounts: boolean }
export const DEFAULT_FINANCE: FinancePrefs = { emergencyMonths: 6, includeBusinessAccounts: false };

export interface AlertPrefs {
  deadlines: boolean; followUps: boolean; invoices: boolean; obligations: boolean; review: boolean; overdueTasks: boolean; backup: boolean; appointments: boolean;
  leadDays: number; backupEveryDays: number;
}
export const DEFAULT_ALERTS: AlertPrefs = { deadlines: true, followUps: true, invoices: true, obligations: true, review: true, overdueTasks: true, backup: true, appointments: true, leadDays: 7, backupEveryDays: 14 };

export interface WellbeingPrefs { prayer: boolean; sleep: boolean; workouts: boolean }
export const DEFAULT_WELLBEING: WellbeingPrefs = { prayer: false, sleep: true, workouts: true };

/** Desired weekly hours per time category, used to compare stated priorities with actual time. */
export type TimeTargets = Record<TimeCategory, number>;
export const DEFAULT_TIME_TARGETS: TimeTargets = { exterma: 15, study: 12, career: 6, learning: 8, exercise: 4, faith: 0, family: 6, admin: 3, rest: 0, other: 0 };
export const TIME_LABELS: Record<TimeCategory, string> = {
  exterma: 'EXTERMA', study: 'MSc study', career: 'Career', learning: 'Technical learning', exercise: 'Exercise', faith: 'Faith', family: 'Family', admin: 'Admin', rest: 'Rest', other: 'Other',
};

export interface BusinessPrefs { name: string; invoicePrefix: string; quotePrefix: string; paymentTerms: number; paymentDetails: string; address: string; contact: string; weeklyHoursCapacity: number; maskCustomers: boolean }
export const DEFAULT_BUSINESS: BusinessPrefs = { name: 'EXTERMA Pest Management', invoicePrefix: 'EXT-', quotePrefix: 'Q-', paymentTerms: 14, paymentDetails: '', address: 'London, UK', contact: '', weeklyHoursCapacity: 25, maskCustomers: false };

export interface LockPrefs { enabled: boolean; salt: string; hash: string; autoLockMinutes: number }
export const DEFAULT_LOCK: LockPrefs = { enabled: false, salt: '', hash: '', autoLockMinutes: 5 };

export interface BackupMeta { lastBackupAt: string | null }

export const SETTING_DEFAULTS = {
  profile: DEFAULT_PROFILE,
  theme: 'dark' as 'dark' | 'light',
  weeklyTargets: DEFAULT_WEEKLY_TARGETS,
  widgets: DEFAULT_WIDGETS,
  grading: DEFAULT_GRADING,
  projection: DEFAULT_PROJECTION,
  finance: DEFAULT_FINANCE,
  alerts: DEFAULT_ALERTS,
  wellbeing: DEFAULT_WELLBEING,
  timeTargets: DEFAULT_TIME_TARGETS,
  business: DEFAULT_BUSINESS,
  lock: DEFAULT_LOCK,
  backup: { lastBackupAt: null } as BackupMeta,
  comparisonFactors: null as null | { id: string; label: string; weight: number }[],
};
export type SettingsMap = typeof SETTING_DEFAULTS;
export type SettingKey = keyof SettingsMap;
