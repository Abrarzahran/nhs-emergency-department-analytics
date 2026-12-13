import { beforeEach, describe, expect, it } from 'vitest';
import { db, create, remove, setSetting, getSetting } from '@/db/db';
import { buildBackup, restoreBackup, validateBackup, createSafetyBackup, toCsv } from '@/domain/backup';

beforeEach(async () => { await db.delete(); await db.open(); });

describe('backup and restore', () => {
  it('round-trips data, tombstones and settings', async () => {
    const a = await create('accounts', { name: 'Current', kind: 'current', ownership: 'mine', openingBalance: 12345, openingDate: '2026-01-01' });
    const t = await create('tasks', { title: 'Keep', status: 'todo', priority: 2 });
    await remove('tasks', t); await setSetting('theme', 'light');
    const b = JSON.parse(JSON.stringify(await buildBackup()));
    await db.accounts.clear(); await db.tasks.clear(); await setSetting('theme', 'dark');
    const check = validateBackup(b); expect(check.ok).toBe(true); expect(check.counts.accounts).toBe(1);
    await restoreBackup(check.file!);
    expect((await db.accounts.get(a))?.openingBalance).toBe(12345);
    expect((await db.tasks.get(t))?.deletedAt).toBeTruthy();
    expect(await getSetting('theme', 'dark')).toBe('light');
  });
  it('takes a safety backup before restoring and can recover from it', async () => {
    const id = await create('tasks', { title: 'Before', status: 'todo', priority: 1 });
    const empty = { format: 'project27-backup', schemaVersion: 1, exportedAt: 'x', tables: {}, settings: [] };
    await restoreBackup(validateBackup(empty).file!);
    expect(await db.tasks.get(id)).toBeUndefined();
    const safes = await db.safetyBackups.toArray(); expect(safes.length).toBe(1);
    expect(JSON.parse(safes[0].json).tables.tasks.length).toBe(1);
  });
  it('rejects bad files without writing anything', async () => {
    expect(validateBackup(null).ok).toBe(false);
    expect(validateBackup({ format: 'other' }).ok).toBe(false);
    expect(validateBackup({ format: 'project27-backup', schemaVersion: 99, tables: {} }).errors[0]).toMatch(/newer/);
    expect(validateBackup({ format: 'project27-backup', schemaVersion: 1, tables: { tasks: [{ title: 'no id' }] } }).ok).toBe(false);
  });
  it('keeps only the newest 3 safety backups', async () => {
    for (let i = 0; i < 5; i++) { await createSafetyBackup(`r${i}`); await new Promise((r) => setTimeout(r, 2)); }
    expect(await db.safetyBackups.count()).toBe(3);
  });
  it('escapes CSV', () => { expect(toCsv([{ a: 'x,"y"', b: 1 }])).toBe('a,b\r\n"x,""y""",1'); });
});
