import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { PasswordReset } from '../../shared/models/password-reset';
import { PasswordResets } from './password-resets';
import { ResetLinkDialog } from './reset-link-dialog';

const row = (extra: Partial<PasswordReset> = {}): PasswordReset => ({
  id: 'r1', status: 'PENDING', requestedAt: '2026-12-21T03:00:00.000Z',
  user: { id: 'u1', username: 'somying', fullName: 'สมหญิง ใจดี', role: 'USER' },
  email: 'somying@example.com', phone: '3456', department: 'ไอที', canIssue: true,
  sentTo: null, issuedAt: null, issuedBy: null, expiresAt: null, closedAt: null, closedBy: null,
  ...extra,
});

async function show(...items: PasswordReset[]) {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  const fixture = TestBed.createComponent(PasswordResets);
  fixture.componentRef.setInput('status', 'OPEN');
  await fixture.whenStable();
  const http = TestBed.inject(HttpTestingController);
  const meta = { page: 1, limit: 20, total: items.length, totalPages: 1 };
  http.expectOne((r) => r.url === '/api/v1/password-resets').flush({ success: true, data: items, meta });
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const button = (text: string) => [...el.querySelectorAll('button')].find((b) => b.textContent!.trim() === text);
  return { fixture, http, el, button };
}

describe('PasswordResets (D34)', () => {
  afterEach(() => {
    TestBed.inject(MatDialog).closeAll();
    vi.restoreAllMocks();
  });

  it('issues a link and shows it ready to mail to the address of the signup', async () => {
    const { fixture, http, button } = await show(row());
    button('ออกลิงก์')!.click();
    const link = { token: 'T'.repeat(43), email: 'somying@example.com', expiresAt: '2026-12-23T03:00:00.000Z' };
    http.expectOne('/api/v1/password-resets/r1/issue').flush({ success: true, data: link });
    await fixture.whenStable();
    const ref = TestBed.inject(MatDialog).openDialogs[0]!;
    expect(ref.componentInstance).toBeInstanceOf(ResetLinkDialog);
    expect(ref.disableClose).toBe(true);
    const mailto = document.querySelector<HTMLAnchorElement>('mat-dialog-container a[href^="mailto:"]')!.href;
    const url = new URL(mailto);
    expect(url.pathname).toBe('somying@example.com');
    expect(url.searchParams.get('body')).toContain(`${location.origin}/reset-password#${link.token}`);
    expect(url.searchParams.get('body')).toContain('somying');
    expect(mailto.length).toBeLessThan(2000);
  });

  it('asks before replacing a link that was already sent', async () => {
    const { http, button } = await show(row({ status: 'ISSUED', issuedAt: '2026-12-21T04:00:00.000Z', sentTo: 'a@b.c' }));
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    button('ออกลิงก์ใหม่')!.click();
    expect(window.confirm).toHaveBeenCalled();
    http.expectNone('/api/v1/password-resets/r1/issue');
  });

  it('offers no link without an email and says what to do instead', async () => {
    const { el, button } = await show(row({ email: null, canIssue: false }));
    expect(button('ออกลิงก์')).toBeUndefined();
    expect(button('ปฏิเสธ')).toBeDefined();
    expect(el.textContent).toContain('ตั้งรหัสผ่านใหม่');
    expect(el.textContent).not.toContain('รอออกลิงก์');
  });

  it('shows when the owner asked again after a link was issued', async () => {
    const { el } = await show(row({ status: 'ISSUED', issuedAt: '2026-12-21T02:00:00.000Z' }));
    expect(el.textContent).toContain('ขออีกครั้ง');
  });
});
