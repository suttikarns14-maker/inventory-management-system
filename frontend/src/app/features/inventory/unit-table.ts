import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, model, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { ReasonDialog, ReasonDialogData } from '../../shared/components/reason-dialog';
import { MaterialUnit, UNIT_STATUS_LABELS } from '../../shared/models/unit';
import { Notify } from '../../shared/services/notify';
import { materialImageUrl } from '../materials/material.service';
import { UnitService } from './unit.service';

/** Serial numbers with where each one is; ADMIN can correct a serial (spec v2.2 §3). */
@Component({
  selector: 'app-unit-table',
  imports: [DatePipe, RouterLink, MatButtonModule, MatCheckboxModule, MatIconModule, MatTooltipModule],
  template: `
    <div class="table-wrap">
      <table class="units">
        <thead>
          <tr>
            @if (selectable()) {
              <th>
                <mat-checkbox
                  [checked]="allPicked()"
                  [indeterminate]="selected().size > 0 && !allPicked()"
                  [disabled]="!inStock().length"
                  (change)="pickAll($event.checked)"
                  aria-label="เลือกทุกชิ้นที่อยู่ในคลังในหน้านี้"
                />
              </th>
            }
            <th>S/N</th>
            @if (showMaterial()) {
              <th>วัสดุ</th>
            }
            <th>สถานะ</th>
            <th>ที่เก็บ / เบิกให้</th>
            <th>ความเคลื่อนไหวล่าสุด</th>
            @if (canEdit()) {
              <th></th>
            }
          </tr>
        </thead>
        <tbody>
          @for (u of units(); track u.id) {
            <tr>
              @if (selectable()) {
                <td>
                  @if (u.status === 'IN_STOCK') {
                    <mat-checkbox
                      [checked]="selected().has(u.id)"
                      (change)="pick(u.id, $event.checked)"
                      [aria-label]="'เลือก ' + u.serialNumber"
                    />
                  }
                </td>
              }
              <td class="serial">
                <span [class.temp-sn]="u.isTempSerial">{{ u.serialNumber }}</span>
                @if (u.isTempSerial) {
                  <div><span class="badge badge-warn">S/N ชั่วคราว</span></div>
                }
              </td>
              @if (showMaterial()) {
                <td>
                  <div class="material">
                    <div class="thumb">
                      @if (imageUrl(u.material); as src) {
                        <img [src]="src" alt="" loading="lazy" />
                      } @else {
                        <mat-icon>image_not_supported</mat-icon>
                      }
                    </div>
                    <div>
                      <a class="name-link" [routerLink]="['/materials', u.material.id]">{{ u.material.name }}</a>
                      <div class="muted">{{ u.material.code }}</div>
                    </div>
                  </div>
                </td>
              }
              <td>
                <span [class]="statusClass[u.status]">{{ statusLabels[u.status] }}</span>
              </td>
              <td>
                @if (u.status === 'ISSUED' && u.lastMovement) {
                  {{ u.lastMovement.requesterName }}
                  <div class="muted">{{ u.lastMovement.usingDepartment?.name ?? '' }}</div>
                  @if (u.lastMovement.remark) {
                    <div class="muted">หมายเหตุ: {{ u.lastMovement.remark }}</div>
                  }
                } @else {
                  {{ u.storageLocation?.name ?? '-' }}
                }
              </td>
              <td class="nowrap">
                @if (u.lastMovement; as mv) {
                  {{ mv.referenceNo }}
                  <div class="muted">{{ mv.createdAt | date: 'd MMM y' }}</div>
                }
              </td>
              @if (canEdit()) {
                <td>
                  <button mat-icon-button (click)="edit(u)" matTooltip="แก้ S/N" aria-label="แก้ S/N">
                    <mat-icon>edit</mat-icon>
                  </button>
                </td>
              }
            </tr>
          } @empty {
            <tr>
              <td class="empty" colspan="7">{{ emptyText() }}</td>
            </tr>
          }
        </tbody>
      </table>
    </div>
  `,
  styles: `
    .units {
      border-collapse: collapse;
      th, td {
        padding: 8px;
        text-align: left;
        vertical-align: top;
        border-bottom: 1px solid var(--mat-sys-outline-variant);
      }
      th {
        font: var(--mat-sys-label-large);
        color: var(--mat-sys-on-surface-variant);
        white-space: nowrap;
      }
    }
    .serial {
      font-family: ui-monospace, monospace;
      word-break: break-all;
    }
    .nowrap {
      white-space: nowrap;
    }
    .material {
      display: flex;
      align-items: center;
      gap: 12px;
      min-width: 220px;
    }
    .thumb {
      flex: none;
      width: 64px;
      height: 64px;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      border: 1px solid var(--mat-sys-outline-variant);
      border-radius: 6px;
      background: #fff;
      color: var(--mat-sys-outline);
      img {
        width: 100%;
        height: 100%;
        object-fit: contain;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UnitTable {
  readonly units = input.required<MaterialUnit[]>();
  readonly showMaterial = input(false);
  readonly canEdit = input(false);
  readonly emptyText = input('ไม่พบ S/N');
  /** D23: tick in-stock units (to move them); the page owns and clears the set. */
  readonly selectable = input(false);
  readonly selected = model<ReadonlySet<string>>(new Set());
  protected readonly inStock = computed(() => this.units().filter((u) => u.status === 'IN_STOCK'));
  protected readonly allPicked = computed(
    () => this.inStock().length > 0 && this.inStock().every((u) => this.selected().has(u.id)),
  );
  /** Emits after a serial was changed, so the page can reload. */
  readonly changed = output<void>();

  private dialog = inject(MatDialog);
  private unitService = inject(UnitService);
  private notify = inject(Notify);

  protected readonly imageUrl = materialImageUrl;
  protected readonly statusLabels = UNIT_STATUS_LABELS;
  protected readonly statusClass = {
    IN_STOCK: 'badge badge-ok',
    ISSUED: 'badge badge-neutral',
    VOID: 'badge badge-danger',
  } as const;

  protected pick(id: string, on: boolean): void {
    const next = new Set(this.selected());
    if (on) next.add(id);
    else next.delete(id);
    this.selected.set(next);
  }

  protected pickAll(on: boolean): void {
    const next = new Set(this.selected());
    for (const u of this.inStock()) {
      if (on) next.add(u.id);
      else next.delete(u.id);
    }
    this.selected.set(next);
  }

  protected edit(unit: MaterialUnit): void {
    const data: ReasonDialogData = {
      title: 'แก้ Serial Number',
      message: `${unit.material.name} · S/N เดิม: ${unit.serialNumber}`,
      label: 'S/N ใหม่',
      confirmText: 'บันทึก',
    };
    this.dialog
      .open<ReasonDialog, ReasonDialogData, string>(ReasonDialog, { data, width: '440px' })
      .afterClosed()
      .subscribe((serialNumber) => {
        if (!serialNumber) return;
        this.unitService.updateSerial(unit.id, serialNumber).subscribe({
          next: () => {
            this.notify.success(`แก้ S/N เป็น ${serialNumber} แล้ว`);
            this.changed.emit();
          },
          error: (err: unknown) => this.notify.error(err),
        });
      });
  }
}
