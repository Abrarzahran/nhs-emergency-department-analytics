import type { BizExpense, BizPayment, Customer, Enquiry, Invoice, Job, Property, Review, Snapshot } from '@/db/types';
import { monthKey, monthsBetween, today } from '@/lib/dates';
import { sum, type Pence } from '@/lib/money';

export interface BizData { jobs: Job[]; payments: BizPayment[]; expenses: BizExpense[]; snapshots: Snapshot[]; customers: Customer[]; properties: Property[]; enquiries: Enquiry[]; invoices: Invoice[]; reviews: Review[] }

/**
 * Historical snapshots cover a date window. Ledger records dated inside a covered window are excluded from totals,
 * so entering the real jobs behind a snapshot later never double counts. Delete the snapshot to switch to the ledger.
 */
export const isCovered = (date: string, snaps: Snapshot[]): boolean => snaps.some((s) => date >= s.coversFrom && date <= s.coversThrough);
const coveredJob = (j: Job, snaps: Snapshot[]) => isCovered(j.date, snaps);

export const jobsDone = (d: BizData): Job[] => d.jobs.filter((j) => j.status === 'completed' && !coveredJob(j, d.snapshots));
export const paidFor = (jobId: string, payments: BizPayment[]): Pence => sum(payments.filter((p) => p.jobId === jobId).map((p) => p.amount));
export const jobOutstanding = (j: Job, payments: BizPayment[]): Pence => Math.max(0, j.price - paidFor(j.id, payments));
export const jobProfit = (j: Job): Pence => j.price - j.materialsCost - j.travelCost;

export interface MonthMetrics {
  month: string; revenue: Pence; fromSnapshot: Pence; received: Pence | null; invoiced: Pence | null; expenses: Pence | null; profit: Pence | null; profitEstimated: boolean; margin: number | null; jobs: number; marketing: Pence;
}
export function monthMetrics(mk: string, d: BizData): MonthMetrics {
  const snapRev = sum(d.snapshots.map((s) => s.revenueByMonth[mk] ?? 0));
  const ledgerJobs = jobsDone(d).filter((j) => monthKey(j.date) === mk);
  const ledgerRev = sum(ledgerJobs.map((j) => j.price));
  const revenue = snapRev + ledgerRev;
  const ledgerExp = sum(d.expenses.filter((e) => monthKey(e.date) === mk && !isCovered(e.date, d.snapshots)).map((e) => e.amount));
  // snapshot expenditure is a window total: allocate to months by revenue share and flag as an estimate
  let snapExp = 0; let est = false;
  for (const s of d.snapshots) {
    if (s.expenditure === undefined) continue;
    const total = sum(Object.values(s.revenueByMonth));
    const share = s.revenueByMonth[mk];
    if (share && total > 0) { snapExp += Math.round((s.expenditure * share) / total); est = true; }
  }
  const received = sum(d.payments.filter((p) => monthKey(p.date) === mk && !isCovered(p.date, d.snapshots)).map((p) => p.amount));
  const invoiced = sum(d.invoices.filter((i) => i.status !== 'void' && i.status !== 'draft' && monthKey(i.issueDate) === mk && !isCovered(i.issueDate, d.snapshots)).map((i) => sum(i.lines.map((l) => l.amount))));
  const hasAny = revenue > 0 || ledgerExp > 0 || snapExp > 0;
  const expenses = hasAny ? ledgerExp + snapExp : null;
  const profit = expenses === null ? null : revenue - expenses;
  return {
    month: mk, revenue, fromSnapshot: snapRev, received: snapRev > 0 && ledgerRev === 0 && received === 0 ? null : received, invoiced: snapRev > 0 && ledgerRev === 0 && invoiced === 0 ? null : invoiced,
    expenses, profit, profitEstimated: est, margin: profit !== null && revenue > 0 ? (profit / revenue) * 100 : null, jobs: ledgerJobs.length,
    marketing: sum(d.expenses.filter((e) => e.category === 'marketing' && monthKey(e.date) === mk && !isCovered(e.date, d.snapshots)).map((e) => e.amount)),
  };
}

export function monthSeries(d: BizData, now: string = today()): MonthMetrics[] {
  const keys = new Set<string>();
  d.snapshots.forEach((s) => Object.keys(s.revenueByMonth).forEach((k) => keys.add(k)));
  d.jobs.forEach((j) => keys.add(monthKey(j.date))); d.expenses.forEach((e) => keys.add(monthKey(e.date))); d.payments.forEach((p) => keys.add(monthKey(p.date)));
  if (!keys.size) return [];
  const sorted = [...keys].sort();
  const last = sorted[sorted.length - 1] > monthKey(now) ? sorted[sorted.length - 1] : monthKey(now);
  return monthsBetween(sorted[0], last).map((m) => monthMetrics(m, d));
}

