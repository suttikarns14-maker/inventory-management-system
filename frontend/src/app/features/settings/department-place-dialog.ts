import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { Department, LookupItem } from '../../shared/models/lookup';

export interface DepartmentPlaceData {
  department: Department;
  buildings: LookupItem[];
  floors: string[];
}

export interface DepartmentPlace {
  buildingId: string | null;
  floor: string | null;
}

/** ADMIN sets where a department usually is; withdrawals pre-fill building/floor from it. */
@Component({
  selector: 'app-department-place-dialog',
  imports: [ReactiveFormsModule, MatDialogModule, MatButtonModule, MatFormFieldModule, MatInputModule, MatAutocompleteModule],
  template: `
    <h2 mat-dialog-title>ที่อยู่ของ {{ data.department.name }}</h2>
    <mat-dialog-content>
      <p class="muted">ใช้เติมอาคารและชั้นให้อัตโนมัติเมื่อเลือกหน่วยงานนี้เป็นหน่วยงานที่ใช้ตอนเบิก</p>
      <div class="fields">
        <mat-form-field>
          <mat-label>อาคาร</mat-label>
          <input
            matInput
            [formControl]="building"
            [matAutocomplete]="buildingAuto"
            (input)="buildingText.set(typed($event))"
            placeholder="ไม่ระบุ"
          />
          <mat-autocomplete #buildingAuto="matAutocomplete" [displayWith]="buildingName" requireSelection (optionSelected)="buildingText.set('')">
            @for (b of buildingOptions(); track b.id) {
              <mat-option [value]="b.id">{{ b.name }}</mat-option>
            }
          </mat-autocomplete>
        </mat-form-field>
        <mat-form-field>
          <mat-label>ชั้น</mat-label>
          <input
            matInput
            [formControl]="floor"
            [matAutocomplete]="floorAuto"
            (input)="floorText.set(typed($event))"
            placeholder="ไม่ระบุ"
          />
          <mat-autocomplete #floorAuto="matAutocomplete" requireSelection (optionSelected)="floorText.set('')">
            @for (f of floorOptions(); track f) {
              <mat-option [value]="f">{{ f }}</mat-option>
            }
          </mat-autocomplete>
        </mat-form-field>
      </div>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>ยกเลิก</button>
      <button mat-flat-button (click)="save()">บันทึก</button>
    </mat-dialog-actions>
  `,
  styles: `
    .fields {
      display: flex;
      flex-direction: column;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DepartmentPlaceDialog {
  protected readonly data = inject<DepartmentPlaceData>(MAT_DIALOG_DATA);
  private ref = inject<MatDialogRef<DepartmentPlaceDialog, DepartmentPlace>>(MatDialogRef);

  protected readonly building = new FormControl<string | null>(this.data.department.buildingId);
  protected readonly floor = new FormControl<string | null>(this.data.department.floor);
  // requireSelection keeps the value while typing, so filter on the raw input text.
  protected readonly buildingText = signal('');
  protected readonly floorText = signal('');
  protected readonly typed = (e: Event) => (e.target as HTMLInputElement).value.trim().toLowerCase();
  protected readonly buildingOptions = computed(() =>
    this.data.buildings.filter((b) => b.isActive && b.name.toLowerCase().includes(this.buildingText())),
  );
  protected readonly floorOptions = computed(() => this.data.floors.filter((f) => f.toLowerCase().includes(this.floorText())));
  protected readonly buildingName = (id: string | null) => this.data.buildings.find((b) => b.id === id)?.name ?? '';

  protected save(): void {
    this.ref.close({ buildingId: this.building.value || null, floor: this.floor.value || null });
  }
}
