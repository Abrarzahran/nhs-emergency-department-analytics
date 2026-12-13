import type { Pence } from '@/lib/money';

/** Every record has a client-generated UUID, timestamps and an optional tombstone (safe deletion, sync-ready). */
export interface Base { id: string; createdAt: string; updatedAt: string; deletedAt?: string | null }

/** Where a figure came from. Used to label data honestly across the UI. */
export type Provenance = 'manual' | 'import' | 'snapshot' | 'estimate' | 'calculated';

// ───────────── Finance ─────────────
export type AccountKind = 'current' | 'savings' | 'cash' | 'investment' | 'pension' | 'other';
export type Ownership = 'mine' | 'held' | 'business';
export interface Account extends Base {
  name: string; institution: string; kind: AccountKind; ownership: Ownership;
  openingBalance: Pence; openingDate: string; isEmergencyFund?: boolean; archived?: boolean; notes?: string;
  /** 'ledger' (default): balance = opening balance + transactions. 'reported': the balance is a figure reported by the bank, with no ledger (Starling Spaces). */
  balanceMode?: 'ledger' | 'reported';
  reportedBalance?: Pence; reportedAt?: string;
  /** Set for accounts created by a bank connection. */
  connectionId?: string; externalAccountId?: string;
  /** Bank-reported balance minus the ledger balance at the last sync. Non-zero means a transaction is missing, duplicated or pending. */
  syncDriftPence?: number | null;
}
export interface Category extends Base { name: string; kind: 'expense' | 'income'; essential?: boolean; color?: string; archived?: boolean }
export type TxnKind = 'income' | 'expense' | 'transfer' | 'drawing';
/** Finer meaning of a transaction. Never changes a figure by itself: kind and ownership still decide what counts as spend or income. */
export type Classification = 'personal_income' | 'exterma_income' | 'business_expense' | 'personal_expense' | 'student_finance' | 'tuition' | 'family_contribution' | 'held_for_others' | 'owed_to_me' | 'internal_transfer';
export interface Split { categoryId: string | null; amount: Pence }
export interface Txn extends Base {
  accountId: string; date: string; amount: Pence; description: string; kind: TxnKind;
  categoryId?: string | null; incomeSource?: string; transferGroupId?: string; splits?: Split[];
  source: 'manual' | 'import' | 'bank'; importId?: string; importHash?: string; notes?: string; reconciledAt?: string | null;
  /** Bank connection fields. externalId is the provider's own id and is the idempotency key for sync. */
  externalId?: string; merchant?: string; pending?: boolean; bankCategory?: string;
  classification?: Classification;
  /** Held back from confident figures until a person confirms it. See the automation review inbox. */
  needsReview?: boolean; reviewReason?: string;
  /** True once a person set kind, category or classification. Automation never overwrites these. */
  userConfirmed?: boolean;
  matchedPaymentId?: string;
}
export type Frequency = 'weekly' | 'fortnightly' | 'monthly' | 'quarterly' | 'yearly';
export interface Recurring extends Base {
  name: string; amount: Pence; direction: 'out' | 'in'; frequency: Frequency; nextDue: string; endDate?: string;
  kind: 'bill' | 'subscription' | 'tuition' | 'family' | 'tax' | 'other'; categoryId?: string | null; accountId?: string | null; active: boolean;
}
export interface Obligation extends Base {
  title: string; kind: 'tuition' | 'student_finance' | 'family' | 'tax' | 'other'; amount: Pence; direction: 'out' | 'in';
  dueDate: string; status: 'due' | 'paid'; paidDate?: string; notes?: string;
}
export type PositionKind = 'asset' | 'debt' | 'receivable' | 'held';
export interface Position extends Base {
  kind: PositionKind; name: string; counterparty?: string; amount: Pence; valuationDate: string;
  interestRate?: number; heldInPersonalAccount?: boolean; dueDate?: string; notes?: string; closed?: boolean;
}
export interface Valuation extends Base { positionId: string; date: string; amount: Pence }
export interface Reconciliation extends Base { accountId: string; date: string; statementBalance: Pence; computedBalance: Pence; difference: Pence; note?: string }
export interface ImportRecord extends Base {
  filename: string; accountId: string; preset: string; rows: number; added: number; duplicates: number; skipped: number; dateFrom?: string; dateTo?: string;
}
export interface CategoryRule extends Base {
  pattern: string; categoryId: string;
  /** 'learned' rules come from a manual correction. They can be switched off or deleted. */
  origin?: 'manual' | 'learned'; hits?: number; kind?: TxnKind; classification?: Classification; disabled?: boolean;
}

