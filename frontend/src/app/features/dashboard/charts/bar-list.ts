import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { ChartTooltip } from './chart-tooltip';

export interface BarRow {
  id: string;
  name: string;
  /** Number at the bar's end, and what bar lengths are scaled by. */
  total: number;
  /** One for a plain bar; several for a stacked one, drawn left to right with a 2px gap. */
  segments: { value: number; color: string }[];
  /** Tooltip: first line bold, lines split by "\n". */
  tip: string;
}

/** Horizontal bars: name · bar · value, all scaled to the largest total. */
@Component({
  selector: 'app-bar-list',
  imports: [DecimalPipe, ChartTooltip],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (r of bars(); track r.id) {
      <div class="row" [appChartTip]="r.tip">
        <span class="name" [title]="r.name">{{ r.name }}</span>
        <span class="track">
          @for (s of r.segments; track $index) {
            <span class="seg" [style.width.%]="s.width" [style.background]="s.color"></span>
          }
        </span>
        <span class="val">{{ r.total | number }}</span>
      </div>
    } @empty {
      <p class="empty">{{ empty() }}</p>
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 9px; min-width: 0; }
    .row {
      display: grid;
      grid-template-columns: minmax(0, 190px) minmax(0, 1fr) 58px;
      gap: 10px;
      align-items: center;
      font-size: 13px;
      outline: none;
      border-radius: 4px;
    }
    .row:focus-visible { box-shadow: 0 0 0 2px #257de0; }
    .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .track { height: 16px; display: flex; gap: 2px; min-width: 0; }
    .seg { height: 100%; }
    .seg:last-child { border-radius: 0 4px 4px 0; }
    .row:hover .seg { filter: brightness(0.92); }
    .val { text-align: right; font-variant-numeric: tabular-nums; }
    .empty { margin: 24px 0; text-align: center; color: #666666; }
    @media (max-width: 600px) { .row { grid-template-columns: minmax(0, 120px) minmax(0, 1fr) 50px; } }
  `,
})
export class BarList {
  readonly rows = input.required<BarRow[]>();
  readonly empty = input('ไม่มีข้อมูลในช่วงนี้');

  protected readonly bars = computed(() => {
    const max = Math.max(1, ...this.rows().map((r) => r.total));
    return this.rows().map((r) => ({
      ...r,
      segments: r.segments.filter((s) => s.value > 0).map((s) => ({ color: s.color, width: (s.value / max) * 100 })),
    }));
  });
}
