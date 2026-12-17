import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

const W = 120;
const H = 28;
const PAD = 4;

/** Tiny trend in a stat tile: muted line, last point as a ringed accent dot. Decorative (the tile states the number). */
@Component({
  selector: 'app-sparkline',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (points(); as p) {
      <svg [attr.width]="w" [attr.height]="h" aria-hidden="true">
        <polyline [attr.points]="p.line" />
        <circle [attr.cx]="p.last[0]" [attr.cy]="p.last[1]" r="4" />
      </svg>
    }
  `,
  styles: `
    svg { display: block; overflow: visible; }
    polyline { fill: none; stroke: #9db3cc; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
    circle { fill: #257de0; stroke: #fff; stroke-width: 2; }
  `,
})
export class Sparkline {
  readonly values = input.required<number[]>();
  protected readonly w = W;
  protected readonly h = H;

  protected readonly points = computed(() => {
    const v = this.values();
    if (!v.length) return null;
    const max = Math.max(1, ...v);
    const xy = v.map((n, i) => [PAD + (v.length > 1 ? (i / (v.length - 1)) * (W - 2 * PAD) : (W - 2 * PAD) / 2), H - PAD - (n / max) * (H - 2 * PAD)] as const);
    return { line: xy.map(([x, y]) => `${x},${y}`).join(' '), last: xy[xy.length - 1]! };
  });
}
