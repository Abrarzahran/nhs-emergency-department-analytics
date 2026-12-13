import Dexie, { type Table } from 'dexie';
import type * as T from './types';
import { nowIso, uid } from '@/lib/dates';
import { installEncryption } from './encryption';

export const SCHEMA_VERSION = 2;

/** Tables that hold user records (exported/restored). Everything has a string `id`. */
export const RECORD_TABLES = [
  'accounts', 'categories', 'txns', 'recurring', 'obligations', 'positions', 'valuations', 'reconciliations', 'imports', 'categoryRules',
  'customers', 'properties', 'jobs', 'bizPayments', 'invoices', 'quotes', 'bizExpenses', 'enquiries', 'reviews', 'processes', 'scaleLogs', 'scenarios', 'snapshots',
  'applications', 'contacts', 'comparisons',
  'modules', 'assessments', 'milestones', 'timetable',
  'skills', 'evidence', 'sessions', 'projects',
  'goals', 'tasks', 'checkins', 'actionLogs', 'weekPlans', 'weeklyReviews', 'periodReviews',
  'reflections', 'decisions',
  'events', 'timeEntries',
  'connections', 'syncLogs',
  'workouts', 'sleepLogs', 'prayerLogs', 'importantDates',
] as const;
export type RecordTable = (typeof RECORD_TABLES)[number];

class P27DB extends Dexie {
  accounts!: Table<T.Account, string>; categories!: Table<T.Category, string>; txns!: Table<T.Txn, string>;
  recurring!: Table<T.Recurring, string>; obligations!: Table<T.Obligation, string>; positions!: Table<T.Position, string>;
  valuations!: Table<T.Valuation, string>; reconciliations!: Table<T.Reconciliation, string>; imports!: Table<T.ImportRecord, string>; categoryRules!: Table<T.CategoryRule, string>;
  customers!: Table<T.Customer, string>; properties!: Table<T.Property, string>; jobs!: Table<T.Job, string>; bizPayments!: Table<T.BizPayment, string>;
  invoices!: Table<T.Invoice, string>; quotes!: Table<T.Quote, string>; bizExpenses!: Table<T.BizExpense, string>; enquiries!: Table<T.Enquiry, string>;
  reviews!: Table<T.Review, string>; processes!: Table<T.BizProcess, string>; scaleLogs!: Table<T.ScaleLog, string>; scenarios!: Table<T.Scenario, string>; snapshots!: Table<T.Snapshot, string>;
  applications!: Table<T.Application, string>; contacts!: Table<T.Contact, string>; comparisons!: Table<T.Comparison, string>;
  modules!: Table<T.Module, string>; assessments!: Table<T.Assessment, string>; milestones!: Table<T.Milestone, string>; timetable!: Table<T.TimetableEntry, string>;
  skills!: Table<T.Skill, string>; evidence!: Table<T.Evidence, string>; sessions!: Table<T.LearningSession, string>; projects!: Table<T.PortfolioProject, string>;
  goals!: Table<T.Goal, string>; tasks!: Table<T.Task, string>; checkins!: Table<T.CheckIn, string>; actionLogs!: Table<T.ActionLog, string>;
  weekPlans!: Table<T.WeekPlan, string>; weeklyReviews!: Table<T.WeeklyReview, string>; periodReviews!: Table<T.PeriodReview, string>;
  reflections!: Table<T.Reflection, string>; decisions!: Table<T.Decision, string>;
  events!: Table<T.CalEvent, string>; timeEntries!: Table<T.TimeEntry, string>;
  connections!: Table<T.Connection, string>; syncLogs!: Table<T.SyncLog, string>;
  workouts!: Table<T.Workout, string>; sleepLogs!: Table<T.SleepLog, string>; prayerLogs!: Table<T.PrayerLog, string>; importantDates!: Table<T.ImportantDate, string>;
  settings!: Table<T.SettingRow, string>; auditLog!: Table<T.AuditEntry, number>; safetyBackups!: Table<T.SafetyBackup, string>; alertStates!: Table<T.AlertState, string>;

