import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { BehaviorSubject, catchError, debounceTime, distinctUntilChanged, map, of, switchMap } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { ReasonDialog, ReasonDialogData } from '../../shared/components/reason-dialog';
import { Page } from '../../shared/models/api';
import { Material } from '../../shared/models/material';
import {
  HistoryQuery,
  StockTransaction,
  TRANSACTION_TYPE_LABELS,
} from '../../shared/models/transaction';
import { LookupService } from '../../shared/services/lookup.service';
import { Notify } from '../../shared/services/notify';
import { MaterialService } from '../materials/material.service';
import { FillDepartmentsData, FillDepartmentsDialog } from './fill-departments-dialog';
import { InventoryService } from './inventory.service';
import { ReturnDialog } from './return-dialog';

@Component({
  selector: 'app-history-page',
  imports: [
    DatePipe,
    FormsModule,
    ReactiveFormsModule,
    MatAutocompleteModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatButtonModule,
    MatIconModule,
    MatPaginatorModule,
    MatProgressBarModule,
    MatTooltipModule,
    MatCheckboxModule,
    RouterLink,
  ],
  templateUrl: './history-page.html',
  styleUrl: './history-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HistoryPage {
  private inventory = inject(InventoryService);
  private notify = inject(Notify);
  private dialog = inject(MatDialog);
  private auth = inject(AuthService);

  protected readonly isUser = this.auth.hasRole('USER');
  protected readonly canReverse = this.auth.hasRole('ADMIN');
  protected readonly canReturn = this.auth.hasRole('ADMIN', 'STAFF');
  protected readonly typeLabels = TRANSACTION_TYPE_LABELS;
  // Material filter: search on the server (there are more materials than one page holds).
  private readonly materialService = inject(MaterialService);
  protected readonly materialSearch$ = new BehaviorSubject('');
  protected readonly materialOptions = toSignal(
    this.materialSearch$.pipe(
      debounceTime(300),
      distinctUntilChanged(),
      switchMap((search) =>
        this.materialService.list({ search: search || undefined, limit: 20 }).pipe(
          map((page) => page.items),
          catchError(() => of<Material[]>([])),
        ),
      ),
    ),
    { initialValue: [] },
  );
  protected readonly materialFilter = new FormControl<Material | null>(null);
  protected readonly materialName = (m: Material | null) => (m ? `${m.code} · ${m.name}` : '');

  private readonly lookups = toSignal(inject(LookupService).all().pipe(catchError(() => of(null))));
  protected readonly departments = computed(() => this.lookups()?.departments ?? []);
  // Department filters hold the id; requireSelection keeps it while typing, so filter on the raw text.
  protected readonly requestingText = signal('');
  protected readonly usingText = signal('');
  protected readonly typed = (e: Event) => (e.target as HTMLInputElement).value.trim().toLowerCase();
  protected readonly departmentOptions = (text: string) =>
    this.departments().filter((d) => d.name.toLowerCase().includes(text));
  protected readonly departmentName = (id: string | null) => this.departments().find((d) => d.id === id)?.name ?? '';

  /** Filters the dashboard links to: `?missingDepartment=true`, `?type=OUT&from=YYYY-MM-DD[&to=YYYY-MM-DD]`, `?type=OUT&usingDepartmentId=`. */
  private readonly params = inject(ActivatedRoute).snapshot.queryParamMap;
  protected readonly query = signal<HistoryQuery>({
    page: 1,
    limit: 20,
    missingDepartment: this.params.get('missingDepartment') === 'true' || undefined,
    type: (['IN', 'OUT'] as const).find((t) => t === this.params.get('type')),
    from: this.params.get('from') ?? undefined,
    to: this.params.get('to') ?? undefined,
    usingDepartmentId: this.params.get('usingDepartmentId') ?? undefined,
  });
  private typingTimer?: ReturnType<typeof setTimeout>;
  protected readonly result = signal<Page<StockTransaction> | null>(null);
  protected readonly loading = signal(false);

  protected readonly requestingFilter = new FormControl<string | null>(this.query().requestingDepartmentId ?? null);
  protected readonly usingFilter = new FormControl<string | null>(this.query().usingDepartmentId ?? null);

  constructor() {
    // Picking an option, or leaving the box empty (null), changes the filter.
    this.materialFilter.valueChanges
      .pipe(distinctUntilChanged(), takeUntilDestroyed())
      .subscribe((m) => this.setFilter({ materialId: m?.id }));
    this.requestingFilter.valueChanges
      .pipe(distinctUntilChanged(), takeUntilDestroyed())
      .subscribe((id) => this.setFilter({ requestingDepartmentId: id || undefined }));
    this.usingFilter.valueChanges
      .pipe(distinctUntilChanged(), takeUntilDestroyed())
      .subscribe((id) => this.setFilter({ usingDepartmentId: id || undefined }));
    // displayWith runs only when the value is written: write the dashboard-linked id again once names arrive.
    effect(() => {
      if (!this.lookups()) return;
      for (const c of [this.requestingFilter, this.usingFilter]) c.setValue(c.value, { emitEvent: false });
    });
    this.load();
  }

  protected setFilter(changes: Partial<HistoryQuery>): void {
    this.query.update((q) => ({ ...q, ...changes, page: 1 }));
    this.load();
  }

  /** Free-text filters (S/N, requester name): wait until typing pauses. */
  protected setTyped(key: 'serial' | 'requester', value: string): void {
    clearTimeout(this.typingTimer);
    this.typingTimer = setTimeout(() => this.setFilter({ [key]: value.trim() || undefined }), 300);
  }

  protected clearFilters(): void {
    for (const c of [this.materialFilter, this.requestingFilter, this.usingFilter]) c.setValue(null, { emitEvent: false });
    this.query.set({ page: 1, limit: this.query().limit });
    this.load();
  }

  protected onPage(e: PageEvent): void {
    this.query.update((q) => ({ ...q, page: e.pageIndex + 1, limit: e.pageSize }));
    this.load();
  }

  private load(): void {
    this.loading.set(true);
    this.inventory.history(this.query()).subscribe({
      next: (page) => {
        this.result.set(page);
        this.loading.set(false);
      },
      error: (err: unknown) => {
        this.notify.error(err);
        this.loading.set(false);
      },
    });
  }

  /** D18: quantity of this material already returned against withdrawal t. */
  protected returned(t: StockTransaction, materialId: string): number {
    return t.returns.reduce((sum, r) => sum + (r.items.find((i) => i.materialId === materialId)?.quantity ?? 0), 0);
  }

  protected fullyReturned(t: StockTransaction): boolean {
    return t.items.every((i) => this.returned(t, i.material.id) >= i.quantity);
  }

  protected missingDepartment(t: StockTransaction): boolean {
    return t.type === 'OUT' && !t.reversalOf && (!t.requestingDepartment || !t.usingDepartment);
  }

  protected fillDepartments(txn: StockTransaction): void {
    const data: FillDepartmentsData = { txn, departments: this.lookups()?.departments ?? [] };
    this.dialog
      .open<FillDepartmentsDialog, FillDepartmentsData, StockTransaction>(FillDepartmentsDialog, { data })
      .afterClosed()
      .subscribe((updated) => {
        if (!updated) return;
        this.notify.success(`บันทึกหน่วยงานของ ${updated.referenceNo} แล้ว`);
        this.load();
      });
  }

  protected takeBack(txn: StockTransaction): void {
    this.dialog
      .open<ReturnDialog, StockTransaction, StockTransaction>(ReturnDialog, { data: txn, width: '560px' })
      .afterClosed()
      .subscribe((ret) => {
        if (!ret) return;
        this.notify.success(`บันทึกรับคืนแล้ว (${ret.referenceNo})`);
        this.load();
      });
  }

  protected reverse(txn: StockTransaction): void {
    const data: ReasonDialogData = {
      title: `ยกเลิกรายการ ${txn.referenceNo}`,
      message: `ระบบจะสร้างรายการ${txn.type === 'IN' ? 'เบิกจ่าย' : 'รับเข้า'}กลับด้วยจำนวนเท่าเดิม รายการเดิมจะยังอยู่ในประวัติ`,
      label: 'เหตุผลการยกเลิก',
      confirmText: 'ยืนยันการยกเลิก',
    };
    this.dialog
      .open<ReasonDialog, ReasonDialogData, string>(ReasonDialog, { data, width: '480px' })
      .afterClosed()
      .subscribe((note) => {
        if (!note) return;
        this.inventory.reverse(txn.id, note).subscribe({
          next: (reversal) => {
            this.notify.success(`ยกเลิกรายการแล้ว (${reversal.referenceNo})`);
            this.load();
          },
          error: (err: unknown) => this.notify.error(err),
        });
      });
  }
}
