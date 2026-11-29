import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormArray, FormControl, FormGroup, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { ErrorStateMatcher } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';
import {
  BehaviorSubject,
  catchError,
  combineLatest,
  debounceTime,
  distinctUntilChanged,
  map,
  of,
  skip,
  startWith,
  switchMap,
  tap,
} from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { LocationPicker } from '../../shared/components/location-picker';
import { MaterialCard } from '../../shared/components/material-card';
import { LookupService } from '../../shared/services/lookup.service';
import { Page } from '../../shared/models/api';
import { Material } from '../../shared/models/material';
import { CreateTransactionInput, TransactionItemInput } from '../../shared/models/transaction';
import { Notify } from '../../shared/services/notify';
import { applyServerErrors } from '../../shared/utils/api-error';
import { MaterialService, materialImageUrl } from '../materials/material.service';
import { InventoryService } from './inventory.service';
import { ReceiptImportDialog } from './receipt-import-dialog';

type Line = FormGroup<{
  material: FormControl<Material>;
  /** Pieces received (D23: every line, also for per-piece materials). */
  quantity: FormControl<number | null>;
  unitPrice: FormControl<number | null>;
  /** Known serials, optional: pieces without one get a temporary serial (named like the API field). */
  serialNumbers: FormControl<string>;
  /** D23: room the new pieces go to; starts as the material's usual room. */
  storageLocationId: FormControl<string | null>;
}>;

const CARDS_PER_PAGE = 12;

/** Show field errors as soon as the user types, not only after blur (spec: warn immediately). */
const showWhileTyping: ErrorStateMatcher = {
  isErrorState: (control) => !!control && control.invalid && (control.dirty || control.touched),
};

const positiveInteger = (c: AbstractControl): ValidationErrors | null =>
  c.value === null || c.value === '' || (Number.isInteger(c.value) && c.value >= 1) ? null : { positiveInteger: true };

/** Serials typed or pasted from Excel / a barcode scanner: one per line (commas and tabs work too). */
export const parseSerials = (text: string): string[] =>
  text
    .split(/[\n\r\t,]+/)
    .map((s) => s.trim())
    .filter(Boolean);

/** The API caps one line at 1000 pieces. */
const MAX_PIECES = 1000;

/** D23: typed serials, then "-" for every piece still without one (the server makes temporary serials). */
export const serialPayload = (text: string, quantity: number): string[] => {
  const serials = parseSerials(text);
  return [...serials, ...Array<string>(Math.max(quantity - serials.length, 0)).fill('-')];
};

/** Optional serials: no duplicates, no spaces, and not more than the quantity of the line. */
const serialList = (c: AbstractControl): ValidationErrors | null => {
  const serials = parseSerials(c.value as string);
  if (!serials.length) return null;
  const quantity = (c.parent as Line | null)?.controls.quantity.value;
  if (typeof quantity === 'number' && serials.length > quantity) return { tooMany: quantity };
  const lower = serials.map((s) => s.toLowerCase());
  const dup = serials.find((s, i) => s !== '-' && lower.indexOf(lower[i]!) !== i);
  if (dup) return { duplicate: dup };
  const bad = serials.find((s) => /\s/.test(s) || s.length > 100);
  return bad ? { invalid: bad } : null;
};

/** Thai fiscal year (B.E.) of today: October starts the next one. */
const currentFiscalYear = () => {
  const d = new Date();
  return d.getFullYear() + 543 + (d.getMonth() >= 9 ? 1 : 0);
};

