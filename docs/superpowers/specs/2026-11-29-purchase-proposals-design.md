# D24 เสนอซื้อวัสดุใหม่ (รวบรวมความต้องการสำหรับงบปีถัดไป)

> สถานะ: รอผู้ใช้อนุมัติเอกสาร · 2026-11-29 · branch `feat/purchase-proposals`

## 1. ที่มาและเป้าหมาย

ฝ่าย IT ต้องรวบรวมวัสดุคอมพิวเตอร์ที่**ยังไม่มีในรายการวัสดุปัจจุบัน** เพื่อตั้งงบและเขียน TOR จัดซื้อในปีงบประมาณถัดไป ตอนนี้ไม่มีที่เก็บข้อมูลนี้ในระบบ

- **เป้าหมาย:** ADMIN/STAFF บันทึกรายการที่มีคนเสนอ (พร้อมรูป ลิงก์ร้าน และราคาโดยประมาณ) แยกตามปีงบประมาณ แล้ว ADMIN ตัดสินว่า "อนุมัติ" (ใส่ใน TOR จัดซื้อ) หรือ "ไม่อนุมัติ" และเปลี่ยนผลภายหลังได้พร้อมเหตุผล
- **ไม่ทำ:** จำนวนที่ต้องการ · ยอดรวมงบ · USER เข้าถึง · สร้างวัสดุในคลังอัตโนมัติเมื่ออนุมัติ · export Excel · แจ้งเตือน · ตรวจรายการซ้ำ · mock API (เลิกอัปเดตแล้ว)
- **ถือว่าล้มเหลวถ้า:** รูปทำให้ฐานข้อมูลบวม · ผลการตัดสินเปลี่ยนแล้วไม่รู้ว่าเคยเป็นอะไรและเพราะอะไร · ลิงก์ร้านกลายเป็นช่องโหว่ (`javascript:`)

## 2. สิ่งที่ผู้ใช้ตัดสินแล้ว

| เรื่อง | ข้อสรุป |
|---|---|
| ชื่อเมนู | **"เสนอซื้อวัสดุใหม่"** ต่อจาก "คำขอเบิก" |
| ผู้ใช้หน้า | ADMIN และ STAFF เท่านั้น |
| ช่องข้อมูล | ชื่อ-สกุลผู้เสนอ\*, ชื่อวัสดุ\*, ยี่ห้อ, รุ่น, รูป\*, ลิงก์เว็บที่ขาย\*, ราคาประมาณต่อหน่วย (บาท), ปีงบประมาณ (พ.ศ.)\* (\* = บังคับ) · ไม่มีจำนวน |
| สถานะ | รอพิจารณา → **อนุมัติ** / **ไม่อนุมัติ** (ไม่ใช้คำว่า "อยู่ใน TOR") |
| ผู้ตัดสิน | ADMIN เท่านั้น · เปลี่ยนผลภายหลังได้ (เช่น งบไม่พอ) **ต้องใส่เหตุผล** |
| ปีงบประมาณ | ทุกรายการผูกกับปีงบที่จะซื้อ ตารางกรองตามปีได้ |
| หน้าจอ | ด้านบนเป็นฟอร์มเพิ่มรายการ ด้านล่างเป็นตารางมีรูปเล็กหน้าแถว คล้ายหน้ารายการวัสดุ |
| รูป | ย่อในเบราว์เซอร์เป็น JPEG 800×800 (ตัวย่อเดียวกับรูปวัสดุ D20) ทุกนามสกุลที่เบราว์เซอร์อ่านได้ถูกแปลงเป็น JPEG |

## 3. วิธีที่พิจารณา (ผู้ใช้เลือกแล้ว)

**3.1 ประวัติการตัดสิน** — เลือก **A**
- **A ตารางประวัติแยก append-only** (ใคร เปลี่ยนเป็นอะไร เมื่อไร เหตุผล) ตัวรายการเก็บสถานะล่าสุด: ย้อนดูได้ว่าเคยอนุมัติแล้วถูกตัดเพราะอะไร ตรงแนว `deletion_logs`/`unit_moves`
- B เก็บแค่ผลล่าสุดในรายการ: ง่ายกว่าแต่เหตุผลเดิมหายเมื่อเปลี่ยนผล

