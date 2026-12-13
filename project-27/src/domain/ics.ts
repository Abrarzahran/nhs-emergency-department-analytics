import type { CalEvent, EventKind } from '@/db/types';
import { dateKey, londonToUtc, addDays, uid } from '@/lib/dates';

/** Minimal, honest iCalendar support: VEVENT only, no recurrence expansion (RRULE events are imported once and flagged). */
export interface ParsedEvent { uid: string; title: string; allDay: boolean; start: string; end: string; startDate: string; endDate: string; location?: string; notes?: string; recurring: boolean }

function unfold(text: string): string[] {
  const raw = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n'); const out: string[] = [];
  for (const l of raw) { if ((l.startsWith(' ') || l.startsWith('\t')) && out.length) out[out.length - 1] += l.slice(1); else out.push(l); }
  return out;
}
const unesc = (s: string) => s.replace(/\\n/gi, '\n').replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\\\/g, '\\');
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');

interface Stamp { iso: string; key: string; allDay: boolean }
function parseStamp(value: string, params: string): Stamp | null {
  const v = value.trim();
  if (/VALUE=DATE(?!-)/.test(params) || /^\d{8}$/.test(v)) { if (!/^\d{8}$/.test(v)) return null; const key = `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}`; return { iso: londonToUtc(key, 0, 0), key, allDay: true }; }
  const m = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/); if (!m) return null;
  const key = `${m[1]}-${m[2]}-${m[3]}`;
  if (m[7]) { const iso = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0))).toISOString(); return { iso, key: dateKey(iso), allDay: false }; }
  // Floating or TZID=Europe/London: treated as London local time. Other zones are not converted (documented limitation).
  return { iso: londonToUtc(key, +m[4], +m[5]), key, allDay: false };
}

export function parseIcs(text: string): { events: ParsedEvent[]; skipped: number } {
  const lines = unfold(text); const events: ParsedEvent[] = []; let skipped = 0; let cur: Record<string, { v: string; p: string }> | null = null;
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') { cur = {}; continue; }
    if (line === 'END:VEVENT' && cur) {
      const s = cur.DTSTART ? parseStamp(cur.DTSTART.v, cur.DTSTART.p) : null;
      if (!s) { skipped++; cur = null; continue; }
      let e = cur.DTEND ? parseStamp(cur.DTEND.v, cur.DTEND.p) : null;
      if (!e) e = s.allDay ? { iso: londonToUtc(addDays(s.key, 1), 0, 0), key: addDays(s.key, 1), allDay: true } : { ...s };
      const endDate = s.allDay ? addDays(e.key, -1) : e.key; // DTEND is exclusive for all-day
      events.push({ uid: cur.UID?.v ?? uid(), title: unesc(cur.SUMMARY?.v ?? '(No title)'), allDay: s.allDay, start: s.iso, end: e.iso, startDate: s.key, endDate: endDate < s.key ? s.key : endDate, location: cur.LOCATION ? unesc(cur.LOCATION.v) : undefined, notes: cur.DESCRIPTION ? unesc(cur.DESCRIPTION.v) : undefined, recurring: !!cur.RRULE });
      cur = null; continue;
    }
    if (!cur) continue;
    const i = line.indexOf(':'); if (i < 0) continue;
    const head = line.slice(0, i); const [name, ...ps] = head.split(';');
    cur[name.toUpperCase()] ??= { v: line.slice(i + 1), p: ps.join(';').toUpperCase() };
  }
  return { events, skipped };
}

const pad = (n: number) => String(n).padStart(2, '0');
const utcStamp = (iso: string) => { const d = new Date(iso); return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`; };
const fold = (l: string) => { const out: string[] = []; let s = l; while (s.length > 74) { out.push(s.slice(0, 74)); s = ' ' + s.slice(74); } out.push(s); return out.join('\r\n'); };
export function toIcs(events: CalEvent[]): string {
  const out = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//PROJECT 27//Local//EN', 'CALSCALE:GREGORIAN'];
  for (const e of events) {
    out.push('BEGIN:VEVENT', `UID:${e.uid ?? e.id}@project27`, `DTSTAMP:${utcStamp(e.updatedAt)}`);
    if (e.allDay) { out.push(`DTSTART;VALUE=DATE:${e.startDate.replace(/-/g, '')}`, `DTEND;VALUE=DATE:${addDays(e.endDate, 1).replace(/-/g, '')}`); }
    else out.push(`DTSTART:${utcStamp(e.start)}`, `DTEND:${utcStamp(e.end)}`);
    out.push(fold(`SUMMARY:${esc(e.title)}`)); if (e.location) out.push(fold(`LOCATION:${esc(e.location)}`)); if (e.notes) out.push(fold(`DESCRIPTION:${esc(e.notes)}`));
    out.push('END:VEVENT');
  }
  out.push('END:VCALENDAR'); return out.join('\r\n') + '\r\n';
}
export function overlaps(a: { start: string; end: string; allDay: boolean }, b: { start: string; end: string; allDay: boolean }): boolean {
  if (a.allDay || b.allDay) return false;
  return a.start < b.end && b.start < a.end;
}
export const guessKind = (title: string): EventKind => /interview/i.test(title) ? 'interview' : /lecture|seminar|module|exam|msc|qmul/i.test(title) ? 'university' : /exterma|job|survey|treatment/i.test(title) ? 'business' : 'personal';
