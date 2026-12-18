import { ChangeDetectionStrategy, Component, computed, effect, inject, input, OnInit, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { Router, RouterLink } from '@angular/router';
import { catchError, of, switchMap } from 'rxjs';
import { Material, MaterialInput } from '../../shared/models/material';
import { active, LookupService } from '../../shared/services/lookup.service';
import { CategoryService } from '../../shared/services/category.service';
import { Notify } from '../../shared/services/notify';
import { applyServerErrors } from '../../shared/utils/api-error';
import { MaterialService } from './material.service';

@Component({
  selector: 'app-material-form-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatAutocompleteModule,
    MatButtonModule,
    MatCheckboxModule,
    MatIconModule,
    MatProgressBarModule,
  ],
  template: `
    <div class="page-header">
      <a mat-icon-button routerLink="/materials" aria-label="กลับ"><mat-icon>arrow_back</mat-icon></a>
      <h1>{{ id() ? 'แก้ไขวัสดุ' : 'เพิ่มวัสดุ' }}</h1>
    </div>

    <form class="card" [formGroup]="form" (ngSubmit)="save()">
      @if (loading()) {
        <mat-progress-bar mode="indeterminate" />
      }

      <div class="form-grid">
        @if (id()) {
          <!-- D6: ADMIN may correct a SKU; new materials are numbered by the server (D23). -->
          <mat-form-field>
            <mat-label>SKU</mat-label>
            <input matInput formControlName="code" />
            @if (form.controls.code.hasError('server')) {
              <mat-error>{{ form.controls.code.getError('server') }}</mat-error>
            } @else {
              <mat-error>กรุณากรอก SKU</mat-error>
            }
          </mat-form-field>
        }

        <mat-form-field>
          <mat-label>ชื่อวัสดุ</mat-label>
          <input matInput formControlName="name" />
          <mat-error>{{ form.controls.name.getError('server') ?? 'กรุณากรอกชื่อวัสดุ' }}</mat-error>
        </mat-form-field>

        <mat-form-field>
          <mat-label>ยี่ห้อ</mat-label>
          <input matInput formControlName="brand" />
        </mat-form-field>

        <mat-form-field>
          <mat-label>รุ่น</mat-label>
          <input matInput formControlName="model" />
        </mat-form-field>

        <mat-form-field>
          <mat-label>หมวดหมู่</mat-label>
          <mat-select formControlName="categoryId">
            @for (c of categories(); track c.id) {
              <mat-option [value]="c.id">{{ c.name }}</mat-option>
            }
          </mat-select>
          @if (!id() && form.controls.categoryId.value) {
            @if (nextSku(); as sku) {
              <mat-hint>SKU จะเป็น <strong>{{ sku }}</strong></mat-hint>
            } @else if (nextSku() === null) {
              <mat-hint class="text-danger">หมวดนี้ยังไม่มีรหัสขึ้นต้น SKU ให้ ADMIN ตั้งที่หน้าหมวดหมู่วัสดุก่อน</mat-hint>
            }
          }
          <mat-error>{{ form.controls.categoryId.getError('server') ?? 'กรุณาเลือกหมวดหมู่' }}</mat-error>
        </mat-form-field>

        <mat-form-field>
          <mat-label>หน่วยนับ</mat-label>
          <input matInput formControlName="unit" placeholder="เช่น ชิ้น, กล่อง, รีม" />
          <mat-error>{{ form.controls.unit.getError('server') ?? 'กรุณากรอกหน่วยนับ' }}</mat-error>
        </mat-form-field>

        <mat-form-field>
          <mat-label>จุดสั่งซื้อ (สต็อกขั้นต่ำ)</mat-label>
          <input matInput type="number" min="0" step="1" formControlName="minStock" />
          <mat-hint>เตือนสต็อกต่ำเมื่อคงเหลือน้อยกว่าหรือเท่ากับค่านี้</mat-hint>
          <mat-error>
            {{ form.controls.minStock.getError('server') ?? 'ต้องเป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป' }}
          </mat-error>
        </mat-form-field>

        <mat-form-field>
          <mat-label>สถานที่เก็บของ</mat-label>
          <input
            matInput
            formControlName="storageLocationId"
            [matAutocomplete]="locationAuto"
            (input)="locationText.set(typed($event))"
            placeholder="ไม่ระบุ"
          />
          <mat-autocomplete
            #locationAuto="matAutocomplete"
            [displayWith]="locationName"
            requireSelection
            (optionSelected)="locationText.set('')"
          >
            @for (s of locationOptions(); track s.id) {
              <mat-option [value]="s.id">{{ s.name }}</mat-option>
            }
          </mat-autocomplete>
        </mat-form-field>

        @if (id()) {
          <!-- D30: still listed and usable, but no stock alerts or reorder suggestions. -->
          <div class="span-all">
            <mat-checkbox formControlName="discontinued">เลิกสั่งซื้อ (ไม่ซื้อเพิ่มแล้ว)</mat-checkbox>
            <div class="muted discontinued-hint">
              วัสดุยังอยู่ในรายการ รับเข้าและเบิกได้ตามปกติ แต่ไม่แจ้งเตือนสต็อกต่ำ/หมดสต็อก และไม่อยู่ในรายการควรสั่งซื้อ
            </div>
          </div>
          @if (material(); as m) {
            <div class="stock-note span-all muted">
              <mat-icon>info</mat-icon>
              คงเหลือปัจจุบัน {{ m.currentQuantity }} {{ m.unit }} ·
              ยอดคงเหลือเปลี่ยนได้ผ่านการรับเข้าหรือเบิกจ่ายเท่านั้น
            </div>
          }
        } @else {
          <div class="stock-note span-all muted">
            <mat-icon>info</mat-icon>
            วัสดุใหม่เริ่มที่ยอด 0 ให้บันทึกยอดเริ่มต้นผ่านหน้า "รับเข้า" · ทุกชิ้นมี S/N (ไม่ใส่ ระบบสร้าง S/N ชั่วคราวให้)
          </div>
        }
      </div>

      <div class="actions">
        <a mat-button routerLink="/materials">ยกเลิก</a>
        <button mat-flat-button type="submit" [disabled]="saving() || loading()">
          {{ saving() ? 'กำลังบันทึก...' : 'บันทึก' }}
        </button>
      </div>
    </form>
  `,
  styles: `
    .stock-note {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .discontinued-hint {
      margin-left: 40px;
      font-size: 0.875rem;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MaterialFormPage implements OnInit {
  /** Bound from the `:id` route param; absent on /materials/new. */
  readonly id = input<string>();

  private materials = inject(MaterialService);
  private router = inject(Router);
  private notify = inject(Notify);

  protected readonly categories = toSignal(inject(CategoryService).list(), { initialValue: [] });
  private readonly lookups = toSignal(inject(LookupService).all());
  protected readonly storageLocations = computed(() => active(this.lookups()?.storageLocations));
  // The control holds the id; typing filters on the raw input text (requireSelection).
  protected readonly locationText = signal('');
  protected readonly typed = (e: Event) => (e.target as HTMLInputElement).value.trim().toLowerCase();
  protected readonly locationOptions = computed(() =>
    this.storageLocations().filter((l) => l.name.toLowerCase().includes(this.locationText())),
  );
  /** All locations, inactive too, so a material kept in a closed location still shows its name. */
  protected readonly locationName = (id: string | null) =>
    this.lookups()?.storageLocations.find((l) => l.id === id)?.name ?? '';
  protected readonly material = signal<Material | null>(null);
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly form = inject(FormBuilder).nonNullable.group({
    // Required only on edit (see ngOnInit); new materials are numbered by the server.
    code: ['', Validators.maxLength(50)],
    name: ['', [Validators.required, Validators.maxLength(200)]],
    categoryId: ['', Validators.required],
    unit: ['', [Validators.required, Validators.maxLength(30)]],
    minStock: [0, [Validators.required, Validators.min(0), Validators.pattern(/^\d+$/)]],
    brand: [''],
    model: [''],
    storageLocationId: [''],
    discontinued: [false],
  });

  /** D23 preview on a new material: the SKU it will get, null = category has no prefix, undefined = not known yet. */
  protected readonly nextSku = toSignal(
    this.form.controls.categoryId.valueChanges.pipe(
      switchMap((categoryId) =>
        !categoryId || this.id()
          ? of(undefined)
          : this.materials.nextSku(categoryId).pipe(catchError(() => of(undefined))),
      ),
    ),
  );

  constructor() {
    // displayWith runs only when the value is written: write it again once the names arrive.
    effect(() => {
      if (!this.lookups()) return;
      const c = this.form.controls.storageLocationId;
      c.setValue(c.value);
    });
  }

  ngOnInit(): void {
    const id = this.id();
    if (!id) return;
    this.form.controls.code.addValidators(Validators.required);
    this.loading.set(true);
    this.materials.get(id).subscribe({
      next: (m) => {
        this.material.set(m);
        this.form.patchValue({
          ...m,
          brand: m.brand ?? '',
          model: m.model ?? '',
          storageLocationId: m.storageLocationId ?? '',
        });
        this.loading.set(false);
      },
      error: (err: unknown) => {
        this.notify.error(err);
        this.router.navigate(['/materials']);
      },
    });
  }

  protected save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const id = this.id();
    const input: MaterialInput = {
      ...(id && { code: v.code.trim() }),
      name: v.name.trim(),
      categoryId: v.categoryId,
      unit: v.unit.trim(),
      minStock: Number(v.minStock),
      brand: v.brand.trim() || null,
      model: v.model.trim() || null,
      storageLocationId: v.storageLocationId || null,
      ...(id && { discontinued: v.discontinued }),
    };
    this.saving.set(true);
    (id ? this.materials.update(id, input) : this.materials.create(input)).subscribe({
      next: (m) => {
        this.notify.success(`บันทึกวัสดุ ${m.code} แล้ว`);
        this.router.navigate(['/materials']);
      },
      error: (err: unknown) => {
        this.saving.set(false);
        if (!applyServerErrors(this.form, err)) this.notify.error(err);
      },
    });
  }
}