export interface AllTime {
  revenue: Pence; received: Pence | null; outstanding: Pence; expenses: Pence; profit: Pence; margin: number | null; jobs: number; properties: number; employees: number | null;
  avgRevenuePerJob: Pence | null; avgProfitPerJob: Pence | null; avgRevenuePerProperty: Pence | null; revenuePerHour: Pence | null; hasSnapshot: boolean;
}
export function allTime(d: BizData): AllTime {
  const done = jobsDone(d);
  const ledgerRev = sum(done.map((j) => j.price));
  const snapRev = sum(d.snapshots.map((s) => sum(Object.values(s.revenueByMonth))));
  const revenue = ledgerRev + snapRev;
  const ledgerExp = sum(d.expenses.filter((e) => !isCovered(e.date, d.snapshots)).map((e) => e.amount));
  const snapExp = sum(d.snapshots.map((s) => s.expenditure ?? 0));
  const expenses = ledgerExp + snapExp;
  const ledgerReceived = sum(done.map((j) => Math.min(j.price, paidFor(j.id, d.payments))));
  const snapReceived = sum(d.snapshots.map((s) => s.received ?? 0));
  const outstanding = sum(done.map((j) => jobOutstanding(j, d.payments))) + sum(d.snapshots.map((s) => s.outstanding ?? 0));
  const props = new Set(done.map((j) => j.propertyId).filter(Boolean) as string[]);
  const snapProps = sum(d.snapshots.map((s) => s.propertiesServiced ?? 0));
  const properties = props.size + snapProps;
  const hours = sum(done.filter((j) => j.hours > 0).map((j) => j.hours));
  const hourRev = sum(done.filter((j) => j.hours > 0).map((j) => j.price));
  const emp = d.snapshots.slice().sort((a, b) => b.asOf.localeCompare(a.asOf))[0]?.employees ?? null;
  return {
    revenue, received: d.snapshots.length || done.length ? ledgerReceived + snapReceived : null, outstanding, expenses, profit: revenue - expenses, margin: revenue > 0 ? ((revenue - expenses) / revenue) * 100 : null,
    jobs: done.length, properties, employees: emp, avgRevenuePerJob: done.length ? Math.round(ledgerRev / done.length) : null,
    avgProfitPerJob: done.length ? Math.round(sum(done.map(jobProfit)) / done.length) : null, avgRevenuePerProperty: properties > 0 && revenue > 0 ? Math.round(revenue / properties) : null,
    revenuePerHour: hours > 0 ? Math.round(hourRev / hours) : null, hasSnapshot: d.snapshots.length > 0,
  };
}

export function byTreatment(d: BizData): { name: string; jobs: number; revenue: Pence }[] {
  const m = new Map<string, { jobs: number; revenue: Pence }>();
  for (const j of jobsDone(d)) { const x = m.get(j.treatment || 'Unspecified') ?? { jobs: 0, revenue: 0 }; x.jobs++; x.revenue += j.price; m.set(j.treatment || 'Unspecified', x); }
  return [...m.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.revenue - a.revenue);
}
export function byChannel(d: BizData): { channel: string; customers: number; jobs: number; revenue: Pence; spend: Pence; roi: number | null }[] {
  const cust = new Map(d.customers.map((c) => [c.id, c]));
  const m = new Map<string, { customers: Set<string>; jobs: number; revenue: Pence; spend: Pence }>();
  const get = (c: string) => { const x = m.get(c) ?? { customers: new Set<string>(), jobs: 0, revenue: 0, spend: 0 }; m.set(c, x); return x; };
  for (const j of jobsDone(d)) { const c = j.customerId ? cust.get(j.customerId) : undefined; const ch = c?.source || 'Unknown'; const x = get(ch); x.jobs++; x.revenue += j.price; if (c) x.customers.add(c.id); }
  for (const e of d.expenses) if (e.category === 'marketing' && e.channel && !isCovered(e.date, d.snapshots)) get(e.channel).spend += e.amount;
  return [...m.entries()].map(([channel, v]) => ({ channel, customers: v.customers.size, jobs: v.jobs, revenue: v.revenue, spend: v.spend, roi: v.spend > 0 ? ((v.revenue - v.spend) / v.spend) * 100 : null })).sort((a, b) => b.revenue - a.revenue);
}
export function enquiryStats(d: BizData) {
  const total = d.enquiries.length; const won = d.enquiries.filter((e) => e.status === 'won').length;
  const decided = d.enquiries.filter((e) => e.status === 'won' || e.status === 'lost').length;
  return { total, won, conversion: decided > 0 ? (won / decided) * 100 : null, open: d.enquiries.filter((e) => e.status === 'new' || e.status === 'quoted').length };
}
export function repeatCustomers(d: BizData): { repeat: number; total: number } {
  const n = new Map<string, number>();
  for (const j of jobsDone(d)) if (j.customerId) n.set(j.customerId, (n.get(j.customerId) ?? 0) + 1);
  return { repeat: [...n.values()].filter((v) => v > 1).length, total: n.size };
}
export const avgRating = (r: Review[]): number | null => (r.length ? sum(r.map((x) => x.rating)) / r.length : null);

