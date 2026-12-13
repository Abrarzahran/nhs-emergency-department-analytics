/** All money is stored as integer pence (GBP). Never use floats for stored amounts. */
export type Pence = number;

const gbp = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' });
const gbp0 = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', maximumFractionDigits: 0 });
const compact = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', notation: 'compact', maximumFractionDigits: 1 });

export function fmtMoney(p: Pence, opts: { whole?: boolean; sign?: boolean } = {}): string {
  const v = p / 100;
  const s = (opts.whole ? gbp0 : gbp).format(Math.abs(v));
  if (p < 0) return `-${s}`;
  if (opts.sign && p > 0) return `+${s}`;
  return s;
}
export function fmtMoneyCompact(p: Pence): string {
  const s = compact.format(Math.abs(p / 100));
  return p < 0 ? `-${s}` : s;
}

/** Parse user text such as "£1,234.50", "12.5", "-3", "(40.00)" into integer pence. Returns null when invalid. */
export function parseMoney(input: string | number | null | undefined): Pence | null {
  if (input === null || input === undefined) return null;
  if (typeof input === 'number') return Number.isFinite(input) ? Math.round(input * 100) : null;
  let s = input.trim();
  if (!s) return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  s = s.replace(/[£\s]/g, '').replace(/GBP/gi, '');
  if (s.startsWith('-')) { neg = !neg; s = s.slice(1); }
  else if (s.startsWith('+')) s = s.slice(1);
  if (s.endsWith('-')) { neg = !neg; s = s.slice(0, -1); }
  // thousands separators: remove commas when pattern is valid, otherwise treat a lone comma as decimal (e.g. 12,50)
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
  else if (/^\d+,\d{1,2}$/.test(s)) s = s.replace(',', '.');
  if (!/^\d*\.?\d*$/.test(s) || s === '' || s === '.') return null;
  const [whole, frac = ''] = s.split('.');
  if (frac.length > 2) {
    // round half away from zero using integer arithmetic on the digit string
    const base = Number(whole || '0') * 100 + Number((frac + '00').slice(0, 2));
    const round = Number(frac[2]) >= 5 ? 1 : 0;
    const total = base + round;
    return neg ? -total : total;
  }
  const total = Number(whole || '0') * 100 + Number((frac + '00').slice(0, 2));
  if (!Number.isSafeInteger(total)) return null;
  return neg ? -total : total;
}

/** Pence to an editable string like "1234.50" (no symbols). */
export function penceToInput(p: Pence | null | undefined): string {
  if (p === null || p === undefined) return '';
  const abs = Math.abs(p);
  const s = `${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
  return p < 0 ? `-${s}` : s;
}

export const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);
/** Percent of a over b as a plain number; null when b is 0. */
export const pct = (a: number, b: number): number | null => (b === 0 ? null : (a / b) * 100);
export const fmtPct = (v: number | null, digits = 0): string => (v === null || !Number.isFinite(v) ? 'n/a' : `${v.toFixed(digits)}%`);
/** Round pence arithmetic result (e.g. percentages) to integer pence. */
export const roundPence = (x: number): Pence => Math.round(x);