// ───────────── Bank connections ─────────────
export type ConnectionStatus = 'connected' | 'error' | 'needs_reauth' | 'disconnected';
export interface Connection extends Base {
  provider: 'starling'; label: string;
  /** Which server-side token this connection uses. Tokens are never in the browser. */
  profile: 'personal' | 'business';
  ownership: 'mine' | 'business';
  status: ConnectionStatus; lastAttemptAt?: string | null; lastSuccessAt?: string | null;
  lastError?: { code: string; message: string; at: string } | null;
  /** Null when the provider has no consent expiry (Starling personal access tokens do not expire). */
  consentExpiresAt?: string | null;
  historyDays: number; autoSync: boolean;
  /** Bank account id to existing local account id. Lets a connection adopt an account you already track by CSV instead of creating a duplicate. */
  accountLinks?: Record<string, string>;
}
export interface SyncLog extends Base {
  connectionId: string; startedAt: string; finishedAt: string; ok: boolean; trigger: 'manual' | 'auto';
  accounts: number; added: number; updated: number; linked: number; flagged: number; pending: number;
  code?: string; message?: string; attempts: number;
}

// ───────────── EXTERMA ─────────────
export interface Customer extends Base {
  name: string; phone?: string; email?: string; source: string; kind: 'domestic' | 'commercial' | 'landlord' | 'other'; notes?: string; marketingConsent?: boolean;
}
export interface Property extends Base { customerId: string; address: string; postcode?: string; propertyType?: string }
export type JobStatus = 'booked' | 'completed' | 'cancelled';
export interface Job extends Base {
  date: string; customerId?: string | null; propertyId?: string | null; treatment: string; status: JobStatus; price: Pence;
  materialsCost: Pence; travelCost: Pence; hours: number; ownerRequired: boolean; technician?: string; notes?: string;
  report?: { findings?: string; treatment?: string; products?: string; recommendations?: string; followUpDate?: string };
}
export interface BizPayment extends Base { jobId: string; date: string; amount: Pence; method: 'bank' | 'cash' | 'card' | 'other' }
export interface Invoice extends Base {
  number: string; jobId: string; issueDate: string; dueDate: string; lines: { description: string; amount: Pence }[]; status: 'draft' | 'sent' | 'void'; notes?: string;
}
export interface Quote extends Base {
  number: string; customerId?: string | null; date: string; validUntil: string; lines: { description: string; amount: Pence }[];
  status: 'draft' | 'sent' | 'accepted' | 'declined'; notes?: string;
}
export type BizExpenseCategory = 'materials' | 'equipment' | 'marketing' | 'insurance' | 'vehicle' | 'software' | 'training' | 'professional' | 'other';
export interface BizExpense extends Base {
  date: string; amount: Pence; category: BizExpenseCategory; supplier?: string; description?: string; channel?: string; stock?: boolean;
}
export interface Enquiry extends Base {
  date: string; channel: string; name?: string; status: 'new' | 'quoted' | 'won' | 'lost'; value?: Pence; customerId?: string | null; notes?: string;
}
export interface Review extends Base { date: string; platform: string; rating: number; text?: string; customerId?: string | null }
export interface BizProcess extends Base { name: string; documented: boolean; automated: boolean; ownerRequired: boolean }
export interface ScaleLog extends Base { date: string; ownerAdminHours: number; technicianReadiness: number; notes?: string }
export interface Scenario extends Base { name: string; assumptions: ScenarioAssumptions }
export interface ScenarioAssumptions {
  jobsPerMonth: number; avgPrice: Pence; materialsPct: number; pricingChangePct: number; volumeChangePct: number;
  technicianAnnualSalary: Pence; employerNiRate: number; employerNiThreshold: Pence; pensionPct: number; holidayPct: number;
  insurance: Pence; equipment: Pence; vehicleMonthly: Pence; marketingMonthly: Pence; otherFixedMonthly: Pence;
  technicianJobsPerMonth: number; ownerHoursPerMonth: number; replacementHourly: Pence;
}
/** Historical figures reported by the owner. Never mixed into the ledger silently; coverage window prevents double counting. */
export interface Snapshot extends Base {
  entity: 'exterma'; asOf: string; coversFrom: string; coversThrough: string; label: string; provenance: string;
  revenueByMonth: Record<string, Pence>; received?: Pence; outstanding?: Pence; expenditure?: Pence; propertiesServiced?: number; employees?: number;
}

