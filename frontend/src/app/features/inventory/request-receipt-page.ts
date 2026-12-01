import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { Router, RouterLink } from '@angular/router';
import { map, of, switchMap } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { SignaturePad } from '../../shared/components/signature-pad';
import { WithdrawalRequest } from '../../shared/models/request';
import { StockTransaction } from '../../shared/models/transaction';
import { Notify } from '../../shared/services/notify';
import { apiError, applyServerErrors } from '../../shared/utils/api-error';
import { canSignReceipt, receiptMethod } from './request-receipt';
import { RequestService } from './request.service';

/** D25: the requester checks the issued goods and signs for them, once. */
@Component({
  selector: 'app-request-receipt-page',
  imports: [DatePipe, ReactiveFormsModule, RouterLink, MatButtonModule, MatIconModule, SignaturePad],
  templateUrl: './request-receipt-page.html',
  // Table, signature and summary layout shared with the history, withdrawal and approval pages.
  styleUrls: ['./history-page.scss', './inventory-form.scss', './request-approve-page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RequestReceiptPage implements OnInit {
  private requests = inject(RequestService);
  private notify = inject(Notify);
  private router = inject(Router);
  private auth = inject(AuthService);

  readonly id = input.required<string>();
  /** The issued goods come from the transaction: approval may have lowered what was asked. */
  protected readonly data = signal<{ request: WithdrawalRequest; transaction: StockTransaction | null } | null>(null);
  protected readonly saving = signal(false);
  protected readonly receiptMethod = receiptMethod;
  protected readonly canSign = computed(() => {
    const d = this.data();
    return !!d && canSignReceipt(d.request, this.auth.user());
  });
  protected readonly isRequester = computed(() => this.data()?.request.requester?.id === this.auth.user()?.id);
  protected readonly form = new FormGroup({
    signature: new FormControl('', { nonNullable: true, validators: Validators.required }),
  });

  ngOnInit(): void {
    this.load();
  }

  private load(): void {
    this.requests
      .get(this.id())
      .pipe(
        switchMap((request) =>
          request.transaction
            ? this.requests.document(request.transaction.id).pipe(map(({ transaction }) => ({ request, transaction })))
            : of({ request, transaction: null }),
        ),
      )
      .subscribe({
        next: (d) => this.data.set(d),
        error: (err: unknown) => {
          this.notify.error(err);
          void this.router.navigate(['/inventory/requests']);
        },
      });
  }

  protected serials(units: { serialNumber: string }[]): string {
    return units.map((u) => u.serialNumber).join(', ');
  }

  protected returned(t: StockTransaction, materialId: string): number {
    return t.returns.flatMap((r) => r.items).reduce((sum, i) => (i.materialId === materialId ? sum + i.quantity : sum), 0);
  }

  protected submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.requests.receive(this.id(), this.form.getRawValue().signature).subscribe({
      next: (r) => {
        this.notify.success(`เซ็นรับ ${r.requestNo} แล้ว`);
        void this.router.navigate(['/inventory/requests']);
      },
      error: (err: unknown) => {
        this.saving.set(false);
        if (apiError(err)?.code === 'REQUEST_NOT_RECEIVABLE') {
          this.notify.error(err);
          this.form.reset();
          this.data.set(null); // hides the pad even while the fresh state loads
          this.load();
          return;
        }
        if (!applyServerErrors(this.form, err)) this.notify.error(err);
      },
    });
  }
}
