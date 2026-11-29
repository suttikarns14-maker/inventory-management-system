# D24 เสนอซื้อวัสดุใหม่ Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ADMIN/STAFF บันทึกวัสดุที่เสนอซื้อ (รูป ลิงก์ ราคาประมาณ) แยกตามปีงบ และ ADMIN อนุมัติ/ไม่อนุมัติ/เปลี่ยนผลพร้อมเหตุผล โดยเก็บประวัติแบบ append-only

**Architecture:** ตารางใหม่ 3 ตาราง (`purchase_proposals`, `purchase_proposal_images` 1:1, `purchase_proposal_decisions` append-only) · service ใหม่ `proposal.service.ts` + controller `proposal` + route `/purchase-proposals` · FE feature ใหม่ `features/proposals/` หน้าเดียว (ฟอร์มบน + ตารางล่าง)

**Tech Stack:** Express 5, Prisma 7, Zod 4, Vitest + Supertest · Angular 22 zoneless, Material, Reactive Forms

**Spec:** `docs/superpowers/specs/2026-11-29-purchase-proposals-design.md`

## Global Constraints

- ADMIN/STAFF ทุก endpoint (`requireRole('ADMIN','STAFF')`) · `POST /:id/decision` ADMIN เท่านั้น
- ช่องบังคับ: `fiscalYear` (int 2500–2700), `proposerName` (≤200), `name` (≤200), `shopUrl` (http/https, ≤1000), `image` (JPEG data URL) · ไม่บังคับ: `brand`/`model` (≤100), `estimatedUnitPrice` (0–99,999,999.99)
- ข้อความผู้ใช้เห็นเป็นไทย: สถานะ "รอพิจารณา" / "อนุมัติ" / "ไม่อนุมัติ" · เมนู "เสนอซื้อวัสดุใหม่" ไอคอน `add_shopping_cart`
- DateTime ใหม่ทุกคอลัมน์ `@db.Timestamptz(3)` · DB snake_case ผ่าน `@map`
- error code ใหม่: `PROPOSAL_DECIDED` (409), `PROPOSAL_SAME_STATUS` (409), `PROPOSAL_CHANGED` (409) · ใช้ `INVALID_IMAGE` (400) เดิม
- เพดาน JSON body ของ `/api/v1/purchase-proposals` = 512 KB
- ห้าม `prisma migrate reset` · สำรอง DB จริงก่อน migrate · test ใช้ `inventory_test` เท่านั้น · ไม่แก้ mock API
- ไม่เพิ่ม dependency

## Review Focus

1. **PUT/DELETE แข่งกับการตัดสิน** — STAFF กดแก้ขณะ ADMIN เพิ่งอนุมัติ: ต้องได้ 409 `PROPOSAL_DECIDED` ไม่ใช่เขียนทับ (ใช้ `updateMany/deleteMany where status PENDING` แล้วเช็ก `count`) → test ใน Task 2
2. **ไฟล์ที่ไม่ใช่ JPEG** (PNG เปลี่ยนชื่อ, base64 เสีย, `data:image/png`) → 400 `INVALID_IMAGE` หรือ `VALIDATION_ERROR` ที่ field `image` ไม่ใช่ 500 → test ใน Task 2
3. **ลิงก์อันตราย** `javascript:alert(1)`, `ftp://`, ข้อความไม่ใช่ URL → 400 ที่ field `shopUrl` · ลิงก์ที่มีภาษาไทย/query string ยาวต้องผ่าน → test ใน Task 2
4. **body ใหญ่เกิน 512 KB** → 400 `VALIDATION_ERROR` "ข้อมูลมีขนาดใหญ่เกินไป" (error middleware มีอยู่แล้ว) ไม่ใช่ 413 ดิบ → test ใน Task 2
5. **ช่องว่างล้วน** ใน `proposerName`/`name` → 400 (`text()` trim แล้ว min 1) และเหตุผลที่เป็นช่องว่างล้วนถือว่าไม่มีเหตุผล → test ใน Task 3

---

### Task 1: Schema + migration

**Files:**
- Modify: `backend/prisma/schema.prisma` (เพิ่ม enum + 3 model ตามสเปก §4 · back-relation ใน `User`: `proposalsCreated`, `proposalDecisions`)
- Create: `backend/prisma/migrations/20261130000000_purchase_proposals/migration.sql`
- Modify: `backend/test/helpers.ts:14` (เพิ่ม `purchase_proposal_decisions, purchase_proposal_images, purchase_proposals` หน้าสุดของ `TRUNCATE`)

**Interfaces:** Produces Prisma models `purchaseProposal`, `purchaseProposalImage`, `purchaseProposalDecision`, enum `ProposalStatus`

