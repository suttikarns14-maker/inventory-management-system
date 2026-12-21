import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { FormGroup } from '@angular/forms';
import { provideRouter } from '@angular/router';
import { SignupPage } from './signup-page';

const input = {
  fullName: 'สมหญิง ใจดี',
  staffNo: '1234',
  departmentId: 'd1',
  phone: '3456',
  email: 'somying@example.com',
  username: 'somying',
  password: 'Signup-pass-1',
};

describe('SignupPage (D31)', () => {
  async function submit(values: object) {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    const fixture = TestBed.createComponent(SignupPage);
    const http = TestBed.inject(HttpTestingController);
    http
      .expectOne('/api/v1/auth/signup-options')
      .flush({ success: true, data: { departments: [{ id: 'd1', name: 'ไอที' }] } });
    const { form } = fixture.componentInstance as unknown as { form: FormGroup };
    form.setValue({ ...input, departmentId: { id: 'd1', name: 'ไอที' }, confirm: input.password, ...values });
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    return { fixture, http, form, el };
  }

  it('sends the form without the confirmation, then says to wait for approval', async () => {
    const { fixture, http, el } = await submit({});
    const req = http.expectOne('/api/v1/auth/signup');
    expect(req.request.body).toEqual(input);
    req.flush({ success: true, data: null }, { status: 201, statusText: 'Created' });
    await fixture.whenStable();
    expect(el.querySelector('form')).toBeNull();
    expect(el.textContent).toContain('รอผู้ดูแลระบบยืนยัน');
  });

  it('sends nothing while the passwords differ or a field is wrong', async () => {
    const { http, el } = await submit({ confirm: 'Other-pass-1', staffNo: 'พวช. 1', departmentId: 'ไอ' });
    http.expectNone('/api/v1/auth/signup');
    expect(el.textContent).toContain('รหัสผ่านทั้งสองช่องไม่ตรงกัน');
    expect(el.textContent).toContain('ไม่ต้องมีคำว่า พวช.');
    expect(el.textContent).toContain('กรุณาเลือกหน่วยงานจากรายการ');
  });

  it('shows a server error under its field and keeps what was typed', async () => {
    const { fixture, http, form, el } = await submit({});
    const message = 'ชื่อผู้ใช้นี้ถูกใช้แล้ว';
    http
      .expectOne('/api/v1/auth/signup')
      .flush(
        { success: false, error: { code: 'DUPLICATE_CODE', message, details: [{ field: 'username', message }] } },
        { status: 409, statusText: 'Conflict' },
      );
    await fixture.whenStable();
    expect(el.textContent).toContain(message);
    expect(form.value.email).toBe(input.email);
    expect(el.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBe(false);
  });
});
