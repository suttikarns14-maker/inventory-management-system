import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnInit, inject, input, output, signal, viewChild } from '@angular/core';
import { FormControl, FormGroup, FormGroupDirective, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { AuthService } from '../../core/auth/auth.service';
import { Proposal, ProposalInput } from '../../shared/models/proposal';
import { Notify } from '../../shared/services/notify';
import { apiError, applyServerErrors } from '../../shared/utils/api-error';
import { nextFiscalYear } from '../../shared/utils/fiscal-year';
import { shrinkImage } from '../../shared/utils/image';
import { ProposalService, proposalImageUrl } from './proposal.service';

const readAsDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(new Error('อ่านไฟล์รูปไม่สำเร็จ'));
    r.readAsDataURL(blob);
  });

/** D24: add a proposal (top card) or edit a pending one (inside a dialog). */
@Component({
  selector: 'app-proposal-form',
  imports: [ReactiveFormsModule, MatFormFieldModule, MatInputModule, MatButtonModule, MatIconModule],
  template: `
    <form [formGroup]="form" (ngSubmit)="submit()">
      <div class="grid">
        <mat-form-field>
          <mat-label>ปีงบประมาณที่จะซื้อ (พ.ศ.)</mat-label>
          <input matInput type="number" formControlName="fiscalYear" />
          <mat-error>{{ form.controls.fiscalYear.getError('server') ?? 'ปีงบประมาณต้องเป็นปี พ.ศ.' }}</mat-error>
        </mat-form-field>
        <mat-form-field class="span-2">
          <mat-label>ชื่อ-สกุลผู้เสนอ</mat-label>
          <input matInput formControlName="proposerName" maxlength="200" />
          <mat-error>{{ form.controls.proposerName.getError('server') ?? 'กรุณากรอกชื่อ-สกุลผู้เสนอ' }}</mat-error>
        </mat-form-field>
        <mat-form-field class="span-3">
          <mat-label>ชื่อวัสดุ</mat-label>
          <input matInput formControlName="name" maxlength="200" />
          <mat-error>{{ form.controls.name.getError('server') ?? 'กรุณากรอกชื่อวัสดุ' }}</mat-error>
        </mat-form-field>
        <mat-form-field>
          <mat-label>ยี่ห้อ</mat-label>
          <input matInput formControlName="brand" maxlength="100" />
          <mat-error>{{ form.controls.brand.getError('server') }}</mat-error>
        </mat-form-field>
        <mat-form-field>
          <mat-label>รุ่น</mat-label>
          <input matInput formControlName="model" maxlength="100" />
          <mat-error>{{ form.controls.model.getError('server') }}</mat-error>
        </mat-form-field>
        <mat-form-field>
          <mat-label>ราคาประมาณต่อหน่วย (บาท)</mat-label>
          <input matInput type="number" min="0" step="0.01" formControlName="estimatedUnitPrice" placeholder="ไม่บังคับ" />
          <mat-error>{{ form.controls.estimatedUnitPrice.getError('server') ?? 'ราคาต้องไม่ติดลบ' }}</mat-error>
        </mat-form-field>
        <mat-form-field class="span-3">
          <mat-label>ลิงก์เว็บที่ขาย</mat-label>
          <input matInput type="url" formControlName="shopUrl" maxlength="1000" placeholder="https://..." />
          <mat-error>{{ form.controls.shopUrl.getError('server') ?? 'กรุณาใส่ลิงก์ที่ขึ้นต้นด้วย http:// หรือ https://' }}</mat-error>
        </mat-form-field>
        <mat-form-field class="span-3">
          <mat-label>เหตุผลที่ขอซื้อ</mat-label>
          <textarea
            matInput
            formControlName="purpose"
            rows="2"
            maxlength="1000"
            placeholder="เช่น ใช้ทำอะไร ใช้ในงานไหน ใช้กับเครื่อง/ห้องไหน"
          ></textarea>
          <mat-error>{{ form.controls.purpose.getError('server') ?? 'กรุณากรอกเหตุผลที่ขอซื้อ' }}</mat-error>
        </mat-form-field>
      </div>

      <div class="photo">
        <div class="preview">
          @if (preview(); as src) {
            <img [src]="src" alt="ตัวอย่างรูปที่เลือก" />
          } @else {
            <mat-icon>image</mat-icon>
          }
        </div>
        <div>
          <input #file type="file" accept="image/*" hidden (change)="pick(file)" />
          <button mat-stroked-button type="button" (click)="file.click()" [disabled]="busy()">
            <mat-icon>add_a_photo</mat-icon>
            {{ preview() ? 'เปลี่ยนรูป' : 'เลือกรูป' }}
          </button>
          <p class="muted">ระบบย่อรูปเป็น JPG 800×800 ให้เอง</p>
          @if (imageError(); as e) {
            <p class="text-danger" role="alert">{{ e }}</p>
          }
        </div>
      </div>

      @if (conflict()) {
        <p class="text-danger" role="alert">
          มีคนแก้รายการนี้หลังจากคุณเปิดหน้าต่าง สิ่งที่คุณแก้ยังไม่ถูกบันทึก
          ให้คัดลอกข้อมูลที่ต้องการไว้ กดยกเลิก แล้วเปิดแก้ไขใหม่
        </p>
      }
      <div class="actions">
        @if (proposal()) {
          <button mat-button type="button" (click)="cancelled.emit()">ยกเลิก</button>
        }
        <button mat-flat-button type="submit" [disabled]="busy() || conflict()">
          {{ busy() ? 'กำลังบันทึก...' : proposal() ? 'บันทึกการแก้ไข' : 'เพิ่มรายการ' }}
        </button>
      </div>
    </form>
  `,
  styles: `
    .grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      column-gap: 16px;
      row-gap: 8px;
    }
    .span-2 { grid-column: span 2; }
    .span-3 { grid-column: span 3; }
    @media (max-width: 700px) {
      .grid { grid-template-columns: minmax(0, 1fr); }
      .span-2, .span-3 { grid-column: auto; }
    }
    .photo { display: flex; gap: 16px; align-items: flex-start; margin-bottom: 8px; }
    .preview {
      width: 120px; height: 120px; flex: none; border-radius: 8px; overflow: hidden; background: #fff;
      border: 1px solid var(--mat-sys-outline-variant); display: flex; align-items: center; justify-content: center;
      color: var(--mat-sys-outline);
      img { width: 100%; height: 100%; object-fit: contain; }
    }
    .actions { display: flex; justify-content: flex-end; gap: 8px; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProposalForm implements OnInit {
  private service = inject(ProposalService);
  private notify = inject(Notify);
  private auth = inject(AuthService);

  /** Set = edit this pending proposal; the photo may then stay as it is. */
  readonly proposal = input<Proposal | null>(null);
  readonly saved = output<Proposal>();
  readonly cancelled = output<void>();
  readonly stale = output<void>();

  /** resetForm() also clears the submitted state, so a fresh form shows no red errors. */
  private readonly formDir = viewChild.required(FormGroupDirective);
  protected readonly busy = signal(false);
  /** D29: someone saved this proposal first. Stays open so the typed text is not lost. */
  protected readonly conflict = signal(false);
  protected readonly preview = signal<string | null>(null);
  protected readonly imageError = signal<string | null>(null);
  /** New photo as a JPEG data URL; null = none picked (keep the current one when editing). */
  private image: string | null = null;

  protected readonly form = new FormGroup({
    fiscalYear: new FormControl<number>(nextFiscalYear(), {
      nonNullable: true,
      validators: [Validators.required, Validators.min(2500), Validators.max(2700)],
    }),
    proposerName: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(/\S/)] }),
    name: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(/\S/)] }),
    brand: new FormControl('', { nonNullable: true }),
    model: new FormControl('', { nonNullable: true }),
    estimatedUnitPrice: new FormControl<number | null>(null, { validators: [Validators.min(0)] }),
    shopUrl: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(/^https?:\/\/\S+$/i)],
    }),
    purpose: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(/\S/)] }),
  });

  ngOnInit(): void {
    const p = this.proposal();
    if (p) {
      this.form.setValue({
        fiscalYear: p.fiscalYear,
        proposerName: p.proposerName,
        name: p.name,
        brand: p.brand ?? '',
        model: p.model ?? '',
        estimatedUnitPrice: p.estimatedUnitPrice === null ? null : Number(p.estimatedUnitPrice),
        shopUrl: p.shopUrl,
        purpose: p.purpose ?? '',
      });
      this.preview.set(proposalImageUrl(p));
    } else {
      this.form.controls.proposerName.setValue(this.auth.user()?.fullName ?? '');
    }
  }

  protected async pick(fileInput: HTMLInputElement): Promise<void> {
    const file = fileInput.files?.[0];
    fileInput.value = ''; // the same file can be picked again after an error
    if (!file) return;
    this.busy.set(true);
    try {
      this.image = await readAsDataUrl(await shrinkImage(file));
      this.preview.set(this.image);
      this.imageError.set(null);
    } catch (e) {
      this.imageError.set(e instanceof Error ? e.message : 'อ่านไฟล์รูปไม่สำเร็จ');
    } finally {
      this.busy.set(false);
    }
  }

  protected submit(): void {
    const editing = this.proposal();
    if (!editing && !this.image) this.imageError.set('กรุณาเลือกรูป');
    this.form.markAllAsTouched();
    // Enter submits too, even while the save button is disabled.
    if (this.busy() || this.conflict()) return;
    if (this.form.invalid || (!editing && !this.image)) return;

    const v = this.form.getRawValue();
    const body: ProposalInput = {
      ...v,
      brand: v.brand.trim() || null,
      model: v.model.trim() || null,
      ...(this.image && { image: this.image }),
      ...(editing && { updatedAt: editing.updatedAt }),
    };
    this.busy.set(true);
    (editing ? this.service.update(editing.id, body) : this.service.create(body)).subscribe({
      next: (saved) => {
        this.busy.set(false);
        this.notify.success(editing ? 'บันทึกการแก้ไขแล้ว' : 'เพิ่มรายการเสนอซื้อแล้ว');
        if (!editing) this.resetForNext();
        this.saved.emit(saved);
      },
      error: (err) => {
        this.busy.set(false);
        if (apiError(err)?.code === 'PROPOSAL_CHANGED') {
          this.conflict.set(true);
          return;
        }
        // Other 409: already decided; the caller closes and shows the current row.
        if (err instanceof HttpErrorResponse && err.status === 409) {
          this.notify.error(err);
          this.stale.emit();
          return;
        }
        const imageMsg = this.serverImageError(err);
        if (imageMsg) this.imageError.set(imageMsg);
        if (!applyServerErrors(this.form, err) && !imageMsg) this.notify.error(err);
      },
    });
  }

  /** Keeps the year and proposer so several items from one person go in quickly. */
  private resetForNext(): void {
    const { fiscalYear, proposerName } = this.form.getRawValue();
    this.formDir().resetForm({ fiscalYear, proposerName, name: '', brand: '', model: '', estimatedUnitPrice: null, shopUrl: '', purpose: '' });
    this.image = null;
    this.preview.set(null);
    this.imageError.set(null);
  }

  private serverImageError(err: unknown): string | null {
    return apiError(err)?.details?.find((d) => d.field === 'image')?.message ?? null;
  }
}