- [ ] **Step 1:** สำรอง DB จริง: `docker exec inventory_db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB"' > backups/before-purchase-proposals-$(date +%Y%m%d-%H%M%S).sql` แล้วเช็กว่าท้ายไฟล์มี "dump complete"
- [ ] **Step 2:** แก้ schema · FK: image `onDelete: Cascade`, decision → proposal `onDelete: Restrict`, ทั้งสอง → user `Restrict` · `@@index([fiscalYear, status])`
- [ ] **Step 3:** `npx prisma migrate dev --name purchase_proposals --create-only` (ถ้าถามให้ reset ห้ามตอบ ให้เขียน `migration.sql` เองตามวิธีใน handoff §4) → `npx prisma migrate deploy` → `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script` ต้องได้ empty → `npx prisma generate`
- [ ] **Step 4:** `npm run typecheck` ผ่าน · `npm test` ผ่านเท่าเดิม (119)
- [ ] **Step 5:** Commit `feat(db): purchase proposal tables (D24)`

### Task 2: API สร้าง/แสดง/แก้/ลบ + รูป

**Files:**
- Create: `backend/src/services/proposal.service.ts`
- Modify: `backend/src/dtos/index.ts` (section `// ---- purchase proposals (D24) ----`), `backend/src/utils/app-error.ts` (3 code ใหม่), `backend/src/controllers/index.ts` (`export const proposal`), `backend/src/routes/index.ts`, `backend/src/app.ts:15` (`app.use('/api/v1/purchase-proposals', express.json({ limit: '512kb' }))`)
- Test: `backend/test/proposals.test.ts`

**Interfaces:**
- DTO: `proposalSchema` (POST: ทุกช่อง, `image` บังคับ) · `updateProposalSchema` (= `proposalSchema` แต่ `image` optional) · `listProposalsSchema = pageQuery.extend({ fiscalYear: z.coerce.number().int().optional(), status: z.enum([...]).optional(), search: z.string().trim().optional() })`
- `jpegDataUrl` schema: regex `^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$`, transform เป็น `Uint8Array` ของ bytes, refine 3 byte แรก `FF D8 FF` ข้อความ "ไฟล์ต้องเป็นรูป JPG" · `shopUrl`: `z.url({ protocol: /^https?$/ })` ข้อความ "ลิงก์ต้องขึ้นต้นด้วย http:// หรือ https://"
- Service: `listProposals(q): Promise<Paged<ProposalRow>>` · `listYears(): Promise<number[]>` (desc) · `getProposal(id)` (+ `decisions` ใหม่สุดก่อน, `decidedBy: { id, fullName }`) · `createProposal(user, input)` · `updateProposal(id, input)` · `deleteProposal(id)` · `getProposalImage(id): Promise<{ data: Uint8Array }>`
- Response `ProposalRow`: `{ id, fiscalYear, proposerName, name, brand, model, estimatedUnitPrice: string|null, shopUrl, status, createdAt, updatedAt, createdBy: { id, fullName }, imageUpdatedAt: string|null, lastReason: string|null }` (`lastReason` = เหตุผลของ decision ล่าสุด)
- Routes: `GET /purchase-proposals`, `GET /purchase-proposals/years` (ประกาศก่อน `/:id`), `GET /:id`, `GET /:id/image`, `POST`, `PUT /:id`, `DELETE /:id` ทั้งหมด `staff`

- [ ] **Step 1: เขียน test ที่ล้ม** (`seedBasics()`; `JPEG_URL = 'data:image/jpeg;base64,' + Buffer.from([0xff,0xd8,0xff,0xe0,1,2,3,0xff,0xd9]).toString('base64')`; `body = { fiscalYear: 2571, proposerName: 'สมชาย ใจดี', name: 'เมาส์ไร้สาย', brand: 'Logitech', model: 'M190', estimatedUnitPrice: 350, shopUrl: 'https://shop.example/ของ?id=1', image: JPEG_URL }`)
  - `staff creates → 201, status PENDING, imageUpdatedAt string, no image bytes in response`
  - `user gets 403 on list and create`
  - `missing image / shopUrl / proposerName → 400 VALIDATION_ERROR with details field 'image' / 'shopUrl' / 'proposerName'`
  - `whitespace-only name → 400 field 'name'`
  - `png data url, garbage base64 → 400 field 'image'`
  - `javascript:alert(1) and ftp://x → 400 field 'shopUrl'`
  - `body over 512 KB → 400 VALIDATION_ERROR`
  - `list filters by fiscalYear and status, search matches proposerName case-insensitively; years returns [2571, 2570]`
  - `GET image returns image/jpeg with the same bytes`
  - `PUT without image keeps old image; DELETE removes row and image`
  - `PUT and DELETE after decision → 409 PROPOSAL_DECIDED` (ตั้ง status เป็น APPROVED ด้วย prisma ตรงๆ เพราะ Task 3 ยังไม่มี)
