import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { RouterLink } from '@angular/router';
import { PasswordResetService } from '../../shared/services/password-reset.service';
import { errorMessage } from '../../shared/utils/api-error';

/** D34: asks the ADMINs for a link. Never says whether the account exists. */
@Component({
  selector: 'app-forgot-password-page',
  imports: [ReactiveFormsModule, RouterLink, MatFormFieldModule, MatInputModule, MatButtonModule],
  template: `
    <main class="auth">
      <div class="auth-card">
        @if (sent()) {
          <div class="auth-text" role="status">
            <h1>ส่งคำขอแล้ว</h1>
            <p>ถ้ามีบัญชีนี้ ผู้ดูแลระบบจะส่งลิงก์ตั้งรหัสผ่านไปที่<b>อีเมลที่ใช้สมัคร</b> อาจต้องรอสักพัก</p>
            <p>ให้เปิดลิงก์จาก<b>เครื่องในเครือข่ายโรงพยาบาล</b></p>
            <p class="muted">ถ้าไม่เคยให้อีเมลไว้ ให้ติดต่อผู้ดูแลระบบ</p>
          </div>
          <a mat-flat-button routerLink="/login">กลับไปหน้าเข้าสู่ระบบ</a>
        } @else {
          <h1>ลืมรหัสผ่าน</h1>
          <p class="muted">ใส่ชื่อผู้ใช้ ผู้ดูแลระบบจะส่งลิงก์ตั้งรหัสผ่านใหม่ไปทางอีเมล</p>
          <form [formGroup]="form" (ngSubmit)="submit()">
            <mat-form-field>
              <mat-label>ชื่อผู้ใช้</mat-label>
              <input matInput formControlName="username" autocomplete="username" autocapitalize="off" />
              <mat-error>กรุณากรอกชื่อผู้ใช้</mat-error>
            </mat-form-field>
            @if (error()) {
              <p class="text-danger" role="alert">{{ error() }}</p>
            }
            <button mat-flat-button type="submit" [disabled]="saving()">
              {{ saving() ? 'กำลังส่งคำขอ...' : 'ขอตั้งรหัสผ่านใหม่' }}
            </button>
            <a mat-button routerLink="/login">กลับไปหน้าเข้าสู่ระบบ</a>
          </form>
        }
      </div>
    </main>
  `,
  styleUrl: './auth-card.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ForgotPasswordPage {
  private resets = inject(PasswordResetService);

  protected readonly sent = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly form = new FormGroup({
    username: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(/\S/)] }),
  });

  protected submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.error.set('');
    this.resets.request(this.form.getRawValue().username.trim()).subscribe({
      next: () => this.sent.set(true),
      error: (err: unknown) => {
        this.saving.set(false);
        this.error.set(errorMessage(err));
      },
    });
  }
}
