import { DecimalPipe } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
} from '@angular/core';
import { niceTicks, TrendBucket } from '../chart-data';
import { ChartTooltip } from './chart-tooltip';

const HEIGHT = 250;
const PAD = { left: 44, right: 12, top: 22, bottom: 46 };
const MAX_BAR = 24;
const MAX_LABELS = 18;
/** Room one x label needs ("ไตรมาส 1", "พ.ย."), so labels never overlap on a phone. */
const LABEL_PX = 64;

/** Vertical bars from one baseline (dataviz specs: ≤ 24px, 4px rounded top, value on the highest and last bar only). */
@Component({
  selector: 'app-column-chart',
  imports: [DecimalPipe, ChartTooltip],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (rows().length) {
      <svg [attr.width]="width()" [attr.height]="height" role="img" [attr.aria-label]="ariaLabel()">
        @for (t of ticks(); track t.value) {
          <line [attr.x1]="pad.left" [attr.x2]="width() - pad.right" [attr.y1]="t.y" [attr.y2]="t.y" [class.base]="$first" />
          <text class="axis" [attr.x]="pad.left - 8" [attr.y]="t.y + 4" text-anchor="end">{{ t.value | number }}</text>
        }
        @for (b of bars(); track b.key) {
          <g class="col" [appChartTip]="b.tip">
            <rect class="hit" [attr.x]="b.slotX" [attr.y]="pad.top" [attr.width]="b.slot" [attr.height]="plotHeight" />
            <path class="bar" [attr.d]="b.path" />
            @if (b.showValue) {
              <text class="value" [attr.x]="b.cx" [attr.y]="b.top - 6" text-anchor="middle">{{ b.quantity | number }}</text>
            }
            @if (b.showLabel) {
              <text class="axis xlabel" [attr.x]="b.cx" [attr.y]="height - pad.bottom + 16" text-anchor="middle">{{ b.label }}</text>
            }
            @if (b.tick) {
              <text class="axis" [attr.x]="b.cx" [attr.y]="height - pad.bottom + 31" text-anchor="middle">{{ b.tick }}</text>
            }
          </g>
        }
      </svg>
    } @else {
      <p class="empty">ไม่มีการเบิกในช่วงนี้</p>
    }
  `,
  styles: `
    :host { display: block; min-width: 0; }
    svg { display: block; overflow: visible; }
    line { stroke: #e7e7e7; stroke-width: 1; }
    line.base { stroke: #c2c2c2; }
    text { font: 11px Kanit, system-ui, sans-serif; }
    .axis { fill: #666666; }
    .value { fill: #191919; }
    .hit { fill: transparent; }
    .bar { fill: #257de0; transition: fill 0.12s; }
    .col { outline: none; cursor: default; }
    .col:hover .bar, .col:focus-visible .bar { fill: #1b64be; }
    .empty { margin: 32px 0; text-align: center; color: #666666; }
  `,
})
export class ColumnChart {
  readonly rows = input.required<TrendBucket[]>();
  readonly unit = input('ชิ้น');

  protected readonly height = HEIGHT;
  protected readonly pad = PAD;
  protected readonly plotHeight = HEIGHT - PAD.top - PAD.bottom;
  /** Measured from the host; jsdom (tests) has no layout, so it keeps the fallback. */
  protected readonly width = signal(800);

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      if (typeof ResizeObserver === 'undefined') return;
      const ro = new ResizeObserver(([e]) => e && e.contentRect.width > 0 && this.width.set(Math.floor(e.contentRect.width)));
      ro.observe(host);
      destroyRef.onDestroy(() => ro.disconnect());
    });
  }

  private readonly scale = computed(() => {
    const ticks = niceTicks(Math.max(0, ...this.rows().map((r) => r.quantity)));
    const max = ticks[ticks.length - 1] ?? 1;
    return { ticks, y: (v: number) => PAD.top + this.plotHeight * (1 - v / max) };
  });

  protected readonly ticks = computed(() => {
    const { ticks, y } = this.scale();
    return ticks.map((value) => ({ value, y: y(value) }));
  });

  protected readonly bars = computed(() => {
    const rows = this.rows();
    const { y } = this.scale();
    const slot = (this.width() - PAD.left - PAD.right) / rows.length;
    const bw = Math.min(MAX_BAR, slot * 0.6);
    const base = y(0);
    const highest = rows.reduce((best, r, i) => (r.quantity > (rows[best]?.quantity ?? -1) ? i : best), 0);
    const fit = Math.max(1, Math.min(MAX_LABELS, Math.floor((this.width() - PAD.left - PAD.right) / LABEL_PX)));
    const every = Math.ceil(rows.length / fit);
    return rows.map((r, i) => {
      const cx = PAD.left + slot * (i + 0.5);
      const top = y(r.quantity);
      const h = base - top;
      const rad = Math.min(4, h);
      const l = cx - bw / 2;
      const rr = cx + bw / 2;
      // Square at the baseline, 4px rounded at the data end.
      const path = h > 0 ? `M${l},${base} V${top + rad} Q${l},${top} ${l + rad},${top} H${rr - rad} Q${rr},${top} ${rr},${top + rad} V${base} Z` : '';
      return {
        key: r.key,
        cx,
        top,
        path,
        slot,
        slotX: cx - slot / 2,
        quantity: r.quantity,
        label: r.label,
        tick: r.tick,
        showValue: r.quantity > 0 && (i === highest || i === rows.length - 1),
        showLabel: i % every === 0,
        tip: `${r.full}\nเบิก ${r.quantity.toLocaleString('th-TH')} ${this.unit()} · ${r.count.toLocaleString('th-TH')} ครั้ง`,
      };
    });
  });

  protected readonly ariaLabel = computed(
    () => `กราฟแท่งการเบิก ${this.rows().length} ช่วง สูงสุด ${Math.max(0, ...this.rows().map((r) => r.quantity))} ${this.unit()}`,
  );
}