**3.2 การส่งรูป** — เลือก **A**
- **A ส่งรูปเป็น data URL ใน JSON คำขอเดียวกับข้อมูล** (แบบลายเซ็น D17, เพดาน body 512 KB): บังคับมีรูปได้แน่นอน ไม่มีรายการค้างที่ไม่มีรูป
- B สร้างรายการก่อนแล้ว `PUT` รูปแยก (แบบ D20): ใช้ endpoint เดิมได้ แต่ถ้าอัปโหลดพลาดจะมีรายการไม่มีรูป ขัดกับที่รูปเป็นช่องบังคับ

## 4. ข้อมูล (Prisma)

```prisma
enum ProposalStatus { PENDING APPROVED REJECTED }

model PurchaseProposal {
  id                 String          @id @default(uuid())
  fiscalYear         Int             @map("fiscal_year")            // พ.ศ. 2500–2700
  proposerName       String          @map("proposer_name")
  name               String
  brand              String?
  model              String?
  estimatedUnitPrice Decimal?        @map("estimated_unit_price") @db.Decimal(10, 2)
  shopUrl            String          @map("shop_url")
  status             ProposalStatus  @default(PENDING)
  createdById        String          @map("created_by_id")          // ผู้บันทึก (อาจไม่ใช่ผู้เสนอ)
  createdAt          DateTime        @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt          DateTime        @updatedAt @map("updated_at") @db.Timestamptz(3)
  image              PurchaseProposalImage?
  decisions          PurchaseProposalDecision[]
  @@index([fiscalYear, status])
  @@map("purchase_proposals")
}

model PurchaseProposalImage {        // 1:1 แยกตาราง: list ไม่ต้องโหลด bytes (แบบ material_images)
  proposalId String   @id @map("proposal_id")   // onDelete: Cascade
  data       Bytes
  updatedAt  DateTime @updatedAt @map("updated_at") @db.Timestamptz(3)
  @@map("purchase_proposal_images")
}

model PurchaseProposalDecision {     // append-only ห้ามแก้/ลบ
  id          String         @id @default(uuid())
  proposalId  String         @map("proposal_id")   // onDelete: Restrict
  status      ProposalStatus                        // APPROVED หรือ REJECTED เท่านั้น
  reason      String?
  decidedById String         @map("decided_by_id")
  decidedAt   DateTime       @default(now()) @map("decided_at") @db.Timestamptz(3)
  @@map("purchase_proposal_decisions")
}
```

- migration เพิ่มตารางล้วน ไม่แตะตารางเดิม · สำรอง DB จริงก่อน migrate และ reset sandbox หลัง migrate (ผู้ใช้รัน `reset-sandbox.bat` เอง)
- เพิ่ม `TRUNCATE` ตารางใหม่ใน `resetDb()` ของ test

## 5. API (`/api/v1/purchase-proposals`, ทุกตัวต้องเป็น ADMIN/STAFF)

| Method | Path | สิทธิ์ | ทำอะไร |
|---|---|---|---|
| GET | `/purchase-proposals?fiscalYear=&status=&search=&page=&limit=` | staff | ตาราง เรียงใหม่สุดก่อน · `search` หา name/brand/model/proposerName (ไม่สนตัวพิมพ์) · ไม่ส่ง bytes รูป ส่ง `imageUpdatedAt` |
| GET | `/purchase-proposals/years` | staff | ปีงบที่มีข้อมูล (สำหรับตัวกรอง) |
| GET | `/purchase-proposals/:id` | staff | รายละเอียด + `decisions[]` (ใหม่สุดก่อน, ชื่อผู้ตัดสิน) |
| GET | `/purchase-proposals/:id/image` | staff | `image/jpeg` · cache ยาวเมื่อมี `?v=` เหมือนรูปวัสดุ |
| POST | `/purchase-proposals` | staff | สร้าง (มีรูปในตัว) → 201 |
| PUT | `/purchase-proposals/:id` | staff | แก้ได้เฉพาะ `PENDING` · `image` ไม่ส่ง = ใช้รูปเดิม · ไม่ใช่ PENDING → 409 `PROPOSAL_DECIDED` |
| DELETE | `/purchase-proposals/:id` | staff | ลบได้เฉพาะ `PENDING` (ยังไม่เคยถูกตัดสิน) ลบจริงพร้อมรูป · ไม่ใช่ PENDING → 409 `PROPOSAL_DECIDED` |
| POST | `/purchase-proposals/:id/decision` | **admin** | body `{ status: 'APPROVED'|'REJECTED', reason?, updatedAt }` (updatedAt ที่ ADMIN เห็น, 2026-11-30) |