/** D21: receiving stock (ADMIN/STAFF), picking materials from photo cards. */
@Component({
  selector: 'app-receive-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatIconModule,
    MatPaginatorModule,
    MatProgressBarModule,
    MaterialCard,
    LocationPicker,
  ],
  templateUrl: './receive-page.html',
  styleUrl: './inventory-form.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReceivePage {
  private inventory = inject(InventoryService);
  private materials = inject(MaterialService);
  private notify = inject(Notify);
  private dialog = inject(MatDialog);

  protected readonly isAdmin = inject(AuthService).hasRole('ADMIN');
  protected readonly errorMatcher = showWhileTyping;
  protected readonly imageUrl = materialImageUrl;
  protected readonly saving = signal(false);
  protected readonly rooms = toSignal(inject(LookupService).all().pipe(map((l) => l.storageLocations)), {
    initialValue: [],
  });

  protected readonly form = new FormGroup({
    note: new FormControl('', { nonNullable: true, validators: Validators.maxLength(500) }),
    fiscalYear: new FormControl<number | null>(currentFiscalYear(), [Validators.min(2500), Validators.max(2700)]),
    projectName: new FormControl('', { nonNullable: true, validators: Validators.maxLength(200) }),
    items: new FormArray<Line>([]),
  });
  protected readonly items = this.form.controls.items;
  /** Ids already in the receipt, to mark their cards. */
  private readonly lineIds = signal<ReadonlySet<string>>(new Set());

  // ---- card picker ----
  protected readonly search = new FormControl('', { nonNullable: true });
  private readonly search$ = this.search.valueChanges.pipe(
    debounceTime(300),
    map((s) => s.trim()),
    startWith(''),
    distinctUntilChanged(),
  );
  private readonly page$ = new BehaviorSubject(1);
  protected readonly pageIndex = toSignal(this.page$.pipe(map((p) => p - 1)), { requireSync: true });
  private readonly reload$ = new BehaviorSubject<void>(undefined);
  protected readonly loading = signal(false);
  protected readonly cards = toSignal(
    combineLatest([this.search$, this.page$, this.reload$]).pipe(
      tap(() => this.loading.set(true)),
      switchMap(([search, page]) =>
        this.materials.list({ search: search || undefined, page, limit: CARDS_PER_PAGE }).pipe(
          catchError(() => of<Page<Material> | null>(null)),
        ),
      ),
      tap(() => this.loading.set(false)),
    ),
    { initialValue: null },
  );
  protected readonly cardsPerPage = CARDS_PER_PAGE;
  protected readonly isPicked = (m: Material) => this.lineIds().has(m.id);

  constructor() {
    // A new search starts again from the first page.
    this.search$.pipe(skip(1), takeUntilDestroyed()).subscribe(() => this.page$.next(1));
    this.items.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.syncIds());
  }

  private syncIds(): void {
    this.lineIds.set(new Set(this.items.controls.map((l) => l.controls.material.value.id)));
  }

  protected onPage(e: PageEvent): void {
    this.page$.next(e.pageIndex + 1);
  }

  // ---- lines ----

  protected add(material: Material): void {
    if (!this.lineIds().has(material.id)) {
      const line: Line = new FormGroup({
        material: new FormControl(material, { nonNullable: true }),
        quantity: new FormControl<number | null>(null, [Validators.required, positiveInteger, Validators.max(MAX_PIECES)]),
        unitPrice: new FormControl<number | null>(null, Validators.min(0)),
        serialNumbers: new FormControl('', { nonNullable: true, validators: serialList }),
        storageLocationId: new FormControl<string | null>(material.storageLocationId),
      });
      // The serial check compares with the quantity, so re-run it when the quantity changes.
      line.controls.quantity.valueChanges.subscribe(() => line.controls.serialNumbers.updateValueAndValidity());
      this.items.push(line);
    }
    // One line per material (spec §4.4): picking it again jumps to its line.
    setTimeout(() => {
      const el = document.getElementById(`line-${material.id}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el?.focus({ preventScroll: true });
    });
  }

  protected remove(index: number): void {
    this.items.removeAt(index);
  }

  protected serialCount(line: Line): number {
    return parseSerials(line.controls.serialNumbers.value).length;
  }

  protected openImport(): void {
    this.dialog
      .open(ReceiptImportDialog, { width: '960px', maxWidth: '95vw' })
      .afterClosed()
      .subscribe((done) => {
        if (done) this.reload$.next();
      });
  }

  // ---- submit ----

  protected submit(): void {
    if (this.form.invalid || this.items.length === 0) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const input: CreateTransactionInput = {
      type: 'IN',
      note: v.note.trim() || undefined,
      fiscalYear: v.fiscalYear,
      projectName: v.projectName.trim() || null,
      items: v.items.map((l): TransactionItemInput => {
        const price = l.unitPrice !== null ? { unitPrice: l.unitPrice } : {};
        return l.material.trackingType === 'QUANTITY'
          ? { materialId: l.material.id, quantity: l.quantity!, ...price }
          : {
              materialId: l.material.id,
              serialNumbers: serialPayload(l.serialNumbers, l.quantity!),
              storageLocationId: l.storageLocationId,
              ...price,
            };
      }),
    };
    this.saving.set(true);
    this.inventory.create(input).subscribe({
      next: (txn) => {
        this.saving.set(false);
        this.notify.success(`บันทึกรับเข้าสำเร็จ (${txn.referenceNo})`);
        this.items.clear();
        this.form.controls.note.reset();
        this.reload$.next(); // refresh the stock shown on the cards
      },
      error: (err: unknown) => {
        this.saving.set(false);
        if (!applyServerErrors(this.form, err)) this.notify.error(err);
      },
    });
  }
}
