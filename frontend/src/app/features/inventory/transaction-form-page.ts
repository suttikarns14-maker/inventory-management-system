import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormArray,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { ErrorStateMatcher } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { Router, RouterLink } from '@angular/router';
import { BehaviorSubject, catchError, debounceTime, filter, forkJoin, map, of, startWith, switchMap } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { SignaturePad } from '../../shared/components/signature-pad';
import { Department, LookupItem } from '../../shared/models/lookup';
import { Material } from '../../shared/models/material';
import {
  CreateTransactionInput,
  TRANSACTION_TYPE_LABELS,
  TransactionItemInput,
  TransactionType,
} from '../../shared/models/transaction';
import { UserOption } from '../../shared/models/user';
import { active, LookupService } from '../../shared/services/lookup.service';
import { Notify } from '../../shared/services/notify';
import { apiError, applyServerErrors } from '../../shared/utils/api-error';
import { MaterialService } from '../materials/material.service';
import { InventoryService } from './inventory.service';
import { ReceiptImportDialog } from './receipt-import-dialog';
import { RequestService } from './request.service';

type Line = FormGroup<{
  material: FormControl<Material>;
  /** QUANTITY materials, and every OUT line (the approver picks the serials, D17) */
  quantity: FormControl<number | null>;
  unitPrice: FormControl<number | null>;
  /** SERIAL + IN: one serial per line (named like the API field so server errors land here) */
  serialNumbers: FormControl<string>;
}>;

/** Show field errors as soon as the user types, not only after blur (spec: warn immediately). */
const showWhileTyping: ErrorStateMatcher = {
  isErrorState: (control) => !!control && control.invalid && (control.dirty || control.touched),
};

const positiveInteger = (c: AbstractControl): ValidationErrors | null =>
  c.value === null || c.value === '' || (Number.isInteger(c.value) && c.value >= 1)
    ? null
    : { positiveInteger: true };

/** Serials typed or pasted from Excel / a barcode scanner: one per line (commas and tabs work too). */
export const parseSerials = (text: string): string[] =>
  text
    .split(/[\n\r\t,]+/)
    .map((s) => s.trim())
    .filter(Boolean);

/** Thai fiscal year (B.E.) of today: October starts the next one. */
const currentFiscalYear = () => {
  const d = new Date();
  return d.getFullYear() + 543 + (d.getMonth() >= 9 ? 1 : 0);
};

/** An autocomplete value counts only once an option was picked (requireSelection). */
const picked = (c: AbstractControl): ValidationErrors | null =>
  c.value && typeof c.value === 'object' ? null : { required: true };