**body ของ POST/PUT** (Zod ใน `dtos/index.ts`): `fiscalYear` (int 2500–2700), `proposerName` (≤200), `name` (≤200), `brand`/`model` (≤100, ไม่บังคับ), `estimatedUnitPrice` (≥0, ≤99,999,999.99, ไม่บังคับ), `shopUrl` (URL ขึ้นต้น `http://` หรือ `https://` เท่านั้น, ≤1000), `image` (`data:image/jpeg;base64,...`)
- ตรวจรูปที่ server: ถอด base64 แล้วต้องขึ้นต้นด้วย JPEG magic (`FF D8 FF`) ไม่งั้น 400 `VALIDATION_ERROR` ที่ field `image` (แก้ 2026-11-30: โค้ดตรวจใน Zod ไม่ได้ใช้ `INVALID_IMAGE`) · body เพดาน 512 KB (เพิ่ม `express.json({ limit: '512kb' })` ให้ path นี้ใน `app.ts` แบบ `/inventory/requests`)

**กติกาการตัดสิน** (`decide` ใน service, `$transaction` เดียว):
- `reason` **บังคับ** เมื่อ `REJECTED` หรือเมื่อรายการเคยถูกตัดสินแล้ว (เปลี่ยนผล) · อนุมัติครั้งแรกไม่บังคับ → ขาดเหตุผล 400 `VALIDATION_ERROR` ที่ field `reason`
- ตัดสินเป็นสถานะเดิมซ้ำ → 409 `PROPOSAL_SAME_STATUS`
- เปลี่ยนสถานะแบบมีเงื่อนไข `updateMany where { id, status: <สถานะที่อ่านมา> }` แล้วเช็ก `count` (กันสอง ADMIN กดพร้อมกัน → 409 `PROPOSAL_CHANGED`) · 2026-11-30: where มี `updatedAt` ที่ ADMIN เห็นด้วย ถ้ามีคนแก้ระหว่างนั้นก็ 409 เช่นกัน (ไม่อนุมัติข้อมูลที่ไม่ได้เห็น) แล้วเพิ่มแถว `purchase_proposal_decisions`
- ไม่กลับไปเป็น PENDING ได้

## 6. หน้าเว็บ (`/purchase-proposals`, `roles: ['ADMIN','STAFF']`)

- เมนู "เสนอซื้อวัสดุใหม่" ไอคอน `add_shopping_cart` ต่อจาก "คำขอเบิก" · `loadComponent`, OnPush, Reactive Forms ตาม convention
- **ส่วนบน: การ์ดฟอร์ม "เพิ่มรายการเสนอซื้อ"**
  - ปีงบประมาณ ค่าเริ่มต้น = **ปีงบถัดไป** (ปีงบปัจจุบัน = ค.ศ.+543 และ +1 ถ้าเดือน ≥ ต.ค. แล้ว +1 อีก → พ.ย. 2026 = 2571)
  - ชื่อ-สกุลผู้เสนอ ค่าเริ่มต้น = `fullName` ของผู้ที่ login (แก้ได้ เพราะกรอกแทนคนอื่นได้)
  - รูป: ปุ่มเลือกไฟล์ (`accept="image/*"`, มือถือถ่ายรูปได้) → `shrinkImage()` → แสดงตัวอย่าง → ส่งเป็น data URL
  - ลิงก์ร้าน, ชื่อวัสดุ, ยี่ห้อ, รุ่น, ราคาประมาณต่อหน่วย
  - บันทึกสำเร็จ: ล้างฟอร์ม (คงปีงบและชื่อผู้เสนอไว้ให้กรอกต่อ) แล้วโหลดตารางใหม่ · `VALIDATION_ERROR` map `details` ไปที่ control (`setErrors({ server })`)