// ───────────── Career ─────────────
export type AppStage = 'wishlist' | 'preparing' | 'applied' | 'screening' | 'interview' | 'final' | 'offer' | 'accepted' | 'rejected' | 'withdrawn';
export interface Application extends Base {
  company: string; role: string; roleType?: string; location?: string; salaryMin?: Pence; salaryMax?: Pence; deadline?: string; appliedDate?: string;
  stage: AppStage; interviews: { date: string; kind: string; notes?: string }[]; assessmentDates: string[]; recruiter?: string; contactIds: string[];
  followUpDate?: string; jobDescription?: string; skills: string[]; cvVersion?: string; documents: { label: string; url: string }[];
  interviewPrep?: string; outcome?: string; notes?: string; url?: string;
}
export interface Contact extends Base {
  name: string; company?: string; title?: string; email?: string; phone?: string; linkedin?: string; howMet?: string;
  conversations: { date: string; note: string }[]; lastContact?: string; followUpDate?: string; cadenceDays?: number;
  context?: string; opportunities?: string; notes?: string; kind: 'career' | 'business' | 'mentor' | 'peer' | 'recruiter' | 'other';
}
export interface Comparison extends Base {
  name: string; weights: Record<string, number>; options: { id: string; name: string; scores: Record<string, number>; note?: string }[];
}

// ───────────── Education ─────────────
export interface Module extends Base {
  code?: string; name: string; credits: number; term?: string; isDissertation?: boolean; status: 'upcoming' | 'active' | 'complete'; notes?: string; link?: string;
}
export interface Assessment extends Base {
  moduleId: string; title: string; kind: 'coursework' | 'exam' | 'presentation' | 'project' | 'other'; weight: number; dueDate?: string;
  mark?: number | null; status: 'todo' | 'in_progress' | 'submitted' | 'marked'; link?: string; notes?: string;
}
export interface Milestone extends Base { title: string; dueDate?: string; done: boolean; doneDate?: string; notes?: string }
export interface TimetableEntry extends Base { moduleId?: string | null; title: string; weekday: number; start: string; end: string; location?: string }

// ───────────── Skills / learning ─────────────
export interface Skill extends Base { name: string; group: string; level: number; target: number; notes?: string }
export type EvidenceKind = 'project' | 'exercise' | 'case_study' | 'taught' | 'troubleshoot' | 'work' | 'certification' | 'ai_summary';
export interface Evidence extends Base { skillId: string; kind: EvidenceKind; title: string; url?: string; date: string; independent: boolean; notes?: string }
export interface LearningSession extends Base {
  date: string; minutes: number; topic: string; skillIds: string[]; kind: 'study' | 'exercise' | 'project' | 'case_study' | 'revision'; independent: boolean; notes?: string;
}
export interface PortfolioProject extends Base {
  title: string; type: 'project' | 'case_study' | 'portfolio'; status: 'idea' | 'building' | 'done'; skillIds: string[]; url?: string; description?: string; completedDate?: string;
}