@Component({
  selector: 'app-transaction-form-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatButtonToggleModule,
    MatAutocompleteModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatIconModule,
    SignaturePad,
  ],
  templateUrl: './transaction-form-page.html',
  styleUrl: './transaction-form-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransactionFormPage {
  private inventory = inject(InventoryService);
  private materials = inject(MaterialService);
  private requests = inject(RequestService);
  private router = inject(Router);
  private notify = inject(Notify);
  private dialog = inject(MatDialog);
  private auth = inject(AuthService);

  /** USER may only withdraw, always as themselves (spec §1, v2.2 D10). */
  protected readonly isStaff = this.auth.hasRole('ADMIN', 'STAFF');
  protected readonly isAdmin = this.auth.hasRole('ADMIN');
  protected readonly me = this.auth.user;
  protected readonly errorMatcher = showWhileTyping;
  protected readonly saving = signal(false);

  // ---- reference data ----
  private readonly lookups = toSignal(inject(LookupService).all());
  protected readonly allDepartments = computed(() => active(this.lookups()?.departments));
  protected readonly buildings = computed(() => active(this.lookups()?.buildings));
  protected readonly floors = computed(() => this.lookups()?.floors ?? []);
  private readonly userOptions = toSignal(
    this.isStaff ? this.inventory.userOptions().pipe(catchError(() => of<UserOption[]>([]))) : of<UserOption[]>([]),
    { initialValue: [] },
  );

  protected readonly form = new FormGroup({
    type: new FormControl<TransactionType>('OUT', { nonNullable: true }),
    note: new FormControl('', { nonNullable: true, validators: Validators.maxLength(500) }),
    // IN
    fiscalYear: new FormControl<number | null>(currentFiscalYear(), [Validators.min(2500), Validators.max(2700)]),
    projectName: new FormControl('', { nonNullable: true, validators: Validators.maxLength(200) }),
    // OUT
    requester: new FormControl<string | UserOption>('', { nonNullable: true }),
    requestingDepartmentId: new FormControl<string | Department>('', { nonNullable: true }),
    usingDepartmentId: new FormControl<string | Department>('', { nonNullable: true }),
    buildingId: new FormControl<string | LookupItem | null>(''),
    floor: new FormControl('', { nonNullable: true }),
    purpose: new FormControl('', { nonNullable: true, validators: Validators.maxLength(200) }),
    /** OUT: the requester signs (D17) */
    signature: new FormControl('', { nonNullable: true }),
    items: new FormArray<Line>([]),
  });
  protected readonly items = this.form.controls.items;
  protected readonly type = toSignal(this.form.controls.type.valueChanges.pipe(startWith(this.form.controls.type.value)), {
    requireSync: true,
  });
  protected readonly typeLabel = computed(() => TRANSACTION_TYPE_LABELS[this.type()]);

  // Autocomplete filters for the OUT header.
  private textOf = <T>(c: FormControl<string | T>) =>
    toSignal(c.valueChanges.pipe(map((v) => (typeof v === 'string' ? v.trim().toLowerCase() : ''))), { initialValue: '' });
  private readonly requesterText = this.textOf(this.form.controls.requester);
  // requireSelection keeps the control value unchanged while typing, so filter on the raw input text.
  protected readonly requestingText = signal('');
  protected readonly usingText = signal('');
  protected readonly typed = (e: Event) => (e.target as HTMLInputElement).value.trim().toLowerCase();
  protected readonly requesterOptions = computed(() =>
    this.userOptions()
      .filter((u) => `${u.fullName} ${u.username}`.toLowerCase().includes(this.requesterText()))
      .slice(0, 30),
  );
  protected readonly requestingOptions = computed(() => this.filterByName(this.allDepartments(), this.requestingText()));
  protected readonly usingOptions = computed(() => this.filterByName(this.allDepartments(), this.usingText()));
  protected readonly buildingText = signal('');
  protected readonly floorText = signal('');
  protected readonly buildingOptions = computed(() => this.filterByName(this.buildings(), this.buildingText()));
  protected readonly floorOptions = computed(() =>
    this.floors().filter((f) => f.toLowerCase().includes(this.floorText())),
  );
  protected readonly displayUser = (u: UserOption | string | null) => (u && typeof u === 'object' ? u.fullName : (u ?? ''));
  protected readonly displayName = (d: LookupItem | string | null) => (d && typeof d === 'object' ? d.name : (d ?? ''));

  /** Building and floor follow the picked using department (its usual place); both stay editable. */
  protected fillPlace(d: Department): void {
    this.form.patchValue({
      buildingId: this.buildings().find((b) => b.id === d.buildingId) ?? '',
      floor: d.floor ?? '',
    });
  }

  private filterByName<T extends LookupItem>(rows: T[], text: string): T[] {
    return text ? rows.filter((r) => r.name.toLowerCase().includes(text)) : rows;
  }

  // ---- material search ----
  protected readonly picker = new FormControl<string | Material>('', { nonNullable: true });
  private readonly search$ = new BehaviorSubject('');
  protected readonly options = toSignal(
    this.search$.pipe(
      switchMap((search) =>
        this.materials.list({ search: search || undefined, limit: 10 }).pipe(
          map((page) => page.items),
          catchError(() => of<Material[]>([])),
        ),
      ),
    ),
    { initialValue: [] },
  );
  protected readonly blank = () => '';

  constructor() {
    this.picker.valueChanges
      .pipe(
        filter((v): v is string => typeof v === 'string'),
        debounceTime(300),
        takeUntilDestroyed(),
      )
      .subscribe((v) => this.search$.next(v.trim()));

    // Header fields and per-line checks depend on IN/OUT.
    this.form.controls.type.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.applyTypeRules());
    this.applyTypeRules();
  }

  private applyTypeRules(): void {
    const out = this.form.controls.type.value === 'OUT';
    const c = this.form.controls;
    c.requester.setValidators(out && this.isStaff ? [Validators.required] : []);
    c.requestingDepartmentId.setValidators(out ? [picked] : []);
    c.usingDepartmentId.setValidators(out ? [picked] : []);
    c.signature.setValidators(out ? [Validators.required] : []);
    for (const ctrl of [c.requester, c.requestingDepartmentId, c.usingDepartmentId, c.signature]) ctrl.updateValueAndValidity();
    this.items.controls.forEach((line) => this.applyLineRules(line));
  }

  /** Which inputs a line needs: SERIAL + IN → serials; everything else → quantity. */
  private applyLineRules(line: Line): void {
    const serialIn = line.controls.material.value.trackingType === 'SERIAL' && this.form.controls.type.value === 'IN';
    const { quantity, serialNumbers } = line.controls;
    quantity.setValidators(serialIn ? [] : [Validators.required, positiveInteger, this.withinStock]);
    serialNumbers.setValidators(serialIn ? [this.serialList] : []);
    for (const ctrl of [quantity, serialNumbers]) ctrl.updateValueAndValidity();
  }

  protected serialIn(line: Line): boolean {
    return line.controls.material.value.trackingType === 'SERIAL' && this.type() === 'IN';
  }

  /** OUT only: quantity must not exceed the stock known for that line. */
  private withinStock = (c: AbstractControl): ValidationErrors | null => {
    const line = c.parent as Line | null;
    if (!line || this.form.controls.type.value !== 'OUT' || typeof c.value !== 'number') return null;
    const available = line.controls.material.value.currentQuantity;
    return c.value > available ? { exceedsStock: available } : null;
  };

  private serialList = (c: AbstractControl): ValidationErrors | null => {
    const serials = parseSerials(c.value as string);
    if (!serials.length) return { required: true };
    const lower = serials.map((s) => s.toLowerCase());
    const dup = serials.find((s, i) => s !== '-' && lower.indexOf(lower[i]!) !== i);
    if (dup) return { duplicate: dup };
    const bad = serials.find((s) => /\s/.test(s) || s.length > 100);
    return bad ? { invalid: bad } : null;
  };

  protected serialCount(line: Line): number {
    return parseSerials(line.controls.serialNumbers.value).length;
  }

  // ---- lines ----

  protected add(material: Material): void {
    this.picker.setValue('');
    const existing = this.items.controls.findIndex((l) => l.controls.material.value.id === material.id);
    if (existing === -1) {
      const line: Line = new FormGroup({
        material: new FormControl(material, { nonNullable: true }),
        quantity: new FormControl<number | null>(null),
        unitPrice: new FormControl<number | null>(null, Validators.min(0)),
        serialNumbers: new FormControl('', { nonNullable: true }),
      });
      this.items.push(line);
      this.applyLineRules(line);
    }
    // One line per material (spec §4.4): re-selecting jumps to the existing line.
    setTimeout(() => document.getElementById(`line-${material.id}`)?.focus());
  }

  protected remove(index: number): void {
    this.items.removeAt(index);
  }

  protected openImport(): void {
    this.dialog
      .open(ReceiptImportDialog, { width: '960px', maxWidth: '95vw' })
      .afterClosed()
      .subscribe((done) => {
        if (done) this.search$.next(this.search$.value);
      });
  }

  // ---- submit ----

  protected submit(): void {
    if (this.form.invalid || this.items.length === 0) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const note = v.note.trim() || undefined;
    this.saving.set(true);
    const error = (err: unknown) => {
      this.saving.set(false);
      const code = apiError(err)?.code;
      if (code === 'INSUFFICIENT_STOCK' || code === 'UNIT_NOT_AVAILABLE') this.refreshStock();
      if (!applyServerErrors(this.form, err)) this.notify.error(err);
    };

    if (v.type === 'OUT') {
      // D17: a withdrawal is a signed request; stock moves when STAFF/ADMIN approve it.
      const id = (x: string | { id: string }) => (typeof x === 'object' ? x.id : null);
      this.requests
        .create({
          note,
          ...(this.isStaff &&
            (typeof v.requester === 'object' ? { requesterId: v.requester.id } : { requesterName: v.requester.trim() })),
          requestingDepartmentId: id(v.requestingDepartmentId),
          usingDepartmentId: id(v.usingDepartmentId),
          // requireSelection leaves null or '' when nothing was picked.
          buildingId: v.buildingId && typeof v.buildingId === 'object' ? v.buildingId.id : null,
          floor: v.floor || null,
          purpose: v.purpose.trim() || null,
          signature: v.signature,
          items: v.items.map((l) => ({ materialId: l.material.id, quantity: l.quantity! })),
        })
        .subscribe({
          next: (req) => {
            this.saving.set(false);
            this.notify.success(`ส่งคำขอเบิกแล้ว (${req.requestNo}) รออนุมัติ`);
            this.router.navigate(['/inventory/requests']);
          },
          error,
        });
      return;
    }

    const input: CreateTransactionInput = {
      type: 'IN',
      note,
      fiscalYear: v.fiscalYear,
      projectName: v.projectName.trim() || null,
      items: v.items.map((l): TransactionItemInput => {
        const price = l.unitPrice !== null ? { unitPrice: l.unitPrice } : {};
        return l.material.trackingType === 'QUANTITY'
          ? { materialId: l.material.id, quantity: l.quantity!, ...price }
          : { materialId: l.material.id, serialNumbers: parseSerials(l.serialNumbers), ...price };
      }),
    };
    this.inventory.create(input).subscribe({
      next: (txn) => {
        this.saving.set(false);
        this.notify.success(`บันทึกรับเข้าสำเร็จ (${txn.referenceNo})`);
        this.items.clear();
        this.form.controls.note.reset();
        this.search$.next(this.search$.value); // refresh stock shown in the search list
      },
      error,
    });
  }

  /** Stock changed while the form was open: reload every line and re-check. */
  private refreshStock(): void {
    const lines = this.items.controls;
    if (!lines.length) return;
    forkJoin(lines.map((l) => this.materials.get(l.controls.material.value.id))).subscribe((fresh) =>
      fresh.forEach((m, i) => {
        lines[i]!.controls.material.setValue(m);
        lines[i]!.controls.quantity.updateValueAndValidity();
        lines[i]!.controls.quantity.markAsTouched();
      }),
    );
  }
}