  constructor(name = 'project27') {
    super(name);
    // Indexes are intentionally minimal. Data volumes are personal-scale, most queries filter in memory.
    this.version(1).stores({
      accounts: 'id, ownership', categories: 'id, kind', txns: 'id, accountId, date, importHash, transferGroupId', recurring: 'id', obligations: 'id, dueDate',
      positions: 'id, kind', valuations: 'id, positionId, date', reconciliations: 'id, accountId', imports: 'id', categoryRules: 'id',
      customers: 'id', properties: 'id, customerId', jobs: 'id, date, customerId', bizPayments: 'id, jobId', invoices: 'id, jobId', quotes: 'id', bizExpenses: 'id, date',
      enquiries: 'id, date', reviews: 'id', processes: 'id', scaleLogs: 'id', scenarios: 'id', snapshots: 'id',
      applications: 'id, stage', contacts: 'id', comparisons: 'id',
      modules: 'id', assessments: 'id, moduleId', milestones: 'id', timetable: 'id',
      skills: 'id', evidence: 'id, skillId', sessions: 'id, date', projects: 'id',
      goals: 'id, level, parentId', tasks: 'id, status, focusDate', checkins: 'id, date', actionLogs: 'id, date, kind', weekPlans: 'id, weekStart', weeklyReviews: 'id, weekStart', periodReviews: 'id',
      reflections: 'id, kind', decisions: 'id',
      events: 'id, startDate, uid', timeEntries: 'id, date',
      workouts: 'id, date', sleepLogs: 'id, date', prayerLogs: 'id, date', importantDates: 'id',
      settings: 'key', auditLog: '++id, at, table', safetyBackups: 'id, createdAt', alertStates: 'id',
    });
    // v2: bank connections. New optional fields need no data migration. Existing accounts and transactions are untouched.
    this.version(2).stores({
      accounts: 'id, ownership, connectionId', txns: 'id, accountId, date, importHash, transferGroupId, externalId',
      connections: 'id, provider', syncLogs: 'id, connectionId, startedAt',
    });
  }
}

export const db = new P27DB();
installEncryption(db);

// ───────────── Hooks: timestamps + audit log ─────────────
let hooksSuspended = false;
export const suspendHooks = async <R>(fn: () => Promise<R>): Promise<R> => { hooksSuspended = true; try { return await fn(); } finally { hooksSuspended = false; } };

const auditQueue: T.AuditEntry[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;
function queueAudit(e: T.AuditEntry) {
  auditQueue.push(e);
  if (flushTimer) return;
  flushTimer = setTimeout(async () => {
    flushTimer = null;
    const batch = auditQueue.splice(0, auditQueue.length);
    try {
      await db.auditLog.bulkAdd(batch);
      const n = await db.auditLog.count();
      if (n > 5000) { const old = await db.auditLog.orderBy('id').limit(n - 4000).primaryKeys(); await db.auditLog.bulkDelete(old); }
    } catch { /* audit is best-effort and must never break a write */ }
  }, 50);
}
const label = (o: any): string => String(o?.name ?? o?.title ?? o?.description ?? o?.company ?? o?.number ?? o?.topic ?? o?.date ?? '').slice(0, 80);

for (const name of RECORD_TABLES) {
  const t = (db as any)[name] as Table<any, string>;
  t.hook('creating', (_pk, obj: any) => {
    if (hooksSuspended) return;
    const now = nowIso();
    obj.id ??= uid();
    obj.createdAt ??= now;
    obj.updatedAt = now;
    queueAudit({ at: now, table: name, recordId: obj.id, action: 'create', summary: label(obj) });
  });
  t.hook('updating', (mods: any, pk: string, obj: any) => {
    if (hooksSuspended) return;
    const now = nowIso();
    const keys = Object.keys(mods).filter((k) => k !== 'updatedAt');
    let action: T.AuditEntry['action'] = 'update';
    if ('deletedAt' in mods) action = mods.deletedAt ? 'delete' : 'restore';
    queueAudit({ at: now, table: name, recordId: pk, action, summary: `${label(obj)} [${keys.join(', ')}]`.slice(0, 160) });
    return { updatedAt: now };
  });
}

// ───────────── Generic repository helpers ─────────────
type Draft<R> = Omit<R, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'> & Partial<Pick<R, Extract<keyof R, 'id'>>>;

export async function create<K extends RecordTable>(table: K, data: Draft<any>): Promise<string> {
  const id = (data as any).id ?? uid();
  await (db as any)[table].add({ ...data, id });
  return id;
}
export async function patch<K extends RecordTable>(table: K, id: string, changes: Record<string, unknown>): Promise<void> {
  await (db as any)[table].update(id, changes);
}
/** Safe deletion: sets a tombstone. Recoverable from Settings → Trash. */
export async function remove<K extends RecordTable>(table: K, id: string): Promise<void> {
  await (db as any)[table].update(id, { deletedAt: nowIso() });
}
export async function restoreRecord<K extends RecordTable>(table: K, id: string): Promise<void> {
  await (db as any)[table].update(id, { deletedAt: null });
}
export async function purge<K extends RecordTable>(table: K, id: string): Promise<void> {
  await (db as any)[table].delete(id);
}
export const alive = <R extends { deletedAt?: string | null }>(rows: R[] | undefined): R[] => (rows ?? []).filter((r) => !r.deletedAt);
/** All live (non-deleted) rows in a table. */
export async function all<K extends RecordTable>(table: K): Promise<any[]> {
  return alive(await (db as any)[table].toArray());
}

// ───────────── Settings (key/value) ─────────────
export async function getSetting<V>(key: string, fallback: V): Promise<V> {
  const row = await db.settings.get(key);
  return row ? (row.value as V) : fallback;
}
export async function setSetting(key: string, value: unknown): Promise<void> {
  await db.settings.put({ key, value, updatedAt: nowIso() });
}
