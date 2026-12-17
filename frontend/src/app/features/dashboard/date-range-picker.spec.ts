import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { DateRange, presetRange } from './date-range';
import { DateRangePicker } from './date-range-picker';

const today = '2026-12-17';

async function open() {
  const f = TestBed.createComponent(DateRangePicker);
  f.componentRef.setInput('value', presetRange('all', '2023-10-01', today));
  f.componentRef.setInput('firstDate', '2023-10-01');
  f.componentRef.setInput('today', today);
  const emitted: DateRange[] = [];
  f.componentInstance.valueChange.subscribe((r) => emitted.push(r));
  await f.whenStable();
  (f.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('button.range-btn')!.click();
  await f.whenStable();
  const panel = document.querySelector<HTMLElement>('.range-panel')!;
  return { f, emitted, panel };
}

describe('DateRangePicker', () => {
  it('shows the range as Thai dates with the preset name', async () => {
    const { f } = await open();
    const text = (f.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('1 ต.ค. 2566 – 17 ธ.ค. 2569');
    expect(text).toContain('ทุกปี');
  });

  it('marks the selected preset and emits another one when picked', async () => {
    const { emitted, panel } = await open();
    const rows = [...panel.querySelectorAll<HTMLElement>('[role="option"]')];
    expect(rows.map((r) => r.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false', 'false', 'false', 'false']);
    rows[2]!.click();
    expect(emitted).toEqual([{ from: '2025-10-01', to: '2026-09-30', preset: 'fy-1' }]);
  });

  it('applies a custom range, and refuses one that ends before it starts', async () => {
    const { f, emitted, panel } = await open();
    const [from, to] = [...panel.querySelectorAll<HTMLInputElement>('input[type="date"]')];
    const apply = panel.querySelector<HTMLButtonElement>('button.apply')!;
    from!.value = '2026-03-01';
    from!.dispatchEvent(new Event('input'));
    to!.value = '2026-02-01';
    to!.dispatchEvent(new Event('input'));
    await f.whenStable();
    expect(apply.disabled).toBe(true);
    to!.value = '2026-04-30';
    to!.dispatchEvent(new Event('input'));
    await f.whenStable();
    apply.click();
    expect(emitted).toEqual([{ from: '2026-03-01', to: '2026-04-30', preset: 'custom' }]);
  });
});
