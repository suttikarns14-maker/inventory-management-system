import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { LinkCheckStatusView } from '../../shared/components/link-check';
import { Material, ShopLink } from '../../shared/models/material';
import { Notify } from '../../shared/services/notify';
import { applyServerErrors } from '../../shared/utils/api-error';
import { MaterialService } from './material.service';

/** D33: an example web shop for a material, with a note that its price is not the contract price. */
@Component({
  selector: 'app-shop-link-card',
  imports: [ReactiveFormsModule, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule, LinkCheckStatusView],
  template: `
    @if (material().shopUrl || canEdit()) {
      <section class="card">
        <h2>ลิงก์ตัวอย่างเว็บที่ขาย</h2>
        @if (material().shopUrl; as link) {
          @if (!editing()) {
            <div class="row">
              <a class="shop" [href]="link" target="_blank" rel="noopener noreferrer" [title]="link">
                {{ shopName() }} <mat-icon aria-hidden="true">open_in_new</mat-icon>
              </a>
              @if (canEdit()) {
                <button mat-button type="button" [disabled]="busy()" (click)="edit(link)"><mat-icon>edit</mat-icon> แก้ไขลิงก์</button>
                <button mat-button type="button" class="delete" [disabled]="busy()" (click)="remove()">ลบลิงก์</button>
              }
            </div>
          }
          <!-- Hidden, not removed, while editing: it holds the newest result. -->
          <app-link-check
            [style.display]="editing() ? 'none' : null"
            [owner]="{ kind: 'materials', id: material().id }"
            [check]="material().linkCheck ?? null"
            [canCheck]="canEdit()"
          />
        }
        @if (canEdit() && (editing() || !material().shopUrl)) {
          <form class="row" [formGroup]="form" (ngSubmit)="submit()">
            <mat-form-field>
              <mat-label>ลิงก์เว็บที่ขาย</mat-label>
              <input matInput type="url" formControlName="shopUrl" maxlength="1000" placeholder="https://..." />
              <mat-error>{{ form.controls.shopUrl.getError('server') ?? 'กรุณาใส่ลิงก์ที่ขึ้นต้นด้วย http:// หรือ https://' }}</mat-error>
            </mat-form-field>
            <button mat-flat-button type="submit" [disabled]="busy()">บันทึกลิงก์</button>
            @if (editing()) {
              <button mat-button type="button" [disabled]="busy()" (click)="editing.set(false)">ยกเลิก</button>
            }
          </form>
        }
        <p class="muted note">
          <mat-icon aria-hidden="true">info</mat-icon>
          <span>{{ note }}</span>
        </p>
      </section>
    }
  `,
  styles: `
    .row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px 12px;
      margin-bottom: 8px;
    }
    mat-form-field {
      flex: 1 1 260px;
      max-width: 640px;
    }
    .shop {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      overflow-wrap: anywhere;
      mat-icon {
        flex: none;
        width: 18px;
        height: 18px;
        font-size: 18px;
      }
    }
    .delete {
      color: var(--mat-sys-error);
    }
    .note {
      display: flex;
      gap: 6px;
      margin: 12px 0 0;
      mat-icon {
        flex: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShopLinkCard {
  readonly material = input.required<Pick<Material, 'id' | 'shopUrl' | 'linkCheck'>>();
  /** ADMIN/STAFF, like the photo */
  readonly canEdit = input(false);
  readonly changed = output<ShopLink>();

  private service = inject(MaterialService);
  private notify = inject(Notify);

  protected readonly note =
    'ลิงก์นี้เป็นเพียงตัวอย่างเว็บที่ขาย ราคาในเว็บอาจต่างจากราคาในระบบ เพราะราคาที่ใช้ในรายการวัสดุมาจากใบเสนอราคาของบริษัทที่ทำสัญญาจัดซื้อไว้';
  protected readonly editing = signal(false);
  protected readonly busy = signal(false);
  protected readonly shopName = computed(() => {
    const link = this.material().shopUrl;
    return link && URL.canParse(link) ? new URL(link).hostname.replace(/^www\./, '') : link;
  });
  protected readonly form = new FormGroup({
    shopUrl: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(/^\s*https?:\/\/\S+\s*$/i)],
    }),
  });

  protected edit(link: string): void {
    this.form.reset({ shopUrl: link });
    this.editing.set(true);
  }

  protected submit(): void {
    this.form.markAllAsTouched();
    if (this.busy() || this.form.invalid) return;
    this.save(this.form.getRawValue().shopUrl.trim(), 'บันทึกลิงก์แล้ว');
  }

  protected remove(): void {
    if (confirm('ลบลิงก์ตัวอย่างของวัสดุนี้ใช่ไหม')) this.save(null, 'ลบลิงก์แล้ว');
  }

  private save(shopUrl: string | null, message: string): void {
    this.busy.set(true);
    this.service.setShopLink(this.material().id, shopUrl).subscribe({
      next: (saved) => {
        this.busy.set(false);
        this.editing.set(false);
        this.form.reset();
        this.notify.success(message);
        this.changed.emit(saved);
      },
      error: (err: unknown) => {
        this.busy.set(false);
        if (!applyServerErrors(this.form, err)) this.notify.error(err);
      },
    });
  }
}
