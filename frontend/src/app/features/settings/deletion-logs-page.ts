import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { ReasonDialog, ReasonDialogData } from '../../shared/components/reason-dialog';
import { Page } from '../../shared/models/api';
import { DeletionLog } from '../../shared/models/deletion';
import { Notify } from '../../shared/services/notify';
import { MaterialService } from '../materials/material.service';

/** D19: who deleted which test material and when; the snapshot downloads as JSON. */
@Component({
  selector: 'app-deletion-logs-page',
  imports: [DatePipe, MatButtonModule, MatIconModule, MatPaginatorModule],
  template: `
    <div class="page-header"><h1>ประวัติการลบวัสดุ</h1></div>
    <section class="card">
      <p>
        รายการวัสดุที่ ADMIN ลบออกจากระบบ (ใช้ลบวัสดุทดสอบหรือวัสดุที่สร้างผิด) จากปุ่ม "ลบ" ในหน้ารายละเอียดวัสดุ
        · การลบแต่ละครั้งลบ S/N, รายการรับเข้า-เบิก และคำขอเบิกที่มีแค่วัสดุนั้นไปด้วย
        และเก็บสำเนาไว้ที่นี่ เพื่อดูย้อนหลังหรือกู้คืน
      </p>
      <p class="muted">
        บันทึกนี้แก้ไขหรือลบไม่ได้ · ไฟล์สำเนาเก็บข้อมูลทุกแถวก่อนลบ · กู้คืนได้ครั้งเดียวต่อรายการ
        และต้องไม่มี SKU หรือ S/N ซ้ำกับที่มีอยู่ตอนนี้
      </p>
      <div class="table-wrap">
        <table class="simple">
          <thead>
            <tr>
              <th>วันที่ลบ</th>
              <th>วัสดุ</th>
              <th>เหตุผล</th>
              <th>ผู้ลบ</th>
              <th>สิ่งที่ถูกลบ</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            @for (l of logs()?.items ?? []; track l.id) {
              <tr>
                <td class="nowrap">{{ l.deletedAt | date: 'd MMM y HH:mm' }}</td>
                <td>{{ l.materialCode }}<div class="muted">{{ l.materialName }}</div></td>
                <td>{{ l.reason }}</td>
                <td>{{ l.deletedBy.fullName }}</td>
                <td>
                  S/N {{ l.unitCount }} ชิ้น · รายการ {{ l.referenceNos.length }} · คำขอ {{ l.requestNos.length }}
                  @if (l.referenceNos.length || l.requestNos.length) {
                    <div class="muted">{{ l.referenceNos.concat(l.requestNos).join(', ') }}</div>
                  }
                </td>
                <td class="num nowrap">
                  @if (l.restore; as r) {
                    <span class="badge badge-neutral" [title]="r.reason">
                      กู้คืนแล้ว {{ r.restoredAt | date: 'd MMM y HH:mm' }} · {{ r.restoredBy.fullName }}
                    </span>
                  } @else {
                    <button mat-stroked-button (click)="restore(l)"><mat-icon>restore</mat-icon> กู้คืน</button>
                  }
                  <button mat-icon-button (click)="download(l)" aria-label="ดาวน์โหลดสำเนา (JSON)">
                    <mat-icon>download</mat-icon>
                  </button>
                </td>
              </tr>
            } @empty {
              <tr><td colspan="6" class="empty">{{ logs() ? 'ยังไม่มีการลบ' : 'กำลังโหลด...' }}</td></tr>
            }
          </tbody>
        </table>
      </div>
      <mat-paginator
        [length]="logs()?.meta?.total ?? 0"
        [pageIndex]="page() - 1"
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
      th, td {
        padding: 8px;
        text-align: left;
        vertical-align: top;
        border-bottom: 1px solid var(--mat-sys-outline-variant);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeletionLogsPage implements OnInit {
  private materials = inject(MaterialService);
  private notify = inject(Notify);
  private dialog = inject(MatDialog);
  protected readonly logs = signal<Page<DeletionLog> | null>(null);
  protected readonly page = signal(1);

  ngOnInit(): void {
    this.load();
  }

  protected onPage(e: PageEvent): void {
    this.page.set(e.pageIndex + 1);
    this.load();
  }

  protected restore(l: DeletionLog): void {
    const data: ReasonDialogData = {
      title: `กู้คืนวัสดุ ${l.materialCode}`,
      message: `ระบบจะใส่วัสดุ, S/N ${l.unitCount} ชิ้น, รายการ ${l.referenceNos.length} รายการ และคำขอ ${l.requestNos.length} รายการกลับตามเดิม (เลขที่เดิม ยอดคงเหลือกลับเป็นเหมือนก่อนลบ)`,
      label: 'เหตุผลการกู้คืน',
      confirmText: 'กู้คืน',
    };
    this.dialog
      .open(ReasonDialog, { data, width: '520px' })
      .afterClosed()
      .subscribe((reason?: string) => {
        if (!reason) return;
        this.materials.restore(l.id, reason).subscribe({
          next: () => {
            this.notify.success(`กู้คืนวัสดุ ${l.materialCode} แล้ว`);
            this.load();
          },
          error: (err: unknown) => this.notify.error(err),
        });
      });
  }

  protected download(l: DeletionLog): void {
    this.materials.deletionLog(l.id).subscribe({
      next: (detail) => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([JSON.stringify(detail, null, 2)], { type: 'application/json' }));
        a.download = `deleted-${l.materialCode}-${l.deletedAt.slice(0, 10)}.json`;
        a.click();
        URL.revokeObjectURL(a.href);
      },
      error: (err: unknown) => this.notify.error(err),
    });
  }

  private load(): void {
    this.materials.deletionLogs({ page: this.page(), limit: 20 }).subscribe({
      next: (p) => this.logs.set(p),
      error: (err: unknown) => this.notify.error(err),
    });
  }
}
