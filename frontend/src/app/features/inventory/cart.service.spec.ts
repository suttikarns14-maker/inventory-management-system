import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '../../core/auth/auth.service';
import { Material } from '../../shared/models/material';
import { User } from '../../shared/models/user';
import { CartService } from './cart.service';

const user = (id: string): User => ({
  id,
  username: id,
  fullName: id,
  role: 'USER',
  isActive: true,
  createdAt: '',
  updatedAt: '',
});
const material = (id: string, currentQuantity = 10) => ({ id, code: id, name: id, currentQuantity }) as Material;

function setup() {
  TestBed.configureTestingModule({ providers: [provideHttpClient()] });
  const auth = TestBed.inject(AuthService);
  auth.user.set(user('a'));
  const cart = TestBed.inject(CartService);
  TestBed.tick();
  return { auth, cart };
}

describe('CartService', () => {
  it('adds a material and merges repeats', () => {
    const { cart } = setup();
    cart.add(material('m1'), 2);
    cart.add(material('m1', 7), 3);
    cart.add(material('m2'), 1);
    expect(cart.lines().map((l) => [l.material.id, l.quantity])).toEqual([
      ['m1', 5],
      ['m2', 1],
    ]);
    expect(cart.lines()[0]!.material.currentQuantity).toBe(7);
    expect(cart.count()).toBe(2);
  });

  it('updates, refreshes, removes and clears', () => {
    const { cart } = setup();
    cart.add(material('m1'), 1);
    cart.add(material('m2'), 1);
    cart.setQuantity('m1', 4);
    cart.replaceMaterials([material('m1', 3)]);
    expect(cart.lines()[0]).toEqual({ material: material('m1', 3), quantity: 4 });
    cart.remove('m2');
    expect(cart.count()).toBe(1);
    cart.clear();
    expect(cart.lines()).toEqual([]);
  });

  it('empties when the user changes (logout or someone else logs in)', () => {
    const { auth, cart } = setup();
    cart.add(material('m1'), 1);
    auth.user.set(user('b'));
    TestBed.tick();
    expect(cart.lines()).toEqual([]);
    cart.add(material('m1'), 1);
    auth.user.set(null);
    TestBed.tick();
    expect(cart.lines()).toEqual([]);
  });
});
