import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { RouterLink } from '@angular/router';
import { SignupOptions, STAFF_NO_PATTERN } from '../../shared/models/signup';
import { USERNAME_PATTERN } from '../../shared/models/user';
import { SignupService } from '../../shared/services/signup.service';
import { applyServerErrors, errorMessage } from '../../shared/utils/api-error';
import { PASSWORD_HINT, strongPassword } from '../../shared/utils/password';

type Department = SignupOptions['departments'][number];

/** D31: public signup form. Sends a request; the account works only after an ADMIN approves. */
@Component({
  selector: 'app-signup-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatFormFieldModule,
    MatInputModule,
    MatAutocompleteModule,
    MatButtonModule,
    MatIconModule,
  ],
  template: `
    <main class="signup">
      <div class="signup-card">
        @if (sent()) {
          <div class="done" role="status">
            <mat-icon>check_circle</mat-icon>
            <h1>ส่งคำขอสมัครแล้ว</h1>
            <p>
              รอผู้ดูแลระบบยืนยัน แล้วจึงเข้าสู่ระบบด้วยชื่อผู้ใช้ <b>{{ sent() }}</b> ได้
            </p>
            <p class="muted">ระบบไม่ส่งอีเมลแจ้งผล ให้ลองเข้าสู่ระบบเพื่อดูสถานะคำขอ</p>
            <a mat-flat-button routerLink="/login">กลับไปหน้าเข้าสู่ระบบ</a>
          </div>
        } @else {
          <h1>สมัครสมาชิก</h1>
          <p class="muted">กรอกให้ครบทุกช่อง ผู้ดูแลระบบจะตรวจสอบก่อนเปิดให้ใช้งาน</p>

          <form [formGroup]="form" (ngSubmit)="submit()">
            <h2>ข้อมูลเจ้าหน้าที่</h2>
            <div class="grid">
              <mat-form-field>
                <mat-label>ชื่อ-นามสกุล</mat-label>
                <input matInput formControlName="fullName" autocomplete="name" maxlength="200" />
                <mat-error>{{ c.fullName.getError('server') ?? 'กรุณากรอกชื่อ-นามสกุล' }}</mat-error>
              </mat-form-field>
              <mat-form-field>
                <mat-label>เลข พวช.</mat-label>
                <input matInput formControlName="staffNo" inputmode="numeric" autocomplete="off" maxlength="20" />
                <mat-error>
                  {{ c.staffNo.getError('server') ?? 'กรุณากรอกเลข พวช. เฉพาะตัวเลข 0-9' }}
                </mat-error>
              </mat-form-field>
              <mat-form-field class="wide">
                <mat-label>หน่วยงาน</mat-label>
                <input
                  matInput
                  formControlName="departmentId"
                  placeholder="พิมพ์เพื่อค้นหา"
                  required
                  [matAutocomplete]="departmentAuto"
                  (input)="departmentText.set($any($event.target).value.trim().toLowerCase())"
                />
                <mat-autocomplete
                  #departmentAuto="matAutocomplete"
                  [displayWith]="displayName"
                  requireSelection
                  (optionSelected)="departmentText.set('')"
                >
                  @for (d of options(); track d.id) {
                    <mat-option [value]="d">{{ d.name }}</mat-option>
                  }
                </mat-autocomplete>
                <mat-error>{{ c.departmentId.getError('server') ?? 'กรุณาเลือกหน่วยงานจากรายการ' }}</mat-error>
              </mat-form-field>
              <mat-form-field>
                <mat-label>เบอร์โทร / เบอร์ภายใน</mat-label>
                <input matInput type="tel" formControlName="phone" autocomplete="tel" maxlength="50" />
                <mat-error>{{ c.phone.getError('server') ?? 'กรุณากรอกเบอร์โทรที่ติดต่อได้' }}</mat-error>
              </mat-form-field>
              <mat-form-field>
                <mat-label>อีเมล</mat-label>
                <input matInput type="email" formControlName="email" autocomplete="email" maxlength="200" />
                <mat-error>{{ c.email.getError('server') ?? 'กรุณากรอกอีเมลให้ถูกต้อง' }}</mat-error>
              </mat-form-field>
            </div>

            <h2>บัญชีที่ใช้เข้าสู่ระบบ</h2>
            <div class="grid">
              <mat-form-field class="wide">
                <mat-label>ชื่อผู้ใช้</mat-label>
                <input matInput formControlName="username" autocomplete="username" autocapitalize="off" />
                <mat-hint>A-Z, 0-9 และ . _ - ความยาว 3-50 ตัวอักษร เปลี่ยนภายหลังไม่ได้</mat-hint>
                <mat-error>
                  {{ c.username.getError('server') ?? 'ใช้ได้เฉพาะ A-Z, 0-9 และ . _ - ความยาว 3-50 ตัวอักษร' }}
                </mat-error>
              </mat-form-field>
              <mat-form-field subscriptSizing="dynamic">
                <mat-label>รหัสผ่าน</mat-label>
                <input matInput type="password" formControlName="password" autocomplete="new-password" />
                <mat-hint>{{ passwordHint }}</mat-hint>
                <mat-error>
                  {{ c.password.getError('server') ?? c.password.getError('password') ?? 'กรุณากรอกรหัสผ่าน' }}
                </mat-error>
              </mat-form-field>
              <mat-form-field>
                <mat-label>ยืนยันรหัสผ่าน</mat-label>
                <input matInput type="password" formControlName="confirm" autocomplete="new-password" />
                <mat-error>
                  {{ c.confirm.hasError('mismatch') ? 'รหัสผ่านทั้งสองช่องไม่ตรงกัน' : 'กรุณากรอกรหัสผ่านอีกครั้ง' }}
                </mat-error>
              </mat-form-field>
            </div>

            @if (error()) {
              <p class="text-danger" role="alert">{{ error() }}</p>
            }
            <div class="buttons">
              <a mat-button routerLink="/login">มีบัญชีแล้ว เข้าสู่ระบบ</a>
              <button mat-flat-button type="submit" [disabled]="saving()">
                {{ saving() ? 'กำลังส่งคำขอ...' : 'ส่งคำขอสมัคร' }}
              </button>
            </div>
          </form>
        }
      </div>
    </main>
  `,
  styles: `
    .signup {
      min-height: 100vh;
      box-sizing: border-box;
      display: grid;
      place-items: center;
      padding: 16px;
      background: var(--mat-sys-surface-container);
    }
    .signup-card {
      width: min(680px, 100%);
      box-sizing: border-box;
      padding: 32px;
      border-radius: 16px;
      background: var(--mat-sys-surface-container-lowest);
      box-shadow: var(--mat-sys-level2);
    }
    h1 {
      margin: 0 0 4px;
      font: var(--mat-sys-headline-small);
      color: var(--mat-sys-primary);
    }
    h2 {
      margin: 20px 0 12px;
      font: var(--mat-sys-title-medium);
    }
    p {
      margin: 0;
    }
    .grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px 16px;
      align-items: start;
    }
    .wide {
      grid-column: 1 / -1;
    }
    .buttons {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 12px;
      margin-top: 20px;
    }
    .done {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;
      text-align: center;
      mat-icon {
        width: 48px;
        height: 48px;
        font-size: 48px;
        color: var(--app-ok);
      }
    }
    @media (max-width: 599px) {
      .signup-card {
        padding: 20px;
      }
      .grid {
        grid-template-columns: minmax(0, 1fr);
      }
      .buttons {
        flex-direction: column-reverse;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SignupPage {
  private signups = inject(SignupService);

  protected readonly passwordHint = PASSWORD_HINT;
  private readonly departments = signal<Department[]>([]);
  protected readonly departmentText = signal('');
  protected readonly options = computed(() =>
    this.departments().filter((d) => d.name.toLowerCase().includes(this.departmentText())),
  );
  protected readonly displayName = (d: Department | string | null) => (d && typeof d === 'object' ? d.name : (d ?? ''));
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  /** Username of the request once sent. */
  protected readonly sent = signal('');
  protected readonly form = inject(FormBuilder).nonNullable.group({
    fullName: ['', [Validators.required, Validators.pattern(/\S/)]],
    staffNo: ['', [Validators.required, Validators.pattern(STAFF_NO_PATTERN)]],
    // The picked department; text typed without picking one is not enough.
    departmentId: [null as Department | string | null, (c: AbstractControl) => (c.value?.id ? null : { required: true })],
    phone: ['', [Validators.required, Validators.pattern(/\d{3}/)]],
    email: ['', [Validators.required, Validators.email]],
    username: ['', [Validators.required, Validators.pattern(USERNAME_PATTERN)]],
    password: ['', [Validators.required, strongPassword]],
    confirm: ['', [Validators.required, (c: AbstractControl) => this.matchesPassword(c)]],
  });
  protected readonly c = this.form.controls;

  constructor() {
    // Re-check the confirmation when the first box changes after it was typed.
    this.c.password.valueChanges.subscribe(() => this.c.confirm.updateValueAndValidity({ emitEvent: false }));
    this.signups.options().subscribe({
      next: ({ departments }) => this.departments.set(departments),
      error: () => this.error.set('โหลดรายชื่อหน่วยงานไม่ได้ กรุณาโหลดหน้านี้ใหม่'),
    });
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
    const { confirm: _, departmentId: department, ...rest } = this.form.getRawValue();
    const input = { ...rest, departmentId: (department as Department).id };
    this.saving.set(true);
    this.error.set('');
    this.signups.signUp(input).subscribe({
      next: () => this.sent.set(input.username.trim()),
      error: (err: unknown) => {
        this.saving.set(false);
        if (!applyServerErrors(this.form, err)) this.error.set(errorMessage(err));
      },
    });
  }
}
