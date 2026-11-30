import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormArray, FormControl, FormGroup, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { ErrorStateMatcher } from '@angular/material/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatRadioModule } from '@angular/material/radio';
import { Router, RouterLink } from '@angular/router';
import { catchError, forkJoin, map, of } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { SignaturePad } from '../../shared/components/signature-pad';
import { Department, LookupItem } from '../../shared/models/lookup';
import { Material } from '../../shared/models/material';
import { UserOption } from '../../shared/models/user';
import { active, LookupService } from '../../shared/services/lookup.service';
import { Notify } from '../../shared/services/notify';
import { apiError, applyServerErrors } from '../../shared/utils/api-error';
import { MaterialService, materialImageUrl } from '../materials/material.service';
import { CartService } from './cart.service';
import { InventoryService } from './inventory.service';
import { RequestService } from './request.service';

type Line = FormGroup<{
  material: FormControl<Material>;
  quantity: FormControl<number | null>;
}>;

/** Show field errors as soon as the user types, not only after blur (spec: warn immediately). */
const showWhileTyping: ErrorStateMatcher = {
  isErrorState: (control) => !!control && control.invalid && (control.dirty || control.touched),
};

const positiveInteger = (c: AbstractControl): ValidationErrors | null =>
  c.value === null || c.value === '' || (Number.isInteger(c.value) && c.value >= 1) ? null : { positiveInteger: true };

/** Quantity must not exceed the stock known for that line (the server checks again at approval). */
const withinStock = (c: AbstractControl): ValidationErrors | null => {
  const line = c.parent as Line | null;
  if (!line || typeof c.value !== 'number') return null;
  const available = line.controls.material.value.currentQuantity;
  return c.value > available ? { exceedsStock: available } : null;
};

/** An autocomplete value counts only once an option was picked (requireSelection). */
const picked = (c: AbstractControl): ValidationErrors | null =>
  c.value && typeof c.value === 'object' ? null : { required: true };