// ───────────── Scenario model (employer-operated business) ─────────────
import type { ScenarioAssumptions } from '@/db/types';
export interface ScenarioResult {
  revenue: Pence; materials: Pence; technicianCost: Pence; employerNi: Pence; pension: Pence; fixed: Pence; equipmentMonthly: Pence; operatingProfit: Pence; margin: number | null;
  breakEvenJobs: number | null; jobsPerMonth: number; avgPrice: Pence; ownerHoursSaved: number; ownerHoursAfter: number; ownerReplacementValue: Pence; profitAfterOwnerLabour: Pence;
}
export function runScenario(a: ScenarioAssumptions): ScenarioResult {
  const jobs = a.jobsPerMonth * (1 + a.volumeChangePct / 100);
  const price = Math.round(a.avgPrice * (1 + a.pricingChangePct / 100));
  const revenue = Math.round(jobs * price);
  const materials = Math.round(revenue * (a.materialsPct / 100));
  const salaryM = a.technicianAnnualSalary / 12;
  const employerNi = Math.round(Math.max(0, a.technicianAnnualSalary - a.employerNiThreshold) * a.employerNiRate / 100 / 12);
  const pension = Math.round(salaryM * (a.pensionPct / 100));
  const holiday = Math.round(salaryM * (a.holidayPct / 100));
  const technicianCost = Math.round(salaryM) + holiday;
  const equipmentMonthly = Math.round(a.equipment / 24); // spread over 24 months for a monthly view: an assumption, shown in the UI
  const fixed = Math.round(a.insurance / 12) + a.vehicleMonthly + a.marketingMonthly + a.otherFixedMonthly + equipmentMonthly;
  const operatingProfit = revenue - materials - technicianCost - employerNi - pension - fixed;
  const contribution = price * (1 - a.materialsPct / 100);
  const fixedAll = technicianCost + employerNi + pension + fixed;
  const breakEvenJobs = contribution > 0 ? Math.ceil(fixedAll / contribution) : null;
  const share = jobs > 0 ? Math.min(1, a.technicianJobsPerMonth / jobs) : 0;
  const ownerHoursAfter = Math.round(a.ownerHoursPerMonth * (1 - share));
  const ownerHoursSaved = a.ownerHoursPerMonth - ownerHoursAfter;
  const ownerReplacementValue = ownerHoursAfter * a.replacementHourly;
  return { revenue, materials, technicianCost, employerNi, pension, fixed, equipmentMonthly, operatingProfit, margin: revenue > 0 ? (operatingProfit / revenue) * 100 : null, breakEvenJobs, jobsPerMonth: jobs, avgPrice: price, ownerHoursSaved, ownerHoursAfter, ownerReplacementValue, profitAfterOwnerLabour: operatingProfit - ownerReplacementValue };
}
/** Placeholder defaults to be replaced by the user's own numbers. Rates must be checked against current HMRC guidance. */
export const DEFAULT_SCENARIO: ScenarioAssumptions = {
  jobsPerMonth: 30, avgPrice: 12000, materialsPct: 12, pricingChangePct: 0, volumeChangePct: 0, technicianAnnualSalary: 2600000, employerNiRate: 15, employerNiThreshold: 500000,
  pensionPct: 3, holidayPct: 0, insurance: 120000, equipment: 150000, vehicleMonthly: 40000, marketingMonthly: 30000, otherFixedMonthly: 10000, technicianJobsPerMonth: 20, ownerHoursPerMonth: 120, replacementHourly: 1800,
};
