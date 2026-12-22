import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { catchError, debounceTime, distinctUntilChanged, filter, of, switchMap, tap } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { ReasonDialog, ReasonDialogData } from '../../shared/components/reason-dialog';
import { LinkCheckStatusView } from '../../shared/components/link-check';
import { Page } from '../../shared/models/api';
import { PROPOSAL_STATUS_LABELS, Proposal, ProposalQuery, ProposalStatus } from '../../shared/models/proposal';
import { Notify } from '../../shared/services/notify';
import { nextFiscalYear } from '../../shared/utils/fiscal-year';
import { DecisionHistoryDialog, ProposalEditDialog } from './proposal-dialogs';
import { ProposalForm } from './proposal-form';
import { ProposalService, proposalImageUrl } from './proposal.service';

const PAGE_SIZE = 20;
/** D36: hover photo size in CSS pixels (see .zoom in proposals-page.scss). */
const ZOOM_SIZE = 250;
const BADGE: Record<ProposalStatus, string> = {
  PENDING: 'badge badge-neutral',
  APPROVED: 'badge badge-ok',
  REJECTED: 'badge badge-danger',
};

/** D24: collect computer materials (not in the catalog) to buy in a coming fiscal year. */
@Component({
  selector: 'app-proposals-page',
  imports: [
    ReactiveFormsModule,
    DecimalPipe,
    RouterLink,
    MatTableModule,
    MatPaginatorModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatButtonModule,
    MatIconModule,
    MatProgressBarModule,
    MatTooltipModule,
    ProposalForm,
    LinkCheckStatusView,
  ],
  templateUrl: './proposals-page.html',
  styleUrl: './proposals-page.scss',
  // The zoomed photo is fixed to the window, so it would stay behind while the page scrolls.
  host: { '(window:wheel)': 'hideZoom()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProposalsPage {
  private service = inject(ProposalService);
  private dialog = inject(MatDialog);
  private notify = inject(Notify);

  protected readonly isAdmin = inject(AuthService).hasRole('ADMIN');
  protected readonly labels = PROPOSAL_STATUS_LABELS;
  protected readonly imageUrl = proposalImageUrl;
  protected readonly pageSize = PAGE_SIZE;
  protected readonly columns = ['image', 'name', 'price', 'proposer', 'link', 'status', 'actions'];

  protected readonly query = signal<ProposalQuery>({ fiscalYear: nextFiscalYear(), page: 1, limit: PAGE_SIZE });
  private readonly reload = signal(0);
  protected readonly loading = signal(true);
  protected readonly search = new FormControl('', { nonNullable: true });

  private readonly savedYears = signal<number[]>([]);
  /** Years that have data, plus the default year so the filter can always show it. */
  protected readonly years = computed(() =>
    [...new Set([nextFiscalYear(), ...this.savedYears()])].sort((a, b) => b - a),
  );

  protected readonly result = toSignal(
    toObservable(computed(() => ({ q: this.query(), n: this.reload() }))).pipe(
      tap(() => this.loading.set(true)),
      switchMap(({ q }) =>
        this.service.list(q).pipe(
          catchError((err) => {
            this.notify.error(err);
            return of<Page<Proposal>>({ items: [], meta: { page: 1, limit: PAGE_SIZE, total: 0, totalPages: 1 } });
          }),
        ),
      ),
      tap(() => this.loading.set(false)),
    ),
  );

  constructor() {
    this.loadYears();
    this.search.valueChanges
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed())
      .subscribe((search) => this.set({ search: search.trim() || undefined }));
  }

  /** D36: larger photo while the pointer is on a thumbnail. Fixed, so the scrolling table cannot clip it. */
  protected readonly zoom = signal<{ src: string; top: number; left: number } | null>(null);

  protected showZoom(event: MouseEvent, src: string | null): void {
    if (!src || !matchMedia('(hover: hover)').matches) return;
    const r = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const size = ZOOM_SIZE + 2; // + border
    const gap = 8;
    // Right of the thumbnail, or left when there is no room; kept inside the window.
    const left = r.right + gap + size <= innerWidth ? r.right + gap : Math.max(gap, r.left - gap - size);
    const top = Math.min(Math.max(gap, r.top + r.height / 2 - size / 2), innerHeight - size - gap);
    this.zoom.set({ src, top, left });
  }

  protected hideZoom(): void {
    this.zoom.set(null);
  }

  // mat-table rows are untyped in the template; these keep the status lookups typed.
  protected badgeOf(p: Proposal): string {
    return BADGE[p.status];
  }

  protected labelOf(p: Proposal): string {
    return PROPOSAL_STATUS_LABELS[p.status];
  }

  protected set(patch: Partial<ProposalQuery>): void {
    this.query.update((q) => ({ ...q, ...patch, page: 1 }));
  }

  protected onPage(e: PageEvent): void {
    this.query.update((q) => ({ ...q, page: e.pageIndex + 1 }));
  }

  protected added(p: Proposal): void {
    // Show the year the item was saved under, so the new row is visible.
    if (this.query().fiscalYear !== p.fiscalYear) this.set({ fiscalYear: p.fiscalYear });
    else this.refresh();
    this.loadYears();
  }

  protected edit(p: Proposal): void {
    this.dialog
      .open(ProposalEditDialog, { data: p, width: '720px', maxWidth: '95vw' })
      .afterClosed()
      // Also after cancel: someone else may have changed or deleted the row meanwhile (D29).
      .subscribe(() => {
        this.refresh();
        this.loadYears();
      });
  }

  protected remove(p: Proposal): void {
    if (!confirm(`ลบรายการเสนอซื้อ "${p.name}" ใช่ไหม\nกู้คืนได้ที่ "ประวัติแก้ไข / ลบ"`)) return;
    this.service.remove(p.id).subscribe({
      next: () => {
        this.notify.success('ลบรายการแล้ว');
        this.refresh();
      },
      error: (err) => this.failed(err),
    });
  }

  /** ADMIN: a reason is required to reject, and to change an earlier decision. */
  protected decide(p: Proposal, status: 'APPROVED' | 'REJECTED'): void {
    const changing = p.status !== 'PENDING';
    const data: ReasonDialogData = {
      title: `${status === 'APPROVED' ? 'อนุมัติ' : 'ไม่อนุมัติ'}: ${p.name}`,
      message: changing
        ? `เปลี่ยนผลจาก "${this.labels[p.status]}" เป็น "${this.labels[status]}" ต้องระบุเหตุผล`
        : status === 'APPROVED'
          ? 'ใส่ในรายการวัสดุที่จะจัดซื้อ (TOR)'
          : 'ไม่ใส่ในรายการวัสดุที่จะจัดซื้อ',
      label: changing || status === 'REJECTED' ? 'เหตุผล' : 'เหตุผล (ไม่บังคับ)',
      confirmText: status === 'APPROVED' ? 'อนุมัติ' : 'ไม่อนุมัติ',
      optional: !changing && status === 'APPROVED',
    };
    this.dialog
      .open(ReasonDialog, { data, width: '480px', maxWidth: '95vw' })
      .afterClosed()
      .pipe(
        filter((reason): reason is string => reason !== undefined),
        switchMap((reason) => this.service.decide(p.id, { status, reason: reason || null, updatedAt: p.updatedAt })),
      )
      .subscribe({
        next: () => {
          this.notify.success(`บันทึกผล "${this.labels[status]}" แล้ว`);
          this.refresh();
        },
        error: (err) => this.failed(err),
      });
  }

  protected history(p: Proposal): void {
    this.dialog.open(DecisionHistoryDialog, { data: p, width: '520px', maxWidth: '95vw' });
  }

  /** 409s mean someone else just changed the row: say so and show the current state. */
  private failed(err: unknown): void {
    this.notify.error(err);
    this.refresh();
  }

  private refresh(): void {
    this.reload.update((n) => n + 1);
  }

  private loadYears(): void {
    this.service.years().subscribe({ next: (y) => this.savedYears.set(y), error: () => undefined });
  }
}
