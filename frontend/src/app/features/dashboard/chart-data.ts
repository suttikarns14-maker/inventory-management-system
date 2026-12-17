import { WithdrawalTrend } from '../../shared/models/dashboard';
import { fiscalYearOf } from './date-range';

/** One bar of the withdrawal trend. */
export interface TrendBucket {
  key: string;
  /** Under the bar, e.g. "ม.ค." or "ไตรมาส 2". */
  label: string;
  /** Second line under the bar where a year starts, e.g. "2569" or "ปีงบ 2570"; '' elsewhere. */
  tick: string;
  /** Tooltip / table name, e.g. "ไตรมาส 2 ปีงบ 2570 (ม.ค. 70 – มี.ค. 70)". */
  full: string;
  quantity: number;
  count: number;
}

export type BucketUnit = 'เดือน' | 'ไตรมาส' | 'ปีงบ';

const MONTHLY_MAX = 18;
const QUARTERLY_MAX = 60;

const monthName = (month: string, opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('th-TH', { ...opts, timeZone: 'UTC' }).format(Date.parse(`${month}-01T00:00:00Z`));

/** Monthly up to 18 months, fiscal quarters up to 60, fiscal years beyond: about 12–20 bars. */
export function buckets(months: WithdrawalTrend[]): { unit: BucketUnit; rows: TrendBucket[] } {
  if (months.length <= MONTHLY_MAX) {
    return {
      unit: 'เดือน',
      rows: months.map((m, i) => ({
        key: m.month,
        label: monthName(m.month, { month: 'short' }),
        tick: i === 0 || m.month.endsWith('-01') ? String(+m.month.slice(0, 4) + 543) : '',
        full: monthName(m.month, { month: 'long', year: 'numeric' }),
        quantity: m.quantity,
        count: m.count,
      })),
    };
  }
  const yearly = months.length > QUARTERLY_MAX;
  const groups = new Map<string, { fy: number; q: number; first: string; last: string; quantity: number; count: number }>();
  for (const m of months) {
    const fy = fiscalYearOf(`${m.month}-01`);
    const q = Math.floor(((+m.month.slice(5, 7) + 2) % 12) / 3) + 1; // October = quarter 1
    const key = yearly ? `${fy}` : `${fy}-Q${q}`;
    const g = groups.get(key) ?? { fy, q, first: m.month, last: m.month, quantity: 0, count: 0 };
    g.last = m.month;
    g.quantity += m.quantity;
    g.count += m.count;
    groups.set(key, g);
  }
  const span = (g: { first: string; last: string }) =>
    `${monthName(g.first, { month: 'short', year: '2-digit' })} – ${monthName(g.last, { month: 'short', year: '2-digit' })}`;
  const rows = [...groups.entries()].map(([key, g], i) => ({
    key,
    label: yearly ? `ปีงบ ${g.fy}` : `ไตรมาส ${g.q}`,
    tick: yearly ? '' : i === 0 || g.q === 1 ? `ปีงบ ${g.fy}` : '',
    full: `${yearly ? `ปีงบ ${g.fy}` : `ไตรมาส ${g.q} ปีงบ ${g.fy}`} (${span(g)})`,
    quantity: g.quantity,
    count: g.count,
  }));
  return { unit: yearly ? 'ปีงบ' : 'ไตรมาส', rows };
}

/**
 * Round axis ticks from 0: the step is 1, 2 or 5 × 10ⁿ giving the interval count nearest `target`
 * (ties go to the larger step), and the last tick is at or above `max`.
 */
export function niceTicks(max: number, target = 4): number[] {
  if (!(max > 0)) return [0, 1];
  const exp = Math.floor(Math.log10(max / target));
  let best = { step: 1, diff: Infinity };
  for (let e = exp - 1; e <= exp + 1; e++) {
    for (const k of [1, 2, 5]) {
      const step = k * 10 ** e;
      if (step < 1) continue; // counts are whole numbers
      const diff = Math.abs(Math.ceil(max / step) - target);
      if (diff < best.diff || (diff === best.diff && step > best.step)) best = { step, diff };
    }
  }
  const n = Math.ceil(max / best.step);
  return Array.from({ length: n + 1 }, (_, i) => i * best.step);
}

/**
 * The first `keep` rows, then one row made by `other(sum, count)` for the rest. A single leftover row
 * is shown as itself: an "other" of one is just a worse label.
 */
export function foldOther<T>(rows: T[], keep: number, value: (r: T) => number, other: (sum: number, n: number) => T): T[] {
  if (rows.length <= keep + 1) return rows;
  const rest = rows.slice(keep);
  return [...rows.slice(0, keep), other(rest.reduce((s, r) => s + value(r), 0), rest.length)];
}
