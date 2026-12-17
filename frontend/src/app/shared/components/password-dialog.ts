import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { Observable } from 'rxjs';
import { PasswordChangeInput } from '../models/user';
import { Notify } from '../services/notify';
import { applyServerErrors } from '../utils/api-error';
import { PASSWORD_HINT, strongPassword } from '../utils/password';

export interface PasswordDialogData {
  title: string;
  message?: string;
  /** Label of the first box: always the signed-in user's own current password. */
  currentLabel: string;
  currentHint?: string;
  /** Sends the change; server field errors (currentPassword, password) show under the boxes. */
  save: (input: PasswordChangeInput) => Observable<unknown>;
}

/**
 * Asks for the signed-in user's current password and the new one twice, then calls `data.save`.
 * Closes with true once saved; stays open on errors.
 */
@Component({
  selector: 'app-password-dialog',
  imports: [ReactiveFormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatButtonModule],
  template: `
    <h2 mat-dialog-title>{{ data.title }}</h2>
    <form [formGroup]="form" (ngSubmit)="save()">
      <mat-dialog-content class="fields">
        @if (data.message) {
          <p>{{ data.message }}</p>
        }
        <mat-form-field>
          <mat-label>{{ data.currentLabel }}</mat-label>
          <input matInput type="password" formControlName="currentPassword" autocomplete="current-password" />
          @if (data.currentHint) {
            <mat-hint>{{ data.currentHint }}</mat-hint>
          }
          <mat-error>{{ c.currentPassword.getError('server') ?? 'กรุณากรอก' + data.currentLabel }}</mat-error>
        </mat-form-field>
        <mat-form-field>
          <mat-label>รหัสผ่านใหม่</mat-label>
          <input matInput type="password" formControlName="password" autocomplete="new-password" />
          <mat-hint>{{ hint }}</mat-hint>
          <mat-error>
            {{ c.password.getError('server') ?? c.password.getError('password') ?? 'กรุณากรอกรหัสผ่านใหม่' }}
          </mat-error>
        </mat-form-field>
        <mat-form-field>
          <mat-label>ยืนยันรหัสผ่านใหม่</mat-label>
          <input matInput type="password" formControlName="confirm" autocomplete="new-password" />
          <mat-error>
            {{ c.confirm.hasError('mismatch') ? 'รหัสผ่านใหม่ทั้งสองช่องไม่ตรงกัน' : 'กรุณากรอกรหัสผ่านใหม่อีกครั้ง' }}
          </mat-error>
        </mat-form-field>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>ยกเลิก</button>
        <button mat-flat-button type="submit" [disabled]="saving()">บันทึกรหัสผ่าน</button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    .fields {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    p {
      margin: 0 0 4px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PasswordDialog {
  protected readonly data = inject<PasswordDialogData>(MAT_DIALOG_DATA);
  private ref = inject<MatDialogRef<PasswordDialog, boolean>>(MatDialogRef);
  private notify = inject(Notify);

  protected readonly hint = PASSWORD_HINT;
  protected readonly saving = signal(false);
  protected readonly form = inject(FormBuilder).nonNullable.group({
    currentPassword: ['', Validators.required],
    password: ['', [Validators.required, strongPassword]],
    confirm: ['', [Validators.required, (c: AbstractControl) => this.matchesPassword(c)]],
  });
  protected readonly c = this.form.controls;

  constructor() {
    // Re-check the confirmation when the first box changes after it was typed.
    this.c.password.valueChanges.subscribe(() => this.c.confirm.updateValueAndValidity({ emitEvent: false }));
  }

  private matchesPassword(control: AbstractControl): ValidationErrors | null {
    const password = control.parent?.get('password')?.value as string | undefined;
    return control.value && control.value !== password ? { mismatch: true } : null;
  }

  protected save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { currentPassword, password } = this.form.getRawValue();
    this.saving.set(true);
    this.data.save({ currentPassword, password }).subscribe({
      next: () => this.ref.close(true),
      error: (err: unknown) => {
        this.saving.set(false);
        if (!applyServerErrors(this.form, err)) this.notify.error(err);
      },
    });
  }
}
