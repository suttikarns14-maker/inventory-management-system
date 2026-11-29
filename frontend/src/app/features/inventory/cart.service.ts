import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { AuthService } from '../../core/auth/auth.service';
import { Material } from '../../shared/models/material';

export interface CartLine {
  material: Material;
  quantity: number;
}

/**
 * D21: materials picked for one withdrawal request. Memory only, so closing the browser starts
 * over, and it empties whenever the logged-in user changes (shared computers).
 */
@Injectable({ providedIn: 'root' })
export class CartService {
  private readonly _lines = signal<CartLine[]>([]);
  readonly lines = this._lines.asReadonly();
  readonly count = computed(() => this._lines().length);

  constructor() {
    const auth = inject(AuthService);
    let owner = auth.user()?.id ?? null;
    effect(() => {
      const id = auth.user()?.id ?? null;
      if (id !== owner) {
        owner = id;
        this.clear();
      }
    });
  }

  /** One line per material: adding it again adds to its quantity. */
  add(material: Material, quantity: number): void {
    this._lines.update((lines) =>
      lines.some((l) => l.material.id === material.id)
        ? lines.map((l) => (l.material.id === material.id ? { material, quantity: l.quantity + quantity } : l))
        : [...lines, { material, quantity }],
    );
  }

  setQuantity(materialId: string, quantity: number): void {
    this._lines.update((lines) => lines.map((l) => (l.material.id === materialId ? { ...l, quantity } : l)));
  }

  /** Fresh stock figures from the server; quantities stay as picked. */
  replaceMaterials(materials: Material[]): void {
    const byId = new Map(materials.map((m) => [m.id, m]));
    this._lines.update((lines) => lines.map((l) => ({ ...l, material: byId.get(l.material.id) ?? l.material })));
  }

  remove(materialId: string): void {
    this._lines.update((lines) => lines.filter((l) => l.material.id !== materialId));
  }

  clear(): void {
    this._lines.set([]);
  }
}
