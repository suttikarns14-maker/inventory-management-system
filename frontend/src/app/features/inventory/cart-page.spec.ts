import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NEVER } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { Department } from '../../shared/models/lookup';
import { Material } from '../../shared/models/material';
import { CartPage } from './cart-page';
import { RequestService } from './request.service';

const me = { id: 'me', username: 'me', fullName: 'ฉัน' };
const other = { id: 'other', username: 'other', fullName: 'คนอื่น' };

function setup() {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      { provide: AuthService, useValue: { hasRole: () => true, user: signal({ id: 'me', fullName: 'ฉัน' }) } },
    ],
  });
  const page = TestBed.createComponent(CartPage).componentInstance;
  return { page, c: page['form'].controls };
}

describe('CartPage: who signed (D25)', () => {
  it('asks who signed only when withdrawing for someone else', () => {
    const { page, c } = setup();
    for (const requester of [other, 'พิมพ์ชื่อ']) {
      c.requester.setValue(requester);
      expect(page['onBehalf']()).toBe(true);
      expect(c.signedByProxy.value).toBeNull();
      expect(c.signedByProxy.hasError('required')).toBe(true);
      c.signedByProxy.setValue(false);
      expect(c.signedByProxy.valid).toBe(true);
    }
    for (const requester of [me, '', '   ']) {
      c.requester.setValue(requester);
      expect(page['onBehalf']()).toBe(false);
      expect(c.signedByProxy.valid).toBe(true);
    }
  });

  it('clears the signature when the choice changes', () => {
    const { c } = setup();
    c.requester.setValue(other);
    c.signedByProxy.setValue(false);
    c.signature.setValue('x');
    c.signedByProxy.setValue(true);
    expect(c.signature.value).toBe('');
  });

  it('clears the signature and the choice when the requester changes', () => {
    const { page, c } = setup();
    c.requester.setValue('ข');
    c.signedByProxy.setValue(true);
    c.signature.setValue('x');
    c.requester.setValue(me);
    expect(c.signature.value).toBe('');
    expect(c.signedByProxy.value).toBeNull();
    expect(page['onBehalf']()).toBe(false);
  });

  it('sends the choice only for someone else', () => {
    const { page, c } = setup();
    const create = vi.spyOn(TestBed.inject(RequestService), 'create').mockReturnValue(NEVER);
    const dept = { id: 'd', name: 'งาน' } as Department;
    c.requestingDepartmentId.setValue(dept);
    c.usingDepartmentId.setValue(dept);
    page['addLine']({ id: 'm', currentQuantity: 5 } as Material, 1);

    c.requester.setValue(other);
    c.signedByProxy.setValue(true);
    c.signature.setValue('x');
    page['submit']();
    expect(create.mock.lastCall![0]).toMatchObject({ requesterId: 'other', signedByProxy: true, signature: 'x' });

    c.requester.setValue(me);
    c.signature.setValue('y');
    page['submit']();
    expect(create).toHaveBeenCalledTimes(2);
    expect(create.mock.lastCall![0]).toMatchObject({ requesterId: 'me', signature: 'y' });
    expect(create.mock.lastCall![0]).not.toHaveProperty('signedByProxy');
  });
});
