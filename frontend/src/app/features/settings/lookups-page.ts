import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatTabsModule } from '@angular/material/tabs';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ReasonDialog, ReasonDialogData } from '../../shared/components/reason-dialog';
import { DepartmentPlace, DepartmentPlaceData, DepartmentPlaceDialog } from './department-place-dialog';
import { Department, DepartmentKind, LookupItem, LookupKind, Lookups } from '../../shared/models/lookup';
import { LookupService } from '../../shared/services/lookup.service';
import { Notify } from '../../shared/services/notify';

type Row = LookupItem & Partial<Pick<Department, 'kind' | 'buildingId' | 'floor'>>;

interface Tab {
  kind: LookupKind;
  label: string;
  rows: Row[];
}

/** ADMIN: departments, buildings and storage locations (spec v2.2 Q4). Deactivate instead of delete. */
@Component({
  selector: 'app-lookups-page',
  imports: [
    FormsModule,
    MatTabsModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatButtonToggleModule,
    MatIconModule,
    MatSlideToggleModule,
    MatTooltipModule,
  ],
  template: `
    <div class="page-header"><h1>ข้อมูลอ้างอิง</h1></div>
    <section class="card">
      <mat-tab-group (selectedIndexChange)="tabIndex.set($event)" animationDuration="0ms">
        @for (tab of tabs(); track tab.kind) {
          <mat-tab [label]="tab.label + ' (' + tab.rows.length + ')'" />
        }
      </mat-tab-group>

      @if (tab(); as t) {
        <div class="filters add">
          <mat-form-field>
            <mat-label>เพิ่ม{{ t.label }}</mat-label>
            <input matInput [(ngModel)]="newName" (keydown.enter)="add(t)" />
          </mat-form-field>
          @if (t.kind === 'departments') {
            <mat-button-toggle-group [(ngModel)]="newKind" hideSingleSelectionIndicator aria-label="ประเภทหน่วยงาน">
              <mat-button-toggle value="MAIN">หน่วยงานหลัก</mat-button-toggle>
              <mat-button-toggle value="SUB">หน่วยงานย่อย</mat-button-toggle>
            </mat-button-toggle-group>
          }
          <button mat-flat-button (click)="add(t)" [disabled]="!newName.trim()">เพิ่ม</button>
          <mat-form-field>
            <mat-label>ค้นหา</mat-label>
            <mat-icon matPrefix>search</mat-icon>
            <input matInput [ngModel]="filter()" (ngModelChange)="filter.set($event)" />
          </mat-form-field>
        </div>

        <div class="table-wrap">
          <table class="simple">
            <thead>
              <tr>
                <th>ชื่อ</th>
                @if (t.kind === 'departments') {
                  <th>ประเภท</th>
                  <th>อาคาร / ชั้น</th>
                }
                <th>ใช้งาน</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              @for (r of visibleRows(); track r.id) {
                <tr [class.muted]="!r.isActive">
                  <td>{{ r.name }}</td>
                  @if (t.kind === 'departments') {
                    <td>{{ r.kind === 'MAIN' ? 'หลัก' : 'ย่อย' }}</td>
                    <td>{{ placeLabel(r) }}</td>
                  }
                  <td>
                    <mat-slide-toggle [checked]="r.isActive" (change)="save(t, r, { isActive: $event.checked })" />
                  </td>
                  <td>
                    <button mat-icon-button (click)="rename(t, r)" matTooltip="แก้ชื่อ" aria-label="แก้ชื่อ">
                      <mat-icon>edit</mat-icon>
                    </button>
                    @if (t.kind === 'departments') {
                      <button mat-icon-button (click)="editPlace(t, r)" matTooltip="แก้ที่อยู่ (อาคาร / ชั้น)" aria-label="แก้ที่อยู่">
                        <mat-icon>location_on</mat-icon>
                      </button>
                    }
                    <button
                      mat-icon-button
                      class="delete"
                      (click)="remove(t, r)"
                      matTooltip="ลบ (เฉพาะที่ยังไม่เคยถูกใช้)"
                      aria-label="ลบ"
                    >
                      <mat-icon>delete_outline</mat-icon>
                    </button>
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="5" class="empty">ไม่มีข้อมูล</td></tr>
              }
            </tbody>
          </table>
        </div>
        <p class="muted">
          ปุ่มลบใช้ได้เฉพาะค่าที่ยังไม่เคยถูกใช้ (เช่น ใส่ผิดหมวด) · ค่าที่มีในประวัติแล้วให้ปิดใช้งานแทน:
          จะไม่อยู่ในตัวเลือกตอนเบิก แต่ประวัติเดิมยังแสดงชื่อนี้
        </p>
      }
    </section>
  `,
  styles: `
    .add {
      margin-top: 16px;
    }
    .simple {
      border-collapse: collapse;
      .delete {
        color: var(--mat-sys-error);
      }
      th, td {
        padding: 4px 8px;
        text-align: left;
        border-bottom: 1px solid var(--mat-sys-outline-variant);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LookupsPage {
  private service = inject(LookupService);
  private dialog = inject(MatDialog);
  private notify = inject(Notify);

  private readonly lookups = signal<Lookups | null>(null);
  protected readonly tabIndex = signal(0);
  protected readonly filter = signal('');
  protected newName = '';
  protected newKind: DepartmentKind = 'SUB';

  protected readonly tabs = computed<Tab[]>(() => {
    const l = this.lookups();
    return [
      { kind: 'departments', label: 'หน่วยงาน', rows: l?.departments ?? [] },
      { kind: 'buildings', label: 'อาคาร', rows: l?.buildings ?? [] },
      { kind: 'storage-locations', label: 'สถานที่เก็บของ', rows: l?.storageLocations ?? [] },
    ];
  });
  protected readonly tab = computed(() => this.tabs()[this.tabIndex()]);
  protected readonly visibleRows = computed(() => {
    const text = this.filter().trim().toLowerCase();
    const rows = this.tab()?.rows ?? [];
    return text ? rows.filter((r) => r.name.toLowerCase().includes(text)) : rows;
  });

  constructor() {
    this.load();
  }

  private load(): void {
    this.service.all().subscribe({
      next: (l) => this.lookups.set(l),
      error: (err: unknown) => this.notify.error(err),
    });
  }

  protected add(t: Tab): void {
    const name = this.newName.trim();
    if (!name) return;
    this.service
      .create(t.kind, { name, isActive: true, ...(t.kind === 'departments' && { kind: this.newKind }) })
      .subscribe({
        next: () => {
          this.notify.success(`เพิ่ม "${name}" แล้ว`);
          this.newName = '';
          this.load();
        },
        error: (err: unknown) => this.notify.error(err),
      });
  }

  protected save(t: Tab, row: Row, changes: Partial<Row>): void {
    // Departments always send their place: a PUT without it clears it.
    const dept = row.kind && { kind: row.kind, buildingId: row.buildingId ?? null, floor: row.floor ?? null };
    const next = { name: row.name, isActive: row.isActive, ...dept, ...changes };
    this.service.update(t.kind, row.id, next).subscribe({
      next: () => this.load(),
      error: (err: unknown) => {
        this.notify.error(err);
        this.load();
      },
    });
  }

  protected placeLabel(r: Row): string {
    const building = this.lookups()?.buildings.find((b) => b.id === r.buildingId)?.name;
    const parts = [building, r.floor && 'ชั้น ' + r.floor].filter(Boolean);
    return parts.length ? parts.join(' · ') : '-';
  }

  protected editPlace(t: Tab, row: Row): void {
    const l = this.lookups();
    if (!l) return;
    const data: DepartmentPlaceData = { department: row as Department, buildings: l.buildings, floors: l.floors };
    this.dialog
      .open<DepartmentPlaceDialog, DepartmentPlaceData, DepartmentPlace>(DepartmentPlaceDialog, { data, width: '440px', autoFocus: 'dialog' })
      .afterClosed()
      .subscribe((place) => place && this.save(t, row, place));
  }

  /** D22: rows already used in history cannot go (server answers IN_USE); deactivate those instead. */
  protected remove(t: Tab, row: Row): void {
    if (!confirm(`ลบ${t.label} "${row.name}" ทิ้ง?\nลบได้เฉพาะที่ยังไม่เคยถูกใช้ในรายการใดเลย`)) return;
    this.service.delete(t.kind, row.id).subscribe({
      next: () => {
        this.notify.success(`ลบ "${row.name}" แล้ว`);
        this.load();
      },
      error: (err: unknown) => this.notify.error(err),
    });
  }

  protected rename(t: Tab, row: Row): void {
    const data: ReasonDialogData = {
      title: `แก้ชื่อ${t.label}`,
      message: `ชื่อเดิม: ${row.name}`,
      label: 'ชื่อใหม่',
      confirmText: 'บันทึก',
    };
    this.dialog
      .open<ReasonDialog, ReasonDialogData, string>(ReasonDialog, { data, width: '440px' })
      .afterClosed()
      .subscribe((name) => name && this.save(t, row, { name }));
  }
}
