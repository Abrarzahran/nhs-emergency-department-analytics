/**
 * The vault: one random 256-bit data key (DEK) encrypts the database. The DEK is never stored in the clear.
 * It is stored only wrapped (AES-GCM) by independent key-encryption keys:
 *   - password   PBKDF2-SHA256 (600k iterations) from the password
 *   - recovery   HKDF from a 192-bit random recovery key shown once
 *   - passkey    HKDF from a WebAuthn PRF output, only on authenticators that support the PRF extension
 * Wrapped keys live in localStorage. They are useless without the password, recovery key, or the authenticator.
 * While unlocked the DEK exists only in page memory. Locking zeroes it. A reload locks the app.
 */
import { db, suspendHooks, SCHEMA_VERSION } from '@/db/db';
import { setDataKey, setStrict } from '@/db/encryption';
import { b64d, b64e, decodeRecoveryKey, DEFAULT_PBKDF2_ITERATIONS, encodeRecoveryKey, hkdfKey, newRecoveryBytes, open, passwordKey, passwordProblem, randomBytes, seal } from './crypto';

const META_KEY = 'p27-vault';
const DEK_AAD = 'p27-dek-v1';

export interface PasskeyEntry { id: string; label: string; createdAt: string; prfSalt: string; wrapped: string }
export interface VaultMeta {
  v: 1; createdAt: string; iter: number;
  pw: { salt: string; wrapped: string };
  rec: { salt: string; wrapped: string };
  passkeys: PasskeyEntry[];
  /** Seconds in the background or idle before the vault locks. 0 locks as soon as the app is hidden. */
  autoLockSec: number;
  fails: number; lockedUntil: number;
}
export type VaultStatus = 'uninitialised' | 'locked' | 'unlocked';
export const AUTO_LOCK_OPTIONS = [0, 15, 30, 60, 120, 300, 900] as const;
export const DEFAULT_AUTO_LOCK_SEC = 60;
export const MIN_ITER = 1000;

let dek: Uint8Array | null = null;
let lockReason: string | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
export const subscribeVault = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export function readMeta(): VaultMeta | null {
  try { const raw = localStorage.getItem(META_KEY); return raw ? (JSON.parse(raw) as VaultMeta) : null; } catch { return null; }
}
function writeMeta(m: VaultMeta) { localStorage.setItem(META_KEY, JSON.stringify(m)); emit(); }
let statusCache: VaultStatus | null = null;
export function getStatus(): VaultStatus { const s: VaultStatus = localStorage.getItem(META_KEY) === null ? 'uninitialised' : dek ? 'unlocked' : 'locked'; statusCache = s; return s; }
export const getLockReason = () => lockReason;
export const lastStatus = () => statusCache;

// Initialise strict mode as early as the module loads, so a tampered plaintext row is rejected rather than silently trusted.
setStrict(readMeta() !== null);

async function activate(raw: Uint8Array) {
  dek = raw; setDataKey(raw); lockReason = null;
}

/** Lock: wipe the key from memory and clear session state. Data stays encrypted on disk. */
export function lock(reason: string | null = 'Locked') {
  if (dek) dek.fill(0);
  dek = null; setDataKey(null); lockReason = reason;
  try { sessionStorage.clear(); } catch { /* ignore */ }
  emit();
}

async function wrapWith(kek: CryptoKey, raw: Uint8Array) { return b64e(await seal(kek, raw, DEK_AAD)); }
async function unwrapWith(kek: CryptoKey, wrapped: string) { return open(kek, b64d(wrapped), DEK_AAD); }

// ───────────── Setup ─────────────
export interface CreateResult { recoveryKey: string }
/** Create the vault, then encrypt every existing row. `iterations` is lowered only by tests. */
export async function createVault(password: string, iterations = DEFAULT_PBKDF2_ITERATIONS): Promise<CreateResult> {
  if (readMeta()) throw new Error('A vault already exists');
  const problem = passwordProblem(password); if (problem) throw new Error(problem);
  const raw = randomBytes(32);
  const pwSalt = randomBytes(16); const recSalt = randomBytes(16); const recBytes = newRecoveryBytes();
  const pwKek = await passwordKey(password, pwSalt, iterations);
  const recKek = await hkdfKey(recBytes, recSalt, 'p27-recovery-v1');
  const meta: VaultMeta = {
    v: 1, createdAt: new Date().toISOString(), iter: iterations,
    pw: { salt: b64e(pwSalt), wrapped: await wrapWith(pwKek, raw) },
    rec: { salt: b64e(recSalt), wrapped: await wrapWith(recKek, raw) },
    passkeys: [], autoLockSec: DEFAULT_AUTO_LOCK_SEC, fails: 0, lockedUntil: 0,
  };
  // Order matters: key active and strict off while we encrypt legacy rows, then meta saved, then strict on.
  await activate(raw); setStrict(false);
  await encryptExistingRows();
  writeMeta(meta); setStrict(true);
  return { recoveryKey: encodeRecoveryKey(recBytes) };
}

