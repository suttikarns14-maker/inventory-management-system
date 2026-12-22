import { BreakpointObserver } from '@angular/cdk/layout';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { MatMenuModule } from '@angular/material/menu';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatToolbarModule } from '@angular/material/toolbar';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { catchError, EMPTY, filter, map, merge, startWith, switchMap } from 'rxjs';
import { Role, ROLE_LABELS } from '../../shared/models/user';
import { AuthService } from '../auth/auth.service';
import { MockBackend, USE_MOCK_API } from '../mock/mock-backend';
import { RequestService } from '../../features/inventory/request.service';
import { CartService } from '../../features/inventory/cart.service';
import { MatBadgeModule } from '@angular/material/badge';
import { MatDialog } from '@angular/material/dialog';
import { PasswordDialog, PasswordDialogData } from '../../shared/components/password-dialog';
import { Notify } from '../../shared/services/notify';
import { PasswordResetService } from '../../shared/services/password-reset.service';
import { SignupService } from '../../shared/services/signup.service';

interface NavItem {
  path: string;
  label: string;
  icon: string;
  roles?: Role[];
}

const NAV: NavItem[] = [
  { path: '/dashboard', label: 'ภาพรวมคลัง', icon: 'dashboard', roles: ['ADMIN', 'STAFF'] },
  { path: '/units', label: 'ค้นหา S/N', icon: 'qr_code_2', roles: ['ADMIN', 'STAFF'] },
  { path: '/materials', label: 'รายการวัสดุ', icon: 'inventory_2' },
  { path: '/materials/links', label: 'สรุปลิงก์วัสดุ', icon: 'link', roles: ['ADMIN', 'STAFF'] },
  { path: '/inventory/receive', label: 'รับเข้า', icon: 'add_box', roles: ['ADMIN', 'STAFF'] },
  { path: '/inventory/requests', label: 'คำขอเบิก', icon: 'approval' },
  { path: '/inventory/history', label: 'ประวัติรับ-จ่าย', icon: 'history' },
  { path: '/units/moves', label: 'ประวัติการย้าย', icon: 'swap_horiz', roles: ['ADMIN', 'STAFF'] },
  { path: '/settings/categories', label: 'หมวดหมู่วัสดุ', icon: 'category', roles: ['ADMIN'] },
  { path: '/settings/lookups', label: 'ข้อมูลอ้างอิง', icon: 'list_alt', roles: ['ADMIN'] },
  { path: '/purchase-proposals', label: 'เสนอซื้อวัสดุใหม่', icon: 'add_shopping_cart', roles: ['ADMIN', 'STAFF'] },
  { path: '/settings/users', label: 'จัดการผู้ใช้', icon: 'group', roles: ['ADMIN'] },
  { path: '/settings/import', label: 'นำเข้าข้อมูล', icon: 'upload_file', roles: ['ADMIN'] },
  { path: '/settings/deletion-logs', label: 'ประวัติการลบวัสดุ', icon: 'delete_sweep', roles: ['ADMIN'] },
];

@Component({
  selector: 'app-shell',
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    MatSidenavModule,
    MatToolbarModule,
    MatListModule,
    MatIconModule,
    MatButtonModule,
    MatMenuModule,
    MatBadgeModule,
  ],
  templateUrl: './shell.html',
  styleUrl: './shell.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Shell {
  private auth = inject(AuthService);
  private router = inject(Router);
  private dialog = inject(MatDialog);
  private notify = inject(Notify);
  // Only create the mock store when the mock is on; otherwise it would seed localStorage for nothing.
  private mock = USE_MOCK_API ? inject(MockBackend) : null;

  protected readonly useMock = USE_MOCK_API;
  protected readonly user = this.auth.user;
  /** D21: materials in the withdrawal cart. */
  protected readonly cartCount = inject(CartService).count;
  /** STAFF/ADMIN: requests waiting for approval (D17), refreshed on every navigation. */
  protected readonly pending = signal(0);
  private signups = inject(SignupService);
  private resets = inject(PasswordResetService);
  /** ADMIN: people waiting for an account (D31) or a reset link (D34), refreshed on every navigation and decision. */
  protected readonly usersWaiting = computed(() => this.signups.pending() + this.resets.waiting());

  constructor() {
    if (!this.auth.hasRole('ADMIN', 'STAFF')) return;
    const requests = inject(RequestService);
    this.router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd),
        startWith(null),
        switchMap(() => requests.pendingCount()),
        takeUntilDestroyed(),
      )
      .subscribe({ next: (n) => this.pending.set(n), error: () => this.pending.set(0) });

    if (!this.auth.hasRole('ADMIN')) return;
    this.router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd),
        startWith(null),
        // The list calls themselves update the counts; a failed one leaves its count and tries again next time.
        switchMap(() =>
          merge(
            this.signups.list({ status: 'PENDING', limit: 1 }).pipe(catchError(() => EMPTY)),
            this.resets.list({ status: 'WAITING', limit: 1 }).pipe(catchError(() => EMPTY)),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe();
  }

  /** D35: /materials/links is its own menu item, so 'รายการวัสดุ' is not lit there too. */
  protected readonly onLinksPage = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.router.url.startsWith('/materials/links')),
    ),
    { initialValue: this.router.url.startsWith('/materials/links') },
  );
  protected readonly roleLabel = computed(() => {
    const role = this.auth.role();
    return role ? ROLE_LABELS[role] : '';
  });
  protected readonly nav = computed(() => {
    const role = this.auth.role();
    return NAV.filter((item) => !item.roles || (role && item.roles.includes(role)));
  });
  protected readonly isMobile = toSignal(
    inject(BreakpointObserver)
      .observe('(max-width: 959px)')
      .pipe(map((state) => state.matches)),
    { initialValue: false },
  );

  protected changePassword(): void {
    const data: PasswordDialogData = {
      title: 'เปลี่ยนรหัสผ่าน',
      currentLabel: 'รหัสผ่านปัจจุบัน',
      save: (input) => this.auth.changePassword(input),
    };
    this.dialog
      .open<PasswordDialog, PasswordDialogData, boolean>(PasswordDialog, { data, width: '440px' })
      .afterClosed()
      .subscribe((saved) => {
        if (saved) this.notify.success('เปลี่ยนรหัสผ่านแล้ว ครั้งหน้าให้ใช้รหัสผ่านใหม่เข้าสู่ระบบ');
      });
  }

  protected logout(): void {
    const done = () => this.router.navigate(['/login']);
    this.auth.logout().subscribe({ next: done, error: done });
  }

  protected resetData(): void {
    if (confirm('ล้างข้อมูลทั้งหมดและกลับไปใช้ข้อมูลตัวอย่างเริ่มต้น?')) {
      this.mock?.reset();
      location.reload();
    }
  }
}
