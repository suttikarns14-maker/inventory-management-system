import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { PROPOSAL_STATUS_LABELS, Proposal } from '../../shared/models/proposal';
import { ProposalForm } from './proposal-form';
import { ProposalService } from './proposal.service';

/** Edit a pending proposal. Closes with the saved proposal, 'stale' on a 409, or undefined on cancel. */
@Component({
  selector: 'app-proposal-edit-dialog',
  imports: [MatDialogModule, ProposalForm],
  template: `
    <h2 mat-dialog-title>แก้ไขรายการเสนอซื้อ</h2>
    <mat-dialog-content>
      <app-proposal-form [proposal]="data" (saved)="ref.close($event)" (cancelled)="ref.close()" (stale)="ref.close('stale')" />
    </mat-dialog-content>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProposalEditDialog {
  protected readonly data = inject<Proposal>(MAT_DIALOG_DATA);
  protected readonly ref = inject<MatDialogRef<ProposalEditDialog, Proposal | 'stale'>>(MatDialogRef);
}

/** Every ADMIN decision on one proposal, newest first (append-only history). */
@Component({
  selector: 'app-decision-history-dialog',
  imports: [MatDialogModule, MatButtonModule, MatProgressBarModule, DatePipe],
  template: `
    <h2 mat-dialog-title>ประวัติการพิจารณา: {{ data.name }}</h2>
    <mat-dialog-content>
      @if (detail(); as d) {
        <ol class="history">
          @for (x of d.decisions; track x.id) {
            <li>
              <strong>{{ labels[x.status] }}</strong>
              <span class="muted"> · {{ x.decidedBy.fullName }} · {{ x.decidedAt | date }}</span>
              @if (x.reason) {
                <div>เหตุผล: {{ x.reason }}</div>
              }
            </li>
          } @empty {
            <li class="muted">ยังไม่มีการพิจารณา</li>
          }
        </ol>
      } @else {
        <mat-progress-bar mode="indeterminate" />
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>ปิด</button>
    </mat-dialog-actions>
  `,
  styles: `
    .history { padding-left: 20px; margin: 0; }
    .history li { margin-bottom: 12px; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DecisionHistoryDialog {
  protected readonly data = inject<Proposal>(MAT_DIALOG_DATA);
  protected readonly labels = PROPOSAL_STATUS_LABELS;
  protected readonly detail = toSignal(inject(ProposalService).get(this.data.id));
}
