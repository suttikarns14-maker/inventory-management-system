import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal, TemplateRef } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { catchError, combineLatest, filter, map, Observable, of, OperatorFunction, startWith, switchMap } from 'rxjs';
import { DepartmentUsage, MaterialBrief, ProcurementRow, TopWithdrawnSort } from '../../shared/models/dashboard';
import { StockTransaction } from '../../shared/models/transaction';
import { Notify } from '../../shared/services/notify';
import { bangkokDate } from '../../shared/utils/date';
import { API } from '../../shared/utils/http';
import { InventoryService } from '../inventory/inventory.service';
import { buckets, foldOther } from './chart-data';
import { BarList, BarRow } from './charts/bar-list';
import { ColumnChart } from './charts/column-chart';
import { DonutChart, DonutSlice } from './charts/donut-chart';
import { MUTED, SERIES } from './charts/palette';
import { Sparkline } from './charts/sparkline';
import { DashboardService } from './dashboard.service';
import { DateRange, fiscalYearOf, presetRange, thaiDate } from './date-range';
import { DateRangePicker } from './date-range-picker';

/** A range-scoped result, tagged with the range it was loaded for (to dim cards while a new range loads). */
interface Scoped<T> {
  range: DateRange;
  data: T;
}

const DEPARTMENTS_SHOWN = 7;
const CATEGORIES_SHOWN = 5;
const OLD_STOCK_YEARS = 3;

