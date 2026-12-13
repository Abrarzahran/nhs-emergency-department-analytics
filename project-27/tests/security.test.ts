import { describe, it, expect, beforeEach } from 'vitest';
import * as C from '@/security/crypto';
import * as V from '@/security/vault';
import { db, create, patch, remove, setSetting, getSetting } from '@/db/db';
import { VaultLockedError, setDataKey, setStrict } from '@/db/encryption';

const ITER = 1000;
const PW = 'correct horse battery staple 99';
const SECRET_NOTE = 'SYNTHETIC-SECRET-NOTE-ALPHA';

function rawRows(table: string): Promise<any[]> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('project27');
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const idb = req.result; const r = idb.transaction(table, 'readonly').objectStore(table).getAll();
      r.onsuccess = () => { idb.close(); resolve(r.result); }; r.onerror = () => reject(r.error);
    };
  });
}
async function reset() {
  V.lock(null); localStorage.clear(); setStrict(false);
  await db.open();
  // wipe through raw key-less path: tables are cleared by deleting the database
  await db.delete(); await db.open(); setDataKey(null);
}

describe('crypto helpers', () => {
  it('round trips and rejects a wrong key or wrong context', async () => {
    const k1 = await C.newDataKey(); const k2 = await C.newDataKey();
    const s = await C.sealJson(k1, { a: 1 }, 'ctx');
    expect(await C.openJson(k1, s, 'ctx')).toEqual({ a: 1 });
    await expect(C.openJson(k2, s, 'ctx')).rejects.toBeTruthy();
    await expect(C.openJson(k1, s, 'other')).rejects.toBeTruthy();
  });
  it('uses a fresh IV for every encryption', async () => {
    const k = await C.newDataKey(); const a = await C.seal(k, C.utf8('x')); const b = await C.seal(k, C.utf8('x'));
    expect(C.b64e(a)).not.toBe(C.b64e(b));
  });
  it('sync cipher is interoperable with WebCrypto AES-GCM', async () => {
    const k = await C.newDataKey(); const raw = await C.exportRaw(k);
    expect(C.decodeUtf8(C.openSync(raw, await C.seal(k, C.utf8('hello'), 'a'), 'a'))).toBe('hello');
    expect(C.decodeUtf8(await C.open(k, C.sealSync(raw, C.utf8('world'), 'b'), 'b'))).toBe('world');
  });
  it('password-protected files decrypt only with the right password and reject tampering', async () => {
    const box = await C.encryptWithPassword('a long enough passphrase', 'payload', ITER);
    expect(await C.decryptWithPassword('a long enough passphrase', box)).toBe('payload');
    await expect(C.decryptWithPassword('wrong wrong wrong', box)).rejects.toThrow();
    const bytes = C.b64d(box.data); bytes[bytes.length - 1] ^= 1;
    await expect(C.decryptWithPassword('a long enough passphrase', { ...box, data: C.b64e(bytes) })).rejects.toThrow();
  });
  it('recovery keys survive formatting and reject bad input', () => {
    const b = C.newRecoveryBytes(); const t = C.encodeRecoveryKey(b);
    expect(C.decodeRecoveryKey(t)).toEqual(b); expect(C.decodeRecoveryKey(t.toLowerCase().replace(/-/g, ' '))).toEqual(b);
    expect(C.decodeRecoveryKey('nonsense')).toBeNull();
  });
  it('rejects weak passwords', () => {
    expect(C.passwordProblem('short')).toBeTruthy(); expect(C.passwordProblem('aaaaaaaaaaaaaaaa')).toBeTruthy(); expect(C.passwordProblem('password12345678')).toBeTruthy();
    expect(C.passwordProblem(PW)).toBeNull();
  });
});

