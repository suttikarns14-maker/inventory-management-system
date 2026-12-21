import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { RoleHelp } from '../../shared/components/role-help';
import { Department } from '../../shared/models/lookup';
import { STAFF_NO_PATTERN } from '../../shared/models/signup';
import { EmailLog, Role, ROLE_LABELS, User, USERNAME_PATTERN } from '../../shared/models/user';
import { active, LookupService } from '../../shared/services/lookup.service';
import { Notify } from '../../shared/services/notify';
import { applyServerErrors } from '../../shared/utils/api-error';
import { PASSWORD_HINT, strongPassword } from '../../shared/utils/password';
import { UserService } from './user.service';

type Picked = Pick<Department, 'id' | 'name'>;

/** Create (data = null) or edit a user. Closes with the saved user. */
@Component({
  selector: 'app-user-dialog',
  imports: [
    DatePipe,
    MatAutocompleteModule,
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatCheckboxModule,
    MatButtonModule,
    RoleHelp,
  ],
  template: `
    <h2 mat-dialog-title>{{ user ? 'แก้ไขผู้ใช้' : 'เพิ่มผู้ใช้' }}</h2>
    <form [formGroup]="form" (ngSubmit)="save()">
      <mat-dialog-content class="fields">
        <mat-form-field>
          <mat-label>ชื่อผู้ใช้ (ใช้ login)</mat-label>
          <input matInput formControlName="username" autocapitalize="off" />
          @if (!user) {
            <mat-hint>A-Z, 0-9 และ . _ - ความยาว 3-50 ตัวอักษร เปลี่ยนภายหลังไม่ได้</mat-hint>
          }
          <mat-error>
            {{ form.controls.username.getError('server') ?? 'ใช้ได้เฉพาะ A-Z, 0-9 และ . _ - ความยาว 3-50 ตัวอักษร' }}
          </mat-error>
        </mat-form-field>
        <mat-form-field>
          <mat-label>ชื่อ-นามสกุล</mat-label>
          <input matInput formControlName="fullName" />
          <mat-error>กรุณากรอกชื่อ-นามสกุล</mat-error>
        </mat-form-field>
        <mat-form-field>
          <mat-label>สิทธิ์การใช้งาน</mat-label>
          <mat-select formControlName="role">
            @for (r of roles; track r) {
              <mat-option [value]="r">{{ roleLabels[r] }} ({{ r }})</mat-option>
            }
          </mat-select>
        </mat-form-field>
        <app-role-help [role]="role()" [changed]="!!user && role() !== user.role" />
        @if (user) {
          <mat-checkbox formControlName="isActive">เปิดใช้งานบัญชี</mat-checkbox>
        } @else {
          <mat-form-field>
            <mat-label>รหัสผ่านเริ่มต้น</mat-label>
            <input matInput type="password" formControlName="password" autocomplete="new-password" />
            <mat-hint>{{ passwordHint }}</mat-hint>
            <mat-error>
              {{
                form.controls.password.getError('server') ??
                  form.controls.password.getError('password') ??
                  'กรุณากรอกรหัสผ่านเริ่มต้น'
              }}
            </mat-error>
          </mat-form-field>
        }
        <h3>ข้อมูลติดต่อ <span class="muted">(ไม่บังคับ เติมทีหลังได้)</span></h3>
        <mat-form-field>
          <mat-label>อีเมล</mat-label>
          <input matInput type="email" formControlName="email" autocomplete="off" maxlength="200" />
          <mat-hint>ใช้รับลิงก์ตั้งรหัสผ่าน ต้องเป็นของเจ้าของบัญชี</mat-hint>
          <mat-error>{{ form.controls.email.getError('server') ?? 'อีเมลไม่ถูกต้อง' }}</mat-error>
        </mat-form-field>
        @if (emailLogs().length) {
          <details>
            <summary>ประวัติการแก้อีเมล</summary>
            <ul>
              @for (log of emailLogs(); track log.id) {
                <li>
                  {{ log.oldEmail ?? '(ว่าง)' }} → {{ log.newEmail ?? '(ว่าง)' }}
                  <div class="muted">{{ log.changedBy.fullName }} · {{ log.changedAt | date: 'd MMM yyyy HH:mm' }}</div>
                </li>
              }
            </ul>
          </details>
        }
        <mat-form-field>
          <mat-label>เบอร์โทร / เบอร์ภายใน</mat-label>
          <input matInput type="tel" formControlName="phone" autocomplete="off" maxlength="50" />
          <mat-error>{{ form.controls.phone.getError('server') ?? 'เบอร์โทรไม่ถูกต้อง' }}</mat-error>
        </mat-form-field>
        <mat-form-field>
          <mat-label>เลข พวช.</mat-label>
          <input matInput formControlName="staffNo" inputmode="numeric" autocomplete="off" maxlength="20" />
          <mat-error>{{ form.controls.staffNo.getError('server') ?? 'กรอกได้เฉพาะตัวเลข 0-9' }}</mat-error>
        </mat-form-field>
        <mat-form-field>
          <mat-label>หน่วยงาน</mat-label>
          <input
            matInput
            formControlName="departmentId"
            placeholder="พิมพ์เพื่อค้นหา"
            [matAutocomplete]="departmentAuto"
            (input)="departmentText.set($any($event.target).value.trim().toLowerCase())"
          />
          <mat-autocomplete
            #departmentAuto="matAutocomplete"
            [displayWith]="departmentName"
            requireSelection
            (optionSelected)="departmentText.set('')"
          >
            @for (d of departmentOptions(); track d.id) {
              <mat-option [value]="d">{{ d.name }}</mat-option>
            }
          </mat-autocomplete>
          <mat-error>{{ form.controls.departmentId.getError('server') ?? 'กรุณาเลือกหน่วยงานจากรายการ' }}</mat-error>
        </mat-form-field>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>ยกเลิก</button>
        <button mat-flat-button type="submit" [disabled]="saving()">บันทึก</button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    .fields {
      display: flex;
      flex-direction: column;
      gap: 12px;
      padding-top: 8px !important;
    }
    h3 {
      margin: 8px 0 0;
      font: var(--mat-sys-title-small);
    }
    summary {
      cursor: pointer;
      color: var(--mat-sys-primary);
    }
    ul {
      margin: 8px 0;
      padding-left: 20px;
      overflow-wrap: anywhere;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UserDialog {
  protected readonly user = inject<User | null>(MAT_DIALOG_DATA);
  private ref = inject<MatDialogRef<UserDialog, User>>(MatDialogRef);
  private users = inject(UserService);
  private notify = inject(Notify);

  protected readonly roles: Role[] = ['ADMIN', 'STAFF', 'USER'];
  protected readonly roleLabels = ROLE_LABELS;
  protected readonly passwordHint = PASSWORD_HINT;
  protected readonly saving = signal(false);
  protected readonly form = inject(FormBuilder).nonNullable.group({
    username: [
      { value: this.user?.username ?? '', disabled: !!this.user },
      [Validators.required, Validators.pattern(USERNAME_PATTERN)],
    ],
    fullName: [this.user?.fullName ?? '', Validators.required],
    role: [this.user?.role ?? ('USER' as Role)],
    isActive: [this.user?.isActive ?? true],
    password: ['', this.user ? [] : [Validators.required, strongPassword]],
    email: [this.user?.email ?? '', Validators.email],
    phone: [this.user?.phone ?? '', Validators.pattern(/\d{3}/)],
    staffNo: [this.user?.staffNo ?? '', Validators.pattern(STAFF_NO_PATTERN)],
    // The picked department. Until the list has loaded only its id is known.
    departmentId: [
      (this.user?.departmentId ? { id: this.user.departmentId, name: '...' } : null) as Picked | string | null,
      (c: AbstractControl) => (c.value && typeof c.value === 'string' ? { required: true } : null),
    ],
  });

  protected readonly emailLogs = signal<EmailLog[]>([]);
  private readonly departments = signal<Department[]>([]);
  protected readonly departmentText = signal('');
  protected readonly departmentOptions = computed(() =>
    active(this.departments()).filter((d) => d.name.toLowerCase().includes(this.departmentText())),
  );
  protected readonly departmentName = (d: Picked | string | null) => (d && typeof d === 'object' ? d.name : (d ?? ''));

  constructor() {
    inject(LookupService)
      .all()
      .subscribe({
        next: ({ departments }) => {
          this.departments.set(departments);
          const control = this.form.controls.departmentId;
          const now = control.value;
          // Also finds one that was closed later.
          const found = now && typeof now === 'object' ? departments.find((d) => d.id === now.id) : undefined;
          if (found) control.setValue(found);
        },
        error: (err: unknown) => this.notify.error(err),
      });
    // Extra: without it the account can still be edited.
    if (this.user) {
      this.users.emailLogs(this.user.id).subscribe({ next: (logs) => this.emailLogs.set(logs), error: () => undefined });
    }
  }

  protected readonly role = toSignal(this.form.controls.role.valueChanges, {
    initialValue: this.form.controls.role.value,
  });

  protected save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const contact = {
      email: v.email.trim() || null,
      phone: v.phone.trim() || null,
      staffNo: v.staffNo.trim() || null,
      departmentId: (v.departmentId as Picked | null)?.id ?? null,
    };
    const request = this.user
      ? this.users.update(this.user.id, {
          ...contact,
          fullName: v.fullName.trim(),
          role: v.role,
          isActive: v.isActive,
        })
      : this.users.create({
          ...contact,
          username: v.username.trim(),
          fullName: v.fullName.trim(),
          role: v.role,
          password: v.password,
        });
    this.saving.set(true);
    request.subscribe({
      next: (saved) => this.ref.close(saved),
      error: (err: unknown) => {
        this.saving.set(false);
        if (!applyServerErrors(this.form, err)) this.notify.error(err);
      },
    });
  }
}
