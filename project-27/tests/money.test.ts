import { describe, expect, it } from 'vitest';
import { fmtMoney, parseMoney, penceToInput } from '@/lib/money';

describe('money', () => {
  it('parses common inputs to integer pence', () => {
    expect(parseMoney('12.34')).toBe(1234);
    expect(parseMoney('£1,234.50')).toBe(123450);
    expect(parseMoney('-3')).toBe(-300);
    expect(parseMoney('(40.00)')).toBe(-4000);
    expect(parseMoney('12,50')).toBe(1250);
    expect(parseMoney('0.1')).toBe(10);
    expect(parseMoney('19.999')).toBe(2000);
    expect(parseMoney('0.285')).toBe(29);
  });
  it('rejects garbage', () => {
    expect(parseMoney('abc')).toBeNull();
    expect(parseMoney('')).toBeNull();
    expect(parseMoney('1.2.3')).toBeNull();
    expect(parseMoney('.')).toBeNull();
  });
  it('avoids float drift', () => {
    // 0.1 + 0.2 style errors must not exist in pence arithmetic
    expect(parseMoney('0.1')! + parseMoney('0.2')!).toBe(30);
    expect(parseMoney('1000')! + parseMoney('2000')! + parseMoney('500')!).toBe(350000);
  });
  it('formats', () => {
    expect(fmtMoney(350000)).toBe('£3,500.00');
    expect(fmtMoney(-40000)).toBe('-£400.00');
    expect(penceToInput(-40000)).toBe('-400.00');
    expect(penceToInput(5)).toBe('0.05');
  });
});
