import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Page } from '../../shared/models/api';
import {
  PROPOSAL_ACTION_LABELS,
  PROPOSAL_FIELD_LABELS,
  ProposalAction,
  ProposalLog,
  ProposalLogQuery,
} from '../../shared/models/proposal';
import { Notify } from '../../shared/services/notify';
import { ProposalService, proposalImageUrl, proposalLogImageUrl } from './proposal.service';

const BADGE: Record<ProposalAction, string> = {
  UPDATED: 'badge badge-neutral',
  DELETED: 'badge badge-danger',
  RESTORED: 'badge badge-ok',
};

/** D29: who edited, deleted or restored purchase proposals; a deleted one can be restored here. */
@Component({
  selector: 'app-proposal-logs-page',
  imports: [
    DatePipe,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatPaginatorModule,
    MatProgressBarModule,
    MatSelectModule,
  ],
  template: `
    <div class="page-header">
      <a mat-icon-button routerLink="/purchase-proposals" aria-label="กลับ"><mat-icon>arrow_back</mat-icon></a>
      <h1>ประวัติแก้ไข / ลบรายการเสนอซื้อ</h1>
    </div>
    <section class="card">
      <div class="filters">
        <mat-form-field subscriptSizing="dynamic">
          <mat-label>การทำรายการ</mat-label>
          <mat-select [value]="query().action ?? ''" (valueChange)="set({ action: $event || undefined })">
            <mat-option value="">ทั้งหมด</mat-option>
            @for (a of actions; track a) {
              <mat-option [value]="a">{{ actionLabels[a] }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        @if (query().proposalId) {
          <button mat-stroked-button (click)="set({ proposalId: undefined })">
            <mat-icon>close</mat-icon> เฉพาะรายการที่เลือก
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
              <th>วันเวลา</th>
              <th>ผู้ทำรายการ</th>
              <th>การทำรายการ</th>
              <th>รายการเสนอซื้อ</th>
              <th>สิ่งที่เปลี่ยน</th>
              <th><span class="cdk-visually-hidden">กู้คืน</span></th>
            </tr>
          </thead>
          <tbody>
            @for (l of logs()?.items ?? []; track l.id) {
              <tr>
                <td class="nowrap">{{ l.createdAt | date }}</td>
                <td>{{ l.user.fullName }}</td>
                <td><span [class]="badge[l.action]">{{ actionLabels[l.action] }}</span></td>
                <td>
                  <div class="item">
                    @if (imageUrl(l.proposal); as src) {
                      <img [src]="src" alt="" loading="lazy" />
                    }
                    <div>
                      <strong>{{ l.proposal.name }}</strong>
                      <div class="muted">
                        ปีงบ {{ l.proposal.fiscalYear }} · ผู้เสนอ {{ l.proposal.proposerName }}
                      </div>
                    </div>
                  </div>
                </td>
                <td>
                  @for (c of l.changes ?? []; track c.field) {
                    <div class="change">
                      <span class="muted">{{ fieldLabels[c.field] }}:</span>
                      @if (c.field === 'image') {
                        เปลี่ยนรูป · <a [href]="logImageUrl(l)" target="_blank" rel="noopener">ดูรูปเดิม</a>
                      } @else {
                        {{ c.from ?? '(ว่าง)' }} → {{ c.to ?? '(ว่าง)' }}
                      }
                    </div>
                  } @empty {
                    -
                  }
                </td>
                <td class="nowrap">
                  @if (l.canRestore) {
                    <button mat-stroked-button [disabled]="restoring()" (click)="restore(l)">
                      <mat-icon>restore</mat-icon> กู้คืน
                    </button>
                  }
                </td>
              </tr>
            } @empty {
              <tr>
                <td colspan="6" class="empty">{{ loading() ? 'กำลังโหลด...' : 'ไม่พบประวัติ' }}</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
      <mat-paginator
        [length]="logs()?.meta?.total ?? 0"
        [pageIndex]="(query().page ?? 1) - 1"
        [pageSize]="20"
        [hidePageSize]="true"
        (page)="onPage($event)"
      />
    </section>
  `,
  styles: `
    .filters {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 12px;
      margin-bottom: 12px;
    }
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
    .nowrap {
      white-space: nowrap;
    }
    .item {
      display: flex;
      gap: 8px;
      min-width: 220px;
      img {
        width: 40px;
        height: 40px;
        flex: none;
        object-fit: contain;
        background: #fff;
        border: 1px solid var(--mat-sys-outline-variant);
        border-radius: 6px;
      }
    }
    .change {
      min-width: 220px;
      overflow-wrap: anywhere;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProposalLogsPage {
  private service = inject(ProposalService);
  private notify = inject(Notify);

  protected readonly actions = Object.keys(PROPOSAL_ACTION_LABELS) as ProposalAction[];
  protected readonly actionLabels = PROPOSAL_ACTION_LABELS;
  protected readonly fieldLabels = PROPOSAL_FIELD_LABELS;
  protected readonly badge = BADGE;
  protected readonly imageUrl = proposalImageUrl;
  protected readonly logImageUrl = proposalLogImageUrl;
  /** `?proposalId=` comes from a row of the proposals page. */
  protected readonly query = signal<ProposalLogQuery>({
    proposalId: inject(ActivatedRoute).snapshot.queryParamMap.get('proposalId') ?? undefined,
    page: 1,
    limit: 20,
  });
  protected readonly logs = signal<Page<ProposalLog> | null>(null);
  protected readonly loading = signal(false);
  protected readonly restoring = signal(false);

  constructor() {
    this.load();
  }

  protected set(change: Partial<ProposalLogQuery>): void {
    this.query.update((q) => ({ ...q, ...change, page: 1 }));
    this.load();
  }

  protected onPage(e: PageEvent): void {
    this.query.update((q) => ({ ...q, page: e.pageIndex + 1 }));
    this.load();
  }

  protected restore(l: ProposalLog): void {
    this.restoring.set(true);
    this.service.restore(l.proposal.id).subscribe({
      next: (p) => {
        this.restoring.set(false);
        this.notify.success(`กู้คืน "${p.name}" แล้ว (ปีงบ ${p.fiscalYear})`);
        this.load();
      },
      error: (err: unknown) => {
        this.restoring.set(false);
        this.notify.error(err);
        this.load(); // someone else may have just restored it
      },
    });
  }

  private load(): void {
    this.loading.set(true);
    this.service.logs(this.query()).subscribe({
      next: (p) => {
        this.logs.set(p);
        this.loading.set(false);
      },
      error: (err: unknown) => {
        this.notify.error(err);
        this.loading.set(false);
      },
    });
  }
}