/** Re-put every row so the middleware encrypts anything stored in plaintext (a database from before the vault existed). */
export async function encryptExistingRows() {
  await suspendHooks(async () => {
    await db.transaction('rw', db.tables, async () => {
      for (const t of db.tables) { const rows = await t.toArray(); if (rows.length) await t.bulkPut(rows); }
    });
  });
}

// ───────────── Failed-attempt protection ─────────────
export const lockoutSecondsLeft = (now = Date.now()) => { const m = readMeta(); return m ? Math.max(0, Math.ceil((m.lockedUntil - now) / 1000)) : 0; };
export function backoffSeconds(fails: number) { return fails < 5 ? 0 : Math.min(3600, 30 * 2 ** (fails - 5)); }
function registerFailure() {
  const m = readMeta(); if (!m) return;
  m.fails += 1; const d = backoffSeconds(m.fails); if (d > 0) m.lockedUntil = Date.now() + d * 1000;
  writeMeta(m);
}
function registerSuccess() { const m = readMeta(); if (m) { m.fails = 0; m.lockedUntil = 0; writeMeta(m); } }
export class LockoutError extends Error { constructor(public seconds: number) { super(`Too many attempts. Try again in ${seconds} seconds.`); this.name = 'LockoutError'; } }
export class WrongSecretError extends Error { constructor(what = 'password') { super(`Wrong ${what}`); this.name = 'WrongSecretError'; } }
function guard() { const s = lockoutSecondsLeft(); if (s > 0) throw new LockoutError(s); }

// ───────────── Unlock ─────────────
export async function unlockWithPassword(password: string): Promise<void> {
  const m = readMeta(); if (!m) throw new Error('No vault'); guard();
  let raw: Uint8Array;
  try { raw = await unwrapWith(await passwordKey(password, b64d(m.pw.salt), m.iter), m.pw.wrapped); }
  catch { registerFailure(); throw new WrongSecretError('password'); }
  registerSuccess(); await activate(raw); emit();
}

/** Recovery key unlock. Sets a new password in the same step, because the old one is presumably forgotten. */
export async function recoverWithKey(recoveryKey: string, newPassword: string): Promise<void> {
  const m = readMeta(); if (!m) throw new Error('No vault'); guard();
  const problem = passwordProblem(newPassword); if (problem) throw new Error(problem);
  const bytes = decodeRecoveryKey(recoveryKey); if (!bytes) { registerFailure(); throw new WrongSecretError('recovery key'); }
  let raw: Uint8Array;
  try { raw = await unwrapWith(await hkdfKey(bytes, b64d(m.rec.salt), 'p27-recovery-v1'), m.rec.wrapped); }
  catch { registerFailure(); throw new WrongSecretError('recovery key'); }
  const salt = randomBytes(16);
  m.pw = { salt: b64e(salt), wrapped: await wrapWith(await passwordKey(newPassword, salt, m.iter), raw) };
  m.fails = 0; m.lockedUntil = 0; writeMeta(m);
  await activate(raw); emit();
}

export async function changePassword(current: string, next: string): Promise<void> {
  const m = readMeta(); if (!m || !dek) throw new Error('Unlock first'); guard();
  const problem = passwordProblem(next); if (problem) throw new Error(problem);
  try { await unwrapWith(await passwordKey(current, b64d(m.pw.salt), m.iter), m.pw.wrapped); } catch { registerFailure(); throw new WrongSecretError('current password'); }
  const salt = randomBytes(16);
  m.pw = { salt: b64e(salt), wrapped: await wrapWith(await passwordKey(next, salt, m.iter), dek) }; m.fails = 0; m.lockedUntil = 0;
  writeMeta(m);
}

/** Replace the recovery key. Returns the new key, to be shown once. */
export async function regenerateRecoveryKey(password: string): Promise<string> {
  const m = readMeta(); if (!m || !dek) throw new Error('Unlock first'); guard();
  try { await unwrapWith(await passwordKey(password, b64d(m.pw.salt), m.iter), m.pw.wrapped); } catch { registerFailure(); throw new WrongSecretError('password'); }
  const bytes = newRecoveryBytes(); const salt = randomBytes(16);
  m.rec = { salt: b64e(salt), wrapped: await wrapWith(await hkdfKey(bytes, salt, 'p27-recovery-v1'), dek) }; writeMeta(m);
  return encodeRecoveryKey(bytes);
}

export function setAutoLockSec(sec: number) { const m = readMeta(); if (!m) return; m.autoLockSec = Math.max(0, Math.min(3600, Math.round(sec))); writeMeta(m); }
export const autoLockSec = () => readMeta()?.autoLockSec ?? DEFAULT_AUTO_LOCK_SEC;

