import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { FormGroup } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { User } from '../../shared/models/user';
import { UserDialog } from './user-dialog';

const departments = [
  { id: 'd1', name: 'ไอที', kind: 'MAIN', isActive: true, buildingId: null, floor: null },
  { id: 'd2', name: 'หน่วยที่ปิดแล้ว', kind: 'SUB', isActive: false, buildingId: null, floor: null },
];
const user = {
  id: 'u1', username: 'somying', fullName: 'สมหญิง', role: 'USER', isActive: true, createdAt: '', updatedAt: '',
  email: null, phone: null, staffNo: null, departmentId: 'd2',
} satisfies User;

async function open(data: User | null) {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: MAT_DIALOG_DATA, useValue: data },
      { provide: MatDialogRef, useValue: { close: () => undefined } },
    ],
  });
  const fixture = TestBed.createComponent(UserDialog);
  const http = TestBed.inject(HttpTestingController);
  http
    .expectOne('/api/v1/lookups')
    .flush({ success: true, data: { departments, buildings: [], storageLocations: [], floors: [] } });
  if (data) http.expectOne('/api/v1/users/u1/email-logs').flush({ success: true, data: [] });
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const { form } = fixture.componentInstance as unknown as { form: FormGroup };
  const submit = async () => {
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
  };
  return { http, form, el, submit };
}

describe('contact details in the user dialog (D34)', () => {
  it('can be left empty, and keeps a department that was closed later', async () => {
    const { http, submit, el } = await open(user);
    expect(el.querySelector<HTMLInputElement>('[formcontrolname=departmentId]')!.value).toBe('หน่วยที่ปิดแล้ว');
    await submit();
    expect(http.expectOne('/api/v1/users/u1').request.body).toEqual({
      fullName: 'สมหญิง', role: 'USER', isActive: true, email: null, phone: null, staffNo: null, departmentId: 'd2',
    });
  });

  it('sends what was filled in later, and null for a cleared box', async () => {
    const { http, form, submit } = await open({ ...user, phone: '3456' });
    form.patchValue({ email: 'a@example.com', phone: '', staffNo: '0012', departmentId: departments[0] });
    await submit();
    expect(http.expectOne('/api/v1/users/u1').request.body).toMatchObject({
      email: 'a@example.com', phone: null, staffNo: '0012', departmentId: 'd1',
    });
  });

  it('sends nothing while a filled box is wrong', async () => {
    const { http, form, submit } = await open(user);
    for (const wrong of [{ email: 'x' }, { staffNo: 'A1' }, { phone: 'ab' }, { departmentId: 'ไอ' }]) {
      form.reset({ ...form.value, email: '', phone: '', staffNo: '', departmentId: null, ...wrong });
      await submit();
    }
    http.expectNone('/api/v1/users/u1');
  });
});
