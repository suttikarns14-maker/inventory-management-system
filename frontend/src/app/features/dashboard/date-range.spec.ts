import { describe, expect, it } from 'vitest';
import { presetRange, rangeLabel, thaiDate } from './date-range';

const today = '2026-12-17';

describe('date range presets (Bangkok days, fiscal year starts 1 October)', () => {
  it('"all" runs from the first transaction to today', () =>
    expect(presetRange('all', '2023-10-01', today)).toEqual({ from: '2023-10-01', to: today, preset: 'all' }));
  it('"all" with no data yet is just today', () => expect(presetRange('all', null, today).from).toBe(today));
  it('this fiscal year starts 1 Oct', () => expect(presetRange('fy', null, today)).toEqual({ from: '2026-10-01', to: today, preset: 'fy' }));
  it('last fiscal year is a whole Oct..Sep', () =>
    expect(presetRange('fy-1', null, today)).toEqual({ from: '2025-10-01', to: '2026-09-30', preset: 'fy-1' }));
  it('fiscal year in September is still the old year', () => expect(presetRange('fy', null, '2026-09-30').from).toBe('2025-10-01'));
  it('last 12 months', () => expect(presetRange('12m', null, today).from).toBe('2025-12-18'));
  it('last 90 days include today', () => expect(presetRange('90d', null, today).from).toBe('2026-09-19'));
  it('last 30 days include today', () => expect(presetRange('30d', null, today).from).toBe('2026-11-18'));
});

describe('labels', () => {
  it('Thai short date', () => expect(thaiDate('2023-10-01')).toBe('1 ต.ค. 2566'));
  it('preset label with its fiscal year', () => expect(rangeLabel(presetRange('fy', null, today))).toBe('ปีงบนี้ · ปีงบ 2570'));
  it('custom range label', () => expect(rangeLabel({ from: '2026-01-01', to: '2026-02-01', preset: 'custom' })).toBe('กำหนดเอง'));
});
