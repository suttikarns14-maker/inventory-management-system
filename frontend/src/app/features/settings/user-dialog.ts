import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { RoleHelp } from '../../shared/components/role-help';
import { Role, ROLE_LABELS, User, USERNAME_PATTERN } from '../../shared/models/user';
import { Notify } from '../../shared/services/notify';
import { applyServerErrors } from '../../shared/utils/api-error';
import { PASSWORD_HINT, strongPassword } from '../../shared/utils/password';
import { UserService } from './user.service';

/** Create (data = null) or edit a user. Closes with the saved user. */
@Component({
  selector: 'app-user-dialog',
  imports: [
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
  });

  protected readonly role = toSignal(this.form.controls.role.valueChanges, {
    initialValue: this.form.controls.role.value,
  });

  protected save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const request = this.user
      ? this.users.update(this.user.id, { fullName: v.fullName.trim(), role: v.role, isActive: v.isActive })
      : this.users.create({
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
