import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { PasswordResetService } from '../../shared/services/password-reset.service';
import { apiError, applyServerErrors, errorMessage } from '../../shared/utils/api-error';
import { PASSWORD_HINT, strongPassword } from '../../shared/utils/password';

/** D34: opened from the emailed link; the token is after the #, which browsers never send to a server. */
@Component({
  selector: 'app-reset-password-page',
  imports: [ReactiveFormsModule, RouterLink, MatFormFieldModule, MatInputModule, MatButtonModule],
  template: `
    <main class="auth">
      <div class="auth-card">
        @switch (state()) {
          @case ('done') {
            <div class="auth-text" role="status">
              <h1>ตั้งรหัสผ่านใหม่แล้ว</h1>
              <p>เครื่องอื่นที่ใช้บัญชีนี้ค้างไว้ต้องเข้าสู่ระบบใหม่ด้วยรหัสผ่านนี้</p>
            </div>
            <a mat-flat-button routerLink="/login">เข้าสู่ระบบ</a>
          }
          @case ('invalid') {
            <div class="auth-text" role="alert">
              <h1>ลิงก์นี้ใช้ไม่ได้แล้ว</h1>
              <p>ลิงก์อาจหมดอายุ ถูกใช้ไปแล้ว หรือมีลิงก์ใหม่กว่า</p>
            </div>
            <a mat-flat-button routerLink="/forgot-password">ขอลิงก์ใหม่</a>
          }
          @default {
            <h1>ตั้งรหัสผ่านใหม่</h1>
            <form [formGroup]="form" (ngSubmit)="submit()">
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
              @if (error()) {
                <p class="text-danger" role="alert">{{ error() }}</p>
              }
              <button mat-flat-button type="submit" [disabled]="saving()">บันทึกรหัสผ่าน</button>
            </form>
          }
        }
      </div>
    </main>
  `,
  styleUrl: './auth-card.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ResetPasswordPage {
  private resets = inject(PasswordResetService);
  private readonly token = inject(ActivatedRoute).snapshot.fragment ?? '';

  protected readonly hint = PASSWORD_HINT;
  protected readonly state = signal<'form' | 'done' | 'invalid'>(this.token ? 'form' : 'invalid');
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly form = inject(FormBuilder).nonNullable.group({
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

  protected submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.error.set('');
    this.resets.use(this.token, this.form.getRawValue().password).subscribe({
      next: () => this.state.set('done'),
      error: (err: unknown) => {
        this.saving.set(false);
        if (apiError(err)?.code === 'RESET_LINK_INVALID') this.state.set('invalid');
        else if (!applyServerErrors(this.form, err)) this.error.set(errorMessage(err));
      },
    });
  }
}