describe('vault and encrypted database', () => {
  beforeEach(reset);

  it('starts uninitialised, then unlocked after creation, and stores ciphertext on disk', async () => {
    expect(V.getStatus()).toBe('uninitialised');
    const { recoveryKey } = await V.createVault(PW, ITER);
    expect(recoveryKey).toMatch(/^[0-9A-Z]{4}(-[0-9A-Z]{1,4})+$/); expect(V.getStatus()).toBe('unlocked');
    const id = await create('reflections', { kind: 'note', body: SECRET_NOTE, date: '2031-01-01' } as any);
    await setSetting('profile', { name: 'SYNTHETIC-NAME-BETA' });
    const raw = await rawRows('reflections'); const dump = JSON.stringify(raw.map((r) => ({ ...r, __enc: undefined })));
    expect(raw).toHaveLength(1); expect(raw[0].__enc.length).toBeGreaterThan(28);
    expect(dump).not.toContain(SECRET_NOTE); expect(raw[0].id).toBe(id);
    expect(JSON.stringify([...raw[0].__enc])).not.toContain('SYNTHETIC');
    const s = await rawRows('settings'); expect(JSON.stringify(s)).not.toContain('SYNTHETIC-NAME-BETA');
    expect((await db.reflections.get(id))?.body).toBe(SECRET_NOTE);
    expect(await getSetting('profile', null as any)).toEqual({ name: 'SYNTHETIC-NAME-BETA' });
  });

  it('stored vault metadata contains no plaintext key, password or recovery key', async () => {
    const { recoveryKey } = await V.createVault(PW, ITER);
    const meta = localStorage.getItem('p27-vault')!;
    expect(meta).not.toContain(PW); expect(meta).not.toContain(recoveryKey.replace(/-/g, ''));
    expect(Object.keys(JSON.parse(meta))).not.toContain('dek');
  });

  it('locking makes data unreadable and writes fail; unlocking restores access', async () => {
    await V.createVault(PW, ITER);
    const id = await create('reflections', { kind: 'note', body: SECRET_NOTE, date: '2031-01-01' } as any);
    V.lock(); expect(V.getStatus()).toBe('locked');
    await expect(db.reflections.get(id)).rejects.toBeInstanceOf(VaultLockedError);
    await expect(db.reflections.toArray()).rejects.toBeInstanceOf(VaultLockedError);
    await expect(create('reflections', { kind: 'note', body: 'x', date: '2031-01-02' } as any)).rejects.toBeInstanceOf(VaultLockedError);
    await V.unlockWithPassword(PW); expect(V.getStatus()).toBe('unlocked');
    expect((await db.reflections.get(id))?.body).toBe(SECRET_NOTE);
  });

  it('rejects a wrong password, counts failures and applies a lockout delay', async () => {
    await V.createVault(PW, ITER); V.lock();
    for (let i = 0; i < 4; i++) await expect(V.unlockWithPassword('wrong password here 1')).rejects.toBeInstanceOf(V.WrongSecretError);
    expect(V.lockoutSecondsLeft()).toBe(0);
    await expect(V.unlockWithPassword('wrong password here 1')).rejects.toBeInstanceOf(V.WrongSecretError);
    expect(V.lockoutSecondsLeft()).toBeGreaterThan(0);
    await expect(V.unlockWithPassword(PW)).rejects.toBeInstanceOf(V.LockoutError); // even the right password is refused during the delay
    expect(V.getStatus()).toBe('locked');
    expect(V.backoffSeconds(5)).toBe(30); expect(V.backoffSeconds(6)).toBe(60); expect(V.backoffSeconds(40)).toBe(3600);
  });

  it('a successful unlock resets the failure counter', async () => {
    await V.createVault(PW, ITER); V.lock();
    await expect(V.unlockWithPassword('wrong password here 1')).rejects.toBeTruthy();
    await V.unlockWithPassword(PW); expect(V.readMeta()!.fails).toBe(0);
  });

  it('recovery key unlocks and sets a new password; the old password stops working', async () => {
    const { recoveryKey } = await V.createVault(PW, ITER);
    const id = await create('reflections', { kind: 'note', body: SECRET_NOTE, date: '2031-01-01' } as any); V.lock();
    await expect(V.recoverWithKey('0000-0000-0000-0000-0000-0000-0000-0000-0000-0000-0000-0000-0000-0000-00', 'another long passphrase 77')).rejects.toBeTruthy();
    await V.recoverWithKey(recoveryKey, 'another long passphrase 77');
    expect((await db.reflections.get(id))?.body).toBe(SECRET_NOTE);
    V.lock(); await expect(V.unlockWithPassword(PW)).rejects.toBeTruthy(); await V.unlockWithPassword('another long passphrase 77');
  });

  it('changing the password keeps data readable and invalidates the old password', async () => {
    await V.createVault(PW, ITER);
    const id = await create('reflections', { kind: 'note', body: SECRET_NOTE, date: '2031-01-01' } as any);
    await expect(V.changePassword('not the password 123', 'next long passphrase 123')).rejects.toBeInstanceOf(V.WrongSecretError);
    await V.changePassword(PW, 'next long passphrase 123'); V.lock();
    await expect(V.unlockWithPassword(PW)).rejects.toBeTruthy();
    await V.unlockWithPassword('next long passphrase 123'); expect((await db.reflections.get(id))?.body).toBe(SECRET_NOTE);
  });

  it('encrypts a legacy plaintext database when the vault is created', async () => {
    await new Promise<void>((res) => { const rq = indexedDB.open('project27'); rq.onsuccess = () => { const t = rq.result.transaction('reflections', 'readwrite'); t.objectStore('reflections').put({ id: 'legacy1', kind: 'note', body: SECRET_NOTE, date: '2030-05-05', createdAt: 'x', updatedAt: 'x', deletedAt: null }); t.oncomplete = () => { rq.result.close(); res(); }; }; });
    expect(JSON.stringify(await rawRows('reflections'))).toContain(SECRET_NOTE);
    await V.createVault(PW, ITER);
    expect(JSON.stringify(await rawRows('reflections'))).not.toContain(SECRET_NOTE);
    expect((await db.reflections.get('legacy1'))?.body).toBe(SECRET_NOTE);
  });

  it('rejects a plaintext row planted after encryption is enabled', async () => {
    await V.createVault(PW, ITER);
    await new Promise<void>((res, rej) => { const rq = indexedDB.open('project27'); rq.onsuccess = () => { const t = rq.result.transaction('reflections', 'readwrite'); t.objectStore('reflections').put({ id: 'planted', kind: 'note', body: 'x' }); t.oncomplete = () => { rq.result.close(); res(); }; t.onerror = () => rej(t.error); }; });
    await expect(db.reflections.toArray()).rejects.toThrow(/Unencrypted/);
  });

  it('detects tampering: a ciphertext moved to another record id fails authentication', async () => {
    await V.createVault(PW, ITER);
    const a = await create('reflections', { kind: 'note', body: 'AAA', date: '2031-01-01' } as any);
    const b = await create('reflections', { kind: 'note', body: 'BBB', date: '2031-01-02' } as any);
    const rows = await rawRows('reflections'); const ra = rows.find((r) => r.id === a)!;
    await new Promise<void>((res) => { const rq = indexedDB.open('project27'); rq.onsuccess = () => { const t = rq.result.transaction('reflections', 'readwrite'); t.objectStore('reflections').put({ ...rows.find((r) => r.id === b)!, __enc: ra.__enc }); t.oncomplete = () => { rq.result.close(); res(); }; }; });
    await expect(db.reflections.get(b)).rejects.toBeTruthy();
  });

  it('patch, remove, filters, reverse order and counts work on encrypted tables', async () => {
    await V.createVault(PW, ITER);
    const id = await create('reflections', { kind: 'note', body: 'one', date: '2031-01-01' } as any);
    await create('reflections', { kind: 'decision', body: 'two', date: '2031-01-02' } as any);
    await patch('reflections', id, { body: 'changed' });
    expect((await db.reflections.get(id))?.body).toBe('changed');
    expect((await db.reflections.where('kind').equals('decision').toArray()).map((r: any) => r.body)).toEqual(['two']);
    expect((await db.reflections.filter((r: any) => r.body === 'changed').toArray()).length).toBe(1);
    expect((await db.reflections.orderBy('kind').reverse().toArray()).map((r: any) => r.kind)).toEqual(['note', 'decision']);
    expect(await db.reflections.count()).toBe(2);
    await remove('reflections', id); expect((await db.reflections.get(id))?.deletedAt).toBeTruthy();
  });
});

describe('encrypted backups', () => {
  beforeEach(reset);
  it('round trips through a passphrase, hides content, and rejects a wrong passphrase', async () => {
    const { buildEncryptedBackup, decryptBackupFile, isEncryptedBackup, validateBackup } = await import('@/domain/backup');
    await V.createVault(PW, ITER);
    await create('reflections', { kind: 'note', body: SECRET_NOTE, date: '2031-01-01' } as any);
    const file = await buildEncryptedBackup('synthetic backup phrase 1', ITER);
    expect(isEncryptedBackup(file)).toBe(true);
    expect(JSON.stringify(file)).not.toContain(SECRET_NOTE);
    const plain = validateBackup(await decryptBackupFile(file, 'synthetic backup phrase 1'));
    expect(plain.ok).toBe(true); expect(plain.counts.reflections).toBe(1);
    await expect(decryptBackupFile(file, 'another wrong phrase 12')).rejects.toThrow(/Wrong password/);
  });
});