// ───────────── Goals / execution ─────────────
export type GoalLevel = 'vision' | 'annual' | 'quarterly' | 'monthly' | 'weekly';
export interface Goal extends Base {
  level: GoalLevel; parentId?: string | null; title: string; description?: string; motivation?: string; deadline?: string; category: string;
  priority: 1 | 2 | 3; target?: { label: string; unit: string; targetValue: number; currentValue: number; link?: 'netWorth' | 'savings' | 'manual' | 'personalIncome' };
  progress: number; dependencies: string[]; status: 'active' | 'paused' | 'done' | 'dropped'; reviews: { date: string; note: string; progress: number }[];
}
export interface Task extends Base {
  title: string; status: 'todo' | 'done' | 'dropped'; priority: 1 | 2 | 3; dueDate?: string; focusDate?: string | null; goalId?: string | null; category?: string; notes?: string; completedAt?: string | null;
}
export interface CheckIn extends Base { date: string; energy: number; focus: number; win?: string; blocker?: string }
export type ActionKind = 'process_improvement' | 'growth_experiment' | 'networking' | 'financial_review' | 'reflection' | 'exercise';
export interface ActionLog extends Base { date: string; kind: ActionKind; note: string }
export interface WeekPlan extends Base { weekStart: string; status: 'normal' | 'paused' | 'adjusted'; reason?: string; scale?: number }
export interface WeeklyReview extends Base {
  weekStart: string; accomplished: string; closer: string; wasted: string; avoiding: string; topThree: string[]; completedAt?: string | null; scoreAtReview?: number | null;
}
export interface PeriodReview extends Base { kind: 'month' | 'quarter'; period: string; notes: string; completedAt?: string | null }

// ───────────── Personal / reflection ─────────────
export type ReflectionKind = 'vision' | 'anti_vision' | 'values' | 'why' | 'principles' | 'lesson' | 'reflection';
export interface Reflection extends Base { kind: ReflectionKind; title: string; body: string; date: string }
export interface Decision extends Base {
  title: string; date: string; context: string; options?: string; reasoning: string; assumptions?: string; expectedOutcome: string; reviewDate?: string;
  confidence?: number; status: 'open' | 'reviewed'; actualOutcome?: string; reviewedAt?: string; lessons?: string;
}

// ───────────── Calendar / time ─────────────
export type EventKind = 'university' | 'business' | 'interview' | 'learning' | 'exercise' | 'family' | 'personal' | 'appointment' | 'faith';
export interface CalEvent extends Base {
  title: string; kind: EventKind; allDay: boolean; start: string; end: string; startDate: string; endDate: string; location?: string; notes?: string; uid?: string; source: 'manual' | 'ics';
}
export type TimeCategory = 'exterma' | 'study' | 'career' | 'learning' | 'exercise' | 'faith' | 'family' | 'admin' | 'rest' | 'other';
export interface TimeEntry extends Base { date: string; minutes: number; category: TimeCategory; note?: string; eventId?: string | null }

// ───────────── Wellbeing ─────────────
export interface Workout extends Base { date: string; kind: string; minutes: number; intensity?: number; note?: string }
export interface SleepLog extends Base { date: string; hours: number; quality?: number; note?: string }
export interface PrayerLog extends Base { date: string; prayers: Record<'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha', boolean> }
export interface ImportantDate extends Base { title: string; date: string; yearly: boolean; kind: 'family' | 'personal' | 'faith' | 'holiday' }

// ───────────── System ─────────────
export interface SettingRow { key: string; value: unknown; updatedAt: string }
export interface AuditEntry { id?: number; at: string; table: string; recordId: string; action: 'create' | 'update' | 'delete' | 'restore'; summary: string }
export interface SafetyBackup { id: string; createdAt: string; reason: string; json: string }
export interface AlertState { id: string; state: 'dismissed' | 'snoozed'; until?: string }
