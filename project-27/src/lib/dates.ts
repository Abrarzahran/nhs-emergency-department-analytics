/**
 * Date handling. Rules:
 *  - Calendar dates (invoice date, transaction date) are stored as 'YYYY-MM-DD' strings in Europe/London.
 *  - Instants (event start, createdAt) are stored as ISO-8601 UTC strings.
 *  - All display and day bucketing uses Europe/London, so DST is handled by Intl, not by manual offsets.
 */
export const TZ = 'Europe/London';

const partsFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});

export interface LondonParts { y: number; m: number; d: number; hh: number; mm: number; ss: number }

export function londonParts(date: Date | string | number): LondonParts {
  const d = date instanceof Date ? date : new Date(date);
  const o: Record<string, number> = {};
  for (const p of partsFmt.formatToParts(d)) if (p.type !== 'literal') o[p.type] = Number(p.value);
  return { y: o.year, m: o.month, d: o.day, hh: o.hour, mm: o.minute, ss: o.second };
}

const pad = (n: number, l = 2) => String(n).padStart(l, '0');

/** 'YYYY-MM-DD' for an instant, as seen in London. */
export function dateKey(date: Date | string | number = new Date()): string {
  const p = londonParts(date);
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`;
}
export const today = (): string => dateKey(new Date());

export function parseKey(key: string): { y: number; m: number; d: number } {
  const [y, m, d] = key.split('-').map(Number);
  return { y, m, d };
}
export function isValidDateKey(key: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  const { y, m, d } = parseKey(key);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
/** Pure calendar arithmetic on date keys (no timezone involved). */
export function addDays(key: string, n: number): string {
  const { y, m, d } = parseKey(key);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}
export function addMonths(key: string, n: number): string {
  const { y, m, d } = parseKey(key);
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12), nm = total % 12;
  const last = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
  return `${ny}-${pad(nm + 1)}-${pad(Math.min(d, last))}`;
}
export function diffDays(a: string, b: string): number {
  const pa = parseKey(a), pb = parseKey(b);
  return Math.round((Date.UTC(pb.y, pb.m - 1, pb.d) - Date.UTC(pa.y, pa.m - 1, pa.d)) / 86400000);
}
export const monthKey = (key: string): string => key.slice(0, 7);
export const monthStart = (key: string): string => `${key.slice(0, 7)}-01`;
export function monthEnd(key: string): string {
  const { y, m } = parseKey(key);
  return `${y}-${pad(m)}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}`;
}
export function addMonthKey(mk: string, n: number): string {
  return addMonths(`${mk}-01`, n).slice(0, 7);
}
export function monthsBetween(fromMk: string, toMk: string): string[] {
  const out: string[] = [];
  let cur = fromMk;
  let guard = 0;
  while (cur <= toMk && guard++ < 600) { out.push(cur); cur = addMonthKey(cur, 1); }
  return out;
}
/** 0 = Monday ... 6 = Sunday */
export function weekdayIndex(key: string): number {
  const { y, m, d } = parseKey(key);
  const js = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return (js + 6) % 7;
}
/** Monday of the week containing `key`. */
export function weekStart(key: string = today()): string { return addDays(key, -weekdayIndex(key)); }
export function weekEnd(key: string = today()): string { return addDays(weekStart(key), 6); }
export const weekDays = (ws: string): string[] => Array.from({ length: 7 }, (_, i) => addDays(ws, i));
export const inRange = (k: string, from: string, to: string): boolean => k >= from && k <= to;
export function quarterOf(key: string): { label: string; start: string; end: string } {
  const { y, m } = parseKey(key);
  const q = Math.floor((m - 1) / 3);
  const start = `${y}-${pad(q * 3 + 1)}-01`;
  return { label: `Q${q + 1} ${y}`, start, end: monthEnd(`${y}-${pad(q * 3 + 3)}-01`) };
}

const dFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
const dFmtShort = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' });
const dFmtLong = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const dFmtDay = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });
const mFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', month: 'short', year: '2-digit' });
const mFmtLong = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', month: 'long', year: 'numeric' });
const utcOf = (key: string) => { const { y, m, d } = parseKey(key); return new Date(Date.UTC(y, m - 1, d)); };

/** 13 Dec 2026 */
export const fmtDate = (key: string | null | undefined): string => (key && isValidDateKey(key) ? dFmt.format(utcOf(key)) : '');
export const fmtDateShort = (key: string): string => (isValidDateKey(key) ? dFmtShort.format(utcOf(key)) : '');
export const fmtDateLong = (key: string): string => dFmtLong.format(utcOf(key));
export const fmtDayShort = (key: string): string => dFmtDay.format(utcOf(key));
export const fmtMonth = (mk: string): string => mFmt.format(utcOf(`${mk}-01`));
export const fmtMonthLong = (mk: string): string => mFmtLong.format(utcOf(`${mk}-01`));

const timeFmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export const fmtTime = (iso: string | Date): string => timeFmt.format(typeof iso === 'string' ? new Date(iso) : iso);

/** Relative label for a date key: Today, Tomorrow, In 3 days, 2 days ago. */
export function relDay(key: string, now: string = today()): string {
  const n = diffDays(now, key);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  if (n > 1 && n < 14) return `In ${n} days`;
  if (n < -1 && n > -14) return `${-n} days ago`;
  return fmtDate(key);
}

/** Convert a London wall-clock time to a UTC ISO string, DST-safe. */
export function londonToUtc(key: string, hh: number, mm: number): string {
  const { y, m, d } = parseKey(key);
  // initial guess: treat wall time as UTC, then correct by the London offset at that instant (twice for DST edges)
  let guess = Date.UTC(y, m - 1, d, hh, mm);
  for (let i = 0; i < 2; i++) {
    const p = londonParts(new Date(guess));
    const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.hh, p.mm);
    guess += Date.UTC(y, m - 1, d, hh, mm) - asUtc;
  }
  return new Date(guess).toISOString();
}
export const londonTimeToUtc = (key: string, time: string): string => {
  const [hh, mm] = time.split(':').map(Number);
  return londonToUtc(key, hh || 0, mm || 0);
};
/** 'HH:MM' London time of an instant. */
export const toLondonTime = (iso: string): string => fmtTime(iso);

export function ageOn(birth: string, on: string = today()): number {
  const b = parseKey(birth), o = parseKey(on);
  let a = o.y - b.y;
  if (o.m < b.m || (o.m === b.m && o.d < b.d)) a--;
  return a;
}
export function nextBirthday(birth: string, age: number): string {
  const b = parseKey(birth);
  return `${b.y + age}-${pad(b.m)}-${pad(b.d)}`;
}
/** Years, months, days elapsed between two keys (a <= b). */
export function ymdBetween(a: string, b: string): { y: number; m: number; d: number } {
  const A = parseKey(a), B = parseKey(b);
  let y = B.y - A.y, m = B.m - A.m, d = B.d - A.d;
  if (d < 0) { m--; d += new Date(Date.UTC(B.y, B.m - 1, 0)).getUTCDate(); }
  if (m < 0) { y--; m += 12; }
  return { y, m, d };
}
export function greeting(date: Date = new Date()): string {
  const h = londonParts(date).hh;
  if (h < 5) return 'Late night';
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}
export const nowIso = (): string => new Date().toISOString();
export const uid = (): string => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);
