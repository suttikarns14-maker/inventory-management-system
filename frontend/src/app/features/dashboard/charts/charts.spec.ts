import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { TrendBucket } from '../chart-data';
import { BarList, BarRow } from './bar-list';
import { ColumnChart } from './column-chart';
import { DonutChart } from './donut-chart';
import { Sparkline } from './sparkline';

async function render<T>(type: Type<T>, inputs: Record<string, unknown>): Promise<ComponentFixture<T>> {
  const fixture = TestBed.createComponent(type);
  for (const [k, v] of Object.entries(inputs)) fixture.componentRef.setInput(k, v);
  await fixture.whenStable();
  return fixture;
}
const html = (f: ComponentFixture<unknown>) => (f.nativeElement as HTMLElement).innerHTML;
const bucket = (key: string, quantity: number): TrendBucket => ({ key, label: key, tick: '', full: key, quantity, count: 1 });

describe('ColumnChart', () => {
  it('draws one bar per bucket and labels only the highest and the last', async () => {
    const f = await render(ColumnChart, { rows: [bucket('a', 5), bucket('b', 9), bucket('c', 3)] });
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelectorAll('path.bar')).toHaveLength(3);
    expect([...el.querySelectorAll('text.value')].map((t) => t.textContent?.trim())).toEqual(['9', '3']);
    expect(html(f)).not.toContain('NaN');
  });
  it('says so when there is nothing to draw', async () => {
    const f = await render(ColumnChart, { rows: [] });
    expect((f.nativeElement as HTMLElement).querySelector('.empty')?.textContent).toContain('ไม่มีการเบิกในช่วงนี้');
  });
  it('drops x labels that would not fit on a narrow chart', async () => {
    const rows = Array.from({ length: 13 }, (_, i) => bucket(`ไตรมาส ${i}`, i + 1));
    const f = await render(ColumnChart, { rows });
    (f.componentInstance as unknown as { width: { set(v: number): void } }).width.set(390);
    await f.whenStable();
    const labels = (f.nativeElement as HTMLElement).querySelectorAll('text.xlabel');
    expect(labels.length).toBeGreaterThan(1);
    expect(labels.length).toBeLessThanOrEqual(5);
  });
  it('all-zero buckets still have a finite axis', async () => {
    const f = await render(ColumnChart, { rows: [bucket('a', 0), bucket('b', 0)] });
    expect(html(f)).not.toMatch(/NaN|Infinity/);
  });
});

describe('BarList', () => {
  const row = (id: string, total: number, extra: Partial<BarRow> = {}): BarRow => ({
    id,
    name: id,
    total,
    segments: [{ value: total, color: '#257de0' }],
    tip: id,
    ...extra,
  });
  it('sizes bars against the largest total', async () => {
    const f = await render(BarList, { rows: [row('a', 40), row('b', 10)] });
    const widths = [...(f.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('.seg')].map((s) => s.style.width);
    expect(widths).toEqual(['100%', '25%']);
  });
  it('splits a stacked bar into its segments', async () => {
    const stacked = row('a', 10, { segments: [{ value: 6, color: '#257de0' }, { value: 4, color: '#f47230' }] });
    const f = await render(BarList, { rows: [stacked] });
    expect((f.nativeElement as HTMLElement).querySelectorAll('.seg')).toHaveLength(2);
  });
  it('shows the empty text', async () => {
    const f = await render(BarList, { rows: [], empty: 'ไม่มีข้อมูล' });
    expect((f.nativeElement as HTMLElement).textContent).toContain('ไม่มีข้อมูล');
  });
});

describe('DonutChart', () => {
  it('draws a slice per part and its share in the legend', async () => {
    const f = await render(DonutChart, { slices: [{ name: 'ก', value: 30 }, { name: 'ข', value: 70 }] });
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelectorAll('path.slice')).toHaveLength(2);
    expect(el.textContent).toContain('30%');
    expect(el.textContent).toContain('70%');
    expect(html(f)).not.toContain('NaN');
  });
  it('a single part is a full ring', async () => {
    const f = await render(DonutChart, { slices: [{ name: 'ก', value: 5 }] });
    expect(html(f)).not.toContain('NaN');
    expect((f.nativeElement as HTMLElement).textContent).toContain('100%');
  });
});

describe('Sparkline', () => {
  it('draws a line with a dot on the last point', async () => {
    const f = await render(Sparkline, { values: [1, 4, 2] });
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('polyline')?.getAttribute('points')?.split(' ')).toHaveLength(3);
    expect(el.querySelector('circle')).not.toBeNull();
  });
  it('draws nothing from no values', async () => {
    const f = await render(Sparkline, { values: [] });
    expect((f.nativeElement as HTMLElement).querySelector('polyline')).toBeNull();
  });
});
