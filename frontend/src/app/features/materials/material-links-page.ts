import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';
import { PageMeta } from '../../shared/models/api';
import { LINK_CHECK_LABELS, LinkSummaryStatus, MaterialLinkSummary } from '../../shared/models/link-check';
import { Notify } from '../../shared/services/notify';
import { MaterialService } from './material.service';

/** Card order and short names; the badges in the table use LINK_CHECK_LABELS. */
const CARDS: { status: LinkSummaryStatus; text: string }[] = [
  { status: 'BROKEN', text: 'ลิงก์เสีย' },
  { status: 'PRODUCT', text: 'พบหน้าสินค้า' },
  { status: 'UNSURE', text: 'ไม่แน่ใจว่าเป็นหน้าสินค้า' },
  { status: 'UNREACHABLE', text: 'เว็บไม่ตอบ' },
  { status: 'BLOCKED', text: 'ตรวจไม่ได้' },
  { status: 'PENDING', text: 'กำลังรอตรวจ' },
  { status: 'UNCHECKED', text: 'ยังไม่เคยตรวจ' },
];
const LIMIT = 20;

/**
 * D35 (ADMIN, STAFF): the example shop links of all materials and their last results. Only reads
 * results already stored: opening it checks nothing. Fixing or checking a link is on the material page.
 */
