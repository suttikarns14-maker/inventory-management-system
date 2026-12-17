
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { ChartTooltip } from './chart-tooltip';
import { MUTED, SERIES } from './palette';

const SIZE = 190;
const C = SIZE / 2;
const OUTER = 80;
const INNER = 54;
/** Half the surface gap between slices, in radians at the outer edge (~2px). */
const GAP = 0.012;

export interface DonutSlice {
  name: string;
  value: number;
  /** Defaults to the slice's slot colour; "อื่น ๆ" passes the muted one. */
  muted?: boolean;
}

/** Part-to-whole ring, ≤ 6 parts (callers fold the rest into "อื่น ๆ"), legend with value and share. */
@Component({
  selector: 'app-donut-chart',
  imports: [ChartTooltip],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (total() > 0) {
      <svg [attr.width]="size" [attr.height]="size" role="img" [attr.aria-label]="ariaLabel()">
        @for (s of arcs(); track s.name) {
          <path class="slice" [attr.d]="s.path" [attr.fill]="s.color" [appChartTip]="s.tip" />
        }
        <text class="center-label" [attr.x]="c" [attr.y]="c - 4" text-anchor="middle">{{ centerLabel() }}</text>
        <text class="center-value" [attr.x]="c" [attr.y]="c + 18" text-anchor="middle">{{ centerValue() }}</text>
      </svg>
      <div class="legend">
        @for (s of arcs(); track s.name) {
          <div class="r">
            <i [style.background]="s.color"></i>
            <span class="name">{{ s.name }}</span>
            <span class="num">{{ s.display }}</span>
            <span class="pct">{{ s.pct }}%</span>
          </div>
        }
      </div>
    } @else {
      <p class="empty">ไม่มีข้อมูล</p>
    }
  `,
  styles: `
    :host { display: grid; grid-template-columns: 190px minmax(0, 1fr); gap: 18px; align-items: center; }
    svg { display: block; }
    .slice { outline: none; transition: opacity 0.12s; }
    .slice:hover, .slice:focus-visible { opacity: 0.85; }
    .center-label { font: 12px Kanit, system-ui, sans-serif; fill: #666666; }
    .center-value { font: 500 18px Kanit, system-ui, sans-serif; fill: #191919; }
    .legend { display: flex; flex-direction: column; gap: 7px; font-size: 13px; min-width: 0; }
    .r { display: grid; grid-template-columns: 14px minmax(0, 1fr) auto 44px; gap: 8px; align-items: center; }
    .r i { width: 10px; height: 10px; border-radius: 3px; }
    .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .num, .pct { text-align: right; font-variant-numeric: tabular-nums; }
    .pct { color: #666666; }
    .empty { grid-column: 1 / -1; margin: 24px 0; text-align: center; color: #666666; }
    @media (max-width: 600px) { :host { grid-template-columns: 1fr; justify-items: center; } .legend { width: 100%; } }
  `,
})
export class DonutChart {
  readonly slices = input.required<DonutSlice[]>();
  readonly centerLabel = input('');
  readonly centerValue = input('');
  /** How a slice's value is written in the legend and tooltip. */
  readonly format = input<(v: number) => string>((v) => v.toLocaleString('th-TH'));

  protected readonly size = SIZE;
  protected readonly c = C;
  protected readonly total = computed(() => this.slices().reduce((s, x) => s + Math.max(0, x.value), 0));

  protected readonly arcs = computed(() => {
    const total = this.total();
    const point = (r: number, a: number) => `${C + r * Math.cos(a)},${C + r * Math.sin(a)}`;
    let a = -Math.PI / 2;
    return this.slices().map((s, i) => {
      const sweep = (Math.max(0, s.value) / total) * Math.PI * 2;
      const a0 = a + GAP;
      const a1 = a + sweep - GAP;
      a += sweep;
      const large = a1 - a0 > Math.PI ? 1 : 0;
      const path =
        a1 > a0
          ? `M${point(OUTER, a0)} A${OUTER},${OUTER} 0 ${large} 1 ${point(OUTER, a1)} L${point(INNER, a1)} A${INNER},${INNER} 0 ${large} 0 ${point(INNER, a0)} Z`
          : '';
      const pct = Math.round((Math.max(0, s.value) / total) * 100);
      const display = this.format()(s.value);
      return {
        name: s.name,
        path,
        color: s.muted ? MUTED : (SERIES[i % SERIES.length] ?? MUTED),
        pct,
        display,
        tip: `${s.name}\n${display} (${pct}%)`,
      };
    });
  });

  protected readonly ariaLabel = computed(() => this.arcs().map((s) => `${s.name} ${s.pct}%`).join(', '));
}
