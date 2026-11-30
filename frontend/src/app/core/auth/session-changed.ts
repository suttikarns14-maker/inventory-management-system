import { afterNextRender, ChangeDetectionStrategy, Component, ElementRef, viewChild } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

/**
 * D27: takes the place of the whole page once the session no longer matches this tab. The old page
 * is destroyed, not covered, so nothing on it can be used or sent. Only a reload gets past it.
 */
@Component({
  selector: 'app-session-changed',
  imports: [MatButtonModule, MatIconModule],
  template: `
    <div
      class="changed"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="session-changed-title"
      aria-describedby="session-changed-text"
    >
      <mat-icon>switch_account</mat-icon>
      <h1 id="session-changed-title">บัญชีหรือสิทธิ์ที่ใช้อยู่เปลี่ยนไปแล้ว</h1>
      <p id="session-changed-text" class="muted">
        หน้านี้หยุดทำงานเพื่อไม่ให้บันทึกผิดบัญชี ตะกร้า ลายเซ็น และข้อมูลที่ยังไม่ได้ส่งถูกล้างแล้ว
      </p>
      <button #reload mat-flat-button type="button" (click)="reloadPage()">โหลดหน้าใหม่</button>
    </div>
  `,
  styles: `
    .changed {
      min-height: 100vh;
      box-sizing: border-box;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 16px;
      text-align: center;
      mat-icon {
        width: 64px;
        height: 64px;
        font-size: 64px;
        color: var(--app-danger);
      }
      h1 {
        margin: 0;
        font: var(--mat-sys-headline-small);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionChanged {
  private readonly button = viewChild.required('reload', { read: ElementRef<HTMLButtonElement> });

  constructor() {
    afterNextRender(() => this.button().nativeElement.focus());
  }

  protected reloadPage(): void {
    location.reload();
  }
}