@Component({
  selector: 'app-dashboard-page',
  imports: [
    DatePipe,
    DecimalPipe,
    RouterLink,
    MatButtonModule,
    MatButtonToggleModule,
    MatDialogModule,
    MatIconModule,
    BarList,
    ColumnChart,
    DateRangePicker,
    DonutChart,
    Sparkline,
  ],
  templateUrl: './dashboard-page.html',
  styleUrl: './dashboard-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardPage {
  private dashboard = inject(DashboardService);
  private inventory = inject(InventoryService);
  private notify = inject(Notify);
  private dialog = inject(MatDialog);

  /** Shows the error and lets the widget render its empty state instead of breaking the page. */
  private safe<T, F>(fallback: F): OperatorFunction<T, T | F> {
    return catchError(() => {
      this.notify.error('โหลดข้อมูลบางส่วนของหน้านี้ไม่สำเร็จ');
      return of(fallback);
    });
  }

  protected readonly today = bangkokDate();
  protected readonly thaiDate = thaiDate;
  /** Same-origin link: the session cookie goes along, the browser saves the file. */
  protected readonly exportUrl = `${API}/dashboard/export`;

  // ---- date range ("ทุกปี" once we know where the data starts) ----
  protected readonly dataRange = toSignal(this.dashboard.dataRange().pipe(this.safe({ firstDate: null })), {
    initialValue: undefined,
  });
  protected readonly range = linkedSignal<{ firstDate: string | null } | undefined, DateRange | null>({
    source: this.dataRange,
    computation: (dr, previous) => previous?.value ?? (dr ? presetRange('all', dr.firstDate, this.today) : null),
  });
  private readonly range$ = toObservable(this.range).pipe(filter((r): r is DateRange => r !== null));
  protected readonly rangeText = computed(() => {
    const r = this.range();
    return r ? `${thaiDate(r.from)} – ${thaiDate(r.to)}` : '';
  });

  /** Loads `load(range)` for every range; keeps the previous result on screen until the new one arrives. */
  private scoped<T>(load: (r: DateRange) => Observable<T>, fallback: T) {
    return toSignal(this.range$.pipe(switchMap((range) => load(range).pipe(this.safe(fallback), map((data) => ({ range, data }))))), {
      initialValue: undefined,
    });
  }
  /** True while the card shows an older range than the one picked. */
  protected stale(s: Scoped<unknown> | undefined): boolean {
    return !!s && s.range !== this.range();
  }

  // ---- current state (not range-scoped) ----
  protected readonly summary = toSignal(this.dashboard.summary().pipe(this.safe(null)), { initialValue: undefined });
  protected readonly reorder = toSignal(this.dashboard.reorderSuggestions().pipe(this.safe([])), { initialValue: undefined });
  protected readonly locations = toSignal(this.dashboard.byLocation().pipe(this.safe([])), { initialValue: undefined });
  private readonly neverUsed = toSignal(this.dashboard.unused(null).pipe(this.safe([])), { initialValue: undefined });
  protected readonly neverUsedValue = computed(() => (this.neverUsed() ?? []).reduce((sum, u) => sum + u.value, 0));
  /** Shown in the data-quality card; same value as the back-end's IMPORT_DEFAULT_MIN_STOCK. */
  protected readonly defaultMinStock = 5;
  protected readonly currentFiscalYear = fiscalYearOf(this.today);

  protected readonly categorySlices = computed<DonutSlice[]>(() => {
    const rows = [...(this.summary()?.valueByCategory ?? [])].filter((c) => c.value > 0);
    return foldOther<DonutSlice>(
      rows.map((c) => ({ name: c.name, value: c.value })),
      CATEGORIES_SHOWN,
      (c) => c.value,
      (sum, n) => ({ name: `อื่น ๆ (${n} หมวด)`, value: sum, muted: true }),
    );
  });

  protected readonly locationRows = computed<BarRow[]>(() =>
    (this.locations() ?? []).map((l) => ({
      id: l.id ?? 'none',
      name: l.name ?? 'ไม่ระบุที่เก็บ',
      total: l.quantity,
      segments: [{ value: l.quantity, color: l.id ? SERIES[0] : MUTED }],
      tip: `${l.name ?? 'ไม่ระบุที่เก็บ'}\n${this.n(l.quantity)} ชิ้น · ${this.n(l.materials)} วัสดุ\nมูลค่า ${this.n(Math.round(l.value))} บาท`,
    })),
  );

  // ---- in the chosen range ----
  private readonly trendScoped = this.scoped((r) => this.dashboard.withdrawalTrend(r), []);
  protected readonly trendStale = computed(() => this.stale(this.trendScoped()));
  protected readonly trend = computed(() => buckets(this.trendScoped()?.data ?? []));
  protected readonly trendLoaded = computed(() => this.trendScoped() !== undefined);
  protected readonly withdrawalCount = computed(() => (this.trendScoped()?.data ?? []).reduce((s, m) => s + m.count, 0));
  protected readonly withdrawalQty = computed(() => (this.trendScoped()?.data ?? []).reduce((s, m) => s + m.quantity, 0));
  protected readonly sparkValues = computed(() => this.trend().rows.map((r) => r.quantity));

  protected readonly topSort = signal<TopWithdrawnSort>('quantity');
  private readonly topScoped = toSignal(
    combineLatest([this.range$, toObservable(this.topSort)]).pipe(
      switchMap(([range, sortBy]) =>
        this.dashboard.topWithdrawn({ from: range.from, to: range.to, sortBy, limit: 10 }).pipe(
          this.safe([]),
          map((data) => ({ range, data })),
        ),
      ),
    ),
    { initialValue: undefined },
  );
  protected readonly topStale = computed(() => this.stale(this.topScoped()));
  protected readonly top = computed(() => this.topScoped()?.data);
  protected readonly topRows = computed<BarRow[]>(() =>
    (this.top() ?? []).map((t) => {
      const value = this.topSort() === 'count' ? t.withdrawalCount : t.totalQuantity;
      return {
        id: t.id,
        name: t.name,
        total: value,
        segments: [{ value, color: SERIES[0] }],
        tip: `${t.name}\n${this.detail(t)}\nเบิก ${this.n(t.totalQuantity)} ${t.unit} · ${this.n(t.withdrawalCount)} ครั้ง`,
      };
    }),
  );

  private readonly departmentsScoped = this.scoped((r) => this.dashboard.byDepartment(r), [] as DepartmentUsage[]);
  protected readonly departmentsStale = computed(() => this.stale(this.departmentsScoped()));
  protected readonly departments = computed(() => this.departmentsScoped()?.data);
  protected readonly departmentRows = computed<BarRow[]>(() => {
    const rows = (this.departments() ?? []).map<BarRow>((d) => ({
      id: d.id ?? 'none',
      name: d.name ?? 'ไม่ระบุหน่วยงาน',
      total: d.quantity,
      segments: [{ value: d.quantity, color: d.id ? SERIES[0] : MUTED }],
      tip: `${d.name ?? 'ไม่ระบุหน่วยงาน'}\n${this.n(d.quantity)} ชิ้น · ${this.n(d.withdrawalCount)} ครั้ง\nมูลค่า ${this.n(Math.round(d.value))} บาท`,
    }));
    return foldOther(rows, DEPARTMENTS_SHOWN, (r) => r.total, (sum, n) => ({
      id: 'other',
      name: `อื่น ๆ (${n} หน่วยงาน)`,
      total: sum,
      segments: [{ value: sum, color: MUTED }],
      tip: `อื่น ๆ ${n} หน่วยงาน\n${this.n(sum)} ชิ้น · ดูทั้งหมดในตาราง`,
    }));
  });

  private readonly recentScoped = this.scoped(
    (r) =>
      this.inventory.history({ type: 'OUT', limit: 10, from: r.from, to: r.to }).pipe(
        // A cancelled receipt is also an OUT; it is not a withdrawal.
        map((p) => p.items.filter((t) => !t.reversalOf)),
      ),
    [] as StockTransaction[],
  );
  protected readonly recent = computed(() => this.recentScoped()?.data);

  /** Purchases of the fiscal years the range touches (rows per year + project, for the table). */
  private readonly procurementAll = toSignal(this.dashboard.procurement().pipe(this.safe([])), { initialValue: undefined });
  protected readonly procurement = computed(() => {
    const rows = this.procurementAll();
    const r = this.range();
    if (!rows || !r) return rows;
    const [first, last] = [fiscalYearOf(r.from), fiscalYearOf(r.to)];
    return rows.filter((p) => p.fiscalYear >= first && p.fiscalYear <= last);
  });
  /** One stacked bar per fiscal year: withdrawn (slot 1) then still in stock (slot 2). */
  protected readonly procurementRows = computed<BarRow[]>(() => {
    const years = new Map<number, { received: number; remaining: number; value: number }>();
    for (const p of this.procurement() ?? []) {
      const y = years.get(p.fiscalYear) ?? { received: 0, remaining: 0, value: 0 };
      y.received += p.receivedQty;
      y.remaining += p.remainingQty;
      y.value += p.receivedValue;
      years.set(p.fiscalYear, y);
    }
    return [...years.entries()]
      .sort(([a], [b]) => a - b)
      .map(([fy, y]) => {
        const age = this.currentFiscalYear - fy;
        const old = age >= OLD_STOCK_YEARS && y.remaining > 0;
        const used = y.received - y.remaining;
        return {
          id: String(fy),
          name: `ปีงบ ${fy}${old ? ' ⚠' : ''}`,
          total: y.received,
          segments: [
            { value: used, color: SERIES[0] },
            { value: y.remaining, color: SERIES[1] },
          ],
          tip: `ปีงบ ${fy} · อายุ ${age < 1 ? 'ปีนี้' : `${age} ปี`}\nรับเข้า ${this.n(y.received)} ชิ้น (${this.n(Math.round(y.value))} บาท)\nเบิกไปแล้ว ${this.n(used)} · เหลือ ${this.n(y.remaining)} ชิ้น`,
        };
      });
  });

  protected usedPercent(p: ProcurementRow): number {
    return p.receivedQty ? Math.round(((p.receivedQty - p.remainingQty) / p.receivedQty) * 100) : 0;
  }

  /** History page filters for withdrawals in the chosen range. */
  protected readonly historyParams = computed(() => {
    const r = this.range();
    return r ? { type: 'OUT', from: r.from, to: r.to } : { type: 'OUT' };
  });
  protected departmentHistoryParams(usingDepartmentId: string) {
    return { ...this.historyParams(), usingDepartmentId };
  }

  // ---- dialogs (tables behind the charts) ----
  protected openTable(template: TemplateRef<unknown>): void {
    this.dialog.open(template, { width: '880px', maxWidth: '95vw', maxHeight: '88vh', autoFocus: 'dialog' });
  }

  /** Not-withdrawn list in its dialog: never (null), or idle for more than 90 / 180 days. */
  protected readonly unusedDays = signal<number | null>(null);
  protected readonly unused = toSignal(
    toObservable(this.unusedDays).pipe(switchMap((days) => this.dashboard.unused(days).pipe(this.safe([]), startWith(undefined)))),
    { initialValue: undefined },
  );
  protected readonly unusedValue = computed(() => (this.unused() ?? []).reduce((sum, u) => sum + u.value, 0));

  /** Location row unfolded in its dialog (its id, or null for "no location"); undefined = none. */
  protected readonly openLocation = signal<string | null | undefined>(undefined);
  protected readonly locationMaterials = toSignal(
    toObservable(this.openLocation).pipe(
      switchMap((id) =>
        id === undefined
          ? of(undefined)
          : // startWith: don't show the previous location's list under the new row while loading
            this.dashboard.locationMaterials(id).pipe(this.safe([]), startWith(undefined)),
      ),
    ),
    { initialValue: undefined },
  );
  protected toggleLocation(id: string | null): void {
    this.openLocation.update((open) => (open === id ? undefined : id));
  }

  // ---- formatting ----
  protected n(v: number): string {
    return v.toLocaleString('th-TH');
  }
  /** 3,596,000 -> "3.60 ล้าน"; below a million in full. */
  protected baht(v: number): string {
    return v >= 1_000_000 ? `${(v / 1_000_000).toFixed(2)} ล้าน` : Math.round(v).toLocaleString('th-TH');
  }
  protected readonly bahtFormat = (v: number) => this.baht(v);

  /** "CODE · brand · model": same-named materials are told apart by brand and model. */
  protected detail(m: MaterialBrief): string {
    return [m.code, m.brand, m.model].filter((x) => x && x !== '-').join(' · ');
  }

  protected itemsText(t: StockTransaction): string {
    return t.items.map((i) => `${i.material.name} ${i.quantity} ${i.material.unit}`).join(', ');
  }
}