@Component({
  selector: 'app-material-links-page',
  imports: [DatePipe, RouterLink, MatIconModule, MatPaginatorModule, MatProgressBarModule],
  template: `
    <div class="page-header"><h1>สรุปลิงก์วัสดุ</h1></div>
    <section class="card">
      @let s = summary();
      <div class="cards" role="group" aria-label="กรองตามผลตรวจ">
        <button type="button" class="count" [class.on]="!status()" [attr.aria-pressed]="!status()" (click)="pick(undefined)">
          <span class="n">{{ s?.total ?? '–' }}</span>
          <span>มีลิงก์ทั้งหมด</span>
        </button>
        @for (c of cards; track c.status) {
          <button
            type="button"
            class="count"
            [class.danger]="c.status === 'BROKEN' && (s?.counts?.BROKEN ?? 0) > 0"
            [class.on]="status() === c.status"
            [attr.aria-pressed]="status() === c.status"
            (click)="pick(c.status)"
          >
            <span class="n">{{ s?.counts?.[c.status] ?? '–' }}</span>
            <span>{{ c.text }}</span>
          </button>
        }
      </div>
      @if (s) {
        <p class="muted about">
          ตรวจล่าสุด {{ s.lastCheckedAt ? (s.lastCheckedAt | date: 'd MMM y HH:mm') : '–' }}
          · วัสดุที่ยังไม่ใส่ลิงก์ {{ s.withoutLink }} รายการ
          · แก้ลิงก์หรือกดตรวจได้ที่หน้ารายละเอียดวัสดุ
        </p>
      }
      @if (loading()) {
        <mat-progress-bar mode="indeterminate" />
      }
      <div class="table-wrap">
        <table class="simple">
          <thead>
            <tr>
              <th>SKU</th>
              <th>วัสดุ</th>
              <th>ผลตรวจ</th>
              <th>ตรวจเมื่อ</th>
              <th>ลิงก์</th>
            </tr>
          </thead>
          <tbody>
            @for (m of s?.items ?? []; track m.id) {
              <tr>
                <td class="nowrap">{{ m.code }}</td>
                <td><a class="name-link" [routerLink]="['/materials', m.id]">{{ m.name }}</a></td>
                <td>
                  @if (m.linkCheck; as c) {
                    <span class="badge" [class]="labels[c.status].badge">
                      <mat-icon inline aria-hidden="true">{{ labels[c.status].icon }}</mat-icon>
                      {{ labels[c.status].text }}
                    </span>
                    @if (c.title) {
                      <div class="muted title">{{ c.title }}</div>
                    }
                  } @else {
                    <span class="badge badge-neutral">ยังไม่เคยตรวจ</span>
                  }
                </td>
                <td class="nowrap">{{ m.linkCheck?.checkedAt ? (m.linkCheck!.checkedAt | date: 'd MMM y HH:mm') : '–' }}</td>
                <td class="url">
                  <a [href]="m.shopUrl" target="_blank" rel="noopener noreferrer">{{ m.shopUrl }}</a>
                </td>
              </tr>
            } @empty {
              <tr>
                <td colspan="5" class="empty">{{ emptyText() }}</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
      @if ((meta()?.total ?? 0) > limit) {
        <mat-paginator
          [length]="meta()?.total ?? 0"
          [pageIndex]="page() - 1"
          [pageSize]="limit"
          [hidePageSize]="true"
          (page)="onPage($event)"
        />
      }
    </section>
  `,
  styles: `
    .cards {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
      gap: 8px;
      margin-bottom: 12px;
    }
    .count {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 2px;
      padding: 10px 12px;
      border: 1px solid var(--mat-sys-outline-variant);
      border-radius: 10px;
      background: var(--mat-sys-surface-container-lowest);
      color: var(--mat-sys-on-surface);
      font: var(--mat-sys-body-small);
      text-align: left;
      cursor: pointer;
      .n {
        font: var(--mat-sys-title-large);
        font-variant-numeric: tabular-nums;
      }
      &.danger .n {
        color: var(--app-danger);
      }
      &.on {
        border-color: var(--mat-sys-primary);
        background: var(--mat-sys-secondary-container);
        box-shadow: inset 0 0 0 1px var(--mat-sys-primary);
      }
    }
    .about {
      margin: 0 0 12px;
    }
    .simple {
      border-collapse: collapse;
      width: 100%;
      min-width: 760px; // on a phone the table scrolls sideways instead of squeezing the link column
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
    .badge mat-icon {
      vertical-align: -2px;
    }
    .title {
      font: var(--mat-sys-body-small);
      margin-top: 2px;
    }
    .url {
      min-width: 200px;
      max-width: 280px;
      word-break: break-all;
      font: var(--mat-sys-body-small);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MaterialLinksPage {
  private materials = inject(MaterialService);
  private notify = inject(Notify);

  protected readonly cards = CARDS;
  protected readonly labels = LINK_CHECK_LABELS;
  protected readonly limit = LIMIT;
  protected readonly status = signal<LinkSummaryStatus | undefined>(undefined);
  protected readonly page = signal(1);
  protected readonly summary = signal<MaterialLinkSummary | null>(null);
  protected readonly meta = signal<PageMeta | null>(null);
  protected readonly loading = signal(false);

  constructor() {
    this.load();
  }

  protected emptyText(): string {
    const s = this.summary();
    if (!s) return this.loading() ? 'กำลังโหลด...' : '';
    if (s.total === 0) return 'ยังไม่มีวัสดุที่ใส่ลิงก์ตัวอย่าง';
    return 'ไม่มีลิงก์ที่มีผลตรวจแบบนี้';
  }

  protected pick(status: LinkSummaryStatus | undefined): void {
    this.status.set(status);
    this.page.set(1);
    this.load();
  }

  protected onPage(e: PageEvent): void {
    this.page.set(e.pageIndex + 1);
    this.load();
  }

  private seq = 0;

  private load(): void {
    const seq = ++this.seq; // a quick second click wins over a slow first answer
    this.loading.set(true);
    this.materials.links({ status: this.status(), page: this.page(), limit: LIMIT }).subscribe({
      next: ({ summary, meta }) => {
        if (seq !== this.seq) return;
        this.summary.set(summary);
        this.meta.set(meta);
        this.loading.set(false);
      },
      error: (err: unknown) => {
        if (seq !== this.seq) return;
        this.notify.error(err);
        this.loading.set(false);
      },
    });
  }
}
