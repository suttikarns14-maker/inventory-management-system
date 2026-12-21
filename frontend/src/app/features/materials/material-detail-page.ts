import { ChangeDetectionStrategy, Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { CartService } from '../inventory/cart.service';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatDialog } from '@angular/material/dialog';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { StockBadge } from '../../shared/components/stock-badge';
import { Page } from '../../shared/models/api';
import { Material, TRACKING_LABELS } from '../../shared/models/material';
import { MaterialUnit, UnitStatus } from '../../shared/models/unit';
import { Notify } from '../../shared/services/notify';
import { UnitTable } from '../inventory/unit-table';
import { UnitService } from '../inventory/unit.service';
import { shrinkImage } from '../../shared/utils/image';
import { MoveUnitsDialog, MoveUnitsData } from '../inventory/move-units-dialog';
import { UnitMove } from '../../shared/models/unit-move';
import { DeleteMaterialDialog } from './delete-material-dialog';
import { MaterialService, materialImageUrl } from './material.service';
import { ShopLinkCard } from './shop-link-card';

/** Material details; for SERIAL materials, every serial number and where it is (spec v2.2 §4). */
@Component({
  selector: 'app-material-detail-page',
  imports: [
    FormsModule,
    RouterLink,
    MatButtonModule,
    MatButtonToggleModule,
    MatFormFieldModule,
    MatInputModule,
    MatIconModule,
    MatPaginatorModule,
    MatProgressBarModule,
    ShopLinkCard,
    StockBadge,
    UnitTable,
  ],
  template: `
    <div class="page-header">
      <a mat-icon-button routerLink="/materials" aria-label="กลับ"
        ><mat-icon>arrow_back</mat-icon></a
      >
      <h1>{{ material()?.name ?? 'รายละเอียดวัสดุ' }}</h1>
      @if (canEdit && material()) {
        <a mat-stroked-button [routerLink]="['/materials', id(), 'edit']"
          ><mat-icon>edit</mat-icon> แก้ไข</a
        >
        <button mat-stroked-button class="delete" (click)="remove()">
          <mat-icon>delete</mat-icon> ลบ
        </button>
      }
    </div>

    @if (material(); as m) {
      <section class="card overview">
        <div class="photo-col">
          <div class="photo">
            @if (imageUrl(m); as src) {
              <img [src]="src" [alt]="m.name" />
            } @else {
              <div class="no-image"><mat-icon>image_not_supported</mat-icon>No Image</div>
            }
          </div>
          @if (canManageImage) {
            <input #file type="file" accept="image/*" hidden (change)="upload(file)" />
            <div class="photo-actions">
              <button mat-stroked-button [disabled]="busy()" (click)="file.click()">
                <mat-icon>photo_camera</mat-icon>
                {{ m.imageUpdatedAt ? 'เปลี่ยนรูป' : 'อัปโหลดรูป' }}
              </button>
              @if (m.imageUpdatedAt) {
                <button mat-button class="delete" [disabled]="busy()" (click)="removeImage()">
                  ลบรูป
                </button>
              }
            </div>
            @if (busy()) {
              <mat-progress-bar mode="indeterminate" />
            }
          }
        </div>
        <div class="info">
          <div><span class="muted">SKU</span>{{ m.code }}</div>
          <div>
            <span class="muted">ยี่ห้อ / รุ่น</span>{{ m.brand ?? '-' }} / {{ m.model ?? '-' }}
          </div>
          <div><span class="muted">หมวดหมู่</span>{{ m.category.name }}</div>
          <div><span class="muted">วิธีติดตาม</span>{{ trackingLabels[m.trackingType] }}</div>
          <div><span class="muted">ที่เก็บประจำ</span>{{ m.storageLocation?.name ?? '-' }}</div>
          @if (m.stockByLocation?.length) {
            <div>
              <span class="muted">อยู่ที่</span>
              @for (r of m.stockByLocation; track r.storageLocationId; let last = $last) {
                {{ r.name ?? 'ไม่ระบุ' }} {{ r.count }}{{ last ? '' : ' · ' }}
              }
            </div>
          }
          <div>
            <span class="muted">คงเหลือ</span>{{ m.currentQuantity }} {{ m.unit }} (จุดสั่งซื้อ
            {{ m.minStock }})
            <app-stock-badge [currentQuantity]="m.currentQuantity" [minStock]="m.minStock" [discontinued]="m.discontinued" />
          </div>
          @if (m.pendingQuantity > 0) {
            <div><span class="muted">รออนุมัติ</span>{{ m.pendingQuantity }} {{ m.unit }}</div>
          }
          <div class="to-cart">
            @if (m.currentQuantity === 0) {
              <span class="text-danger">ของหมด เบิกไม่ได้</span>
            } @else {
              <mat-form-field subscriptSizing="dynamic">
                <mat-label>จำนวนที่จะเบิก</mat-label>
                <input matInput type="number" min="1" step="1" [ngModel]="qty()" (ngModelChange)="qty.set($event)" />
                <span matTextSuffix>{{ m.unit }}</span>
              </mat-form-field>
              <button mat-flat-button [disabled]="!canAdd()" (click)="addToCart(m)">
                <mat-icon>add_shopping_cart</mat-icon> ใส่ตะกร้า
              </button>
            }
            @if (inCart(); as n) {
              <span class="muted in-cart">อยู่ในตะกร้า {{ n }} {{ m.unit }} · <a routerLink="/cart">ไปตะกร้า</a></span>
            }
            @if (qtyError(); as e) {
              <span class="text-danger in-cart">{{ e }}</span>
            }
          </div>
        </div>
      </section>

      <app-shop-link-card [material]="m" [canEdit]="canManageImage" (changed)="material.set({ ...m, ...$event })" />

      @if (m.trackingType === 'SERIAL') {
        <section class="card">
          <div class="section-head">
            <h2>Serial Number</h2>
            @if (canMove) {
              <a mat-button routerLink="/units/moves" [queryParams]="{ materialId: m.id }">
                <mat-icon>swap_horiz</mat-icon> ประวัติการย้าย
              </a>
            }
          </div>
          <div class="filters">
            <mat-form-field>
              <mat-label>ค้นหา S/N</mat-label>
              <mat-icon matPrefix>search</mat-icon>
              <input matInput [ngModel]="search()" (ngModelChange)="search.set($event); reload()" />
            </mat-form-field>
            <mat-button-toggle-group
              [value]="status()"
              (change)="status.set($event.value); reload()"
              hideSingleSelectionIndicator
              aria-label="สถานะ"
            >
              <mat-button-toggle value="IN_STOCK">อยู่ในคลัง</mat-button-toggle>
              <mat-button-toggle value="ISSUED">เบิกแล้ว</mat-button-toggle>
              <mat-button-toggle [value]="null">ทั้งหมด</mat-button-toggle>
            </mat-button-toggle-group>
          </div>
          @if (canMove && picked().size) {
            <div class="move-bar">
              เลือก {{ picked().size }} ชิ้น
              <button mat-flat-button (click)="move(m)"><mat-icon>swap_horiz</mat-icon> ย้ายที่เก็บ</button>
              <button mat-button (click)="picked.set(emptySet)">ล้างที่เลือก</button>
            </div>
          }
          <app-unit-table
            [units]="units()?.items ?? []"
            [canEdit]="canEdit"
            [selectable]="canMove"
            [(selected)]="picked"
            (changed)="load()"
          />
          <mat-paginator
            [length]="units()?.meta?.total ?? 0"
            [pageIndex]="page() - 1"
            [pageSize]="50"
            [hidePageSize]="true"
            (page)="onPage($event)"
          />
        </section>
      }
    }
  `,
  styles: `
    .delete {
      color: var(--mat-sys-error);
    }
    .section-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .move-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 12px;
      margin-bottom: 8px;
    }
    .overview {
      display: flex;
      flex-wrap: wrap;
      gap: 24px;
      align-items: flex-start;
    }
    .photo-col {
      width: 240px;
      max-width: 100%;
    }
    .photo {
      aspect-ratio: 1;
      background: #fff;
      border: 1px solid var(--mat-sys-outline-variant);
      border-radius: 8px;
      overflow: hidden;
      img {
        width: 100%;
        height: 100%;
        object-fit: contain;
        display: block;
      }
    }
    .no-image {
      height: 100%;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 4px;
      color: #9e9e9e;
      font: var(--mat-sys-label-large);
      mat-icon {
        width: 48px;
        height: 48px;
        font-size: 48px;
      }
    }
    .photo-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin: 8px 0 4px;
    }
    .to-cart {
      grid-column: 1 / -1;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 12px;
      mat-form-field {
        width: 180px;
      }
      .in-cart {
        flex-basis: 100%;
        display: inline;
      }
    }
    .info {
      flex: 1 1 320px;
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
      gap: 12px 24px;
      .muted {
        display: block;
        font: var(--mat-sys-label-medium);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MaterialDetailPage implements OnInit {
  /** Bound from the `:id` route param. */
  readonly id = input.required<string>();

  private materials = inject(MaterialService);
  private unitService = inject(UnitService);
  private notify = inject(Notify);
  private dialog = inject(MatDialog);
  private router = inject(Router);

  protected readonly canEdit = inject(AuthService).hasRole('ADMIN');
  protected readonly canManageImage = inject(AuthService).hasRole('ADMIN', 'STAFF');
  /** D23: ADMIN/STAFF tick pieces themselves and move them; ticks survive paging and filters. */
  protected readonly canMove = this.canManageImage;
  protected readonly emptySet: ReadonlySet<string> = new Set();
  protected readonly picked = signal<ReadonlySet<string>>(this.emptySet);
  protected readonly imageUrl = materialImageUrl;
  protected readonly busy = signal(false);
  protected readonly trackingLabels = TRACKING_LABELS;
  protected readonly material = signal<Material | null>(null);
  protected readonly units = signal<Page<MaterialUnit> | null>(null);
  protected readonly search = signal('');
  protected readonly status = signal<UnitStatus | null>('IN_STOCK');
  protected readonly page = signal(1);
  private searchTimer?: ReturnType<typeof setTimeout>;

  // ---- D21: withdrawal cart ----
  private cart = inject(CartService);
  private snackBar = inject(MatSnackBar);
  protected readonly qty = signal<number | null>(1);
  protected readonly inCart = computed(
    () => this.cart.lines().find((l) => l.material.id === this.id())?.quantity ?? 0,
  );
  /** Cart total for this material must stay within stock (the server checks again at approval). */
  protected readonly qtyError = computed(() => {
    const q = this.qty();
    const m = this.material();
    if (!m || m.currentQuantity === 0 || q === null) return null;
    if (!Number.isInteger(q) || q < 1) return 'จำนวนต้องเป็นจำนวนเต็มตั้งแต่ 1 ขึ้นไป';
    const room = m.currentQuantity - this.inCart();
    return q > room ? `เกินยอดคงเหลือ (เบิกเพิ่มได้อีก ${Math.max(room, 0)} ${m.unit})` : null;
  });
  protected readonly canAdd = computed(() => this.qty() !== null && !this.qtyError());

  protected addToCart(m: Material): void {
    this.cart.add(m, this.qty()!);
    this.qty.set(1);
    this.snackBar
      .open(`ใส่ ${m.name} ลงตะกร้าแล้ว`, 'ไปตะกร้า', { duration: 4000, panelClass: 'snack-success' })
      .onAction()
      .subscribe(() => void this.router.navigate(['/cart']));
  }

  ngOnInit(): void {
    this.load();
  }

  protected move(m: Material): void {
    const data: MoveUnitsData = { materialName: m.name, unitIds: [...this.picked()] };
    this.dialog
      .open<MoveUnitsDialog, MoveUnitsData, UnitMove>(MoveUnitsDialog, { data, width: '480px' })
      .afterClosed()
      .subscribe((done) => {
        if (!done) return;
        this.notify.success(`ย้าย ${done.items.length} ชิ้นไป ${done.toStorageLocation.name} แล้ว (${done.moveNo})`);
        this.picked.set(this.emptySet);
        this.load();
      });
  }

  protected remove(): void {
    this.dialog
      .open(DeleteMaterialDialog, { data: this.material(), width: '560px' })
      .afterClosed()
      .subscribe((deleted) => {
        if (!deleted) return;
        this.notify.success(`ลบวัสดุ ${this.material()!.code} แล้ว`);
        void this.router.navigate(['/materials']);
      });
  }

  /** D20: shrink in the browser, then upload; the new version changes the photo URL. */
  protected async upload(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    input.value = ''; // picking the same file again still fires (change)
    if (!file) return;
    this.busy.set(true);
    let blob: Blob;
    try {
      blob = await shrinkImage(file);
    } catch (e) {
      this.busy.set(false);
      this.notify.error((e as Error).message);
      return;
    }
    this.materials.uploadImage(this.id(), blob).subscribe({
      next: ({ imageUpdatedAt }) => this.imageSaved(imageUpdatedAt, 'บันทึกรูปแล้ว'),
      error: (err: unknown) => {
        this.busy.set(false);
        this.notify.error(err);
      },
    });
  }

  protected removeImage(): void {
    if (!confirm('ลบรูปของวัสดุนี้ใช่ไหม')) return;
    this.busy.set(true);
    this.materials.removeImage(this.id()).subscribe({
      next: () => this.imageSaved(null, 'ลบรูปแล้ว'),
      error: (err: unknown) => {
        this.busy.set(false);
        this.notify.error(err);
      },
    });
  }

  private imageSaved(imageUpdatedAt: string | null, message: string): void {
    this.busy.set(false);
    this.material.update((m) => m && { ...m, imageUpdatedAt });
    this.notify.success(message);
  }

  load(): void {
    this.materials.get(this.id()).subscribe({
      next: (m) => {
        this.material.set(m);
        if (m.trackingType === 'SERIAL') this.loadUnits();
      },
      error: (err: unknown) => this.notify.error(err),
    });
  }

  protected reload(): void {
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => {
      this.page.set(1);
      this.loadUnits();
    }, 300);
  }

  protected onPage(e: PageEvent): void {
    this.page.set(e.pageIndex + 1);
    this.loadUnits();
  }

  private loadUnits(): void {
    this.unitService
      .forMaterial(this.id(), {
        search: this.search().trim() || undefined,
        status: this.status() ?? undefined,
        page: this.page(),
        limit: 50,
      })
      .subscribe({
        next: (p) => this.units.set(p),
        error: (err: unknown) => this.notify.error(err),
      });
  }
}
