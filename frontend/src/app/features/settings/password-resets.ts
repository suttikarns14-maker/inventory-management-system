import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input, OnInit, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { Page } from '../../shared/models/api';
import { PasswordReset, PasswordResetStatus } from '../../shared/models/password-reset';
import { Notify } from '../../shared/services/notify';
import { PasswordResetService } from '../../shared/services/password-reset.service';
import { ResetLinkDialog, ResetLinkDialogData } from './reset-link-dialog';

/** D34: forgotten passwords waiting for a link or for their owner (with buttons), or the closed ones. */
@Component({
  selector: 'app-password-resets',
  imports: [DatePipe, MatButtonModule, MatPaginatorModule],
  template: `
    <div class="table-wrap">
      <table class="simple">
        <thead>
          <tr>
            <th>ผู้ขอ</th>
            <th>หน่วยงาน</th>
            <th>ติดต่อ</th>
            <th>วันที่ขอ</th>
            <th>สถานะ</th>
            @if (status() === 'OPEN') {
              <th></th>
            }
          </tr>
        </thead>
        <tbody>
          @for (r of result()?.items ?? []; track r.id) {
            <tr>
              <td>
                {{ r.user.fullName }}
                <div class="muted">{{ r.user.username }}</div>
              </td>
              <td>{{ r.department ?? '-' }}</td>
              <td>
                {{ r.email ?? 'ไม่มีอีเมล' }}
                <div class="muted">{{ r.phone }}</div>
              </td>
              <td class="nowrap">{{ r.requestedAt | date: 'd MMM yyyy HH:mm' }}</td>
              <td>
                @if (status() === 'CLOSED' || (r.status === 'ISSUED' && !again(r))) {
                  <span [class]="'badge ' + label(r).css">{{ label(r).text }}</span>
                } @else {
                  <span class="badge badge-warn">{{ !r.canIssue ? 'รอดำเนินการ' : r.status === 'ISSUED' ? 'ขออีกครั้ง' : 'รอออกลิงก์' }}</span>
                }
                @if (r.issuedAt) {
                  <div class="muted">
                    {{ r.issuedBy?.fullName }} ออกลิงก์ให้ {{ r.sentTo }} เมื่อ {{ r.issuedAt | date: 'd MMM yyyy HH:mm' }}
                  </div>
                }
                @if (r.closedBy) {
                  <div class="muted">{{ r.closedBy.fullName }} · {{ r.closedAt | date: 'd MMM yyyy HH:mm' }}</div>
                }
              </td>
              @if (status() === 'OPEN') {
                <td class="num">
                  @if (!r.canIssue) {
                    <div class="muted">
                      @if (!r.email && r.user.role !== 'ADMIN') {
                        ให้กดดินสอในแท็บผู้ใช้เพื่อเติมอีเมล แล้วกลับมาออกลิงก์
                      } @else {
                        ออกลิงก์ไม่ได้ ให้ยืนยันตัวผู้ขอ แล้วใช้ปุ่มกุญแจ "ตั้งรหัสผ่านใหม่" ในแท็บผู้ใช้
                      }
                    </div>
                  }
                  <span class="nowrap">
                    <button mat-button [disabled]="busy()" (click)="reject(r)">ปฏิเสธ</button>
                    @if (r.canIssue) {
                      <button mat-flat-button [disabled]="busy()" (click)="issue(r)">
                        {{ r.status === 'ISSUED' ? 'ออกลิงก์ใหม่' : 'ออกลิงก์' }}
                      </button>
                    }
                  </span>
                </td>
              }
            </tr>
          } @empty {
            <tr>
              <td [attr.colspan]="status() === 'OPEN' ? 6 : 5" class="empty">
                @if (!result()) {
                  กำลังโหลด...
                } @else {
                  {{ status() === 'OPEN' ? 'ไม่มีคำขอที่รออยู่' : 'ยังไม่มีประวัติ' }}
                }
              </td>
            </tr>
          }
        </tbody>
      </table>
    </div>
    <mat-paginator
      [length]="result()?.meta?.total ?? 0"
      [pageIndex]="page() - 1"
      [pageSize]="20"
      [hidePageSize]="true"
      (page)="onPage($event)"
    />
  `,
  styles: `
    .simple {
      border-collapse: collapse;
      th, td {
        padding: 8px;
        text-align: left;
        border-bottom: 1px solid var(--mat-sys-outline-variant);
      }
    }
    .nowrap {
      white-space: nowrap;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PasswordResets implements OnInit {
  readonly status = input.required<'OPEN' | 'CLOSED'>();
  /** A link was issued or a request closed. */
  readonly changed = output<void>();

  private resets = inject(PasswordResetService);
  private dialog = inject(MatDialog);
  private notify = inject(Notify);

  protected readonly result = signal<Page<PasswordReset> | null>(null);
  protected readonly page = signal(1);
  protected readonly busy = signal(false);

  ngOnInit(): void {
    this.load();
  }

  /** Public: the closed list reloads when the open one changes. */
  load(): void {
    this.resets.list({ status: this.status(), page: this.page(), limit: 20 }).subscribe({
      next: (page) => {
        // The last request of the last page was just closed.
        if (!page.items.length && this.page() > 1) {
          this.page.set(Math.min(page.meta.totalPages, this.page() - 1));
          this.load();
          return;
        }
        this.result.set(page);
      },
      error: (err: unknown) => this.notify.error(err),
    });
  }

  /** Asked again after the link was issued. */
  protected again(r: PasswordReset): boolean {
    return !!r.issuedAt && r.requestedAt > r.issuedAt;
  }

  protected label(r: PasswordReset): { text: string; css: string } {
    const labels: Record<PasswordResetStatus, { text: string; css: string }> = {
      PENDING: { text: 'รอออกลิงก์', css: 'badge-warn' },
      ISSUED:
        this.status() === 'CLOSED'
          ? { text: 'ลิงก์หมดอายุ', css: 'badge-neutral' }
          : { text: 'รอผู้ใช้เปิดลิงก์', css: 'badge-neutral' },
      USED: { text: 'ตั้งรหัสผ่านแล้ว', css: 'badge-ok' },
      REJECTED: { text: 'ปฏิเสธ', css: 'badge-danger' },
      CANCELLED: { text: 'ยกเลิก (มีลิงก์ใหม่ หรือเปลี่ยนรหัสด้วยวิธีอื่น)', css: 'badge-neutral' },
    };
    return labels[r.status];
  }

  protected onPage(e: PageEvent): void {
    this.page.set(e.pageIndex + 1);
    this.load();
  }

  protected issue(r: PasswordReset): void {
    if (r.status === 'ISSUED' && !confirm('ออกลิงก์ใหม่? ลิงก์ที่ส่งไปแล้วจะใช้ไม่ได้ทันที')) return;
    this.busy.set(true);
    this.resets.issue(r.id).subscribe({
      next: (link) => {
        this.done();
        const data: ResetLinkDialogData = { ...link, fullName: r.user.fullName, username: r.user.username };
        // The link cannot be shown again, so a stray click must not close it.
        this.dialog.open(ResetLinkDialog, { data, width: '560px', disableClose: true });
      },
      error: (err: unknown) => this.failed(err),
    });
  }

  protected reject(r: PasswordReset): void {
    const link = r.status === 'ISSUED' ? '\nลิงก์ที่ส่งไปแล้วจะใช้ไม่ได้ทันที' : '';
    if (!confirm(`ปฏิเสธคำขอของ ${r.user.fullName} (${r.user.username})?${link}`)) return;
    this.busy.set(true);
    this.resets.reject(r.id).subscribe({
      next: () => {
        this.notify.success(`ปฏิเสธคำขอของ ${r.user.fullName} แล้ว`);
        this.done();
      },
      error: (err: unknown) => this.failed(err),
    });
  }

  private done(): void {
    this.busy.set(false);
    this.load();
    this.resets.list({ status: 'WAITING', limit: 1 }).subscribe({ error: () => undefined }); // menu number
    this.changed.emit();
  }

  /** Reloads too: another ADMIN may have been first. */
  private failed(err: unknown): void {
    this.notify.error(err);
    this.done();
  }
}
