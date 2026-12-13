/** Screen lock only. It hides the UI on this device. It does NOT encrypt data stored in the browser. */
const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
export const newSalt = () => hex(crypto.getRandomValues(new Uint8Array(16)).buffer);
export async function hashPasscode(pass: string, salt: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: 150_000 }, key, 256));
}
export async function verifyPasscode(pass: string, salt: string, hash: string) { return (await hashPasscode(pass, salt)) === hash; }
