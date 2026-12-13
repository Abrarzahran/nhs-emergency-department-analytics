/** Thin wrappers over the browser's WebCrypto API. No custom primitives: AES-256-GCM, PBKDF2-SHA256, HKDF-SHA256. */
const subtle = () => globalThis.crypto.subtle;
const enc = new TextEncoder(); const dec = new TextDecoder();
const bs = (u: Uint8Array) => u as unknown as BufferSource;

export const randomBytes = (n: number): Uint8Array => globalThis.crypto.getRandomValues(new Uint8Array(n));
export function b64e(u: Uint8Array): string { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); }
export function b64d(s: string): Uint8Array { const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
export const utf8 = (s: string) => enc.encode(s);

/** OWASP 2023 guidance for PBKDF2-HMAC-SHA256. Tests lower it for speed through the `iterations` argument. */
export const DEFAULT_PBKDF2_ITERATIONS = 600_000;

export async function passwordKey(password: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const base = await subtle().importKey('raw', enc.encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return subtle().deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: bs(salt), iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
/** For high-entropy secrets only (recovery key, WebAuthn PRF output). Not for passwords. */
export async function hkdfKey(ikm: Uint8Array, salt: Uint8Array, info: string): Promise<CryptoKey> {
  const base = await subtle().importKey('raw', bs(ikm), 'HKDF', false, ['deriveKey']);
  return subtle().deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: bs(salt), info: enc.encode(info) }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export const newDataKey = (): Promise<CryptoKey> => subtle().generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
export const exportRaw = async (k: CryptoKey) => new Uint8Array(await subtle().exportKey('raw', k));
export const importDataKey = (raw: Uint8Array) => subtle().importKey('raw', bs(raw), { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);

/** Output layout: 12-byte random IV followed by ciphertext and tag. `aad` binds the ciphertext to a context (for example table and id). */
export async function seal(key: CryptoKey, data: Uint8Array, aad?: string): Promise<Uint8Array> {
  const iv = randomBytes(12);
  const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv: bs(iv), additionalData: aad ? bs(enc.encode(aad)) : undefined }, key, bs(data)));
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12); return out;
}
export async function open(key: CryptoKey, sealed: Uint8Array, aad?: string): Promise<Uint8Array> {
  const iv = sealed.slice(0, 12); const ct = sealed.slice(12);
  return new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv: bs(iv), additionalData: aad ? bs(enc.encode(aad)) : undefined }, key, bs(ct)));
}
export const sealJson = (key: CryptoKey, v: unknown, aad?: string) => seal(key, enc.encode(JSON.stringify(v)), aad);
export async function openJson<T = unknown>(key: CryptoKey, sealed: Uint8Array, aad?: string): Promise<T> { return JSON.parse(dec.decode(await open(key, sealed, aad))) as T; }

// ───────────── Password-protected files (encrypted backups) ─────────────
export interface PasswordBox { v: 1; kdf: 'PBKDF2-SHA256'; iter: number; salt: string; data: string }
export async function encryptWithPassword(password: string, plaintext: string, iterations = DEFAULT_PBKDF2_ITERATIONS): Promise<PasswordBox> {
  const salt = randomBytes(16); const key = await passwordKey(password, salt, iterations);
  return { v: 1, kdf: 'PBKDF2-SHA256', iter: iterations, salt: b64e(salt), data: b64e(await seal(key, enc.encode(plaintext), 'p27-file-v1')) };
}
export async function decryptWithPassword(password: string, box: PasswordBox): Promise<string> {
  if (box.v !== 1 || box.kdf !== 'PBKDF2-SHA256' || !(box.iter >= 1000 && box.iter <= 5_000_000)) throw new Error('Unsupported encryption parameters');
  const key = await passwordKey(password, b64d(box.salt), box.iter);
  try { return dec.decode(await open(key, b64d(box.data), 'p27-file-v1')); } catch { throw new Error('Wrong password or damaged file'); }
}

// ───────────── Recovery key encoding (Crockford-style base32, groups of 4) ─────────────
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export function encodeRecoveryKey(bytes: Uint8Array): string {
  let bits = 0, val = 0, out = '';
  for (const b of bytes) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += ALPHABET[(val >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += ALPHABET[(val << (5 - bits)) & 31];
  return out.match(/.{1,4}/g)!.join('-');
}
export function decodeRecoveryKey(text: string): Uint8Array | null {
  const clean = text.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  let bits = 0, val = 0; const out: number[] = [];
  for (const ch of clean) { const i = ALPHABET.indexOf(ch); if (i < 0) return null; val = (val << 5) | i; bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } }
  return out.length === 24 ? new Uint8Array(out) : null;
}
export const newRecoveryBytes = () => randomBytes(24); // 192 bits

/** Rough strength estimate. Length dominates, and the common-password list is intentionally tiny. */
export function passwordProblem(pw: string): string | null {
  if (pw.length < 12) return 'Use at least 12 characters. A passphrase of four or more random words works well.';
  if (/^(.)\1+$/.test(pw)) return 'That is too repetitive.';
  const common = ['password', '123456', 'qwerty', 'letmein', 'iloveyou', 'welcome', 'project27'];
  if (common.some((c) => pw.toLowerCase().includes(c))) return 'That contains a very common password.';
  return null;
}

// ───────────── Synchronous AES-256-GCM for the database layer ─────────────
// IndexedDB transactions auto-commit across async WebCrypto calls, so Dexie middleware needs a synchronous cipher.
// This uses @noble/ciphers (a widely used, MIT-licensed implementation of standard AES-GCM). Same wire format as WebCrypto: IV(12) || ciphertext || tag(16).
import { gcm } from '@noble/ciphers/aes.js';
export function sealSync(rawKey: Uint8Array, data: Uint8Array, aad?: string): Uint8Array {
  const iv = randomBytes(12);
  const ct = gcm(rawKey, iv, aad ? enc.encode(aad) : undefined).encrypt(data);
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12); return out;
}
export function openSync(rawKey: Uint8Array, sealed: Uint8Array, aad?: string): Uint8Array {
  return gcm(rawKey, sealed.subarray(0, 12), aad ? enc.encode(aad) : undefined).decrypt(sealed.subarray(12));
}
export const decodeUtf8 = (u: Uint8Array) => dec.decode(u);
