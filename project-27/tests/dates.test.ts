import { describe, expect, it } from 'vitest';
import { addDays, addMonths, ageOn, dateKey, diffDays, londonToUtc, monthEnd, nextBirthday, weekStart, weekdayIndex, quarterOf } from '@/lib/dates';

describe('dates', () => {
  it('handles Europe/London across DST', () => {
    // 2027-03-28 01:30 UTC is 02:30 BST (clocks went forward at 01:00 UTC)
    expect(dateKey('2027-03-28T01:30:00Z')).toBe('2027-03-28');
    // 23:30 UTC on a BST day is already the next London day
    expect(dateKey('2026-07-01T23:30:00Z')).toBe('2026-07-02');
    expect(dateKey('2026-12-01T23:30:00Z')).toBe('2026-12-01');
  });
  it('converts London wall time to UTC', () => {
    expect(londonToUtc('2026-12-13', 9, 0)).toBe('2026-12-13T09:00:00.000Z'); // GMT
    expect(londonToUtc('2026-07-01', 9, 0)).toBe('2026-07-01T08:00:00.000Z'); // BST
    expect(londonToUtc('2027-03-28', 12, 0)).toBe('2027-03-28T11:00:00.000Z');
    expect(londonToUtc('2026-10-25', 12, 0)).toBe('2026-10-25T12:00:00.000Z');
  });
  it('does calendar arithmetic', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(diffDays('2026-12-13', '2031-12-27')).toBe(1840);
    expect(monthEnd('2028-02-10')).toBe('2028-02-29');
  });
  it('weeks start on Monday', () => {
    expect(weekdayIndex('2026-12-13')).toBe(6); // Sunday
    expect(weekStart('2026-12-13')).toBe('2026-12-07');
    expect(weekStart('2026-12-07')).toBe('2026-12-07');
    expect(quarterOf('2026-12-13').label).toBe('Q4 2026');
  });
  it('computes age and birthdays', () => {
    expect(ageOn('2000-12-27', '2026-12-13')).toBe(25);
    expect(ageOn('2000-12-27', '2026-12-27')).toBe(26);
    expect(nextBirthday('2000-12-27', 27)).toBe('2027-12-27');
  });
});
