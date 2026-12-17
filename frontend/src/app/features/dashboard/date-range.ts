/** Dashboard date range: Bangkok calendar days (YYYY-MM-DD), both inclusive. */
export type RangePreset = 'all' | 'fy' | 'fy-1' | '12m' | '90d' | '30d' | 'custom';

export interface DateRange {
  from: string;
  to: string;
  preset: RangePreset;
}

export const RANGE_PRESETS: { id: Exclude<RangePreset, 'custom'>; label: string }[] = [
  { id: 'all', label: 'ทุกปี' },
  { id: 'fy', label: 'ปีงบนี้' },
  { id: 'fy-1', label: 'ปีงบที่แล้ว' },
  { id: '12m', label: '12 เดือนล่าสุด' },
  { id: '90d', label: '90 วันล่าสุด' },
  { id: '30d', label: '30 วันล่าสุด' },
];

const DAY_MS = 86_400_000;
const utc = (date: string) => Date.parse(`${date}T00:00:00Z`);
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Thai fiscal year (B.E.) of a day: it starts on 1 October. */
export function fiscalYearOf(date: string): number {
  const [y, m] = date.split('-').map(Number) as [number, number];
  return y + 543 + (m >= 10 ? 1 : 0);
}

/** First day (YYYY-MM-DD) of fiscal year `fy` (B.E.). */
const fiscalYearStart = (fy: number) => `${fy - 544}-10-01`;

/** The days a preset covers on `today`; "all" starts at the first transaction (today when there is none). */
export function presetRange(id: Exclude<RangePreset, 'custom'>, firstDate: string | null, today: string): DateRange {
  const daysBack = (n: number) => iso(utc(today) - (n - 1) * DAY_MS);
  const fy = fiscalYearOf(today);
  switch (id) {
    case 'all':
      return { from: firstDate ?? today, to: today, preset: id };
    case 'fy':
      return { from: fiscalYearStart(fy), to: today, preset: id };
    case 'fy-1':
      return { from: fiscalYearStart(fy - 1), to: iso(utc(fiscalYearStart(fy)) - DAY_MS), preset: id };
    case '12m': {
      const [y, m, d] = today.split('-').map(Number) as [number, number, number];
      return { from: iso(Date.UTC(y - 1, m - 1, d) + DAY_MS), to: today, preset: id };
    }
    case '90d':
      return { from: daysBack(90), to: today, preset: id };
    case '30d':
      return { from: daysBack(30), to: today, preset: id };
  }
}

/** "1 ต.ค. 2566" */
export function thaiDate(date: string): string {
  return new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(utc(date));
}

/** Name of the range under the dates on the picker button, e.g. "ปีงบนี้ · ปีงบ 2570". */
export function rangeLabel(r: DateRange): string {
  const preset = RANGE_PRESETS.find((p) => p.id === r.preset);
  if (!preset) return 'กำหนดเอง';
  return r.preset === 'fy' || r.preset === 'fy-1' ? `${preset.label} · ปีงบ ${fiscalYearOf(r.from)}` : preset.label;
}
