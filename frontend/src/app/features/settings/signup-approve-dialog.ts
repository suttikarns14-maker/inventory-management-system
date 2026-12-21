import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { RoleHelp } from '../../shared/components/role-help';
import { SignupRequest } from '../../shared/models/signup';
import { Role, ROLE_LABELS } from '../../shared/models/user';

/** D31: shows who is asking and picks their role. Closes with the role, or undefined on cancel. */
@Component({
  selector: 'app-signup-approve-dialog',
  imports: [ReactiveFormsModule, MatDialogModule, MatButtonModule, MatFormFieldModule, MatSelectModule, RoleHelp],
  template: `
    <h2 mat-dialog-title>ยืนยันสมาชิก</h2>
    <mat-dialog-content>
      <dl>
        <dt>ชื่อ-นามสกุล</dt>
        <dd>{{ r.fullName }}</dd>
        <dt>เลข พวช.</dt>
        <dd>{{ r.staffNo }}</dd>
        <dt>หน่วยงาน</dt>
        <dd>{{ r.department.name }}</dd>
        <dt>เบอร์โทร</dt>
        <dd>{{ r.phone }}</dd>
        <dt>อีเมล</dt>
        <dd>{{ r.email }}</dd>
        <dt>ชื่อผู้ใช้</dt>
        <dd>{{ r.username }}</dd>
      </dl>
      <mat-form-field class="full">
        <mat-label>สิทธิ์การใช้งาน</mat-label>
        <mat-select [formControl]="role">
          @for (item of roles; track item) {
            <mat-option [value]="item">{{ labels[item] }} ({{ item }})</mat-option>
          }
        </mat-select>
        <mat-hint>เมื่อยืนยันแล้วจะเข้าสู่ระบบได้ทันที</mat-hint>
      </mat-form-field>
      <app-role-help [role]="picked()" />
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>ยกเลิก</button>
      <button mat-flat-button (click)="ref.close(role.value)">ยืนยันสมาชิก</button>
    </mat-dialog-actions>
  `,
  styles: `
    dl {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      gap: 6px 16px;
      margin: 0 0 20px;
    }
    dt {
      color: var(--mat-sys-on-surface-variant);
    }
    dd {
      margin: 0;
      overflow-wrap: anywhere;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SignupApproveDialog {
  protected readonly r = inject<SignupRequest>(MAT_DIALOG_DATA);
  protected readonly ref = inject<MatDialogRef<SignupApproveDialog, Role>>(MatDialogRef);
  protected readonly roles: Role[] = ['USER', 'STAFF', 'ADMIN'];
  protected readonly labels = ROLE_LABELS;
  protected readonly role = new FormControl<Role>('USER', { nonNullable: true });
  protected readonly picked = toSignal(this.role.valueChanges, { initialValue: this.role.value });
}
