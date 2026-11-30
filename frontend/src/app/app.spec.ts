import { provideHttpClient } from '@angular/common/http';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter, Router } from '@angular/router';
import { App } from './app';
import { AuthService } from './core/auth/auth.service';
import { User } from './shared/models/user';

@Component({ template: 'หน้าเดิม <button type="button">บันทึก</button>' })
class OldPage {}

@Component({ template: '<button type="button">รับคืน</button>' })
class OldDialog {}

beforeEach(() => {
  vi.stubGlobal(
    'BroadcastChannel',
    class {
      onmessage = null;
      postMessage() {}
      close() {}
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

async function setup() {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideRouter([{ path: '', component: OldPage }])],
  });
  const fixture = TestBed.createComponent(App);
  await TestBed.inject(Router).navigateByUrl('/');
  await fixture.whenStable();
  return { fixture, el: fixture.nativeElement as HTMLElement, auth: TestBed.inject(AuthService) };
}

describe('App when the account changes (D27)', () => {
  it('shows the page while the account is unchanged', async () => {
    const { el } = await setup();
    expect(el.textContent).toContain('หน้าเดิม');
    expect(el.querySelector('app-session-changed')).toBeNull();
  });

  // Otherwise the next person to log in on this tab finds the last one's dialog, data included.
  it('closes open dialogs when the session is lost', async () => {
    const { fixture, auth } = await setup();
    auth.user.set({ id: 'u1', role: 'STAFF' } as User);
    await fixture.whenStable();
    const dialog = TestBed.inject(MatDialog);
    dialog.open(OldDialog);
    await fixture.whenStable();
    expect(dialog.openDialogs).toHaveLength(1);

    auth.user.set(null); // what the interceptor does on a 401
    await fixture.whenStable();
    await vi.waitFor(() => expect(dialog.openDialogs).toHaveLength(0));
  });

  it('replaces the page and closes open dialogs when it changes', async () => {
    const { fixture, el, auth } = await setup();
    el.querySelector('button')!.focus(); // Material gives focus back to this when the dialog closes
    const dialog = TestBed.inject(MatDialog);
    let closedWith: unknown = 'still open';
    dialog.open(OldDialog).afterClosed().subscribe((v) => (closedWith = v));
    await fixture.whenStable();

    auth.sessionChanged.set(true);
    await fixture.whenStable();
    await vi.waitFor(() => expect(closedWith).toBeUndefined());

    expect(dialog.openDialogs).toHaveLength(0);
    expect(el.textContent).not.toContain('หน้าเดิม');
    expect(el.querySelector('router-outlet')).toBeNull();
    const alert = el.querySelector('[role=alertdialog]')!;
    const text = (attr: string) => el.querySelector('#' + alert.getAttribute(attr))!.textContent!.trim();
    expect(text('aria-labelledby')).toBe('บัญชีหรือสิทธิ์ที่ใช้อยู่เปลี่ยนไปแล้ว');
    expect(text('aria-describedby')).toBe(
      'หน้านี้หยุดทำงานเพื่อไม่ให้บันทึกผิดบัญชี ตะกร้า ลายเซ็น และข้อมูลที่ยังไม่ได้ส่งถูกล้างแล้ว',
    );
    expect(document.activeElement!.textContent).toContain('โหลดหน้าใหม่');
  });
});
