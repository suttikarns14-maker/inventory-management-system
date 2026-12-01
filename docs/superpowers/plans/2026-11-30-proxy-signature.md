# D25 เซ็นแทนและเซ็นรับของภายหลัง Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** คำขอที่ STAFF/ADMIN เซ็นแทนต้องแสดงชื่อคนเซ็นจริง และให้ผู้เบิกเซ็นรับบนจอภายหลังได้ 1 ครั้ง

**Architecture:** เพิ่ม 4 คอลัมน์ใน `withdrawal_requests` และ endpoint `POST /inventory/requests/:id/receive` ที่ล็อกรายการ OUT ก่อนบันทึก การอนุมัติและตัดสต็อกไม่เปลี่ยน ส่วน FE เพิ่มตัวเลือกการเซ็นในตะกร้า หน้าเซ็นรับ และช่องเซ็นที่ 3 ในใบเบิก

**Tech Stack:** Express 5, Prisma 7, Zod 4, Vitest + Supertest · Angular 22 zoneless, Material, Reactive Forms

**Spec:** `docs/superpowers/specs/2026-11-30-proxy-signature-design.md` (อนุมัติแล้ว)

## Global Constraints

- ทำบน branch `feat/proxy-signature` · commit ในเครื่องได้หลังผู้ใช้อนุมัติแผนนี้ · **ห้าม merge/push จนกว่าผู้ใช้จะสั่ง**
- **ก่อน Task 1 ให้ผู้ใช้ปิด server ที่พอร์ต 3000/4200 และ 3100/4210** เพราะรันโค้ดจากโฟลเดอร์นี้ ถ้าใช้ Prisma client ใหม่กับ DB ที่ยังไม่ migrate หน้าคำขอเบิกจะ error · ห้ามเปิดกลับจนจบ Task 6 ถ้าต้องใช้งานก่อน ให้สลับไป `develop` แล้วรัน `npx prisma generate`
- **ห้ามแตะ DB จริงก่อน Task 6** · Task 1–5 ห้ามรัน `npm run db:migrate`, `prisma migrate dev` หรือ `prisma migrate reset` · `npm test` migrate เฉพาะ `inventory_test`
- ห้ามแสดงค่าใน `backend/.env` · ไม่เพิ่ม dependency · ไม่แก้ mock API · ไม่ทำ Google Login (D26)
- DateTime ใช้ `@db.Timestamptz(3)` · ชื่อใน DB เป็น snake_case · ข้อความบนจอเป็นภาษาไทย
- ตัดสต็อกตอนอนุมัติ · เซ็นรับแล้วห้ามแก้ `status`, สต็อก หรือสถานะ S/N · ห้ามมี endpoint แก้/ลบลายเซ็นรับ
- list และ detail ของคำขอ **ห้ามส่งลายเซ็น** · error ใหม่มีแค่ `REQUEST_NOT_RECEIVABLE` (409)
- คำสั่ง BE รันใน `backend/` ส่วน FE รันใน `frontend/` · ถ้าเจอ vitest "failed to find the runner" ให้รันจาก PowerShell โดยใช้ path ที่ขึ้นต้นด้วย `C:\` · ก่อนใช้ git ใน Bash ให้ตั้ง PATH ตาม handoff §4

## Review Focus

1. **ผู้ส่งที่ถูกเปลี่ยนจาก STAFF เป็น USER** ยังเห็นคำขอ แต่ไม่ใช่ผู้เบิก → เซ็นรับต้องได้ 404 (Task 2) และไม่มีปุ่ม (Task 4)
2. **พิมพ์ชื่อคนอื่น เลือก "เซ็นแทน" แล้วเปลี่ยนเป็นบัญชีตัวเอง** → ลายเซ็นและตัวเลือกต้องว่าง และไม่ส่ง `signedByProxy` (Task 3)
3. **ใช้ filter `status` คู่กับ `awaitingReceipt`** → ต้องตรงทั้งสองเงื่อนไข `status=PENDING&awaitingReceipt=true` ต้องได้ 0 (Task 2)
4. **ผู้เบิกไม่มีบัญชี (`requester = null`)** → วิธีเซ็นรับต้องเป็น "เซ็นบนเครื่องเจ้าหน้าที่" เสมอ (Task 4)
5. **ผู้อนุมัติลดจำนวน** → เซ็นรับตามจำนวนที่จ่ายจริง ไม่ใช่จำนวนที่ขอ (Task 2 ตรวจข้อมูลใบเบิก, Task 5 ตรวจหน้าจอ)

## File Structure

| ไฟล์ | หน้าที่ |
|---|---|
| `backend/prisma/schema.prisma` + migration ใหม่ | คอลัมน์เซ็นแทน/เซ็นรับ |
| `backend/src/dtos/index.ts`, `services/request.service.ts`, `services/transaction.service.ts`, `utils/app-error.ts`, `controllers/index.ts`, `routes/index.ts` | validation, กติกา, การล็อก และ endpoint |
| `backend/test/{helpers,serial.test,requests.test,deletion.test}.ts` | fixture และ test |
| `frontend/src/app/shared/models/request.ts`, `features/inventory/request.service.ts` | model และตัวเรียก API |
| `features/inventory/cart-page.*` + spec ใหม่, `request-approve-page.html` | เลือกวิธีเซ็น และแสดงให้ผู้อนุมัติเห็น |
| `features/inventory/request-receipt.ts` + spec ใหม่ | กติกาการแสดงผลที่หลายหน้าใช้ร่วมกัน |
| `features/inventory/request-receipt-page.{ts,html}` ใหม่ | หน้าเซ็นรับ (ไม่ใช่ `receive-page` เดิมซึ่งเป็นหน้ารับเข้า) |
| `request-list-page.*`, `withdrawal-document-page.*`, `app.routes.ts` | ป้าย ตัวกรอง ปุ่ม ช่องเซ็น และ route |

path แบบ `features/...` อยู่ใต้ `frontend/src/app/`

---

### Task 1: BE เก็บว่าคำขอนี้เซ็นแทนหรือไม่

**Files:**
- Create: `backend/prisma/migrations/20261130120000_request_receipt/migration.sql`
- Modify: `backend/prisma/schema.prisma` (`User`, `WithdrawalRequest`), `backend/src/dtos/index.ts` (`createRequestSchema`), `backend/src/services/request.service.ts` (`requestSelect`, `createRequest`)
- Test: `backend/test/helpers.ts`, `backend/test/serial.test.ts`, `backend/test/requests.test.ts`

**Interfaces:**
- Produces: คอลัมน์ Prisma `signedByProxy`, `receiverSignature`, `receivedAt`, `receivedById` และ relation `receivedBy` · `requestSelect` เพิ่ม `signedByProxy`, `receivedAt`, `receivedBy: {id, fullName} | null`

- [ ] **Step 1: เตรียมเครื่อง** — ยืนยันกับผู้ใช้ว่าปิด server ตาม Global Constraints แล้ว เปิด Docker ตรวจด้วย `docker info` (PATH ใน handoff §4) และตรวจว่าอยู่ branch `feat/proxy-signature` จากนั้นรัน `npm test` ต้องผ่าน 139 ข้อก่อนเริ่ม

- [ ] **Step 2: เพิ่ม test ใน `requests.test.ts` กลุ่ม create**

```ts
it('needs to know who signed when withdrawing for someone else', async () => {
  const staff = await loginAs('staff');
  const missing = await staff.post(REQ).send(request(fx.paper.id, 1, { signedByProxy: undefined }));
  expect(missing.status).toBe(400);
  expect(missing.body.error.code).toBe('VALIDATION_ERROR');
  expect(missing.body.error.details[0].field).toBe('signedByProxy');
  for (const signedByProxy of [true, false]) {
    const res = await staff.post(REQ).send(request(fx.paper.id, 1, { signedByProxy }));
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ signedByProxy, receivedAt: null, receivedBy: null });
  }
});