- [ ] **Step 2:** `npx vitest run test/proposals.test.ts` → FAIL (404)
- [ ] **Step 3:** implement · create ใน `$transaction` เดียว (proposal + image) · update/delete: `updateMany`/`deleteMany where { id, status: 'PENDING' }` ถ้า `count === 0` แยก 404 (ไม่มีแถว) กับ 409 `PROPOSAL_DECIDED` · update รูปใช้ upsert ใน transaction เดียวกัน · ลบ: ลบ image แล้ว proposal ใน transaction (decisions ไม่มีเพราะ PENDING) · image controller ตั้ง `Cache-Control` แบบเดียวกับ `material.image`
- [ ] **Step 4:** `npx vitest run test/proposals.test.ts` PASS · `npm test` ผ่านทั้งหมด · `npm run typecheck`
- [ ] **Step 5:** Commit `feat(api): purchase proposals CRUD with image (D24)`

### Task 3: API ตัดสิน + ประวัติ

**Files:**
- Modify: `backend/src/services/proposal.service.ts`, `backend/src/dtos/index.ts`, `backend/src/controllers/index.ts`, `backend/src/routes/index.ts` (`POST /purchase-proposals/:id/decision`, `admin`)
- Test: `backend/test/proposals.test.ts`

**Interfaces:**
- DTO `decideProposalSchema = z.object({ status: z.enum(['APPROVED','REJECTED']), reason: optionalText('เหตุผล', 400) })`
- Service `decideProposal(user, id, input): Promise<ProposalDetail>` (คืนเหมือน `getProposal`)

- [ ] **Step 1: เขียน test ที่ล้ม**
  - `staff deciding → 403`
  - `first APPROVED without reason → 200, status APPROVED, decisions length 1, reason null`
  - `REJECTED without reason (or '   ') → 400 VALIDATION_ERROR field 'reason'`
  - `APPROVED → REJECTED without reason → 400 field 'reason'; with reason → 200, decisions length 2 newest first, lastReason in list`
  - `REJECTED → APPROVED change also requires reason`
  - `same status again → 409 PROPOSAL_SAME_STATUS`
  - `unknown id → 404`
- [ ] **Step 2:** รัน → FAIL
- [ ] **Step 3:** implement ใน `$transaction`: อ่าน proposal (`status`, มี decision ไหม) → เช็กกติกาเหตุผล (throw `AppError(400,'VALIDATION_ERROR','ข้อมูลไม่ถูกต้อง',[{ field:'reason', message:'กรุณากรอกเหตุผล' }])`) → `updateMany where { id, status: อ่านมา }` ถ้า `count === 0` → 409 `PROPOSAL_CHANGED` → `create` decision
- [ ] **Step 4:** test PASS · `npm test` ทั้งหมด · typecheck
- [ ] **Step 5:** Commit `feat(api): approve/reject purchase proposals with history (D24)`

### Task 4: FE model, service, ปีงบ

**Files:**
- Create: `frontend/src/app/shared/models/proposal.ts`, `frontend/src/app/features/proposals/proposal.service.ts`, `frontend/src/app/shared/utils/fiscal-year.ts`, `frontend/src/app/shared/utils/fiscal-year.spec.ts`

**Interfaces:**
- Model: `ProposalStatus`, `Proposal` (= `ProposalRow` ของ Task 2), `ProposalDecision { id, status, reason: string|null, decidedAt, decidedBy: { id, fullName } }`, `ProposalDetail = Proposal & { decisions: ProposalDecision[] }`, `ProposalInput`, `ProposalQuery`, `PROPOSAL_STATUS_LABELS: Record<ProposalStatus,string>`
- `ProposalService` (แบบ `RequestService`): `list(q)` (unwrapPage), `years()`, `get(id)`, `create(input)`, `update(id, input)`, `remove(id)`, `decide(id, { status, reason })`, `imageUrl(p: Proposal): string|null` (`${API}/purchase-proposals/${id}/image?v=${imageUpdatedAt}`)
- `fiscalYear(d: Date): number` (พ.ศ., ต.ค. ขึ้นปีใหม่) · `nextFiscalYear(d = new Date()) = fiscalYear(d) + 1`

