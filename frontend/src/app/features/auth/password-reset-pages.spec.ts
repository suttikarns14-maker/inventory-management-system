import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormGroup } from '@angular/forms';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { ForgotPasswordPage } from './forgot-password-page';
import { ResetPasswordPage } from './reset-password-page';

async function open<T>(page: Type<T>, fragment: string | null = null) {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      { provide: ActivatedRoute, useValue: { snapshot: { fragment } } },
    ],
  });
  const fixture = TestBed.createComponent(page);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  return {
    el,
    http: TestBed.inject(HttpTestingController),
    settle: () => fixture.whenStable(),
    async submit(values: object) {
      (fixture.componentInstance as unknown as { form: FormGroup }).form.setValue(values);
      el.querySelector('form')!.dispatchEvent(new Event('submit'));
      await fixture.whenStable();
    },
  };
}

describe('ForgotPasswordPage (D34)', () => {
  it('sends the username, then says where the link goes without saying the account exists', async () => {
    const { el, http, settle, submit } = await open(ForgotPasswordPage);
    await submit({ username: ' somying ' });
    const req = http.expectOne('/api/v1/auth/forgot-password');
    expect(req.request.body).toEqual({ username: 'somying' });
    req.flush({ success: true, data: null });
    await settle();
    expect(el.querySelector('form')).toBeNull();
    expect(el.textContent).toContain('ถ้ามีบัญชีนี้');
    expect(el.textContent).toContain('เครือข่ายโรงพยาบาล');
  });

  it('sends nothing without a username', async () => {
    const { http, submit } = await open(ForgotPasswordPage);
    await submit({ username: '  ' });
    http.expectNone('/api/v1/auth/forgot-password');
  });
});

describe('ResetPasswordPage (D34)', () => {
  const good = { password: 'Fresh-pass-1', confirm: 'Fresh-pass-1' };

  it('sends the token of the link with the new password', async () => {
    const { el, http, settle, submit } = await open(ResetPasswordPage, 'tok_en-1');
    await submit(good);
    const req = http.expectOne('/api/v1/auth/reset-password');
    expect(req.request.body).toEqual({ token: 'tok_en-1', password: good.password });
    req.flush({ success: true, data: null });
    await settle();
    expect(el.textContent).toContain('ตั้งรหัสผ่านใหม่แล้ว');
  });

  it('sends nothing while the passwords differ or are weak', async () => {
    const { http, submit } = await open(ResetPasswordPage, 't');
    await submit({ ...good, confirm: 'Other-pass-1' });
    await submit({ password: 'weak', confirm: 'weak' });
    http.expectNone('/api/v1/auth/reset-password');
  });

  it('offers a new request when the link no longer works, or has no token', async () => {
    const { el, http, settle, submit } = await open(ResetPasswordPage, 't');
    await submit(good);
    http
      .expectOne('/api/v1/auth/reset-password')
      .flush({ success: false, error: { code: 'RESET_LINK_INVALID', message: 'x' } }, { status: 400, statusText: 'Bad' });
    await settle();
    expect(el.querySelector('a[href="/forgot-password"]')).not.toBeNull();
    TestBed.resetTestingModule();
    expect((await open(ResetPasswordPage)).el.textContent).toContain('ใช้ไม่ได้แล้ว');
  });

  it('keeps the form on any other error, so the link can be tried again', async () => {
    const { el, http, settle, submit } = await open(ResetPasswordPage, 't');
    await submit(good);
    http
      .expectOne('/api/v1/auth/reset-password')
      .flush({ success: false, error: { code: 'INTERNAL_ERROR', message: 'ลองใหม่' } }, { status: 500, statusText: 'E' });
    await settle();
    expect(el.querySelector('form')).not.toBeNull();
    expect(el.querySelector('[role=alert]')!.textContent).toContain('ลองใหม่');
  });
});
