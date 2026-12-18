import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { materialImageUrl } from '../../features/materials/material.service';
import { Material } from '../models/material';
import { StockBadge } from './stock-badge';

/** Width of the hover details panel plus its gap (see .details in material-card.scss). */
const DETAILS_WIDTH = 280;

/**
 * D20/D21: a photo card for one material. With `link` it is a link (material list);
 * without, a button that emits `picked` (receive page).
 */
@Component({
  selector: 'app-material-card',
  imports: [RouterLink, MatIconModule, StockBadge, NgTemplateOutlet],
  template: `
    @let m = material();
    @if (link(); as to) {
      <a class="tile" [routerLink]="to" (mouseenter)="placeDetails($event)" (focus)="placeDetails($event)">
        <ng-container *ngTemplateOutlet="body" />
      </a>
    } @else {
      <button
        type="button"
        class="tile"
        [class.selected]="selected()"
        [attr.aria-pressed]="selected()"
        (click)="picked.emit(m)"
        (mouseenter)="placeDetails($event)"
        (focus)="placeDetails($event)"
      >
        <ng-container *ngTemplateOutlet="body" />
      </button>
    }

    <ng-template #body>
      <div class="tile-photo">
        @if (imageUrl(m); as src) {
          <img [src]="src" [alt]="m.name" loading="lazy" />
        } @else {
          <div class="no-image"><mat-icon>image_not_supported</mat-icon>No Image</div>
        }
      </div>
      @if (selected()) {
        <mat-icon class="picked-mark">check_circle</mat-icon>
      }
      <div class="tile-body">
        <div class="tile-code">{{ m.code }}</div>
        <div class="tile-name">{{ m.name }}</div>
        <div class="tile-stock">
          <span>{{ m.currentQuantity }} {{ m.unit }}</span>
          <app-stock-badge [currentQuantity]="m.currentQuantity" [minStock]="m.minStock" [discontinued]="m.discontinued" />
        </div>
      </div>
      <dl class="details" aria-hidden="true">
        <dt>หมวดหมู่</dt>
        <dd>{{ m.category.name }}</dd>
        <dt>ยี่ห้อ / รุ่น</dt>
        <dd>{{ m.brand ?? '-' }} / {{ m.model ?? '-' }}</dd>
        <dt>คงเหลือ</dt>
        <dd>{{ m.currentQuantity }} {{ m.unit }} (จุดสั่งซื้อ {{ m.minStock }})</dd>
        @if (m.pendingQuantity > 0) {
          <dt>รออนุมัติ</dt>
          <dd>{{ m.pendingQuantity }} {{ m.unit }}</dd>
        }
        <dt>ที่จัดเก็บ</dt>
        <dd>{{ m.storageLocation?.name ?? '-' }}</dd>
        @if (m.trackingType === 'SERIAL') {
          <dd class="span"><span class="badge badge-neutral">รายชิ้น (S/N)</span></dd>
        }
      </dl>
    </ng-template>
  `,
  styleUrl: './material-card.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MaterialCard {
  readonly material = input.required<Material>();
  readonly link = input<unknown[] | null>(null);
  readonly selected = input(false);
  readonly picked = output<Material>();

  protected readonly imageUrl = materialImageUrl;

  /** Opens the details panel to the left when there is no room on the right. */
  protected placeDetails(e: Event): void {
    const card = e.currentTarget as HTMLElement;
    card.classList.toggle('flip', card.getBoundingClientRect().right + DETAILS_WIDTH > window.innerWidth);
  }
}
