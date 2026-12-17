import { CdkConnectedOverlay, CdkOverlayOrigin, ConnectedPosition } from '@angular/cdk/overlay';
import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { bangkokDate } from '../../shared/utils/date';
import { DateRange, presetRange, RANGE_PRESETS, rangeLabel, RangePreset, thaiDate } from './date-range';

/**
 * Looker-style range button: preset rows (✓ on the chosen one), then a custom from–to under a hairline.
 * The dashboard owns the value; this only emits the new range.
 */
@Component({
  selector: 'app-date-range-picker',
  imports: [CdkConnectedOverlay, CdkOverlayOrigin, MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      type="button"
      class="range-btn"
      cdkOverlayOrigin
      #origin="cdkOverlayOrigin"
      aria-haspopup="listbox"
      [attr.aria-expanded]="open()"
      (click)="toggle()"
    >
      <mat-icon>date_range</mat-icon>
      <span class="when">
        <span>{{ dates() }}</span>
        <span class="preset">{{ label() }}</span>
      </span>
      <mat-icon>arrow_drop_down</mat-icon>
    </button>

    <ng-template
      cdkConnectedOverlay
      [cdkConnectedOverlayOrigin]="origin"
      [cdkConnectedOverlayOpen]="open()"
      [cdkConnectedOverlayPositions]="positions"
      (overlayOutsideClick)="open.set(false)"
      (detach)="open.set(false)"
    >
      <div class="range-panel" role="listbox" aria-label="ช่วงข้อมูล">
        @for (p of presets; track p.id) {
          <div
            class="opt"
            role="option"
            tabindex="0"
            [attr.aria-selected]="value().preset === p.id"
            (click)="pick(p.id)"
            (keydown.enter)="pick(p.id)"
          >
            <span class="check">{{ value().preset === p.id ? '✓' : '' }}</span>
            {{ p.label }}
          </div>
        }
        <div class="custom">
          <div class="lbl">กำหนดเอง</div>
          <div class="dates">
            <input
              type="date"
              aria-label="ตั้งแต่วันที่"
              [value]="customFrom()"
              [min]="firstDate() ?? ''"
              [max]="today()"
              (input)="customFrom.set($any($event.target).value)"
            />
            –
            <input
              type="date"
              aria-label="ถึงวันที่"
              [value]="customTo()"
              [min]="firstDate() ?? ''"
              [max]="today()"
              (input)="customTo.set($any($event.target).value)"
            />
          </div>
          <button type="button" class="apply" [disabled]="!customValid()" (click)="applyCustom()">ใช้ช่วงนี้</button>
        </div>
      </div>
    </ng-template>
  `,
  styles: `
    .range-btn {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      min-width: 270px;
      height: 44px;
      padding: 0 10px 0 14px;
      border: 1px solid var(--mat-sys-outline-variant);
      border-radius: 8px;
      background: var(--mat-sys-surface-container-lowest);
      color: var(--mat-sys-on-surface);
      font: inherit;
      cursor: pointer;
      text-align: left;
    }
    .range-btn:hover { border-color: var(--mat-sys-outline); }
    .range-btn mat-icon { color: var(--mat-sys-on-surface-variant); }
    .when { flex: 1; display: flex; flex-direction: column; line-height: 1.25; font-size: 14px; }
    .preset { font-size: 12px; color: var(--mat-sys-on-surface-variant); }
    .range-panel {
      width: 300px;
      margin-top: 4px;
      padding: 6px 0;
      border-radius: 12px;
      background: var(--mat-sys-surface-container-lowest);
      box-shadow: var(--mat-sys-level3);
      font: var(--mat-sys-body-medium);
    }
    .opt { display: flex; align-items: center; gap: 10px; padding: 9px 16px; cursor: pointer; outline: none; }
    .opt:hover, .opt:focus-visible { background: rgba(0, 0, 0, 0.04); }
    .check { width: 16px; font-weight: 700; color: var(--mat-sys-primary); }
    .custom { margin-top: 6px; padding: 10px 16px 8px; border-top: 1px solid var(--mat-sys-outline-variant); }
    .lbl { margin-bottom: 6px; font-size: 12px; color: var(--mat-sys-on-surface-variant); }
    .dates { display: flex; align-items: center; gap: 6px; }
    .dates input {
      flex: 1;
      min-width: 0;
      height: 34px;
      padding: 0 6px;
      border: 1px solid var(--mat-sys-outline-variant);
      border-radius: 6px;
      font: inherit;
      font-size: 13px;
    }
    .apply {
      width: 100%;
      height: 34px;
      margin-top: 8px;
      border: 0;
      border-radius: 17px;
      background: var(--mat-sys-primary);
      color: var(--mat-sys-on-primary);
      font: inherit;
      cursor: pointer;
    }
    .apply:disabled { opacity: 0.4; cursor: default; }
  `,
})
export class DateRangePicker {
  readonly value = input.required<DateRange>();
  readonly firstDate = input<string | null>(null);
  readonly today = input(bangkokDate());
  readonly valueChange = output<DateRange>();

  protected readonly presets = RANGE_PRESETS;
  protected readonly positions: ConnectedPosition[] = [
    { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top' },
    { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top' },
  ];
  protected readonly open = signal(false);
  protected readonly customFrom = signal('');
  protected readonly customTo = signal('');

  protected readonly dates = computed(() => `${thaiDate(this.value().from)} – ${thaiDate(this.value().to)}`);
  protected readonly label = computed(() => rangeLabel(this.value()));
  protected readonly customValid = computed(() => {
    const [f, t] = [this.customFrom(), this.customTo()];
    return /^\d{4}-\d{2}-\d{2}$/.test(f) && /^\d{4}-\d{2}-\d{2}$/.test(t) && f <= t;
  });

  protected toggle(): void {
    if (!this.open()) {
      this.customFrom.set(this.value().from);
      this.customTo.set(this.value().to);
    }
    this.open.update((o) => !o);
  }

  protected pick(id: Exclude<RangePreset, 'custom'>): void {
    this.open.set(false);
    this.valueChange.emit(presetRange(id, this.firstDate(), this.today()));
  }

  protected applyCustom(): void {
    if (!this.customValid()) return;
    this.open.set(false);
    this.valueChange.emit({ from: this.customFrom(), to: this.customTo(), preset: 'custom' });
  }
}