- **ส่วนล่าง: ตาราง** ตัวกรอง ปีงบ (ค่าเริ่มต้นเท่ากับปีในฟอร์ม) · สถานะ (ทั้งหมด/รอพิจารณา/อนุมัติ/ไม่อนุมัติ) · ค้นหา · แบ่งหน้า
  - คอลัมน์: รูปเล็ก (แบบ `.thumb` ของหน้ารายการวัสดุ ไม่มีรูปแสดงไอคอน) · ชื่อวัสดุ + ยี่ห้อ/รุ่น · ราคาประมาณ · ผู้เสนอ · ลิงก์ร้าน (`target="_blank" rel="noopener noreferrer"`) · สถานะ (badge: รอพิจารณา = neutral, อนุมัติ = เขียว, ไม่อนุมัติ = แดง พร้อมเหตุผลล่าสุดใต้ badge) · ปุ่ม
  - ปุ่ม: **แก้ไข/ลบ** (เฉพาะ PENDING, แก้ไขเปิด dialog ฟอร์มเดียวกัน, ลบใช้ MatDialog ยืนยัน) · **อนุมัติ / ไม่อนุมัติ** (เฉพาะ ADMIN, ซ่อนปุ่มของสถานะปัจจุบัน) เปิด `ReasonDialog` (เหตุผลบังคับตามกติกา §5) · **ประวัติ** (เมื่อเคยตัดสิน) แสดงรายการ decisions
  - จอ 390px: ใช้แนวเดียวกับตารางอื่นในเว็บ ไม่ให้หน้ามี scroll แนวนอน
- โมเดล FE ใหม่ใน `shared/models/` ตรงกับ response (contract)

## 7. ทดสอบ

- **BE** `test/purchase-proposals.test.ts`: สร้าง (ช่องบังคับขาด, รูปไม่ใช่ JPEG, `javascript:` URL ถูกปฏิเสธ) · USER ได้ 403 · STAFF ตัดสินได้ 403 · ไม่อนุมัติไม่มีเหตุผล 400 · อนุมัติครั้งแรกไม่ต้องมีเหตุผล · เปลี่ยนผลต้องมีเหตุผลและได้ประวัติ 2 แถว · ตัดสินซ้ำสถานะเดิม 409 · แก้/ลบหลังตัดสิน 409 · กรองปีงบ/สถานะ · รูป GET ได้ JPEG
- **FE**: test ตัวคำนวณปีงบถัดไป · `ng build`
- **Browser** (DB ทดสอบ, Playwright): เพิ่มรายการพร้อมรูป, อนุมัติ → เปลี่ยนเป็นไม่อนุมัติพร้อมเหตุผล, ดูประวัติ, จอ 390px

## 8. เอกสารที่ต้องอัปเดตตอนทำเสร็จ

`CLAUDE.md` (domain model, ตาราง roles, business rule) · `docs/status.md` (D24) · สเปก §4.3 (endpoint ใหม่) · `docs/handoff.md`

## 9. ส่วนที่ผู้สร้างตัดสินเอง (Claude's call)

ชื่อเมนูและไอคอน · ปีงบเริ่มต้น = ปีถัดไป · ชื่อผู้เสนอเติมจากผู้ login · ยี่ห้อ/รุ่น/ราคาไม่บังคับ · แก้/ลบได้เฉพาะ PENDING (ลบจริง ไม่มี log เพราะยังไม่เคยถูกตัดสิน) · อนุมัติครั้งแรกไม่บังคับเหตุผล · กลับเป็น PENDING ไม่ได้ · ไม่ใส่ในการลบ/กู้คืนวัสดุ (D19) และ Dashboard
