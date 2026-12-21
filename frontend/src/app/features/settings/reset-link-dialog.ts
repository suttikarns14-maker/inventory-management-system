import { DatePipe, DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { IssuedLink } from '../../shared/models/password-reset';
import { Notify } from '../../shared/services/notify';

export interface ResetLinkDialogData extends IssuedLink {
  fullName: string;
  username: string;
}

const SUBJECT = 'ตั้งรหัสผ่านใหม่ ระบบคลังวัสดุ';

/** D34: the ADMIN mails the link from their own mailbox. It is shown only here and only once. */
@Component({
  selector: 'app-reset-link-dialog',
  imports: [DatePipe, MatDialogModule, MatButtonModule, MatIconModule],
  template: `
    <h2 mat-dialog-title>ส่งลิงก์ให้ {{ data.fullName }}</h2>
    <mat-dialog-content>
      <p>
        ส่งไปที่ <b class="email">{{ data.email }}</b>
        <button mat-button type="button" (click)="copy(data.email, 'อีเมล')"><mat-icon>content_copy</mat-icon> คัดลอกอีเมล</button>
      </p>
      <pre>{{ message }}</pre>
      <div class="buttons">
        <a mat-flat-button [href]="mailto"><mat-icon>mail</mat-icon> เปิดโปรแกรมเมล</a>
        <button mat-stroked-button type="button" (click)="copy(message, 'ข้อความ')">
          <mat-icon>content_copy</mat-icon> คัดลอกข้อความ
        </button>
      </div>
      <p class="muted">
        ลิงก์ใช้ได้ครั้งเดียว ถึง {{ data.expiresAt | date: 'd MMM yyyy HH:mm' }} น. · ปิดหน้าต่างนี้แล้วดูลิงก์อีกไม่ได้ ต้องออกใหม่
      </p>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>ส่งแล้ว ปิดหน้าต่าง</button>
    </mat-dialog-actions>
  `,
  styles: `
    p {
      margin: 0 0 12px;
    }
    .email {
      overflow-wrap: anywhere;
    }
    pre {
      margin: 0 0 12px;
      padding: 12px;
      border-radius: 8px;
      background: var(--mat-sys-surface-container);
      font: var(--mat-sys-body-medium);
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    .buttons {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-bottom: 12px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ResetLinkDialog {
  protected readonly data = inject<ResetLinkDialogData>(MAT_DIALOG_DATA);
  private notify = inject(Notify);

  // This site's own address, so the practice site makes links to itself.
  private readonly link = `${inject(DOCUMENT).location.origin}/reset-password#${this.data.token}`;
  // Kept short: mail programs on Windows cut off links to them at about 2,000 characters.
  protected readonly message = [
    `ชื่อผู้ใช้: ${this.data.username}`,
    'เปิดลิงก์นี้จากเครื่องในโรงพยาบาลเพื่อตั้งรหัสผ่านใหม่ (ใช้ได้ครั้งเดียว ภายใน 48 ชั่วโมง)',
    this.link,
    'ถ้าไม่ได้ขอ ไม่ต้องทำอะไร',
  ].join('\n\n');
  protected readonly mailto =
    `mailto:${encodeURIComponent(this.data.email).replace('%40', '@')}` +
    `?subject=${encodeURIComponent(SUBJECT)}&body=${encodeURIComponent(this.message.replace(/\n/g, '\r\n'))}`;

  protected copy(text: string, what: string): void {
    // Also rejects (or is missing) when the browser does not allow it.
    Promise.resolve()
      .then(() => navigator.clipboard.writeText(text))
      .then(
        () => this.notify.success(`คัดลอก${what}แล้ว`),
        () => this.notify.error('คัดลอกไม่ได้ ให้เลือกข้อความแล้วกด Ctrl+C'),
      );
  }
}
