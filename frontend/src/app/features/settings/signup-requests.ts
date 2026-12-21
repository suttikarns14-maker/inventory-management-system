import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input, OnInit, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { ReasonDialog, ReasonDialogData } from '../../shared/components/reason-dialog';
import { Page } from '../../shared/models/api';
import { SignupRequest } from '../../shared/models/signup';
import { Role, ROLE_LABELS } from '../../shared/models/user';
import { Notify } from '../../shared/services/notify';
import { SignupService } from '../../shared/services/signup.service';
import { SignupApproveDialog } from './signup-approve-dialog';

/** D31: signups waiting for a decision (with buttons), or the ones already decided. */
@Component({
  selector: 'app-signup-requests',
  imports: [DatePipe, MatButtonModule, MatPaginatorModule],
  template: `
    <div class="table-wrap">
      <table class="simple">
        <thead>
          <tr>
            <th>ผู้สมัคร</th>
            <th>เลข พวช.</th>
            <th>หน่วยงาน</th>
            <th>ติดต่อ</th>
            <th>วันที่สมัคร</th>
            <th>{{ status() === 'DECIDED' ? 'ผล' : '' }}</th>
          </tr>
        </thead>
        <tbody>
          @for (r of result()?.items ?? []; track r.id) {
            <tr>
              <td>
                {{ r.fullName }}
                <div class="muted">{{ r.username }}</div>
              </td>
              <td>{{ r.staffNo }}</td>
              <td>{{ r.department.name }}</td>
              <td>
                {{ r.phone }}
                <div class="muted">{{ r.email }}</div>
              </td>
              <td class="nowrap">{{ r.createdAt | date: 'd MMM yyyy HH:mm' }}</td>
              @if (status() === 'DECIDED') {
                <td>
                  @if (r.status === 'APPROVED') {
                    <span class="badge badge-ok">ยืนยันแล้ว</span> {{ r.role ? labels[r.role] : '' }}
                    @if (r.accountDeletedAt) {
                      <span class="badge badge-neutral">บัญชีถูกลบแล้ว</span>
                    }
                  } @else {
                    <span class="badge badge-danger">ไม่ยืนยัน</span> {{ r.reason }}
                  }
                  <div class="muted">{{ r.decidedBy?.fullName }} · {{ r.decidedAt | date: 'd MMM yyyy HH:mm' }}</div>
                </td>
              } @else {
                <td class="num nowrap">
                  <button mat-button [disabled]="busy()" (click)="reject(r)">ไม่ยืนยัน</button>
                  <button mat-flat-button [disabled]="busy()" (click)="approve(r)">ยืนยัน</button>
                </td>
              }
            </tr>
          } @empty {
            <tr>
              <td colspan="6" class="empty">
                @if (!result()) {
                  กำลังโหลด...
                } @else {
                  {{ status() === 'PENDING' ? 'ไม่มีคำขอที่รอยืนยัน' : 'ยังไม่มีประวัติการสมัคร' }}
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
export class SignupRequests implements OnInit {
  readonly status = input.required<'PENDING' | 'DECIDED'>();
  /** A new account exists. */
  readonly approved = output<void>();

  private signups = inject(SignupService);
  private dialog = inject(MatDialog);
  private notify = inject(Notify);

  protected readonly labels = ROLE_LABELS;
  protected readonly result = signal<Page<SignupRequest> | null>(null);
  protected readonly page = signal(1);
  protected readonly busy = signal(false);

  ngOnInit(): void {
    this.load();
  }

  private load(): void {
    this.signups.list({ status: this.status(), page: this.page(), limit: 20 }).subscribe({
      next: (page) => {
        // The last request of the last page was just decided.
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

  protected onPage(e: PageEvent): void {
    this.page.set(e.pageIndex + 1);
    this.load();
  }

  protected approve(r: SignupRequest): void {
    this.dialog
      .open<SignupApproveDialog, SignupRequest, Role>(SignupApproveDialog, { data: r, width: '520px' })
      .afterClosed()
      .subscribe((role) => {
        if (!role) return;
        this.busy.set(true);
        this.signups.approve(r.id, role).subscribe({
          next: () => {
            this.done(`ยืนยัน ${r.fullName} แล้ว เข้าสู่ระบบได้ทันที`);
            this.approved.emit();
          },
          error: (err: unknown) => this.failed(err),
        });
      });
  }

  protected reject(r: SignupRequest): void {
    const data: ReasonDialogData = {
      title: 'ไม่ยืนยันคำขอสมัคร',
      message: `${r.fullName} (${r.username}) จะเห็นเหตุผลนี้เมื่อลองเข้าสู่ระบบ และสมัครใหม่ได้`,
      label: 'เหตุผลที่ไม่ยืนยัน',
      confirmText: 'ไม่ยืนยัน',
    };
    this.dialog
      .open<ReasonDialog, ReasonDialogData, string>(ReasonDialog, { data, width: '480px' })
      .afterClosed()
      .subscribe((reason) => {
        if (!reason) return;
        this.busy.set(true);
        this.signups.reject(r.id, reason).subscribe({
          next: () => this.done(`ไม่ยืนยันคำขอของ ${r.fullName} แล้ว`),
          error: (err: unknown) => this.failed(err),
        });
      });
  }

  private done(message: string): void {
    this.busy.set(false);
    this.notify.success(message);
    this.load();
  }

  /** Reloads too: another ADMIN may have decided first. */
  private failed(err: unknown): void {
    this.busy.set(false);
    this.notify.error(err);
    this.load();
  }
}