/** D21: the withdrawal cart; sending it creates one signed request (D17), stock moves on approval. */
@Component({
  selector: 'app-cart-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatAutocompleteModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatIconModule,
    MatRadioModule,
    SignaturePad,
  ],
  templateUrl: './cart-page.html',
  styleUrl: './inventory-form.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CartPage implements OnInit {
  private cart = inject(CartService);
  private materials = inject(MaterialService);
  private requests = inject(RequestService);
  private router = inject(Router);
  private notify = inject(Notify);
  private destroyRef = inject(DestroyRef);
  private auth = inject(AuthService);

  /** USER always withdraws as themselves (spec §1, v2.2 D10). */
  protected readonly isStaff = this.auth.hasRole('ADMIN', 'STAFF');
  protected readonly me = this.auth.user;
  protected readonly errorMatcher = showWhileTyping;
  protected readonly imageUrl = materialImageUrl;
  protected readonly saving = signal(false);
  protected readonly loading = signal(true);

  // ---- reference data ----
  private readonly lookups = toSignal(inject(LookupService).all());
  protected readonly allDepartments = computed(() => active(this.lookups()?.departments));
  protected readonly buildings = computed(() => active(this.lookups()?.buildings));
  protected readonly floors = computed(() => this.lookups()?.floors ?? []);
  private readonly userOptions = toSignal(
    this.isStaff ? inject(InventoryService).userOptions().pipe(catchError(() => of<UserOption[]>([]))) : of<UserOption[]>([]),
    { initialValue: [] },
  );

  protected readonly form = new FormGroup({
    note: new FormControl('', { nonNullable: true, validators: Validators.maxLength(500) }),
    requester: new FormControl<string | UserOption>('', {
      nonNullable: true,
      validators: this.isStaff ? [Validators.required] : [],
    }),
    requestingDepartmentId: new FormControl<string | Department>('', { nonNullable: true, validators: picked }),
    usingDepartmentId: new FormControl<string | Department>('', { nonNullable: true, validators: picked }),
    buildingId: new FormControl<string | LookupItem | null>(''),
    floor: new FormControl('', { nonNullable: true }),
    purpose: new FormControl('', { nonNullable: true, validators: Validators.maxLength(200) }),
    /** D25: true = the sender signs for the requester; asked only when they differ. */
    signedByProxy: new FormControl<boolean | null>(null),
    signature: new FormControl('', { nonNullable: true, validators: Validators.required }),
    items: new FormArray<Line>([]),
  });
  protected readonly items = this.form.controls.items;

  private isSomeoneElse(requester: string | UserOption): boolean {
    return this.isStaff && (typeof requester === 'string' ? !!requester.trim() : requester.id !== this.me()?.id);
  }
  protected readonly onBehalf = toSignal(this.form.controls.requester.valueChanges.pipe(map((v) => this.isSomeoneElse(v))), {
    initialValue: false,
  });

  // Autocomplete filters for the header.
  private readonly requesterText = toSignal(
    this.form.controls.requester.valueChanges.pipe(map((v) => (typeof v === 'string' ? v.trim().toLowerCase() : ''))),
    { initialValue: '' },
  );
  // requireSelection keeps the control value unchanged while typing, so filter on the raw input text.
  protected readonly requestingText = signal('');
  protected readonly usingText = signal('');
  protected readonly buildingText = signal('');
  protected readonly floorText = signal('');
  protected readonly typed = (e: Event) => (e.target as HTMLInputElement).value.trim().toLowerCase();
  protected readonly requesterOptions = computed(() =>
    this.userOptions()
      .filter((u) => `${u.fullName} ${u.username}`.toLowerCase().includes(this.requesterText()))
      .slice(0, 30),
  );
  protected readonly requestingOptions = computed(() => this.filterByName(this.allDepartments(), this.requestingText()));
  protected readonly usingOptions = computed(() => this.filterByName(this.allDepartments(), this.usingText()));
  protected readonly buildingOptions = computed(() => this.filterByName(this.buildings(), this.buildingText()));
  protected readonly floorOptions = computed(() => this.floors().filter((f) => f.toLowerCase().includes(this.floorText())));
  protected readonly displayUser = (u: UserOption | string | null) => (u && typeof u === 'object' ? u.fullName : (u ?? ''));
  protected readonly displayName = (d: LookupItem | string | null) => (d && typeof d === 'object' ? d.name : (d ?? ''));

  private filterByName<T extends LookupItem>(rows: T[], text: string): T[] {
    return text ? rows.filter((r) => r.name.toLowerCase().includes(text)) : rows;
  }

  /** Building and floor follow the picked using department (its usual place); both stay editable. */
  protected fillPlace(d: Department): void {
    this.form.patchValue({
      buildingId: this.buildings().find((b) => b.id === d.buildingId) ?? '',
      floor: d.floor ?? '',
    });
  }

  constructor() {
    // D25: a signature must never end up under another person's name, so start over when either changes.
    const { requester, signedByProxy, signature } = this.form.controls;
    signedByProxy.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => signature.reset());
    requester.valueChanges.pipe(takeUntilDestroyed()).subscribe((v) => {
      signedByProxy.setValidators(this.isSomeoneElse(v) ? Validators.required : null);
      signedByProxy.reset(); // re-validates and clears the signature
    });
  }

  ngOnInit(): void {
    const lines = this.cart.lines();
    if (!lines.length) {
      this.loading.set(false);
      return;
    }
    // Stock may have changed since the materials were picked: check against fresh figures.
    forkJoin(lines.map((l) => this.materials.get(l.material.id).pipe(catchError(() => of(l.material))))).subscribe(
      (fresh) => {
        this.cart.replaceMaterials(fresh);
        for (const l of this.cart.lines()) this.addLine(l.material, l.quantity);
        this.items.markAllAsTouched();
        this.loading.set(false);
      },
    );
  }

  private addLine(material: Material, quantity: number): void {
    const line: Line = new FormGroup({
      material: new FormControl(material, { nonNullable: true }),
      quantity: new FormControl<number | null>(quantity, [Validators.required, positiveInteger, withinStock]),
    });
    line.controls.quantity.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((q) => {
      if (typeof q === 'number' && Number.isInteger(q) && q >= 1) this.cart.setQuantity(material.id, q);
    });
    this.items.push(line);
    line.controls.quantity.updateValueAndValidity();
  }

  protected remove(index: number): void {
    this.cart.remove(this.items.at(index).controls.material.value.id);
    this.items.removeAt(index);
  }

  protected submit(): void {
    if (this.form.invalid || this.items.length === 0) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const id = (x: string | { id: string }) => (typeof x === 'object' ? x.id : null);
    this.saving.set(true);
    this.requests
      .create({
        note: v.note.trim() || undefined,
        ...(this.isStaff &&
          (typeof v.requester === 'object' ? { requesterId: v.requester.id } : { requesterName: v.requester.trim() })),
        requestingDepartmentId: id(v.requestingDepartmentId),
        usingDepartmentId: id(v.usingDepartmentId),
        // requireSelection leaves null or '' when nothing was picked.
        buildingId: v.buildingId && typeof v.buildingId === 'object' ? v.buildingId.id : null,
        floor: v.floor || null,
        purpose: v.purpose.trim() || null,
        signature: v.signature,
        ...(this.onBehalf() && { signedByProxy: v.signedByProxy! }),
        items: v.items.map((l) => ({ materialId: l.material.id, quantity: l.quantity! })),
      })
      .subscribe({
        next: (req) => {
          this.saving.set(false);
          this.cart.clear();
          this.notify.success(`ส่งคำขอเบิกแล้ว (${req.requestNo}) รออนุมัติ`);
          void this.router.navigate(['/inventory/requests']);
        },
        error: (err: unknown) => {
          this.saving.set(false);
          const code = apiError(err)?.code;
          if (code === 'INSUFFICIENT_STOCK' || code === 'UNIT_NOT_AVAILABLE') this.refreshStock();
          if (!applyServerErrors(this.form, err)) this.notify.error(err);
        },
      });
  }

  /** Stock changed while the page was open: reload every line and re-check. */
  private refreshStock(): void {
    const lines = this.items.controls;
    if (!lines.length) return;
    forkJoin(lines.map((l) => this.materials.get(l.controls.material.value.id))).subscribe((fresh) => {
      this.cart.replaceMaterials(fresh);
      fresh.forEach((m, i) => {
        lines[i]!.controls.material.setValue(m);
        lines[i]!.controls.quantity.updateValueAndValidity();
        lines[i]!.controls.quantity.markAsTouched();
      });
    });
  }
}
