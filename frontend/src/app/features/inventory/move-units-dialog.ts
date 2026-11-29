import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { LocationPicker } from '../../shared/components/location-picker';
import { UnitMove } from '../../shared/models/unit-move';
import { LookupService } from '../../shared/services/lookup.service';
import { Notify } from '../../shared/services/notify';
import { apiError } from '../../shared/utils/api-error';
import { UnitService } from './unit.service';

export interface MoveUnitsData {
  materialName: string;
  unitIds: string[];
}

/** D23: move the ticked pieces to another room. Closes with the move. */
@Component({
  selector: 'app-move-units-dialog',
  imports: [ReactiveFormsModule, MatDialogModule, MatButtonModule, MatFormFieldModule, MatInputModule, LocationPicker],
  template: `
    <h2 mat-dialog-title>ย้ายที่เก็บ</h2>
    <mat-dialog-content>
      <p>{{ data.materialName }} · {{ data.unitIds.length }} ชิ้น</p>
      <app-location-picker
        label="ย้ายไปที่"
        [locations]="locations()"
        [(value)]="to"
        [error]="error()"
      />
      <mat-form-field class="note">
        <mat-label>หมายเหตุ (ไม่บังคับ)</mat-label>
        <textarea matInput [formControl]="note" rows="2" maxlength="400"></textarea>
      </mat-form-field>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>ยกเลิก</button>
      <button mat-flat-button [disabled]="saving() || !to()" (click)="save()">ย้าย</button>
    </mat-dialog-actions>
  `,
  styles: `
    mat-dialog-content {
      min-width: min(440px, 80vw);
    }
    .note {
      width: 100%;
      margin-top: 12px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MoveUnitsDialog {
  protected readonly data = inject<MoveUnitsData>(MAT_DIALOG_DATA);
  private ref = inject<MatDialogRef<MoveUnitsDialog, UnitMove>>(MatDialogRef);
  private units = inject(UnitService);
  private notify = inject(Notify);

  protected readonly locations = toSignal(
    inject(LookupService).all().pipe(map((l) => l.storageLocations)),
    { initialValue: [] },
  );
  protected readonly to = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly note = new FormControl('', { nonNullable: true, validators: Validators.maxLength(400) });
  protected readonly saving = signal(false);

  protected save(): void {
    this.saving.set(true);
    this.error.set(null);
    this.units
      .move({ unitIds: this.data.unitIds, toStorageLocationId: this.to()!, note: this.note.value.trim() || null })
      .subscribe({
        next: (move) => this.ref.close(move),
        error: (err: unknown) => {
          this.saving.set(false);
          // "already in that room" belongs next to the room field; anything else is a toast.
          const field = apiError(err)?.details?.find((d) => d.field === 'toStorageLocationId')?.message;
          if (field) this.error.set(field);
          else this.notify.error(err);
        },
      });
  }
}
