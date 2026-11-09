import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { DeletionPreview } from '../../shared/models/deletion';
import { Material } from '../../shared/models/material';
import { Notify } from '../../shared/services/notify';
import { applyServerErrors } from '../../shared/utils/api-error';
import { MaterialService } from './material.service';

/** D19: ADMIN deletes a test material with its own history. Closes with true once deleted. */
@Component({
  selector: 'app-delete-material-dialog',
  imports: [ReactiveFormsModule, MatDialogModule, MatButtonModule, MatFormFieldModule, MatInputModule],
  template: `
    <h2 mat-dialog-title>ลบวัสดุ {{ m.code }}</h2>
    <mat-dialog-content>
      @if (preview(); as p) {
        @if (p.blockers.length) {
          <p class="warn">
            ลบไม่ได้ เพราะรายการต่อไปนี้มีวัสดุอื่นอยู่ด้วย: {{ p.blockers.join(', ') }}
            <br />ถ้าต้องการให้ยอดกลับ ให้ยกเลิกรายการเหล่านั้นแทน
          </p>
        } @else {
          <p>สิ่งที่จะถูกลบถาวรพร้อมวัสดุ "{{ m.name }}":</p>
          <ul>
            <li>S/N {{ p.unitCount }} ชิ้น</li>
            <li>
              รายการรับ-เบิก {{ p.referenceNos.length }} รายการ
              @if (p.referenceNos.length) { <span class="muted">({{ p.referenceNos.join(', ') }})</span> }
            </li>
            <li>
              คำขอเบิก {{ p.requestNos.length }} รายการ
              @if (p.requestNos.length) { <span class="muted">({{ p.requestNos.join(', ') }})</span> }
            </li>
          </ul>
          <p class="muted">ใช้กับข้อมูลทดสอบเท่านั้น ระบบเก็บสำเนาข้อมูลไว้ในหน้า "ประวัติการลบ"</p>
          <form [formGroup]="form" (ngSubmit)="submit()">
            <mat-form-field class="full">
              <mat-label>พิมพ์รหัสวัสดุ {{ m.code }} เพื่อยืนยัน</mat-label>
              <input matInput formControlName="confirmCode" autocomplete="off" />
              <mat-error>{{ form.controls.confirmCode.getError('server') ?? 'กรุณากรอกรหัสวัสดุ' }}</mat-error>
            </mat-form-field>
            <mat-form-field class="full">
              <mat-label>เหตุผลการลบ</mat-label>
              <input matInput formControlName="reason" autocomplete="off" />
              <mat-error>{{ form.controls.reason.getError('server') ?? 'กรุณากรอกเหตุผลการลบ' }}</mat-error>
            </mat-form-field>
          </form>
        }
      } @else {
        <p class="muted">กำลังโหลด...</p>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>ยกเลิก</button>
      @if (preview() && !preview()!.blockers.length) {
        <button mat-flat-button class="danger" [disabled]="!codeMatches() || saving()" (click)="submit()">
          ลบถาวร
        </button>
      }
    </mat-dialog-actions>
  `,
  styles: `
    .full { width: 100%; }
    .warn { color: var(--mat-sys-error); }
    .danger { --mat-button-filled-container-color: var(--mat-sys-error); --mat-button-filled-label-text-color: var(--mat-sys-on-error); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeleteMaterialDialog implements OnInit {
  protected readonly m = inject<Material>(MAT_DIALOG_DATA);
  private ref = inject<MatDialogRef<DeleteMaterialDialog, boolean>>(MatDialogRef);
  private materials = inject(MaterialService);
  private notify = inject(Notify);

  protected readonly preview = signal<DeletionPreview | null>(null);
  protected readonly saving = signal(false);
  protected readonly codeMatches = signal(false);
  protected readonly form = inject(FormBuilder).nonNullable.group({
    confirmCode: ['', Validators.required],
    reason: ['', [Validators.required, Validators.pattern(/\S/)]],
  });

  ngOnInit(): void {
    this.form.controls.confirmCode.valueChanges.subscribe((v) =>
      this.codeMatches.set(v.trim().toLowerCase() === this.m.code.toLowerCase()),
    );
    this.materials.deletionPreview(this.m.id).subscribe({
      next: (p) => this.preview.set(p),
      error: (err: unknown) => {
        this.notify.error(err);
        this.ref.close();
      },
    });
  }

  protected submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid || !this.codeMatches() || this.saving()) return;
    this.saving.set(true);
    this.materials.remove(this.m.id, this.form.getRawValue()).subscribe({
      next: () => this.ref.close(true),
      error: (err: unknown) => {
        this.saving.set(false);
        if (!applyServerErrors(this.form, err)) this.notify.error(err);
      },
    });
  }
}
