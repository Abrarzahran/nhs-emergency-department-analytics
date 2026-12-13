import { isValidDateKey } from '@/lib/dates';
import { parseMoney, type Pence } from '@/lib/money';

export interface Mapping { date: number; description: number; amount: number | -1; debit: number | -1; credit: number | -1; reference: number | -1; category: number | -1; dateFormat: 'dmy' | 'ymd' | 'mdy' }
export interface Preset { id: string; label: string; match: (h: string[]) => boolean; build: (h: string[]) => Mapping }
const idx = (h: string[], ...names: string[]) => h.findIndex((x) => names.includes(x.trim().toLowerCase()));

export const PRESETS: Preset[] = [
  {
    id: 'starling', label: 'Starling Bank CSV',
    match: (h) => idx(h, 'counter party') >= 0 && idx(h, 'amount (gbp)') >= 0,
    build: (h) => ({ date: idx(h, 'date'), description: idx(h, 'counter party'), reference: idx(h, 'reference'), amount: idx(h, 'amount (gbp)'), debit: -1, credit: -1, category: idx(h, 'spending category'), dateFormat: 'dmy' }),
  },
  {
    id: 'santander', label: 'Santander CSV',
    match: (h) => idx(h, 'date') >= 0 && idx(h, 'description') >= 0 && (idx(h, 'amount') >= 0 || idx(h, 'money in') >= 0),
    build: (h) => ({ date: idx(h, 'date'), description: idx(h, 'description'), reference: -1, amount: idx(h, 'amount'), debit: idx(h, 'money out'), credit: idx(h, 'money in'), category: -1, dateFormat: 'dmy' }),
  },
  {
    id: 'generic', label: 'Other CSV (map columns manually)',
    match: () => true,
    build: (h) => ({ date: idx(h, 'date', 'transaction date', 'posted'), description: idx(h, 'description', 'details', 'narrative', 'payee', 'memo', 'name'), reference: -1, amount: idx(h, 'amount', 'value'), debit: idx(h, 'debit', 'paid out', 'money out'), credit: idx(h, 'credit', 'paid in', 'money in'), category: -1, dateFormat: 'dmy' }),
  },
];

/** Locate the header row: first row with >= 3 non-empty cells that includes something date-like. Bank exports sometimes have preamble lines. */
export function findHeader(rows: string[][]): number {
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const r = rows[i].map((c) => c.trim().toLowerCase());
    if (r.filter(Boolean).length >= 3 && r.some((c) => c.includes('date'))) return i;
  }
  return 0;
}

export function parseDate(s: string, f: Mapping['dateFormat']): string | null {
  const raw = s.trim(); const t = /^\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}[ T]/.test(raw) ? raw.split(/[ T]/)[0] : raw;
  let m: RegExpMatchArray | null;
  let y: number, mo: number, d: number;
  if ((m = t.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/))) { y = +m[1]; mo = +m[2]; d = +m[3]; }
  else if ((m = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/))) {
    const a = +m[1], b = +m[2]; y = +m[3]; if (y < 100) y += 2000;
    if (f === 'mdy') { mo = a; d = b; } else { d = a; mo = b; }
  } else if ((m = t.match(/^(\d{1,2})\s+([A-Za-z]{3})[a-z]*\s+(\d{4})$/))) {
    const mi = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(m[2].toLowerCase());
    if (mi < 0) return null; d = +m[1]; mo = mi + 1; y = +m[3];
  } else return null;
  const key = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return isValidDateKey(key) ? key : null;
}

export interface ParsedRow { line: number; date: string | null; description: string; amount: Pence | null; category?: string; raw: string[]; error?: string }
export function mapRows(rows: string[][], headerIdx: number, m: Mapping): ParsedRow[] {
  const out: ParsedRow[] = [];
  for (let i = headerIdx + 1; i < rows.length; i++) {
    const r = rows[i];
    const get = (c: number) => (c >= 0 ? (r[c] ?? '').trim() : '');
    const date = m.date >= 0 ? parseDate(get(m.date), m.dateFormat) : null;
    let amount: Pence | null = null;
    if (m.amount >= 0 && get(m.amount) !== '') amount = parseMoney(get(m.amount));
    else if (m.debit >= 0 || m.credit >= 0) {
      const dr = parseMoney(get(m.debit)), cr = parseMoney(get(m.credit));
      if (dr !== null || cr !== null) amount = (cr ?? 0) - Math.abs(dr ?? 0);
    }
    const desc = [get(m.description), get(m.reference)].filter(Boolean).join(' · ');
    const row: ParsedRow = { line: i + 1, date, description: desc, amount, category: get(m.category) || undefined, raw: r };
    if (!date) row.error = 'Unreadable date';
    else if (amount === null) row.error = 'Unreadable amount';
    else if (!desc) row.error = 'Missing description';
    out.push(row);
  }
  return out;
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
/** Deterministic hash. Identical same-day rows get an occurrence index so genuine repeat purchases are kept but re-imports are idempotent. */
export function hashRows(accountId: string, rows: { date: string; amount: Pence; description: string }[]): string[] {
  const seen = new Map<string, number>();
  return rows.map((r) => {
    const base = `${accountId}|${r.date}|${r.amount}|${norm(r.description)}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return `${base}|${n}`;
  });
}
/** FNV-1a: short stable key, enough for local dedupe (not security). */
export function shortHash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}
export function applyRules(description: string, rules: { pattern: string; categoryId: string; disabled?: boolean }[]): string | null {
  const d = description.toLowerCase();
  for (const r of rules) if (r.pattern && r.categoryId && !r.disabled && d.includes(r.pattern.toLowerCase())) return r.categoryId;
  return null;
}
