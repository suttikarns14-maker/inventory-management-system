import { describe, expect, it } from 'vitest';
import { fiscalYear, nextFiscalYear } from './fiscal-year';

describe('fiscal year (B.E., starts 1 October)', () => {
  it('September is still the old year', () => expect(fiscalYear(new Date(2026, 8, 30))).toBe(2569));
  it('1 October starts the new year', () => expect(fiscalYear(new Date(2026, 9, 1))).toBe(2570));
  it('next fiscal year from 29 Nov 2026 is 2571', () => expect(nextFiscalYear(new Date(2026, 10, 29))).toBe(2571));
});
