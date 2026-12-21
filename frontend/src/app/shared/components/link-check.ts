import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, linkedSignal, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { catchError, EMPTY, finalize, switchMap, take, timer } from 'rxjs';
import { LINK_CHECK_LABELS, LinkCheck, LinkOwner } from '../models/link-check';
import { LinkCheckService } from '../services/link-check.service';
import { Notify } from '../services/notify';

const POLL_MS = 5_000;
/** 2 minutes: several links of one shop wait a minute for each other. */
const POLLS = 24;
const DAY_MS = 86_400_000;

/** D33: the latest check of a shop link, and a button to check it again once the server allows it. */
@Component({
  selector: 'app-link-check',
  imports: [DatePipe, MatButtonModule, MatIconModule],
  template: `
    <div class="result">
      @if (current(); as c) {
        <span class="badge {{ labels[c.status].badge }}">
          <mat-icon aria-hidden="true">{{ labels[c.status].icon }}</mat-icon>
          <span>{{ labels[c.status].text }}</span>
        </span>
        @if (gaveUp()) {
          <div class="muted">ยังอยู่ในคิว กลับมาดูภายหลังได้</div>
        }
        @if (c.title && c.status !== 'PENDING') {
          <div class="title" [title]="c.title">{{ c.title }}</div>
        }
        @if (c.checkedAt && c.status !== 'PENDING') {
          <div class="muted">ตรวจล่าสุด {{ c.checkedAt | date: 'd MMM y HH:mm' }}</div>
        }
        @if (canCheck() && waiting()) {
          <div class="muted">ตรวจได้อีกครั้ง {{ c.nextCheckAt | date: 'd MMM y HH:mm' }}</div>
        }
      } @else {
        <span class="muted">ยังไม่เคยตรวจ</span>
      }
    </div>
    @if (canCheck()) {
      <button mat-stroked-button type="button" [disabled]="busy() || pending() || waiting()" (click)="ask()">
        ตรวจสอบลิงก์
      </button>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 12px;
      font: var(--mat-sys-body-small);
    }
    .result {
      min-width: 0;
      max-width: 100%;
    }
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      max-width: 100%;
      box-sizing: border-box;
      white-space: normal;
      mat-icon {
        flex: none;
        width: 16px;
        height: 16px;
        font-size: 16px;
      }
    }
    .title {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LinkCheckStatusView {
  readonly owner = input.required<LinkOwner>();
  readonly check = input.required<LinkCheck | null>();
  /** ADMIN/STAFF; the server decides again. */
  readonly canCheck = input(false);

  private service = inject(LinkCheckService);
  private notify = inject(Notify);

  protected readonly labels = LINK_CHECK_LABELS;
  protected readonly current = linkedSignal(() => this.check());
  protected readonly busy = signal(false);
  protected readonly gaveUp = signal(false);
  protected readonly pending = computed(() => this.current()?.status === 'PENDING');
  private readonly now = signal(Date.now());
  protected readonly waiting = computed(() => {
    const next = this.current()?.nextCheckAt;
    return !!next && Date.parse(next) > this.now();
  });

  constructor() {
    // Enables the button when the wait is over. Browser timers cannot hold more than 24 days.
    effect((onCleanup) => {
      const next = this.current()?.nextCheckAt;
      if (!next || !this.waiting()) return;
      const timeout = setTimeout(() => this.now.set(Date.now()), Math.min(Math.max(Date.parse(next) - this.now(), 0), DAY_MS));
      onCleanup(() => clearTimeout(timeout));
    });

    effect((onCleanup) => {
      if (!this.pending()) return;
      const polling = timer(POLL_MS, POLL_MS)
        .pipe(
          take(POLLS),
          switchMap(() => this.service.get(this.owner()).pipe(catchError(() => EMPTY))),
          finalize(() => this.gaveUp.set(this.pending())),
        )
        .subscribe((c) => this.show(c));
      onCleanup(() => polling.unsubscribe());
    });
  }

  protected ask(): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.service
      .request(this.owner())
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: (c) => this.show(c),
        error: (err: unknown) => {
          this.notify.error(err);
          // Usually someone else just checked it: show what they got.
          this.service.get(this.owner()).subscribe({ next: (c) => this.show(c), error: () => undefined });
        },
      });
  }

  private show(c: LinkCheck | null): void {
    this.now.set(Date.now());
    this.current.set(c);
  }
}
