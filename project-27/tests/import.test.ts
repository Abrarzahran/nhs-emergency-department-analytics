import { describe, expect, it } from 'vitest';
import { parseCsv, toCsv } from '@/domain/csv';
import { findHeader, hashRows, mapRows, parseDate, PRESETS } from '@/domain/bankImport';

describe('csv', () => {
  it('handles quotes, commas, CRLF and BOM', () => {
    const rows = parseCsv('﻿Date,Description,Amount\r\n01/12/2026,"Tesco, Express ""Local""",-12.50\r\n');
    expect(rows[1]).toEqual(['01/12/2026', 'Tesco, Express "Local"', '-12.50']);
  });
  it('neutralises formula injection on export', () => {
    expect(toCsv([['=HYPERLINK("x")', -5, 'ok']])).toContain("'=HYPERLINK");
    expect(toCsv([['-12.5']])).toBe('-12.5');
  });
});
describe('bank import', () => {
  const starling = 'Date,Counter Party,Reference,Type,Amount (GBP),Balance (GBP),Spending Category,Notes\n01/12/2026,Tesco,CARD,FASTER PAYMENT,-12.50,100.00,GROCERIES,\n02/12/2026,Employer,SALARY,FASTER PAYMENT,1500.00,1600.00,INCOME,';
  it('detects Starling and maps rows', () => {
    const rows = parseCsv(starling);
    const h = findHeader(rows);
    const preset = PRESETS.find((p) => p.match(rows[h]))!;
    expect(preset.id).toBe('starling');
    const parsed = mapRows(rows, h, preset.build(rows[h]));
    expect(parsed[0]).toMatchObject({ date: '2026-12-01', amount: -1250 });
    expect(parsed[1].amount).toBe(150000);
  });
  it('maps Santander money in/out columns', () => {
    const rows = parseCsv('Date,Description,Money in,Money out,Balance\n03/12/2026,Rent,,"1,000.00",5\n04/12/2026,Refund,20.00,,25');
    const p = PRESETS.find((x) => x.id === 'santander')!;
    const parsed = mapRows(rows, 0, p.build(rows[0]));
    expect(parsed.map((r) => r.amount)).toEqual([-100000, 2000]);
  });
  it('validates dates', () => {
    expect(parseDate('31/02/2026', 'dmy')).toBeNull();
    expect(parseDate('5 Dec 2026', 'dmy')).toBe('2026-12-05');
    expect(parseDate('12/01/2026', 'mdy')).toBe('2026-12-01');
  });
  it('hashes identical same-day rows distinctly but deterministically', () => {
    const r = [{ date: '2026-12-01', amount: -250, description: 'Costa' }, { date: '2026-12-01', amount: -250, description: 'COSTA ' }];
    const a = hashRows('acc', r), b = hashRows('acc', r);
    expect(a[0]).not.toBe(a[1]);
    expect(a).toEqual(b);
  });
});
