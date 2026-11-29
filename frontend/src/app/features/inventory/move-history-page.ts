import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { LocationPicker } from '../../shared/components/location-picker';
import { Page } from '../../shared/models/api';
import { UnitMove, UnitMoveQuery } from '../../shared/models/unit-move';
import { LookupService } from '../../shared/services/lookup.service';
import { Notify } from '../../shared/services/notify';
import { UnitService } from './unit.service';

type Group = { id: string; code: string; name: string; serials: { serialNumber: string; isTempSerial: boolean; from: string }[] };

/** Units of a move per material, for the "วัสดุ / S/N" column. */
const byMaterial = (m: UnitMove): Group[] => {
  const groups = new Map<string, Group>();
  for (const { unit, fromStorageLocation } of m.items) {
    const g = groups.get(unit.material.id) ?? { ...unit.material, serials: [] };
    g.serials.push({ serialNumber: unit.serialNumber, isTempSerial: unit.isTempSerial, from: fromStorageLocation?.name ?? 'ไม่ระบุ' });
    groups.set(unit.material.id, g);
  }
  return [...groups.values()];
};

/** D23: every move of pieces between storage rooms (ADMIN, STAFF). Append-only. */
@Component({
  selector: 'app-move-history-page',
  imports: [
    DatePipe,
    FormsModule,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatPaginatorModule,
    MatProgressBarModule,
    LocationPicker,
  ],
  template: `
    <div class="page-header"><h1>ประวัติการย้าย</h1></div>
    <section class="card">
      <div class="filters">
        <mat-form-field>
          <mat-label>ตั้งแต่วันที่</mat-label>
          <input matInput type="date" [ngModel]="query().from ?? ''" (ngModelChange)="set({ from: $event || undefined })" />
        </mat-form-field>
        <mat-form-field>
          <mat-label>ถึงวันที่</mat-label>
          <input matInput type="date" [ngModel]="query().to ?? ''" (ngModelChange)="set({ to: $event || undefined })" />
        </mat-form-field>
        <app-location-picker
          class="room"
          label="ห้อง (ต้นทางหรือปลายทาง)"
          placeholder="ทุกห้อง"
          subscript="fixed"
          [locations]="locations()"
          [value]="query().storageLocationId ?? null"
          (valueChange)="set({ storageLocationId: $event ?? undefined })"
        />
        <mat-form-field>
          <mat-label>S/N</mat-label>
          <mat-icon matPrefix>search</mat-icon>
          <input matInput [ngModel]="serial()" (ngModelChange)="serial.set($event); searchSerial()" />
        </mat-form-field>
        @if (query().materialId) {
          <button mat-stroked-button (click)="set({ materialId: undefined })">
            <mat-icon>close</mat-icon> เฉพาะวัสดุที่เลือก
          </button>
        }
      </div>
      @if (loading()) {
        <mat-progress-bar mode="indeterminate" />
      }
      <div class="table-wrap">
        <table class="simple">
          <thead>
            <tr>
              <th>เลขที่</th>
              <th>วันเวลา</th>
              <th>ผู้ย้าย</th>
              <th>ไปที่</th>
              <th>วัสดุ / S/N (จาก)</th>
              <th>หมายเหตุ</th>
            </tr>
          </thead>
          <tbody>
            @for (m of moves()?.items ?? []; track m.id) {
              <tr>
                <td class="nowrap">
                  {{ m.moveNo }}
                  @if (m.source === 'RETURN') {
                    <div><span class="badge badge-neutral">รับคืน {{ m.returnTransaction?.referenceNo }}</span></div>
                  }
                </td>
                <td class="nowrap">{{ m.createdAt | date: 'd MMM y HH:mm' }}</td>
                <td>{{ m.movedBy.fullName }}</td>
                <td>{{ m.toStorageLocation.name }}</td>
                <td>
                  @for (g of groups(m); track g.id) {
                    <details>
                      <summary>
                        <a class="name-link" [routerLink]="['/materials', g.id]">{{ g.name }}</a>
                        <span class="muted"> {{ g.code }} · {{ g.serials.length }} ชิ้น</span>
                      </summary>
                      <ul>
                        @for (s of g.serials; track s.serialNumber) {
                          <li>
                            <span class="sn" [class.temp-sn]="s.isTempSerial">{{ s.serialNumber }}</span>
                            <span class="muted"> จาก {{ s.from }}</span>
                          </li>
                        }
                      </ul>
                    </details>
                  }
                </td>
                <td>{{ m.note ?? '' }}</td>
              </tr>
            } @empty {
              <tr>
                <td colspan="6" class="empty">{{ moves() ? 'ไม่พบการย้าย' : 'กำลังโหลด...' }}</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
      <mat-paginator
        [length]="moves()?.meta?.total ?? 0"
        [pageIndex]="(query().page ?? 1) - 1"
        [pageSize]="20"
        [hidePageSize]="true"
        (page)="onPage($event)"
      />
    </section>
  `,
  styles: `
    .simple {
      border-collapse: collapse;
      width: 100%;
      th,
      td {
        padding: 8px;
        text-align: left;
        vertical-align: top;
        border-bottom: 1px solid var(--mat-sys-outline-variant);
      }
    }
    .room {
      width: 260px;
      max-width: 100%;
    }
    summary {
      cursor: pointer;
    }
    ul {
      margin: 4px 0;
      padding-left: 20px;
    }
    .sn {
      font-family: ui-monospace, monospace;
      word-break: break-all;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MoveHistoryPage {
  private units = inject(UnitService);
  private notify = inject(Notify);

  protected readonly locations = toSignal(inject(LookupService).all().pipe(map((l) => l.storageLocations)), {
    initialValue: [],
  });
  /** `?materialId=` comes from the material page's link. */
  protected readonly query = signal<UnitMoveQuery>({
    materialId: inject(ActivatedRoute).snapshot.queryParamMap.get('materialId') ?? undefined,
    page: 1,
    limit: 20,
  });
  protected readonly serial = signal('');
  protected readonly moves = signal<Page<UnitMove> | null>(null);
  protected readonly loading = signal(false);
  protected readonly groups = byMaterial;
  private timer?: ReturnType<typeof setTimeout>;

  constructor() {
    this.load();
  }

  protected set(change: Partial<UnitMoveQuery>): void {
    this.query.update((q) => ({ ...q, ...change, page: 1 }));
    this.load();
  }

  protected searchSerial(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.set({ serial: this.serial().trim() || undefined }), 300);
  }

  protected onPage(e: PageEvent): void {
    this.query.update((q) => ({ ...q, page: e.pageIndex + 1 }));
    this.load();
  }

  private load(): void {
    this.loading.set(true);
    this.units.moves(this.query()).subscribe({
      next: (p) => {
        this.moves.set(p);
        this.loading.set(false);
      },
      error: (err: unknown) => {
        this.notify.error(err);
        this.loading.set(false);
      },
    });
  }
}