- [ ] **Step 1:** test: `fiscalYear(new Date(2026, 8, 30)) === 2569`, `fiscalYear(new Date(2026, 9, 1)) === 2570`, `nextFiscalYear(new Date(2026, 10, 29)) === 2571`
- [ ] **Step 2:** `npm test -- --watch=false` FAIL → implement → PASS
- [ ] **Step 3:** Commit `feat(fe): purchase proposal model, service and fiscal year helper (D24)`

### Task 5: FE หน้า "เสนอซื้อวัสดุใหม่"

**Files:**
- Create: `frontend/src/app/features/proposals/proposals-page.ts|.html|.scss`, `frontend/src/app/features/proposals/proposal-form.ts` (component ฟอร์มที่ใช้ทั้งการ์ดบนและ dialog แก้ไข), `frontend/src/app/features/proposals/decision-history-dialog.ts`
- Modify: `frontend/src/app/app.routes.ts` (`path: 'purchase-proposals'`, `data: { roles: ['ADMIN','STAFF'] }`), `frontend/src/app/core/layout/shell.ts:30` (เมนูต่อจาก "คำขอเบิก")

**Interfaces:** Consumes Task 4 ทั้งหมด, `shrinkImage()` (`shared/utils/image.ts`), `ReasonDialog` (`shared/components/reason-dialog.ts`), `Notify`, `AuthService.user()`

- [ ] **Step 1:** `ProposalForm` (`input: proposal?: Proposal`, `output: saved`) · ช่องตามสเปก §6 · ปีงบเริ่ม `nextFiscalYear()`, ผู้เสนอเริ่ม `auth.user().fullName` · รูป: `<input type=file accept="image/*">` → `shrinkImage` → `FileReader.readAsDataURL` → ตัวอย่าง 120px · ในโหมดแก้ไข รูปไม่บังคับ (ไม่เลือก = ไม่ส่ง `image`) · `VALIDATION_ERROR` map `details` ด้วย `setErrors({ server })` (field `image` แสดงใต้ปุ่มเลือกรูป) · หลังสร้างสำเร็จ reset โดยคงปีงบ + ผู้เสนอ
- [ ] **Step 2:** `ProposalsPage`: การ์ด "เพิ่มรายการเสนอซื้อ" (`<app-proposal-form>`) · ตัวกรอง ปีงบ (`years()` ∪ ปีในฟอร์ม, ค่าเริ่ม `nextFiscalYear()`), สถานะ, ค้นหา (debounce 300 ms) · `mat-table` + `mat-paginator` คอลัมน์ตามสเปก §6 (thumb ใช้สไตล์ `.thumb` 40px แบบหน้ารายการวัสดุ) · ปุ่มแก้ไข (dialog ห่อ `ProposalForm`) / ลบ (MatDialog ยืนยัน) เฉพาะ PENDING · ADMIN: อนุมัติ/ไม่อนุมัติ ผ่าน `ReasonDialog` (เหตุผลบังคับเมื่อ REJECTED หรือเคยตัดสินแล้ว) · ปุ่มประวัติเปิด `DecisionHistoryDialog` (โหลด `get(id)`) · 409 แสดง snackbar ข้อความจาก server แล้วโหลดตารางใหม่
- [ ] **Step 3:** route + เมนู · `npx ng build` ผ่าน · `npm test -- --watch=false` ผ่าน
- [ ] **Step 4:** Commit `feat(fe): purchase proposals page (D24)`

### Task 6: ทดสอบในเบราว์เซอร์ + เอกสาร

**Files:**
- Modify: `CLAUDE.md` (domain model, ตาราง roles 2 แถว: "เสนอซื้อวัสดุใหม่" ADMIN/STAFF, "อนุมัติการเสนอซื้อ" ADMIN), `docs/status.md` (D24 + Part ใหม่), `docs/implementation-spec-v2.1.md` §4.3 (8 endpoint), `docs/handoff.md`

- [ ] **Step 1:** fixture บน `inventory_test` (`seedBasics()`), BE 3001 / FE 4300 ตาม handoff §5 · Playwright: staff เพิ่มรายการพร้อมรูป PNG จากไฟล์ (ต้องถูกแปลงเป็น JPEG) → แถวมีรูปเล็ก · staff ไม่เห็นปุ่มอนุมัติ · admin อนุมัติ → ไม่อนุมัติพร้อมเหตุผล → ประวัติ 2 แถว · แก้/ลบหายหลังตัดสิน · กรองปีงบ · จอ 390px ไม่มี scroll แนวนอน · ไม่มี console error
- [ ] **Step 2:** ปิด server ทดสอบ · migrate DB จริงแล้ว (Task 1) แจ้งผู้ใช้รัน `reset-sandbox.bat`
- [ ] **Step 3:** อัปเดตเอกสาร · Commit `docs: D24 purchase proposals`
