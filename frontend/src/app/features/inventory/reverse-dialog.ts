import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { catchError, map, of } from 'rxjs';
import { LocationPicker } from '../../shared/components/location-picker';
import { LookupItem } from '../../shared/models/lookup';
import { StockTransaction } from '../../shared/models/transaction';
import { LookupService } from '../../shared/services/lookup.service';
import { Notify } from '../../shared/services/notify';
import { InventoryService } from './inventory.service';

/** Only a reversed withdrawal brings serial units back into stock, so only then can a room be picked (D23). */
export const canPickRoom = (t: StockTransaction): boolean =>
  t.type === 'OUT' && t.items.some((i) => i.units.length > 0);

/** ADMIN cancels a transaction with a reason. Closes with the new reversal transaction. */
@Component({
  selector: 'app-reverse-dialog',
  imports: [ReactiveFormsModule, MatDialogModule, MatButtonModule, MatFormFieldModule, MatInputModule, LocationPicker],
  template: `
    <h2 mat-dialog-title>ยกเลิกรายการ {{ data.referenceNo }}</h2>
    <mat-dialog-content>
      <p>
        ระบบจะสร้างรายการ{{ data.type === 'IN' ? 'เบิกจ่าย' : 'รับเข้า' }}กลับด้วยจำนวนเท่าเดิม รายการเดิมจะยังอยู่ในประวัติ
      </p>
      <mat-form-field class="full">
        <mat-label>เหตุผลการยกเลิก</mat-label>
        <input matInput autocomplete="off" maxlength="400" [formControl]="note" (keydown.enter)="save()" />
        <mat-error>กรุณากรอกเหตุผลการยกเลิก</mat-error>
      </mat-form-field>
      @if (pickRoom) {
        <app-location-picker
          label="สถานที่เก็บ (ชิ้นที่มี S/N)"
          placeholder="ห้องเดิมของแต่ละชิ้น"
          [locations]="locations()"
          [(value)]="room"
        />
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>ยกเลิก</button>
      <button mat-flat-button [disabled]="saving()" (click)="save()">ยืนยันการยกเลิก</button>
    </mat-dialog-actions>
  `,
  styles: `
    .full {
      width: 100%;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReverseDialog {
  protected readonly data = inject<StockTransaction>(MAT_DIALOG_DATA);
  private ref = inject<MatDialogRef<ReverseDialog, StockTransaction>>(MatDialogRef);
  private inventory = inject(InventoryService);
  private notify = inject(Notify);

  protected readonly pickRoom = canPickRoom(this.data);
  protected readonly locations = toSignal(
    inject(LookupService)
      .all()
      .pipe(
        map((l) => l.storageLocations),
        catchError(() => of<LookupItem[]>([])),
      ),
    { initialValue: [] },
  );
  protected readonly room = signal<string | null>(null);
  protected readonly note = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.pattern(/\S/)],
  });
  protected readonly saving = signal(false);

  protected save(): void {
    this.note.markAsTouched();
    const note = this.note.value.trim();
    if (this.note.invalid || !note || this.saving()) return;
    this.saving.set(true);
    this.inventory.reverse(this.data.id, note, this.pickRoom ? this.room() : null).subscribe({
      next: (reversal) => this.ref.close(reversal),
      error: (err: unknown) => {
        this.saving.set(false);
        this.notify.error(err);
      },
    });
  }
}
