import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatTabsModule } from '@angular/material/tabs';
import { MatTooltipModule } from '@angular/material/tooltip';
import { debounceTime, distinctUntilChanged } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { PasswordDialog, PasswordDialogData } from '../../shared/components/password-dialog';
import { Page } from '../../shared/models/api';
import { ListedUser, ROLE_LABELS, User } from '../../shared/models/user';
import { Notify } from '../../shared/services/notify';
import { PasswordResetService } from '../../shared/services/password-reset.service';
import { SignupService } from '../../shared/services/signup.service';
import { PasswordResets } from './password-resets';
import { SignupRequests } from './signup-requests';
import { UserDialog } from './user-dialog';
import { UserService } from './user.service';

@Component({
  selector: 'app-users-page',
  imports: [
    ReactiveFormsModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatIconModule,
    MatPaginatorModule,
    MatTooltipModule,
    MatTabsModule,
    SignupRequests,
    PasswordResets,
  ],
  template: `
    <div class="page-header">
      <h1>จัดการผู้ใช้</h1>
      <button mat-flat-button (click)="open(null)"><mat-icon>person_add</mat-icon> เพิ่มผู้ใช้</button>
    </div>

    <mat-tab-group animationDuration="0" mat-stretch-tabs="false">
      <mat-tab label="ผู้ใช้">
        <section class="card">
          <div class="filters">
            <mat-form-field>
              <mat-label>ค้นหาชื่อหรือชื่อผู้ใช้</mat-label>
              <mat-icon matPrefix>search</mat-icon>
              <!-- Keeps Chrome from filling a saved username here when a password box opens. -->
              <input matInput [formControl]="search" autocomplete="off" />
            </mat-form-field>
          </div>

          <div class="table-wrap">
            <table class="simple">
              <thead>
                <tr>
                  <th>ชื่อ-นามสกุล</th>
                  <th>ชื่อผู้ใช้</th>
                  <th>สิทธิ์</th>
                  <th>สถานะ</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                @for (u of result()?.items ?? []; track u.id) {
                  <tr>
                    <td>
                      {{ u.fullName }}
                      @if (u.id === me()?.id) {
                        <span class="muted">(คุณ)</span>
                      }
                      @if (u.email) {
                        <div class="muted">{{ u.email }}</div>
                      } @else {
                        <div><span class="badge badge-warn">ไม่มีอีเมล</span></div>
                      }
                    </td>
                    <td>{{ u.username }}</td>
                    <td>{{ roleLabels[u.role] }}</td>
                    <td>
                      <span [class]="u.isActive ? 'badge badge-ok' : 'badge badge-neutral'">
                        {{ u.isActive ? 'ใช้งาน' : 'ปิดใช้งาน' }}
                      </span>
                    </td>
                    <td class="num nowrap">
                      <button mat-icon-button (click)="open(u)" matTooltip="แก้ไข" aria-label="แก้ไข">
                        <mat-icon>edit</mat-icon>
                      </button>
                      <button
                        mat-icon-button
                        (click)="resetPassword(u)"
                        matTooltip="ตั้งรหัสผ่านใหม่"
                        aria-label="ตั้งรหัสผ่านใหม่"
                      >
                        <mat-icon>key</mat-icon>
                      </button>
                      @if (u.deletable) {
                        <button mat-icon-button (click)="remove(u)" matTooltip="ลบบัญชีที่ไม่เคยมีรายการ" aria-label="ลบ">
                          <mat-icon>delete</mat-icon>
                        </button>
                      }
                    </td>
                  </tr>
                } @empty {
                  <tr><td colspan="5" class="empty">ไม่พบผู้ใช้</td></tr>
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
          <p class="muted">ลบได้เฉพาะบัญชีที่ไม่เคยมีรายการในระบบ บัญชีที่เคยมีรายการให้ปิดใช้งานแทน เพราะประวัติต้องอ้างถึงผู้ทำรายการ</p>
        </section>
      </mat-tab>
      <mat-tab [label]="pending() ? 'รอยืนยัน (' + pending() + ')' : 'รอยืนยัน'">
        <ng-template matTabContent>
          <section class="card">
            <app-signup-requests status="PENDING" (approved)="load()" />
          </section>
        </ng-template>
      </mat-tab>
      <mat-tab label="ประวัติการสมัคร">
        <ng-template matTabContent>
          <section class="card">
            <app-signup-requests status="DECIDED" />
          </section>
        </ng-template>
      </mat-tab>
      <mat-tab [label]="resetsWaiting() ? 'ลืมรหัสผ่าน (' + resetsWaiting() + ')' : 'ลืมรหัสผ่าน'">
        <ng-template matTabContent>
          <section class="card">
            <app-password-resets status="OPEN" (changed)="closed.load()" />
          </section>
          <section class="card">
            <h2>ประวัติการขอตั้งรหัสผ่าน</h2>
            <app-password-resets #closed status="CLOSED" />
          </section>
        </ng-template>
      </mat-tab>
    </mat-tab-group>
  `,
  styles: `
    .card {
      margin-top: 16px;
    }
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
export class UsersPage {
  private users = inject(UserService);
  private dialog = inject(MatDialog);
  private notify = inject(Notify);

  protected readonly me = inject(AuthService).user;
  /** D31: kept current by the shell and the waiting list. */
  protected readonly pending = inject(SignupService).pending;
  /** D34: the same way. */
  protected readonly resetsWaiting = inject(PasswordResetService).waiting;
  protected readonly roleLabels = ROLE_LABELS;
  protected readonly result = signal<Page<ListedUser> | null>(null);
  protected readonly page = signal(1);
  protected readonly search = new FormControl('', { nonNullable: true });

  constructor() {
    this.load();
    this.search.valueChanges
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed())
      .subscribe(() => {
        this.page.set(1);
        this.load();
      });
  }

  protected load(): void {
    this.users.list({ search: this.search.value.trim() || undefined, page: this.page(), limit: 20 }).subscribe({
      next: (page) => this.result.set(page),
      error: (err: unknown) => this.notify.error(err),
    });
  }

  protected onPage(e: PageEvent): void {
    this.page.set(e.pageIndex + 1);
    this.load();
  }

  protected open(user: User | null): void {
    this.dialog
      .open<UserDialog, User | null, User>(UserDialog, { data: user, width: '520px' })
      .afterClosed()
      .subscribe((saved) => {
        if (!saved) return;
        this.notify.success(`บันทึกผู้ใช้ ${saved.fullName} แล้ว`);
        this.load();
      });
  }

  protected remove(user: ListedUser): void {
    if (!confirm(`ลบบัญชี ${user.fullName} (${user.username}) ทิ้ง?\nลบแล้วกู้คืนไม่ได้`)) return;
    this.users.delete(user.id).subscribe({
      next: () => {
        this.notify.success(`ลบบัญชี ${user.fullName} แล้ว`);
        if (this.result()?.items.length === 1 && this.page() > 1) this.page.update((p) => p - 1);
        this.load();
      },
      error: (err: unknown) => {
        this.notify.error(err);
        this.load(); // it may have been used or deleted meanwhile
      },
    });
  }

  protected resetPassword(user: User): void {
    const data: PasswordDialogData = {
      title: 'ตั้งรหัสผ่านใหม่',
      message: `ตั้งรหัสผ่านใหม่ให้ ${user.fullName} (${user.username})`,
      currentLabel: 'รหัสผ่านของคุณ (ADMIN)',
      currentHint: 'ยืนยันว่าเป็นคุณก่อนเปลี่ยนรหัสผ่านของผู้อื่น',
      save: (input) => this.users.resetPassword(user.id, input),
    };
    this.dialog
      .open<PasswordDialog, PasswordDialogData, boolean>(PasswordDialog, { data, width: '440px' })
      .afterClosed()
      .subscribe((saved) => {
        if (saved) this.notify.success(`ตั้งรหัสผ่านใหม่ให้ ${user.fullName} แล้ว`);
      });
  }
}
