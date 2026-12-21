import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { FormGroup } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { UserDialog } from '../../features/settings/user-dialog';
import { User } from '../models/user';

describe('role explanation in the user dialog', () => {
  async function open(user: User | null) {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MAT_DIALOG_DATA, useValue: user },
        { provide: MatDialogRef, useValue: {} },
      ],
    });
    const fixture = TestBed.createComponent(UserDialog);
    await fixture.whenStable();
    const { form } = fixture.componentInstance as unknown as { form: FormGroup };
    const text = () => (fixture.nativeElement as HTMLElement).querySelector('app-role-help')!.textContent;
    const pick = async (role: string) => {
      form.patchValue({ role });
      await fixture.whenStable();
    };
    return { text, pick };
  }

  it('follows the picked role and warns about ADMIN', async () => {
    const { text, pick } = await open(null);
    expect(text()).toContain('สำหรับคนที่ต้องการเบิกของ');
    await pick('STAFF');
    expect(text()).toContain('อนุมัติคำขอเบิกของคนอื่น');
    expect(text()).not.toContain('ให้เฉพาะคนที่ดูแลทั้งระบบ');
    await pick('ADMIN');
    expect(text()).toContain('ให้เฉพาะคนที่ดูแลทั้งระบบ');
    expect(text()).not.toContain('มีผลทันที'); // a new user has no open pages
  });

  it('says a change applies at once only while the role differs from the saved one', async () => {
    const { text, pick } = await open({ id: 'u1', username: 'a', fullName: 'ก', role: 'STAFF', isActive: true } as User);
    expect(text()).not.toContain('มีผลทันที');
    await pick('USER');
    expect(text()).toContain('มีผลทันที');
    await pick('STAFF');
    expect(text()).not.toContain('มีผลทันที');
  });
});