// ───────────── Passkeys (WebAuthn + PRF) ─────────────
// A passkey only protects data if the authenticator supports the PRF extension, which derives a secret that never leaves
// the authenticator without user verification (Face ID, Touch ID, device PIN). Without PRF a passkey can only prove presence to a
// server, and this app has none, so it is not offered. This is WebAuthn, not native iOS LocalAuthentication.
export interface PasskeySupport { available: boolean; reason?: string }
export async function passkeySupport(): Promise<PasskeySupport> {
  if (typeof window === 'undefined' || !('PublicKeyCredential' in window) || !navigator.credentials) return { available: false, reason: 'This browser does not support WebAuthn.' };
  if (!window.isSecureContext) return { available: false, reason: 'Passkeys need HTTPS (or localhost).' };
  try {
    const ok = await (PublicKeyCredential as any).isUserVerifyingPlatformAuthenticatorAvailable?.();
    if (!ok) return { available: false, reason: 'No built-in biometric or device-PIN authenticator is available here.' };
  } catch { return { available: false, reason: 'Could not check for a platform authenticator.' }; }
  return { available: true };
}
export class NoPrfError extends Error { constructor() { super('This authenticator does not support the WebAuthn PRF extension, so a passkey cannot protect your data. Use your password.'); this.name = 'NoPrfError'; } }

const rpId = () => location.hostname;
const toBuf = (u: Uint8Array) => u as unknown as BufferSource;
function prfFirst(cred: PublicKeyCredential): Uint8Array | null {
  const r = (cred.getClientExtensionResults() as any)?.prf?.results?.first as ArrayBuffer | undefined;
  return r ? new Uint8Array(r) : null;
}

export async function registerPasskey(label: string): Promise<void> {
  const m = readMeta(); if (!m || !dek) throw new Error('Unlock first');
  const prfSalt = randomBytes(32);
  const created = (await navigator.credentials.create({ publicKey: {
    rp: { id: rpId(), name: 'PROJECT 27' }, user: { id: toBuf(randomBytes(16)), name: 'owner', displayName: 'Owner' },
    challenge: toBuf(randomBytes(32)), pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
    authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' },
    timeout: 60_000, extensions: { prf: {} } as any,
  } })) as PublicKeyCredential | null;
  if (!created) throw new Error('Passkey registration was cancelled');
  if (!(created.getClientExtensionResults() as any)?.prf?.enabled) throw new NoPrfError();
  const id = b64e(new Uint8Array(created.rawId));
  // Derive the secret with a user-verified assertion. Some platforms only return PRF output on get(), not create().
  const assertion = (await navigator.credentials.get({ publicKey: {
    rpId: rpId(), challenge: toBuf(randomBytes(32)), allowCredentials: [{ type: 'public-key', id: created.rawId }], userVerification: 'required', timeout: 60_000,
    extensions: { prf: { eval: { first: toBuf(prfSalt) } } } as any,
  } })) as PublicKeyCredential | null;
  const out = assertion ? prfFirst(assertion) : null; if (!out) throw new NoPrfError();
  const kek = await hkdfKey(out, prfSalt, 'p27-passkey-v1');
  m.passkeys.push({ id, label: label.trim().slice(0, 40) || 'Passkey', createdAt: new Date().toISOString(), prfSalt: b64e(prfSalt), wrapped: await wrapWith(kek, dek) });
  writeMeta(m);
}

export async function unlockWithPasskey(): Promise<void> {
  const m = readMeta(); if (!m || !m.passkeys.length) throw new Error('No passkey is registered');
  guard();
  const first = m.passkeys[0];
  const assertion = (await navigator.credentials.get({ publicKey: {
    rpId: rpId(), challenge: toBuf(randomBytes(32)), userVerification: 'required', timeout: 60_000,
    allowCredentials: m.passkeys.map((p) => ({ type: 'public-key' as const, id: toBuf(b64d(p.id)) })),
    extensions: { prf: { evalByCredential: Object.fromEntries(m.passkeys.map((p) => [p.id.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), { first: toBuf(b64d(p.prfSalt)) }])) } } as any,
  } })) as PublicKeyCredential | null;
  if (!assertion) throw new Error('Passkey sign-in was cancelled');
  const usedId = b64e(new Uint8Array(assertion.rawId)); const entry = m.passkeys.find((p) => p.id === usedId) ?? first;
  const out = prfFirst(assertion); if (!out) throw new NoPrfError();
  let raw: Uint8Array;
  try { raw = await unwrapWith(await hkdfKey(out, b64d(entry.prfSalt), 'p27-passkey-v1'), entry.wrapped); } catch { throw new WrongSecretError('passkey'); }
  registerSuccess(); await activate(raw); emit();
}

export function removePasskey(id: string) { const m = readMeta(); if (!m) return; m.passkeys = m.passkeys.filter((p) => p.id !== id); writeMeta(m); }

// ───────────── Backups and wipe ─────────────
export const backupSchemaVersion = SCHEMA_VERSION;

/** Remove the vault metadata. Without it and without the password or recovery key, the encrypted database cannot be read. */
export function destroyVaultMeta() { localStorage.removeItem(META_KEY); lock(null); statusCache = null; emit(); }