it('refuses a proxy signature on your own withdrawal', async () => {
  const staffUser = await prisma.user.findUniqueOrThrow({ where: { username: 'staff' } });
  for (const [who, extra] of [
    ['user', {}],
    ['staff', { requesterId: staffUser.id }],
  ] as const) {
    const agent = await loginAs(who);
    const own = (signedByProxy?: boolean) => agent.post(REQ).send(request(fx.paper.id, 1, { ...extra, signedByProxy }));
    const bad = await own(true);
    expect(bad.status).toBe(400);
    expect(bad.body.error.details[0].field).toBe('signedByProxy');
    expect((await own()).body.data.signedByProxy).toBe(false);
    expect((await own(false)).body.data.signedByProxy).toBe(false);
  }
});
```

- [ ] **Step 3: แก้ fixture เดิม** — เพิ่ม `signedByProxy: false` ใน `depts` (`helpers.ts`) และใน `base` ของ test `requires both departments` (`serial.test.ts`)

- [ ] **Step 4: ดูให้ test ไม่ผ่าน** — `npx vitest run test/requests.test.ts` ต้องไม่ผ่านเฉพาะ 2 test ใหม่

- [ ] **Step 5: แก้ schema และ migration** — เพิ่ม field ตามสเปก §4 และ `requestsReceived WithdrawalRequest[] @relation("RequestReceivedBy")` ใน `User` แล้วเขียน SQL:

```sql
ALTER TABLE "withdrawal_requests"
  ADD COLUMN "signed_by_proxy" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "receiver_signature" TEXT,
  ADD COLUMN "received_at" TIMESTAMPTZ(3),
  ADD COLUMN "received_by_id" TEXT;

