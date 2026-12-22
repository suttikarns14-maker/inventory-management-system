import { inject } from '@angular/core';
import { Routes } from '@angular/router';
import { authGuard, guestGuard } from './core/auth/auth.guard';
import { AuthService, homeFor } from './core/auth/auth.service';
import { Shell } from './core/layout/shell';

// Role rules mirror spec §1; the back-end enforces them again.
export const routes: Routes = [
  {
    path: 'login',
    title: 'เข้าสู่ระบบ',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/login-page').then((m) => m.LoginPage),
  },
  {
    path: 'signup',
    title: 'สมัครสมาชิก',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/signup-page').then((m) => m.SignupPage),
  },
  {
    path: 'forgot-password',
    title: 'ลืมรหัสผ่าน',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/forgot-password-page').then((m) => m.ForgotPasswordPage),
  },
  {
    // D34: no guard, since the link may be opened where another account is signed in.
    path: 'reset-password',
    title: 'ตั้งรหัสผ่านใหม่',
    loadComponent: () => import('./features/auth/reset-password-page').then((m) => m.ResetPasswordPage),
  },
  {
    path: '403',
    title: 'ไม่มีสิทธิ์เข้าถึง',
    loadComponent: () => import('./features/errors/forbidden-page').then((m) => m.ForbiddenPage),
  },
  {
    // Printable withdrawal form, outside the shell so only the sheet prints (D17).
    path: 'inventory/transactions/:id/document',
    title: 'ใบเบิกวัสดุ',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/inventory/withdrawal-document-page').then((m) => m.WithdrawalDocumentPage),
  },
  {
    path: '',
    component: Shell,
    canActivate: [authGuard],
    canActivateChild: [authGuard],
    children: [
      {
        path: 'dashboard',
        title: 'ภาพรวมคลัง',
        data: { roles: ['ADMIN', 'STAFF'] },
        loadComponent: () =>
          import('./features/dashboard/dashboard-page').then((m) => m.DashboardPage),
      },
      {
        path: 'materials',
        title: 'รายการวัสดุ',
        loadComponent: () =>
          import('./features/materials/material-list-page').then((m) => m.MaterialListPage),
      },
      {
        path: 'materials/new',
        title: 'เพิ่มวัสดุ',
        data: { roles: ['ADMIN', 'STAFF'] },
        loadComponent: () =>
          import('./features/materials/material-form-page').then((m) => m.MaterialFormPage),
      },
      {
        // D35: before materials/:id, which would take 'links' for an id
        path: 'materials/links',
        title: 'สรุปลิงก์วัสดุ',
        data: { roles: ['ADMIN', 'STAFF'] },
        loadComponent: () =>
          import('./features/materials/material-links-page').then((m) => m.MaterialLinksPage),
      },
      {
        path: 'materials/:id/edit',
        title: 'แก้ไขวัสดุ',
        data: { roles: ['ADMIN'] },
        loadComponent: () =>
          import('./features/materials/material-form-page').then((m) => m.MaterialFormPage),
      },
      {
        path: 'materials/:id',
        title: 'รายละเอียดวัสดุ',
        loadComponent: () =>
          import('./features/materials/material-detail-page').then((m) => m.MaterialDetailPage),
      },
      {
        path: 'units',
        title: 'ค้นหา Serial Number',
        data: { roles: ['ADMIN', 'STAFF'] },
        loadComponent: () => import('./features/inventory/units-page').then((m) => m.UnitsPage),
      },
      {
        path: 'units/moves',
        title: 'ประวัติการย้าย',
        data: { roles: ['ADMIN', 'STAFF'] },
        loadComponent: () => import('./features/inventory/move-history-page').then((m) => m.MoveHistoryPage),
      },
      {
        path: 'cart',
        title: 'ตะกร้าเบิกวัสดุ',
        loadComponent: () => import('./features/inventory/cart-page').then((m) => m.CartPage),
      },
      {
        path: 'inventory/receive',
        title: 'รับเข้าวัสดุ',
        data: { roles: ['ADMIN', 'STAFF'] },
        loadComponent: () => import('./features/inventory/receive-page').then((m) => m.ReceivePage),
      },
      {
        // D21: the old combined page; bookmarks land on its replacement.
        path: 'inventory/transactions',
        pathMatch: 'full',
        redirectTo: () => (inject(AuthService).hasRole('ADMIN', 'STAFF') ? '/inventory/receive' : '/materials'),
      },
      {
        path: 'inventory/requests',
        title: 'คำขอเบิก',
        loadComponent: () =>
          import('./features/inventory/request-list-page').then((m) => m.RequestListPage),
      },
      {
        path: 'purchase-proposals',
        title: 'เสนอซื้อวัสดุใหม่',
        data: { roles: ['ADMIN', 'STAFF'] },
        loadComponent: () =>
          import('./features/proposals/proposals-page').then((m) => m.ProposalsPage),
      },
      {
        path: 'purchase-proposals/logs',
        title: 'ประวัติแก้ไข / ลบรายการเสนอซื้อ',
        data: { roles: ['ADMIN', 'STAFF'] },
        loadComponent: () =>
          import('./features/proposals/proposal-logs-page').then((m) => m.ProposalLogsPage),
      },
      {
        path: 'inventory/requests/:id/approve',
        title: 'อนุมัติคำขอเบิก',
        data: { roles: ['ADMIN', 'STAFF'] },
        loadComponent: () =>
          import('./features/inventory/request-approve-page').then((m) => m.RequestApprovePage),
      },
      {
        path: 'inventory/requests/:id/receive',
        title: 'เซ็นรับของ',
        loadComponent: () =>
          import('./features/inventory/request-receipt-page').then((m) => m.RequestReceiptPage),
      },
      {
        path: 'inventory/history',
        title: 'ประวัติรับ-จ่าย',
        loadComponent: () =>
          import('./features/inventory/history-page').then((m) => m.HistoryPage),
      },
      {
        path: 'settings/users',
        title: 'จัดการผู้ใช้',
        data: { roles: ['ADMIN'] },
        loadComponent: () => import('./features/settings/users-page').then((m) => m.UsersPage),
      },
      {
        path: 'settings/categories',
        title: 'หมวดหมู่วัสดุ',
        data: { roles: ['ADMIN'] },
        loadComponent: () =>
          import('./features/settings/categories-page').then((m) => m.CategoriesPage),
      },
      {
        path: 'settings/lookups',
        title: 'ข้อมูลอ้างอิง',
        data: { roles: ['ADMIN'] },
        loadComponent: () => import('./features/settings/lookups-page').then((m) => m.LookupsPage),
      },
      {
        path: 'settings/import',
        title: 'นำเข้าข้อมูล',
        data: { roles: ['ADMIN'] },
        loadComponent: () => import('./features/settings/import-page').then((m) => m.ImportPage),
      },
      {
        path: 'settings/deletion-logs',
        title: 'ประวัติการลบวัสดุ',
        data: { roles: ['ADMIN'] },
        loadComponent: () =>
          import('./features/settings/deletion-logs-page').then((m) => m.DeletionLogsPage),
      },
      { path: '', pathMatch: 'full', redirectTo: () => homeFor(inject(AuthService).role()) },
    ],
  },
  { path: '**', redirectTo: '' },
];
