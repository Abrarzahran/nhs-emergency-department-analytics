import { describe, expect, it } from 'vitest';
import { overlaps, parseIcs, toIcs } from '@/domain/ics';
import type { CalEvent } from '@/db/types';

const sample = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:a1@x\r\nSUMMARY:Lecture\\, AI\r\nDTSTART;TZID=Europe/London:20270112T100000\r\nDTEND;TZID=Europe/London:20270112T120000\r\nLOCATION:Mile End\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nUID:a2@x\r\nSUMMARY:Holiday\r\nDTSTART;VALUE=DATE:20270301\r\nDTEND;VALUE=DATE:20270303\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nUID:a3@x\r\nSUMMARY:Summer\r\nDTSTART:20270701T090000Z\r\nDTEND:20270701T100000Z\r\nRRULE:FREQ=WEEKLY\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nSUMMARY:Broken\r\nEND:VEVENT\r\nEND:VCALENDAR`;
describe('ics', () => {
  it('parses timed, all-day, UTC and flags recurrence and bad events', () => {
    const { events, skipped } = parseIcs(sample);
    expect(skipped).toBe(1); expect(events).toHaveLength(3);
    expect(events[0].title).toBe('Lecture, AI'); expect(events[0].start).toBe('2027-01-12T10:00:00.000Z'); expect(events[0].location).toBe('Mile End');
    expect(events[1].allDay).toBe(true); expect(events[1].startDate).toBe('2027-03-01'); expect(events[1].endDate).toBe('2027-03-02');
    expect(events[2].start).toBe('2027-07-01T09:00:00.000Z'); expect(events[2].recurring).toBe(true);
  });
  it('converts London summer time to UTC', () => {
    const { events } = parseIcs('BEGIN:VEVENT\r\nUID:z\r\nDTSTART;TZID=Europe/London:20270701T100000\r\nEND:VEVENT');
    expect(events[0].start).toBe('2027-07-01T09:00:00.000Z');
  });
  it('round-trips through export', () => {
    const ev = { id: 'i', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z', title: 'Meet; me, now', kind: 'personal', allDay: false, start: '2027-01-12T10:00:00.000Z', end: '2027-01-12T11:00:00.000Z', startDate: '2027-01-12', endDate: '2027-01-12', uid: 'u1', source: 'manual' } as CalEvent;
    const back = parseIcs(toIcs([ev])).events[0];
    expect(back.title).toBe('Meet; me, now'); expect(back.start).toBe(ev.start); expect(back.uid).toBe('u1@project27');
  });
  it('detects overlaps but ignores all-day', () => {
    const a = { start: '2027-01-01T10:00:00Z', end: '2027-01-01T11:00:00Z', allDay: false };
    expect(overlaps(a, { start: '2027-01-01T10:30:00Z', end: '2027-01-01T12:00:00Z', allDay: false })).toBe(true);
    expect(overlaps(a, { start: '2027-01-01T11:00:00Z', end: '2027-01-01T12:00:00Z', allDay: false })).toBe(false);
    expect(overlaps(a, { ...a, allDay: true })).toBe(false);
  });
});