ALTER TABLE "withdrawal_requests" ADD CONSTRAINT "withdrawal_requests_received_by_id_fkey"
  FOREIGN KEY ("received_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
```

Run: `npx prisma validate` แล้ว `npx prisma generate` (ทั้งสองคำสั่งไม่แก้ DB) ต้องสำเร็จ

- [ ] **Step 6: แก้การส่งคำขอ**
  - `createRequestSchema`: เพิ่ม `signedByProxy: z.boolean({ error: 'กรุณาเลือกว่าใครเป็นผู้เซ็น' }).optional()` (`optional` เพราะคำขอของตัวเองไม่ต้องส่ง)
  - `createRequest`: หลังเรียก `withdrawalHeader` ให้ `onBehalf = header.requesterId !== user.id` แล้วใช้ helper `invalid` เดิม
    - `onBehalf` แต่ไม่ส่งค่า → `invalid('signedByProxy', 'กรุณาเลือกว่าใครเป็นผู้เซ็น')`
    - ไม่ใช่ `onBehalf` แต่ส่ง `true` → `invalid('signedByProxy', 'เบิกให้ตัวเองไม่ต้องเซ็นแทน')`
    - บันทึก `input.signedByProxy ?? false`
  - เพิ่ม 3 field ใน `requestSelect` ตาม Interfaces โดยไม่มี `receiverSignature`

- [ ] **Step 7: ตรวจทั้งหมด** — `npm test` ต้องผ่าน 141 ข้อ และ `npm run typecheck` ต้องไม่มี error

- [ ] **Step 8: ตรวจว่า migration ตรงกับ schema โดยใช้ DB ทดสอบ** — รันใน Bash จาก `backend/` โดยไม่แสดงค่า:

```bash
node --env-file=.env -e "const u=process.env.TEST_DATABASE_URL;if(!u||!u.includes('inventory_test'))throw Error('Refusing non-test database');require('node:child_process').execSync('npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script',{stdio:'inherit',env:{...process.env,DATABASE_URL:u}})"
```

ต้องได้ empty migration ถ้ามี SQL ให้แก้ก่อนทำต่อ
**ถ้าต้องแก้ SQL หลัง migration รันบน `inventory_test` แล้ว ให้หยุดและถามผู้ใช้ก่อน** ห้าม reset เอง

- [ ] **Step 9: Commit** — stage เฉพาะไฟล์ใน Task นี้และเอกสาร D25 (`docs/status.md`, spec และ plan): `git commit -m "feat: record proxy signatures on withdrawal requests"` และใส่ attribution ตามที่ session กำหนด (ทุก commit ในแผนนี้ทำเหมือนกัน)

---

### Task 2: BE เซ็นรับ, filter, ใบเบิก และ D19

**Files:**
- Modify: `backend/src/utils/app-error.ts`, `backend/src/dtos/index.ts`, `backend/src/services/transaction.service.ts` (export `lockTransaction`), `backend/src/services/request.service.ts`, `backend/src/controllers/index.ts`, `backend/src/routes/index.ts`
- Test: `backend/test/requests.test.ts`, `backend/test/deletion.test.ts`

**Interfaces:**
- Consumes: คอลัมน์และ `requestSelect` จาก Task 1
- Produces:
  - `receiveRequestSchema = z.object({ signature })` และ query `awaitingReceipt?: boolean`
  - `receiveRequest(user: SessionUser, id: string, signature: string)` คืนข้อมูลตาม `requestSelect`
  - `POST /api/v1/inventory/requests/:id/receive` ตอบ 200
  - `document.request` เพิ่ม `createdBy`, `requester`, `signedByProxy`, `receiverSignature`, `receivedAt`, `receivedBy`

- [ ] **Step 1: เพิ่ม test ใน `requests.test.ts` ใน `describe('signing for goods later (D25)')`** โดยใช้ helper นี้:

```ts
/** A request staff signed for someone else; `extra` can name an account. */
const proxy = async (quantity = 5, extra: object = {}) =>
  (await (await loginAs('staff')).post(REQ).send(request(fx.paper.id, quantity, { signedByProxy: true, ...extra }))).body.data as { id: string };
const approve = async (id: string, quantity = 5) =>
  (await (await loginAs('admin')).post(`${REQ}/${id}/approve`).send(approval(fx.paper.id, quantity))).body.data as {
    id: string;
    transaction: { id: string };
  };
const receive = async (who: string, id: string, signature: unknown = SIG) =>
  (await loginAs(who)).post(`${REQ}/${id}/receive`).send({ signature });
const waiting = async (who = 'staff', more = '') =>
  (await (await loginAs(who)).get(`${REQ}?awaitingReceipt=true${more}`)).body.meta.total as number;
```

| ชื่อ test | ต้องตรวจ |
|---|---|
| `stock moves on approval, not when the goods are signed for` | ก่อนอนุมัติ: สต็อก 20, `waiting()` = 0 · หลังอนุมัติ 5: สต็อก 15, `waiting()` = 1, `waiting('staff', '&status=PENDING')` = 0 · `receive('staff')`: 200, `status` ยังเป็น `APPROVED`, `receivedAt` ไม่เป็น null, `receivedBy.fullName` = `ผู้ใช้ staff`, สต็อก 15, `waiting()` = 0 · response ของ receive, detail และแถวใน list ไม่มี `requesterSignature`, `approverSignature`, `receiverSignature` |
| `the requester signs from their own account; other users get 404` | `proxy(5, { requesterId: fx.user.id })` แล้วอนุมัติ · `waiting('user')` = 1, `waiting('user2')` = 0 · `receive('user2')` 404 · `receive('user')` 200 และ `receivedBy.id` = `fx.user.id` |
| `a creator who is now a USER cannot sign for the requester` | staff สร้างใบที่มี `requesterId: fx.user.id` แล้วอนุมัติ · เปลี่ยน role ของ staff เป็น `USER` ผ่าน Prisma · GET detail ได้ 200 แต่ `receive('staff')` ได้ 404 และ `receivedAt` ใน DB ยังเป็น null |
| `needs a png signature` | signature ที่เป็น `undefined`, `'abc'`, `'data:image/png;base64,aGVsbG8='` ได้ 400 ที่ field `signature` ทุกค่า และ `receivedAt` ยังเป็น null |
| `refuses requests that cannot be signed for` | PENDING, REJECTED, CANCELLED, ใบอนุมัติแล้วที่มี `signedByProxy: false` และใบที่เซ็นรับแล้ว: ทั้ง 5 แบบได้ 409 `REQUEST_NOT_RECEIVABLE` · ใบที่เซ็นแล้ว ค่า `receiverSignature`, `receivedAt`, `receivedById` ไม่เปลี่ยน |
| `lets only one of two simultaneous signatures win` | ล็อกอิน staff/admin ก่อน แล้วส่ง receive พร้อมกันด้วย `Promise.all` · status ที่เรียงแล้วต้องเป็น `[200, 409]` |
| `a reversed withdrawal is neither awaiting nor signable` | admin ยกเลิก transaction (201) → `waiting()` = 0 และ receive 409 `REQUEST_NOT_RECEIVABLE` |
| `a return does not stop the signature` | staff รับคืน 5 ทั้งหมดผ่าน `/inventory/transactions/:id/return` (201) → `waiting()` = 1 และ receive 200 |
| `a signed withdrawal can still be reversed and keeps its signature` | receive 200 → admin ยกเลิก 201 → ใบเบิกมี `transaction.reversedBy` และ `receiverSignature` = `SIG` |
| `the document names every signer and lists what was issued` | ขอ 5 อนุมัติ 3 · ก่อนเซ็นรับ: `signedByProxy: true`, `createdBy.fullName: 'ผู้ใช้ staff'`, `requester: null`, `receiverSignature: null`, `receivedAt: null`, `receivedBy: null` และ `transaction.items[0].quantity` = 3 · หลัง staff เซ็นรับ: `receiverSignature` = `SIG`, `receivedAt` เป็น string, `receivedBy.fullName` = `ผู้ใช้ staff` |

ใช้รูปแบบ `note`/body ของ reverse, reject และ return จาก test เดิม

- [ ] **Step 2: เพิ่ม 2 test ใน `deletion.test.ts` กลุ่ม restore** — ใช้ใบเซ็นแทนของ paper ที่อนุมัติและเซ็นรับแล้ว
  - `restores the proxy signature and receipt`: จำแถวด้วย `prisma.withdrawalRequest.findUniqueOrThrow` ลบวัสดุ แล้วกู้คืน (200) แถวใหม่ต้อง `toEqual` แถวเดิมทุกคอลัมน์
  - `restores a log written before proxy signatures existed`: ลบวัสดุ แล้วสร้าง log ใหม่จาก snapshot เดิมแบบเดียวกับ test `restores a log written before photos existed` แต่เอา `signedByProxy`, `receiverSignature`, `receivedAt`, `receivedById` ออกจากทุกแถวใน `snapshot.requests` · กู้จาก log นั้นได้ 200 และแถวมีค่า `false, null, null, null` ตามลำดับ

- [ ] **Step 3: ดูผลก่อนแก้โค้ด** — `npx vitest run test/requests.test.ts test/deletion.test.ts` test ใน `signing for goods later (D25)` ต้องไม่ผ่าน (route ตอบ 404 หรือข้อมูลใหม่ไม่มี) ส่วนใน `restoring a deleted material` test กู้ข้อมูลเซ็นรับต้องไม่ผ่านเพราะเตรียมข้อมูลด้วย receive ไม่ได้ ให้ assert ว่า receive ได้ 200 ในทั้งสอง test เพื่อไม่ให้ผ่านโดยไม่มีข้อมูลเซ็นรับ

- [ ] **Step 4: เพิ่มกติกาและ endpoint**
  - เพิ่ม `'REQUEST_NOT_RECEIVABLE'` ใน `ErrorCode` และใช้ข้อความ 409 `คำขอนี้เซ็นรับไม่ได้ อาจเซ็นรับแล้วหรือรายการเบิกถูกยกเลิก`
  - query `awaitingReceipt` ใช้รูปแบบเดียวกับ `decidable`
  - สร้าง `awaitingReceipt` เป็น `Prisma.WithdrawalRequestWhereInput` ค่าเดียว ใช้ทั้งใน list และตอนบันทึก:

```ts
{ status: 'APPROVED', signedByProxy: true, receivedAt: null, transaction: { reversedBy: { is: null } } }
```

  - `listRequests`: รวมเงื่อนไขของ `decidable` และ `awaitingReceipt` ใน array `AND` เดียว เพื่อไม่ให้เขียนทับ `status` หรือ `OR` ของ `visibleTo`
  - `receiveRequest` ทำตามลำดับนี้ใน `prisma.$transaction` เดียว:
    1. หา `id` โดยถ้าเป็น USER ต้องเพิ่ม `requesterId: user.id` **ห้ามใช้ `visibleTo`** เพราะรวมผู้ส่งด้วย · ไม่พบ → `notFound('ไม่พบคำขอเบิก')`
    2. ไม่มี `transactionId` → 409 · ถ้ามี ให้ `await lockTransaction(tx, transactionId)`
    3. `updateMany({ where: { id, ...awaitingReceipt }, data: { receiverSignature: signature, receivedAt: new Date(), receivedById: user.id } })` ถ้า `count === 0` → 409
    4. คืนแถวด้วย `requestSelect`
  - `withdrawalDocument`: เพิ่ม 6 field ตาม Interfaces
  - controller `requests.receive` ตรวจ body แล้วเรียก service · route `POST /inventory/requests/:id/receive` ไม่ใส่ guard `staff`

- [ ] **Step 5: ตรวจทั้งหมด** — `npm test` ต้องผ่าน 153 ข้อ (141 + 12) และ `npm run typecheck` ต้องไม่มี error

- [ ] **Step 6: Commit** — stage เฉพาะไฟล์ใน Task นี้: `git commit -m "feat: let the requester sign for proxy withdrawals"`

---

### Task 3: FE เลือกวิธีเซ็นในตะกร้าและแสดงในหน้าอนุมัติ

**Files:**
- Create: `frontend/src/app/features/inventory/cart-page.spec.ts`
- Modify: `frontend/src/app/shared/models/request.ts`, `features/inventory/cart-page.{ts,html}`, `features/inventory/request-approve-page.html`

**Interfaces:**
- Consumes: API จาก Task 1–2
- Produces (`shared/models/request.ts`):
  - `WithdrawalRequest`: `signedByProxy: boolean; receivedAt: string | null; receivedBy: Person | null`
  - `CreateRequestInput`: `signedByProxy?: boolean`
  - `RequestQuery`: `awaitingReceipt?: boolean`
  - `WithdrawalDocument.request`: `createdBy: Person; requester: Person | null; signedByProxy: boolean; receiverSignature: string | null; receivedAt: string | null; receivedBy: Person | null`
  - `CartPage`: control `signedByProxy: FormControl<boolean | null>` และ signal `onBehalf: Signal<boolean>` (ทั้งคู่ `protected`, test อ่านด้วย `['form']`, `['onBehalf']`)

- [ ] **Step 1: เขียน test `cart-page.spec.ts`** — สร้าง `CartPage` ด้วย TestBed, `provideHttpClient()`, `provideHttpClientTesting()`, `provideRouter([])` และ `AuthService` จำลอง `{ hasRole: () => true, user: signal({ id: 'me', fullName: 'ฉัน' }) }` ตะกร้าว่าง · ใช้ `const me = { id: 'me', username: 'me', fullName: 'ฉัน' }` และ `const other = { id: 'other', username: 'other', fullName: 'คนอื่น' }`

| ชื่อ test | ต้องตรวจ |
|---|---|
| `asks who signed only when withdrawing for someone else` | ผู้เบิกเป็น `other` หรือ `'พิมพ์ชื่อ'`: `onBehalf()` เป็น true, ตัวเลือกเป็น null และมี error `required` · ตั้งตัวเลือกเป็น `false` แล้ว control ต้อง valid · ผู้เบิกเป็น `me`, `''` หรือ `'   '`: `onBehalf()` เป็น false และ control valid |
| `clears the signature when the choice changes` | ผู้เบิกเป็น `other`, ตัวเลือก `false`, signature `'x'` → เปลี่ยนตัวเลือกเป็น `true` → signature เป็น `''` |
| `clears the signature and the choice when the requester changes` | ผู้เบิกเป็น `'ข'`, ตัวเลือก `true`, signature `'x'` → เปลี่ยนเป็น `me` → signature `''`, ตัวเลือก null และ `onBehalf()` เป็น false |
| `sends the choice only for someone else` | ใส่ spy ที่ `RequestService.create` ให้คืน `NEVER` เติมฟอร์มให้ครบและเพิ่มวัสดุ 1 แถวผ่าน `addLine` แล้ว submit · `other` + `true` ต้องส่ง `signedByProxy: true` · เปลี่ยนเป็น `me` และเซ็นใหม่ payload ต้องไม่มี key `signedByProxy` |

- [ ] **Step 2: ดูให้ test ไม่ผ่าน** — `npm test -- --watch=false` ต้องไม่ผ่านเพราะยังไม่มี `signedByProxy`/`onBehalf`

- [ ] **Step 3: แก้ model และ `cart-page.ts`**
  - เพิ่ม type ตาม Interfaces
  - `onBehalf` ต้องเป็น STAFF/ADMIN และผู้เบิกเป็นข้อความที่ไม่ว่าง (หลังตัดช่องว่าง) หรือบัญชีที่ `id` ไม่ตรงกับ `me()?.id`
  - เมื่อ `requester.valueChanges` ให้ล้าง `signedByProxy` เป็น null และ `signature` เป็น `''` แล้วใส่ `Validators.required` เฉพาะเมื่อเบิกให้คนอื่น พร้อมเรียก `updateValueAndValidity` **การล้างตัวเลือกด้วยเป็นข้อเสนอในแผนนี้** เพื่อไม่ให้ใช้ตัวเลือกของผู้เบิกคนก่อน
  - เมื่อ `signedByProxy.valueChanges` ให้ล้าง `signature` · subscription ทั้งสองใช้ `takeUntilDestroyed()`
  - ส่ง `signedByProxy` เฉพาะเมื่อ `onBehalf()`

- [ ] **Step 4: แก้หน้าตะกร้าและหน้าอนุมัติ**
  - ตะกร้า: เมื่อ `onBehalf()` ให้แสดง `mat-radio-group` (`MatRadioModule`, `formControlName="signedByProxy"`, `aria-label="ใครเป็นผู้เซ็น"`) เหนือช่องเซ็น ตัวเลือก `[value]="false"` คือ `ผู้เบิกเซ็นเอง` และ `[value]="true"` คือ `เซ็นแทน (เบิกให้ก่อน)` · ให้ตัวเลือกขึ้นบรรทัดใหม่ได้บนจอแคบ
  - ใต้ตัวเลือก เมื่อ touched และ invalid ให้แสดง error จาก server หรือ `กรุณาเลือกว่าใครเป็นผู้เซ็น`
  - หัวข้อและ `label` ของ SignaturePad เป็น `ลายเซ็นผู้เบิกแทน` เมื่อเลือกเซ็นแทน นอกนั้นเป็น `ลายเซ็นผู้เบิก`
  - คำอธิบายสำหรับ STAFF/ADMIN: เมื่อเซ็นแทนใช้ `เซ็นชื่อของคุณเอง หลังอนุมัติแล้วให้ผู้เบิกมาเซ็นรับที่หน้าคำขอเบิก` · เมื่อเบิกให้ตัวเองใช้ `เซ็นชื่อของคุณ คำขอจะรอผู้อนุมัติคนอื่นที่ไม่ใช่ผู้ส่งคำขอ` · นอกนั้นใช้ข้อความเดิม
  - หน้าอนุมัติ: ถ้า `r.signedByProxy` ให้เพิ่มแถวหลัง "ผู้เบิก" โดย `dt` เป็น `การเซ็น` และ `dd` เป็น `เซ็นแทนโดย {{ r.createdBy.fullName }}`

- [ ] **Step 5: ตรวจทั้งหมด** — `npm test -- --watch=false` ต้องผ่าน 36 ข้อ (32 + 4) และ `npx ng build` ต้องสำเร็จ (ถ้า TypeScript แจ้งว่าข้อมูลในไฟล์ mock ขาด field ใหม่ ให้หยุดรายงาน ห้ามแก้ mock เอง)

- [ ] **Step 6: Commit** — stage เฉพาะไฟล์ใน Task นี้: `git commit -m "feat: choose who signs when withdrawing for someone else"`

---

### Task 4: FE เซ็นรับ, รายการคำขอ และใบเบิก

**Files:**
- Create: `features/inventory/request-receipt.ts`, `request-receipt.spec.ts`, `request-receipt-page.ts`, `request-receipt-page.html` (อยู่โฟลเดอร์เดียวกัน)
- Modify: `features/inventory/request.service.ts`, `request-list-page.{ts,html}`, `withdrawal-document-page.{ts,html,scss}`, `frontend/src/app/app.routes.ts`

**Interfaces:**
- Consumes: model จาก Task 3 และ API จาก Task 2
- Produces:
  - `awaitsReceipt(r: WithdrawalRequest): boolean`
  - `canSignReceipt(r: WithdrawalRequest, user: Pick<User, 'id' | 'role'> | null): boolean`
  - `receiptMethod(r: Pick<WithdrawalRequest, 'requester' | 'receivedBy'>): string`
  - `RequestService.receive(id: string, signature: string): Observable<WithdrawalRequest>`
  - route `/inventory/requests/:id/receive` และคลาส `RequestReceiptPage`

- [ ] **Step 1: เขียน test `request-receipt.spec.ts`**

| ชื่อ test | ต้องตรวจ |
|---|---|
| `awaits a receipt only while the issued proxy withdrawal is unsigned` | true เฉพาะเมื่อ `APPROVED`, `signedByProxy`, `receivedAt === null`, มี transaction และ `reversedBy === null` · เปลี่ยนทีละเงื่อนไขแล้วต้องเป็น false ทั้ง 5 กรณี |
| `lets staff or the requester sign, but not a creator who is now a USER` | STAFF และ ADMIN ได้ · USER ที่เป็นผู้เบิกได้ · USER ที่เป็นแค่ผู้ส่ง และ `null` ไม่ได้ · STAFF กับใบที่เซ็นแล้วไม่ได้ |
| `says how the goods were signed for` | `requester.id === receivedBy.id` → `เซ็นผ่านบัญชีผู้เบิก` · คนละ id หรือ `requester: null` (ผู้เปิดชื่อ `สมศรี`) → `เซ็นบนเครื่องเจ้าหน้าที่ (สมศรี)` · `receivedBy: null` → `''` |

- [ ] **Step 2: ดูให้ test ไม่ผ่าน** — `npm test -- --watch=false` ต้องไม่ผ่านเพราะไม่มีไฟล์ `request-receipt`

- [ ] **Step 3: เขียน 3 ฟังก์ชัน และ `RequestService.receive`** ตาม Interfaces แล้วรัน test ต้องผ่าน 39 ข้อ

- [ ] **Step 4: ทำหน้าเซ็นรับ** — route ต้องล็อกอิน แต่ไม่ใส่ `data.roles` ใช้ title `เซ็นรับของ` และ style `inventory-form.scss` + `request-approve-page.scss`
  - โหลด `requests.get(id)` ก่อน ถ้ามี transaction ให้โหลด `requests.document(transaction.id)` ต่อ · ถ้าโหลดไม่สำเร็จ ให้แจ้งด้วย `Notify` แล้วกลับหน้าคำขอเบิก
  - แสดงเลขที่คำขอ เลขที่รายการ ผู้เบิก `เซ็นแทนโดย …` และรายการจาก `document.transaction.items` (ชื่อ, SKU, จำนวน, หน่วย, S/N) รวมยอดรับคืนจาก `transaction.returns` **ห้ามใช้ `request.items.quantity`**
  - แสดงช่องเซ็นเมื่อ `canSignReceipt` เป็น true นอกนั้นแสดง `ใบนี้เซ็นรับไม่ได้ อาจเซ็นรับแล้วหรือรายการเบิกถูกยกเลิก` หรือ `เซ็นรับแล้ว` พร้อมวันที่และ `receiptMethod` ถ้ามี `receivedAt`
  - ช่องเซ็นใช้ label `ลายเซ็นผู้รับของ` พร้อมข้อความ `ตรวจรายการให้ถูกต้องก่อนเซ็น เซ็นแล้วแก้ไขไม่ได้` · ถ้าผู้ใช้ปัจจุบันไม่ใช่ผู้เบิก เพิ่ม `ให้ {ชื่อผู้เบิก} เซ็นด้วยตัวเองบนจอนี้ ระบบจะบันทึกชื่อคุณเป็นผู้เปิดให้เซ็น`
  - ปุ่ม `ยืนยันการรับของ` ใช้ไม่ได้ระหว่างบันทึก · ยังไม่เซ็นให้แสดง `กรุณาเซ็นชื่อก่อนยืนยัน` · ใช้ `applyServerErrors` กับ error ของช่อง
  - สำเร็จ: แจ้ง `เซ็นรับ {requestNo} แล้ว` และกลับหน้าคำขอเบิก · ได้ `REQUEST_NOT_RECEIVABLE`: แจ้ง error ล้างลายเซ็น และโหลดใหม่เพื่อซ่อนช่องเซ็น · error อื่นให้คงลายเซ็นไว้ลองใหม่
  - ตารางต้องเลื่อนภายในกรอบบนจอ 390px โดยหน้าเว็บไม่ล้นแนวนอน

- [ ] **Step 5: แก้หน้าคำขอเบิก**
  - เพิ่มตัวเลือก `รอเซ็นรับ` (ค่า `AWAITING_RECEIPT` ใช้เฉพาะใน FE) ในตัวกรองเดิม เมื่อเลือกให้ส่ง `awaitingReceipt: true` และไม่ส่ง `status` เมื่อเลือกสถานะอื่นให้ล้าง `awaitingReceipt` · กลับไปหน้า 1 ทุกครั้ง · STAFF/ADMIN ยังเริ่มที่ `PENDING` และตัวเลขบนเมนูไม่เปลี่ยน
  - ใบเซ็นแทนแสดง `เซ็นแทนโดย {ผู้ส่ง}` แทน `ส่งโดย {ผู้ส่ง}`
  - `awaitsReceipt(r)` แสดงป้าย `badge badge-warn` ว่า `รอเซ็นรับ` · ถ้ามี `receivedAt` แสดง `badge badge-ok` ว่า `เซ็นรับแล้ว` พร้อมวันที่
  - ปุ่ม `เซ็นรับ` ใช้ `canSignReceipt(r, user)` และไปที่ `[r.id, 'receive']`

- [ ] **Step 6: แก้ใบเบิกตามตารางในสเปก §7**
  - ใบปกติ ใบเก่า และ `request: null` ต้องแสดง 2 ช่องเหมือนเดิม
  - ใบเซ็นแทนใส่ class `three` และแสดง 3 ช่อง ช่องแรกใช้ชื่อ `createdBy.fullName` และข้อความ `ผู้เบิกแทน {{ t.requesterName }}`
  - ช่องที่ 3 ใช้รูป `receiverSignature` ที่มี `alt="ลายเซ็นผู้รับของ"` พร้อมชื่อผู้เบิก, `ผู้รับของ`, วันเวลา และ `receiptMethod` · ถ้ายังไม่เซ็น แสดง `รอเซ็นรับ` หรือ `ไม่มีการเซ็นรับ` เมื่อมี `t.reversedBy`
  - `.signatures.three` ใช้ 3 คอลัมน์ และลดระยะซ้ายขวาของ `.sign-box` เป็น 4mm · ที่จอไม่เกิน 600px ต้อง override ด้วย selector `.signatures.three` ให้เหลือ 1 คอลัมน์ (selector เดิมมีน้ำหนักไม่พอ)

- [ ] **Step 7: ตรวจทั้งหมด** — `npm test -- --watch=false` ต้องผ่าน 39 ข้อ และ `npx ng build` ต้องสำเร็จ

- [ ] **Step 8: Commit** — stage เฉพาะไฟล์ใน Task นี้: `git commit -m "feat: sign for proxy withdrawals and show every signer"`

---

### Task 5: ทดสอบในเบราว์เซอร์และอัปเดตเอกสาร

**Files:**
- Modify: `CLAUDE.md`, `docs/spec-v2.2-it-inventory.md`, `docs/status.md`, `docs/handoff.md`

**Interfaces:**
- Consumes: งาน Task 1–4 ทั้งหมด
- Produces: ผลทดสอบในเบราว์เซอร์ และเอกสารที่ตรงกับระบบ

- [ ] **Step 1: เปิดระบบทดสอบ** ตาม handoff §5 ใช้เฉพาะ `inventory_test` กับ BE 3001 และ FE 4300 · script ต้องตรวจว่า URL มี `inventory_test` ก่อนเขียนข้อมูล และมีวัสดุ SERIAL อย่างน้อย 2 ชิ้น · **เซ็นโดยลากบนช่องเซ็นจริง** เพราะ `SIG` ใน test เป็น PNG ไม่สมบูรณ์ · เก็บ script/ภาพใน scratchpad ยกเว้น script fixture ที่ต้องอยู่ใน `backend/` ชั่วคราวและลบเมื่อจบ

- [ ] **Step 2: ทดสอบ 12 ข้อ** เก็บภาพข้อ 8–11
  1. STAFF เลือกผู้เบิกเป็นคนอื่น: ไม่มีตัวเลือกที่เลือกไว้ก่อน และส่งไม่ได้จนกว่าจะเลือก
  2. เซ็นแล้วเปลี่ยนตัวเลือก: ช่องเซ็นว่าง · เซ็นอีกครั้งแล้วเปลี่ยนผู้เบิก: ช่องเซ็นและตัวเลือกว่าง
  3. STAFF เบิกให้ตัวเองและ USER เบิกเอง: ไม่มีตัวเลือก และส่งคำขอได้
  4. STAFF เซ็นแทนผู้เบิกที่พิมพ์ชื่อเอง ขอวัสดุ SERIAL 2 ชิ้น: ADMIN เห็น `เซ็นแทนโดย …` ลดเหลือ 1 ชิ้นและอนุมัติ สต็อกลด 1
  5. กรอง `รอเซ็นรับ` เจอใบนั้น เลือก `ทั้งหมด` แล้วรายการอื่นกลับมา
  6. หน้าเซ็นรับแสดง 1 ชิ้นและ S/N ที่จ่าย · ไม่เซ็นแล้วกดยืนยันต้องขึ้น error · STAFF เปิดให้เซ็นสำเร็จ สต็อกไม่ลดเพิ่ม
  7. เซ็นแทน `user`: `user` ล็อกอินมาเซ็นรับได้ ส่วน `user2` เปิด URL ไม่ได้
  8. ใบเบิกทั้งสองแบบหลังเซ็นรับ: 3 ช่องชื่อถูกคน และวิธีเซ็นรับถูกต้อง
  9. ใบที่ยังไม่เซ็นแสดง `รอเซ็นรับ` · ยกเลิกแล้วแสดง `ไม่มีการเซ็นรับ` และไม่มีปุ่มเซ็นรับ · ใบปกติยังมี 2 ช่อง
  10. สร้าง PDF A4 ก่อนและหลังเซ็นรับ: ทั้ง 3 ช่องอยู่ในหน้าและไม่ถูกตัด
  11. จอ 1280px และ 390px: ตะกร้า คำขอเบิก หน้าเซ็นรับ และใบเบิกใช้งานได้ หน้าเซ็นรับไม่ล้นแนวนอน
  12. เปิดหน้าเซ็นรับ 2 แท็บแล้วเซ็นทั้งคู่: แท็บที่สองแจ้ง error โหลดใหม่ และซ่อนช่องเซ็น

ถ้าเจอบั๊กใน logic ให้เพิ่ม test ที่จับบั๊กได้ก่อนแก้ ถ้าเป็นแค่หน้าตา ให้แก้แล้วทดสอบข้อนั้นใหม่ · หลังแก้ต้องรัน BE/FE test, BE typecheck และ FE build อีกครั้ง

- [ ] **Step 3: ปิดระบบทดสอบ** — ปิดพอร์ต 3001/4300 ตรวจว่าพอร์ตว่าง ลบ script fixture ชั่วคราว และตรวจ `git status --short`

- [ ] **Step 4: อัปเดตเอกสาร**
  - `CLAUDE.md`: domain model, ตารางสิทธิ์ (STAFF/ADMIN เปิดให้เซ็นรับได้ทุกใบ, USER เซ็นได้เฉพาะใบที่ตัวเองเป็นผู้เบิก) และกติกาเซ็นรับ
  - `spec-v2.2`: การตัดสินใจ D25, API ตามสเปก §6, error code และหน้าจอ
  - `status.md`: ย้าย D25 ไปส่วนที่ยืนยันแล้ว เพิ่มงานใน roadmap พร้อมผลทดสอบจริง · **คง D26 ไว้ในส่วนรอยืนยัน**
  - `handoff.md`: จำนวน test จริง ผลเบราว์เซอร์ และสถานะว่า DB จริง/sandbox **ยังไม่ได้ migrate** ห้ามเปิด BE จาก branch นี้กับ DB จริงจนจบ Task 6 · ระบุว่าถ้าผู้เบิกไม่มารับของ ให้ยกเลิกรายการเบิกแทนรับคืน

- [ ] **Step 5: ตรวจก่อน commit** — BE `npm test` + `npm run typecheck`, FE `npm test -- --watch=false` + `npx ng build`, `git diff --check` ต้องผ่านทั้งหมด ถ้าเพิ่ม test ระหว่างแก้บั๊ก ให้บันทึกจำนวนจริง

- [ ] **Step 6: Commit** — stage เฉพาะเอกสารและไฟล์ที่แก้จากการทดสอบ: `git commit -m "docs: record D25 proxy signature and receipt"`

---

### Task 6: migrate DB จริง (ต้องได้รับอนุญาตก่อน)

**Files:**
- Create: `backend/backups/before-request-receipt-<เวลา>.sql` (อยู่ใน `.gitignore`)
- Modify: `docs/handoff.md`, `docs/status.md`

**Interfaces:**
- Consumes: โค้ดที่ผ่าน Task 1–5 และ review ทั้ง branch
- Produces: DB จริงที่มีคอลัมน์ D25 และข้อมูลเดิมครบ

- [ ] **Step 1: ขออนุญาต** — สรุปผลทดสอบและผล review ให้ผู้ใช้ แล้วถามว่า migrate DB จริงได้หรือไม่ **ถ้ายังไม่ได้คำตอบชัดเจน ให้หยุดตรงนี้** การอนุมัติแผนนี้ไม่ใช่การอนุญาตให้ migrate · เมื่อได้รับอนุญาตแล้ว ตรวจว่าไม่มี server ใช้พอร์ต 3000

- [ ] **Step 2: ตรวจก่อน migrate** — ใช้ Node อ่าน `DATABASE_URL` และตรวจว่าชื่อ DB เป็น `inventory_db` โดยไม่แสดง URL แล้วรัน `npx prisma migrate status` ต้องมีเฉพาะ `20261130120000_request_receipt` ที่รออยู่ · บันทึกจำนวนแถวของ `withdrawal_requests` และ `stock_transactions` และผลรวม `materials.current_quantity` ด้วยคำสั่งอ่านอย่างเดียว

- [ ] **Step 3: สำรอง DB** — รัน `pg_dump` ตาม handoff §4 ลงไฟล์ใหม่ โดยไม่เขียนทับไฟล์เดิม คำสั่งต้องจบด้วย exit code 0, ไฟล์ต้องไม่ว่าง และท้ายไฟล์ต้องมี `PostgreSQL database dump complete` **ถ้าไม่ครบ ห้าม migrate**

- [ ] **Step 4: migrate** — `npx prisma migrate deploy` แล้ว `npx prisma generate` · ถ้าไม่สำเร็จ ให้หยุดและรายงาน ห้าม reset หรือกู้ไฟล์สำรองเอง

- [ ] **Step 5: ตรวจหลัง migrate** — `npx prisma migrate status` ต้อง up to date · จำนวนแถวและผลรวมสต็อกตรงกับ Step 2 · ทุกคำขอต้องมี `signed_by_proxy = false` และคอลัมน์เซ็นรับทั้ง 3 เป็น null

- [ ] **Step 6: อัปเดต `handoff.md`/`status.md` แล้ว commit** — บันทึกผล migration และชื่อไฟล์สำรอง: `git commit -m "docs: record D25 database migration"`

- [ ] **Step 7: ส่งมอบ** — แจ้งผู้ใช้ให้เปิด BE/FE ใหม่และรีเฟรชหน้าเว็บที่เปิดค้าง รัน `reset-sandbox.bat` ก่อนเปิด sandbox แล้วลองเซ็นแทนและเซ็นรับ 1 ใบ · ถามว่าจะ merge/push หรือไม่
