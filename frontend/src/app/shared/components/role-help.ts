import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { Role, ROLE_LABELS } from '../models/user';

// Explains what the back-end already enforces (routes/index.ts and the services); it grants nothing.
// Change these texts whenever a permission changes.

interface RoleSummary {
  about: string;
  can: string[];
  cannot: string[];
  warning?: string;
}

export const ROLE_SUMMARY: Record<Role, RoleSummary> = {
  USER: {
    about: 'สำหรับคนที่ต้องการเบิกของ',
    can: ['ดูวัสดุ และส่งคำขอเบิกของตัวเอง', 'เซ็นรับของที่ตัวเองเป็นผู้เบิก', 'ดูคำขอและประวัติของตัวเอง'],
    cannot: ['อนุมัติคำขอ รับเข้าวัสดุ หรือดูภาพรวมคลัง'],
  },
  STAFF: {
    about: 'ดูแลงานคลังประจำวัน',
    can: [
      'รับเข้า รับคืน ย้ายที่เก็บ เพิ่มวัสดุ ใส่รูป และใส่ลิงก์ร้าน',
      'อนุมัติคำขอเบิกของคนอื่น และเบิกแทนคนอื่น',
      'ดูภาพรวมคลังและประวัติทั้งหมด และเสนอซื้อวัสดุ',
    ],
    cannot: ['แก้ไขหรือลบวัสดุ ยกเลิกรายการ หรือจัดการผู้ใช้'],
  },
  ADMIN: {
    about: 'ดูแลทั้งระบบ ทำได้ทุกอย่าง',
    can: [
      'ทุกอย่างที่เจ้าหน้าที่คลังทำได้ และอนุมัติคำขอของตัวเอง',
      'แก้ไขหรือลบวัสดุ ยกเลิกรายการ และตัดสินการเสนอซื้อ',
      'จัดการผู้ใช้ ข้อมูลอ้างอิง และนำเข้าข้อมูล',
    ],
    cannot: [],
    warning: 'ให้เฉพาะคนที่ดูแลทั้งระบบ',
  },
};

/** Columns: USER, STAFF, ADMIN. A text says "yes, but only ...". */
export const ROLE_TABLE: { task: string; allowed: [boolean | string, boolean | string, boolean] }[] = [
  { task: 'ดูวัสดุ', allowed: [true, true, true] },
  { task: 'ส่งคำขอเบิก', allowed: ['ของตัวเอง', true, true] },
  { task: 'เซ็นรับของ', allowed: ['ของตัวเอง', true, true] },
  { task: 'ดูประวัติรับ-จ่าย', allowed: ['ของตัวเอง', true, true] },
  { task: 'อนุมัติคำขอเบิก', allowed: [false, 'ของคนอื่น', true] },
  { task: 'รับเข้า / รับคืน / ย้ายที่เก็บ', allowed: [false, true, true] },
  { task: 'เพิ่มวัสดุ / ใส่รูป / ลิงก์ร้าน', allowed: [false, true, true] },
  { task: 'ดูภาพรวมคลัง', allowed: [false, true, true] },
  { task: 'ดูสรุปลิงก์วัสดุ / ตรวจลิงก์ทั้งหมด', allowed: [false, true, true] },
  { task: 'เสนอซื้อวัสดุ', allowed: [false, true, true] },
  { task: 'ตัดสินการเสนอซื้อ', allowed: [false, false, true] },
  { task: 'แก้ไข / ลบวัสดุ', allowed: [false, false, true] },
  { task: 'ยกเลิกรายการรับ-จ่าย', allowed: [false, false, true] },
  { task: 'หมวดหมู่ / ข้อมูลอ้างอิง / นำเข้าข้อมูล', allowed: [false, false, true] },
  { task: 'จัดการผู้ใช้ / ยืนยันสมาชิก / ออกลิงก์ตั้งรหัสผ่าน', allowed: [false, false, true] },
];

/** Shown under every role picker: what the picked role can do, and a full comparison on request. */
@Component({
  selector: 'app-role-help',
  template: `
    <div class="box" aria-live="polite">
      <p class="about">{{ summary().about }}</p>
      <ul>
        @for (text of summary().can; track text) {
          <li><span class="yes" aria-hidden="true">✓</span> {{ text }}</li>
        }
        @for (text of summary().cannot; track text) {
          <li><span class="no" aria-hidden="true">✗</span><span><b>ไม่ได้:</b> {{ text }}</span></li>
        }
      </ul>
      @if (summary().warning) {
        <p class="warn">{{ summary().warning }}</p>
      }
    </div>
    @if (changed()) {
      <p class="muted">การเปลี่ยนสิทธิ์มีผลทันทีที่บันทึก ถ้าผู้ใช้เปิดระบบค้างไว้ ต้องโหลดหน้าใหม่</p>
    }
    <details>
      <summary>เทียบสิทธิ์ทั้งหมด</summary>
      <table>
        <thead>
          <tr>
            <th scope="col">งาน</th>
            @for (r of roles; track r) {
              <th scope="col" [class.picked]="r === role()">{{ labels[r] }}</th>
            }
          </tr>
        </thead>
        <tbody>
          @for (row of table; track row.task) {
            <tr>
              <th scope="row">{{ row.task }}</th>
              @for (allowed of row.allowed; track $index) {
                <td [class.picked]="roles[$index] === role()">
                  @if (allowed === true) {
                    <span class="yes" role="img" aria-label="ได้">✓</span>
                  } @else if (allowed) {
                    {{ allowed }}
                  } @else {
                    <span class="no" role="img" aria-label="ไม่ได้">✗</span>
                  }
                </td>
              }
            </tr>
          }
        </tbody>
      </table>
    </details>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 8px;
      font: var(--mat-sys-body-medium);
    }
    p {
      margin: 0;
    }
    .box {
      padding: 12px;
      border-radius: 8px;
      background: var(--mat-sys-surface-container);
    }
    .about {
      font-weight: 500;
      color: var(--mat-sys-on-surface);
    }
    ul {
      margin: 6px 0 0;
      padding: 0;
      list-style: none;
    }
    li {
      display: flex;
      gap: 8px;
      padding: 2px 0;
    }
    .yes {
      color: var(--app-ok);
    }
    .no {
      color: var(--app-danger);
    }
    .warn {
      margin-top: 8px;
      padding: 6px 10px;
      border-radius: 6px;
      background: var(--app-warn-bg);
      color: var(--app-warn);
    }
    summary {
      cursor: pointer;
      color: var(--mat-sys-primary);
    }
    table {
      width: 100%;
      margin-top: 8px;
      border-collapse: collapse;
      font: var(--mat-sys-body-small);
    }
    th, td {
      padding: 6px 4px;
      border-bottom: 1px solid var(--mat-sys-outline-variant);
      text-align: center;
    }
    th:first-child {
      text-align: left;
    }
    tbody th {
      font-weight: 400;
    }
    .picked {
      background: var(--mat-sys-secondary-container);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoleHelp {
  readonly role = input.required<Role>();
  /** An existing user's role is about to change. */
  readonly changed = input(false);

  protected readonly summary = computed(() => ROLE_SUMMARY[this.role()]);
  protected readonly roles: Role[] = ['USER', 'STAFF', 'ADMIN'];
  protected readonly labels = ROLE_LABELS;
  protected readonly table = ROLE_TABLE;
}
