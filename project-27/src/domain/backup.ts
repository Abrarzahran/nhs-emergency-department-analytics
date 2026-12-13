import { db, RECORD_TABLES, SCHEMA_VERSION, setSetting, suspendHooks, type RecordTable } from '@/db/db';
import { nowIso, uid } from '@/lib/dates';

export const BACKUP_FORMAT = 'project27-backup';
/** Settings that hold secrets (such as the sync API key). They are never exported and are kept across a restore. */
export const SECRET_SETTINGS = ['banking'] as const;
export interface BackupFile { format: typeof BACKUP_FORMAT; schemaVersion: number; exportedAt: string; tables: Record<string, any[]>; settings: { key: string; value: unknown }[] }

export async function buildBackup(): Promise<BackupFile> {
  const tables: Record<string, any[]> = {};
  for (const t of RECORD_TABLES) tables[t] = await (db as any)[t].toArray();
  const settings = (await db.settings.toArray()).filter((s) => !(SECRET_SETTINGS as readonly string[]).includes(s.key)).map(({ key, value }) => ({ key, value }));
  return { format: BACKUP_FORMAT, schemaVersion: SCHEMA_VERSION, exportedAt: nowIso(), tables, settings };
}

export interface BackupCheck { ok: boolean; errors: string[]; warnings: string[]; counts: Record<string, number>; file?: BackupFile }
/** Validates structure before anything is written. Never throws. */
export function validateBackup(raw: unknown): BackupCheck {
  const errors: string[] = []; const warnings: string[] = []; const counts: Record<string, number> = {};
  const f = raw as Partial<BackupFile> | null;
  if (!f || typeof f !== 'object') return { ok: false, errors: ['This is not a JSON object.'], warnings, counts };
  if (f.format !== BACKUP_FORMAT) errors.push('This file is not a PROJECT 27 backup.');
  if (typeof f.schemaVersion !== 'number') errors.push('Missing schema version.');
  else if (f.schemaVersion > SCHEMA_VERSION) errors.push(`The backup is from a newer version of the app (schema ${f.schemaVersion}). Update the app first.`);
  if (!f.tables || typeof f.tables !== 'object') errors.push('Missing tables.');
  if (errors.length) return { ok: false, errors, warnings, counts };
  for (const [name, rows] of Object.entries(f.tables!)) {
    if (!(RECORD_TABLES as readonly string[]).includes(name)) { warnings.push(`Unknown table "${name}" will be ignored.`); continue; }
    if (!Array.isArray(rows)) { errors.push(`Table "${name}" is not a list.`); continue; }
    const bad = rows.filter((r) => !r || typeof r !== 'object' || typeof r.id !== 'string').length;
    if (bad) errors.push(`Table "${name}" has ${bad} record(s) without an id.`);
    counts[name] = rows.length;
  }
  if (f.settings && !Array.isArray(f.settings)) errors.push('Settings are malformed.');
  return { ok: errors.length === 0, errors, warnings, counts, file: errors.length ? undefined : (f as BackupFile) };
}

export async function createSafetyBackup(reason: string): Promise<string> {
  const id = uid(); const b = await buildBackup();
  await db.safetyBackups.put({ id, createdAt: nowIso(), reason, json: JSON.stringify(b) });
  const all = await db.safetyBackups.orderBy('createdAt').primaryKeys(); // keep the newest 3
  if (all.length > 3) await db.safetyBackups.bulkDelete(all.slice(0, all.length - 3) as string[]);
  return id;
}

/** Replaces all data with the backup. A safety backup of current data is taken first. All-or-nothing in one transaction. */
export async function restoreBackup(file: BackupFile): Promise<void> {
  await createSafetyBackup('Before restore');
  const tables = RECORD_TABLES.map((t) => (db as any)[t]);
  await suspendHooks(() => db.transaction('rw', [...tables, db.settings], async () => {
    for (const t of RECORD_TABLES) { await (db as any)[t].clear(); const rows = file.tables[t]; if (rows?.length) await (db as any)[t].bulkPut(rows); }
    const kept = (await db.settings.toArray()).filter((s) => (SECRET_SETTINGS as readonly string[]).includes(s.key));
    await db.settings.clear();
    for (const s of kept) await db.settings.put(s);
    for (const s of file.settings ?? []) if (!(SECRET_SETTINGS as readonly string[]).includes(s.key)) await db.settings.put({ key: s.key, value: s.value, updatedAt: nowIso() });
  }));
}
export const markBackedUp = () => setSetting('backup', { lastBackupAt: nowIso() });

export async function restoreFromSafety(id: string): Promise<void> {
  const row = await db.safetyBackups.get(id); if (!row) throw new Error('Safety backup not found');
  const check = validateBackup(JSON.parse(row.json)); if (!check.ok || !check.file) throw new Error('Safety backup is unreadable');
  await restoreBackup(check.file);
}

/** One CSV per table that has rows, concatenated is not valid CSV, so callers get a map. */
export function toCsv(rows: Record<string, any>[]): string {
  if (!rows.length) return '';
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const cell = (v: unknown) => { const s = v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return [cols.join(','), ...rows.map((r) => cols.map((c) => cell(r[c])).join(','))].join('\r\n');
}
export type { RecordTable };

// ───────────── Encrypted backups ─────────────
import { decryptWithPassword, encryptWithPassword, type PasswordBox } from '@/security/crypto';
export const ENCRYPTED_BACKUP_FORMAT = 'project27-backup-encrypted';
export interface EncryptedBackupFile { format: typeof ENCRYPTED_BACKUP_FORMAT; v: 1; schemaVersion: number; exportedAt: string; box: PasswordBox }
export const isEncryptedBackup = (raw: unknown): raw is EncryptedBackupFile => !!raw && typeof raw === 'object' && (raw as any).format === ENCRYPTED_BACKUP_FORMAT && !!(raw as any).box;

/** AES-256-GCM with a key derived from a passphrase (PBKDF2-SHA256, 600k iterations). The passphrase is never stored. */
export async function buildEncryptedBackup(passphrase: string, iterations?: number): Promise<EncryptedBackupFile> {
  const b = await buildBackup();
  return { format: ENCRYPTED_BACKUP_FORMAT, v: 1, schemaVersion: b.schemaVersion, exportedAt: b.exportedAt, box: await encryptWithPassword(passphrase, JSON.stringify(b), iterations) };
}
export async function decryptBackupFile(file: EncryptedBackupFile, passphrase: string): Promise<unknown> {
  return JSON.parse(await decryptWithPassword(passphrase, file.box));
}
