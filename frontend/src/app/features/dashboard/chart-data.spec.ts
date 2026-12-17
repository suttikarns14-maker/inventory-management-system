import { describe, expect, it } from 'vitest';
import { WithdrawalTrend } from '../../shared/models/dashboard';
import { buckets, foldOther, niceTicks } from './chart-data';

/** `count` months from `start` (YYYY-MM), quantity 1 and count 1 each. */
function months(start: string, count: number): WithdrawalTrend[] {
  const [y, m] = start.split('-').map(Number) as [number, number];
  return Array.from({ length: count }, (_, i) => ({
    month: new Date(Date.UTC(y, m - 1 + i, 1)).toISOString().slice(0, 7),
    quantity: 1,
    count: 1,
  }));
}

describe('trend buckets', () => {
  it('up to 18 months stay monthly', () => {
    const b = buckets(months('2026-01', 12));
    expect(b.unit).toBe('เดือน');
    expect(b.rows).toHaveLength(12);
    expect(b.rows[0]).toMatchObject({ key: '2026-01', quantity: 1, tick: '2569' });
  });
  it('Oct 2023..Dec 2026 (39 months) becomes 13 fiscal quarters', () => {
    const b = buckets(months('2023-10', 39));
    expect(b.unit).toBe('ไตรมาส');
    expect(b.rows).toHaveLength(13);
    expect(b.rows[0]).toMatchObject({ label: 'ไตรมาส 1', tick: 'ปีงบ 2567', quantity: 3, count: 3 });
    expect(b.rows[1]?.tick).toBe('');
    expect(b.rows[12]).toMatchObject({ label: 'ไตรมาส 1', tick: 'ปีงบ 2570', quantity: 3 });
  });
  it('more than 60 months become fiscal years', () => {
    const b = buckets(months('2020-10', 61));
    expect(b.unit).toBe('ปีงบ');
    expect(b.rows.map((r) => r.label)).toEqual(['ปีงบ 2564', 'ปีงบ 2565', 'ปีงบ 2566', 'ปีงบ 2567', 'ปีงบ 2568', 'ปีงบ 2569']);
    expect(b.rows[0]?.quantity).toBe(12);
  });
  it('no months, no rows', () => expect(buckets([]).rows).toEqual([]));
});

describe('axis ticks', () => {
  it('231 -> 0..300 by 100', () => expect(niceTicks(231)).toEqual([0, 100, 200, 300]));
  it('807 -> 0..1000 by 200', () => expect(niceTicks(807)).toEqual([0, 200, 400, 600, 800, 1000]));
  it('0 still has an axis', () => expect(niceTicks(0)).toEqual([0, 1]));
  it('exact top is kept', () => expect(niceTicks(200)).toEqual([0, 50, 100, 150, 200]));
});

describe('fold into "other"', () => {
  const rows = Array.from({ length: 10 }, (_, i) => ({ name: `d${i}`, v: 10 - i }));
  const other = (sum: number, n: number) => ({ name: `อื่น ๆ (${n})`, v: sum });
  it('keeps the first rows and sums the rest', () => {
    const folded = foldOther(rows, 7, (r) => r.v, other);
    expect(folded).toHaveLength(8);
    expect(folded[7]).toEqual({ name: 'อื่น ๆ (3)', v: 3 + 2 + 1 });
    expect(folded[0]).toBe(rows[0]);
  });
  it('leaves short lists alone', () => expect(foldOther(rows.slice(0, 5), 7, (r) => r.v, other)).toHaveLength(5));
  it('one extra row is shown as itself, not as "other"', () => expect(foldOther(rows.slice(0, 8), 7, (r) => r.v, other)).toEqual(rows.slice(0, 8)));
});
