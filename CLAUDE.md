# CLAUDE.md

ระบบฐานข้อมูลคลังวัสดุ (Inventory Management System): เว็บสำหรับจัดการข้อมูลวัสดุ บันทึกรับเข้า/เบิกจ่าย และแจ้งเตือนสต็อกต่ำ

**สเปกหลัก: [docs/implementation-spec-v2.1.md](docs/implementation-spec-v2.1.md)** (ใช้แทน v2.0.0 และปรับตาม User Stories แล้ว) + **[docs/spec-v2.2-it-inventory.md](docs/spec-v2.2-it-inventory.md)** (ข้อมูลคลัง IT จริง: S/N, หน่วยงาน, import Excel) ผลการตรวจสเปกเดิมอยู่ที่ [docs/spec-review.md](docs/spec-review.md) ถ้าสเปกกับไฟล์นี้ขัดกัน ให้ถามผู้ใช้ก่อน

## Status

ความคืบหน้าและเรื่องที่รอยืนยันอยู่ที่ [docs/status.md](docs/status.md) ทำงานข้อไหนเสร็จแล้วให้อัปเดตไฟล์นั้นด้วย

**เริ่ม session ใหม่:** อ่าน [docs/handoff.md](docs/handoff.md) ก่อน (งานที่ค้าง, วิธีทำงานที่ผู้ใช้ต้องการ, ข้อควรรู้เรื่องเครื่องนี้) และอัปเดตไฟล์นั้นตอนจบ session

`frontend/` (Angular 22, zoneless) และ `backend/` (Express 5 + Prisma 7 + PostgreSQL) ทำครบแล้วและต่อกันจริง โค้ด mock API (`USE_MOCK_API` ใน `src/app/core/mock/mock-backend.ts`) **เลิกอัปเดตแล้วตั้งแต่ 2026-10-14** งานใหม่ทำที่ BE จริงอย่างเดียว ไม่ต้องแก้ mock

**API contract:** รูปแบบ response ของแต่ละ entity อยู่ใน `frontend/src/app/shared/models/` back-end ต้องตอบให้ตรงกัน ถ้าต้องเปลี่ยน ให้แก้ model และสเปกพร้อมกัน

## Architecture

Decoupled front-end / back-end คุยกันผ่าน REST (JSON) ที่ `/api/v1`

```
frontend/   Angular + TypeScript, standalone components, Signals, Reactive Forms, Angular Material
backend/    Node.js 24 + TypeScript (ESM), Express 5, Prisma 7 (driver adapter pg, client generated ใน src/generated/), Zod 4, JWT (HttpOnly cookie), bcryptjs
            PostgreSQL 16 รันผ่าน Docker (docker-compose)
docs/       spec v2.1 และ spec review
```

### Auth
- JWT อยู่ใน **HttpOnly cookie** และ front-end ไม่ต้องแตะ token
- front-end และ API ต้องอยู่ **origin เดียวกัน**: ตอนพัฒนาใช้ Angular `proxy.conf.json` ส่ง `/api` ไป `localhost:3000` ส่วนบน server ใช้ reverse proxy จึง**ไม่ต้องตั้ง CORS**
- **กันบันทึกผิดบัญชี (D27):** `authInterceptor` ส่ง `X-Session-User: <userId>:<role>` ของบัญชีที่แท็บจำไว้ (ห้ามถาม server ใหม่ก่อนส่ง) และ `requireSameSession` ตอบ 409 `SESSION_CHANGED` ถ้าไม่ตรงกับ session (`GET`/`HEAD` ไม่ส่งได้ การบันทึกต้องส่งเสมอ) · ใช้เทียบเท่านั้น **ห้ามใช้ให้สิทธิ์** · route ใหม่ที่บันทึกข้อมูลและ router ย่อยต้องอยู่ใต้ `r.use(requireSameSession)` (router ย่อยต้องเพิ่มใน `session-guard.test.ts` ด้วย) · เมื่อไม่มีผู้ใช้หรือ session เปลี่ยน `App` ปิดทุก dialog เพื่อไม่ให้บัญชีถัดไปบันทึกงานที่ค้าง และ front-end ต้องเรียก API ที่บันทึกข้อมูลผ่าน `HttpClient` · วิธีล็อกอิน/ล็อกเอาต์ใหม่ต้องแจ้งแท็บอื่นผ่าน `AuthService` (`BroadcastChannel`) · error middleware ต้องอ่าน body ที่เหลือทิ้งก่อนตอบ ไม่งั้นการอัปโหลดไฟล์ใหญ่ที่ถูกปฏิเสธอาจได้ connection reset แทน error

### Frontend (`frontend/src/app/`)
- `core/auth`: `AuthService` (เก็บ `user` เป็น signal และโหลดจาก `/auth/me` ตอนเปิดแอปผ่าน `provideAppInitializer`), `authGuard` (ตรวจ `route.data.roles`) และ `authInterceptor` (redirect ไป `/login` เมื่อได้ 401) ส่วน `core/layout` เก็บ shell
- `shared/`: components, models และ utils ที่ใช้มากกว่า 1 feature
- `features/<name>/`: component และ service ของแต่ละ feature (auth, dashboard, materials, inventory, settings, errors)
- ทุกหน้าใช้ `loadComponent` (lazy load), `OnPush` และ control flow แบบใหม่ (`@if`, `@for`)
- ไม่มี global cache: แต่ละหน้าโหลดข้อมูลใหม่ตอนเปิด **ห้ามเพิ่ม TanStack Query, NgRx หรือ chart library** ถ้าไม่ได้คุยกันก่อน
- Forms ใช้ Reactive Forms ส่วน error จาก server ประเภท `VALIDATION_ERROR` ให้ map `details` ไปที่ control ด้วย `setErrors({ server })`

### Backend (`backend/src/`)
Layered architecture: `routes → middlewares → controllers → services → Prisma`
- controllers รับ request และ map response เท่านั้น ไม่มี business logic
- services เก็บ business logic และ DB transaction ทั้งหมด
- controllers ตรวจ input ด้วย Zod schema ใน `dtos/index.ts` (`schema.parse(req.body)`) และ `ZodError` จะถูกแปลงเป็น `VALIDATION_ERROR` พร้อม `details[].field` (เช่น `items.0.quantity`) ใน error middleware
- error ให้ throw `AppError(status, code, message)` (`utils/app-error.ts`) แล้วให้ `error.middleware.ts` แปลงเป็น response (รายการ code อยู่ในสเปก §4.2)
- Prisma schema อยู่ที่ `backend/prisma/schema.prisma`

## Domain model

`User` (`username` ใช้ login ไม่ใช่ email · ไม่สนตัวพิมพ์เล็กใหญ่ · role: ADMIN | STAFF | USER, `isActive` · D34: `email`/`phone`/`staffNo`/`departmentId` ไม่บังคับ ADMIN แก้ได้ ใช้ค่าที่บัญชี ไม่ใช่ที่ใบสมัคร), `Department` (MAIN/SUB, อาคาร/ชั้นประจำใช้เติมตอนเบิก), `Building`, `StorageLocation` (หน่วยงาน/อาคาร/สถานที่: ลบได้เฉพาะที่ไม่เคยถูกใช้ ไม่งั้นปิดใช้งาน D22), `MaterialUnit` (S/N ของวัสดุ `SERIAL`, status IN_STOCK/ISSUED/VOID, `isTempSerial`, `storageLocationId` = ห้องที่ชิ้นอยู่จริง D23), `UnitMove` + `UnitMoveItem` (D23: ย้ายชิ้นไปห้องอื่น เลขที่ `MOV-YYYYMMDD-NNN`, `source` MOVE/RETURN, ห้องต้นทางต่อชิ้น · append-only), `TransactionUnit` (S/N ไหนอยู่ในรายการไหน + remark), `Category` (`codePrefix` = รหัสขึ้นต้น SKU D23), `Material` (`code` = **SKU** unique · สร้างใหม่ระบบรันเลข `<prefix>-NNN` จากหมวด · วัสดุใหม่เป็น `SERIAL` เสมอ ชิ้นที่ไม่มี S/N ได้ TEMP, `currentQuantity`, `minStock`, `storageLocationId` = ที่เก็บประจำ ใช้เป็นค่าเริ่มต้นตอนรับเข้า, `discontinued` = เลิกสั่งซื้อ D30 · ไม่มีสถานะเปิด/ปิดใช้งาน (D16)), `StockTransaction` (type IN/OUT, `referenceNo` unique เช่น `TXN-20260927-001`, `reversalOfId` ใช้ยกเลิกรายการ, `returnOfId` รายการรับคืนชี้ใบเบิกเดิม D18), `StockTransactionItem` (quantity, `unitPrice` Decimal(10,2) ใช้เฉพาะ IN), `ReferenceCounter` (ตัวนับเลขอ้างอิงรายวัน, คำขอใช้ key `REQ-YYYYMMDD`), `SignupRequest` (คำขอสมัครสมาชิก D31: PENDING/APPROVED/REJECTED, เลข พวช. = `staffNo`, แถวใน `users` เกิดตอน ADMIN ยืนยันเท่านั้น), `PasswordResetRequest` (ลืมรหัสผ่าน D34: PENDING/ISSUED/USED/REJECTED/CANCELLED, เปิดได้ 1 ใบต่อบัญชี, เก็บแค่ hash ของลิงก์), `WithdrawalRequest` (คำขอเบิก D17: status PENDING/APPROVED/REJECTED/CANCELLED, ลายเซ็นผู้เบิก/ผู้อนุมัติเป็น PNG data URL, D25: `signedByProxy` = ลายเซ็นผู้เบิกเป็นของ `createdBy`, `receiverSignature`/`receivedAt`/`receivedById` = ผู้เบิกเซ็นรับภายหลังและบัญชีที่เปิดให้เซ็น, `transactionId` ของรายการ OUT ที่อนุมัติแล้ว) + `WithdrawalRequestItem` (`quantity`, `approvedQuantity`), `DeletionLog` (D19: ผู้ลบ, เหตุผล, เลขที่ที่ถูกลบ, `snapshot` JSON · append-only), `DeletionRestore` (กู้คืนจาก log: ผู้กู้, เหตุผล · 1 ต่อ log), `PurchaseProposal` (D24: เสนอซื้อวัสดุที่ยังไม่มีในรายการ ผูกปีงบ · D36: `purpose` = เหตุผลที่ขอซื้อ API บังคับ แต่แถวก่อน D36 เป็น null · status PENDING/APPROVED/REJECTED · แก้/ลบได้เฉพาะ PENDING · D29: `deletedAt` = ถูกลบ) + `PurchaseProposalImage` (JPEG 800×800 bytea) + `PurchaseProposalDecision` (ประวัติการตัดสินของ ADMIN, append-only) + `PurchaseProposalLog` (D29: UPDATED/DELETED/RESTORED, ผู้ทำ, ค่าเดิม → ค่าใหม่, รูปเดิม · append-only), `MaterialImage` (D20: รูปวัสดุ 1 ต่อ 1, JPEG 800×800 ที่เบราว์เซอร์ย่อแล้ว เก็บ bytea · response วัสดุส่งแค่ `imageUpdatedAt`), `Material.shopUrl` (D33: ลิงก์ตัวอย่างเว็บที่ขาย ไม่ใช่ที่มาของราคา), `LinkCheck` (D33: ผลตรวจล่าสุด 1 แถวต่อลิงก์ ใช้ร่วมกันทุกรายการ, `PENDING` = อยู่ในคิว) + `LinkHost` (เว้นระยะและช่วงพักต่อเว็บ) ดู schema เต็มในสเปก §3

## Roles

| | ADMIN | STAFF | USER |
|---|:-:|:-:|:-:|
| ดูวัสดุ | ✅ | ✅ | ✅ |
| เพิ่มวัสดุ | ✅ | ✅ | ❌ |
| แก้ไขวัสดุ / หมวดหมู่ / ผู้ใช้ | ✅ | ❌ | ❌ |
| ยืนยัน / ไม่ยืนยันคำขอสมัครสมาชิก (D31) · ออกลิงก์ตั้งรหัสผ่าน (D34) | ✅ | ❌ | ❌ |
| รับเข้า (IN) | ✅ | ✅ | ❌ |
| ขอเบิก (ตะกร้า + เซ็น, D21) | ✅ | ✅ | ✅ |
| อนุมัติ / ไม่อนุมัติคำขอเบิก | ✅ รวมของตัวเอง | ไม่ใช่ของตัวเอง | ❌ |
| เซ็นรับของใบเซ็นแทน (D25) | ทุกใบ | ทุกใบ | เฉพาะใบที่ตัวเองเป็นผู้เบิก |
| รับคืน (D18) | ✅ | ✅ | ❌ |
| ย้ายที่เก็บ / ดูประวัติการย้าย (D23) | ✅ | ✅ | ❌ |
| เสนอซื้อวัสดุใหม่ / แก้-ลบที่รอพิจารณา (D24) / ดู log และกู้คืน (D29) | ✅ | ✅ | ❌ |
| อนุมัติ / ไม่อนุมัติ / เปลี่ยนผลการเสนอซื้อ (D24, เปลี่ยนผลต้องมีเหตุผล) | ✅ | ❌ | ❌ |
| ยกเลิกรายการ | ✅ | ❌ | ❌ |
| ลบวัสดุทดสอบ / ดูประวัติการลบวัสดุ / กู้คืน (D19) | ✅ | ❌ | ❌ |
| ใส่ / เปลี่ยน / ลบรูปวัสดุ (D20) | ✅ | ✅ | ❌ |
| ใส่ / แก้ / ลบลิงก์ตัวอย่างของวัสดุ · กดตรวจสอบลิงก์ (D33) | ✅ | ✅ | ❌ |
| ดูสรุปลิงก์วัสดุ · ตรวจลิงก์ทั้งหมด (D35) | ✅ | ✅ | ❌ |
| ดูประวัติ | ทั้งหมด | ทั้งหมด | ของตัวเอง |
| Dashboard | ✅ | ✅ | ❌ |

แก้สิทธิ์ของ role ใด ต้องแก้คำอธิบายที่ ADMIN เห็นใน `frontend/src/app/shared/components/role-help.ts` ด้วย

DB ใช้ snake_case (`@map`) ส่วนโค้ดใช้ camelCase

## API conventions

- Success: `{ "success": true, "data": ..., "meta": { page, limit, total, totalPages } }` (`meta` มีเฉพาะ endpoint ที่แบ่งหน้า)
- Error: `{ "success": false, "error": { "code": "INSUFFICIENT_STOCK", "message": "..." } }`
- `code` เป็น UPPER_SNAKE สำหรับให้โปรแกรมอ่าน ส่วน `message` ใช้แสดงผู้ใช้ (ภาษาไทยได้)

- สร้างข้อมูลสำเร็จตอบ `201` ส่วน `limit` ค่าเริ่มต้น 20 สูงสุด 100
- ตาราง endpoint ทั้งหมดอยู่ในสเปก §4.3 (auth, users, categories, materials, inventory รวม reverse, dashboard 4 ตัว)
- สต็อกต่ำเป็น filter `GET /materials?lowStock=true` ไม่มี endpoint `/materials/low-stock` แล้ว

## Business rules (ห้ามละเมิด)

- **ทำรายการสต็อกต้องทำครบในครั้งเดียว:** header, items และการปรับ `currentQuantity` ต้องอยู่ใน `prisma.$transaction` เดียวกัน ถ้าพลาดต้อง rollback ทั้งหมด
- **สต็อกห้ามติดลบ:** รายการ OUT ที่เกินยอดคงเหลือต้องถูกปฏิเสธด้วย 400 `INSUFFICIENT_STOCK` ต้องตรวจที่ back-end เสมอ การตรวจฝั่ง front-end มีไว้เพื่อ UX เท่านั้น
- **สต็อกต่ำ** คือ `currentQuantity <= minStock` ใช้เงื่อนไขนี้ทั้ง badge สีแดง, filter `lowStock=true` และ dashboard · **D30:** วัสดุ `discontinued` (เลิกสั่งซื้อ) ไม่นับเป็นสต็อกต่ำ/หมดสต็อกทุกจุด (badge, filter, dashboard, รายการควรสั่งซื้อ) แต่ยังอยู่ในรายการ
- ห้ามแก้ `currentQuantity` ตรงๆ ผ่าน `PUT /materials/:id` ยอดต้องเปลี่ยนผ่าน transaction เท่านั้นเพื่อให้มีประวัติ
- **OUT ต้องหักแบบมีเงื่อนไข** (`updateMany where currentQuantity >= qty` แล้วเช็ก `count`) ห้ามอ่านยอดก่อนแล้วค่อย `increment` เพราะเกิด race condition ได้ และ DB มี `CHECK (current_quantity >= 0)` เป็นด่านสุดท้าย
- `quantity` ต้องเป็นจำนวนเต็มบวก และห้ามมีวัสดุซ้ำในรายการเดียว
- **ห้ามลบหรือแก้รายการรับ-จ่ายเดิม** ให้แก้ด้วยรายการกลับ (reversal) โดย ADMIN เท่านั้น · ข้อยกเว้น (D19): ADMIN ลบวัสดุทดสอบพร้อมรายการ/คำขอที่มีแค่วัสดุนั้น (`DELETE /materials/:id`) ต้องเขียน `deletion_logs` พร้อมสำเนาใน `$transaction` เดียวกัน และ log ห้ามแก้/ลบ · กู้คืนจาก log ได้ครั้งเดียว (`POST /deletion-logs/:id/restore`, บันทึกใน `deletion_restores`) · ข้อยกเว้น (D14): ADMIN เติมหน่วยงานที่เบิก/ที่ใช้ของรายการเบิกได้ **เฉพาะช่องที่ยังว่าง** (`PATCH /inventory/transactions/:id/departments`) ไม่กระทบยอดสต็อก
- dashboard ไม่นับรายการที่ถูกยกเลิกแล้ว · วัสดุไม่มีการปิดใช้งาน (D16: เลิกใช้ ACTIVE/INACTIVE ตั้งแต่ 2026-10-26)
- ผู้ใช้ห้ามลบ ใช้ `isActive = false` แทน · ข้อยกเว้น (D32): ADMIN ลบบัญชีที่ไม่มีอะไรอ้างถึงเลยได้ (`DELETE /users/:id`) ต้องล็อกแถว ตรวจ `UNUSED` ใน `user.service.ts` และเขียน `user_deletion_logs` (append-only) ใน `$transaction` เดียวกัน · เพิ่ม relation ใหม่ไปที่ `User` ต้องเพิ่มใน `UNUSED` ด้วย (มี test ตรวจ)
- **สมัครสมาชิก (D31):** endpoint บันทึกข้อมูลที่ไม่ต้องมี session มีแค่ล็อกอิน/ล็อกเอาต์, `POST /auth/signup` และสองตัวของ D34 · สมัครสร้างได้แค่คำขอ ห้ามสร้าง `users` หรือรับ `role` จากผู้สมัคร · ตัดสินแบบมีเงื่อนไข (`updateMany where status = PENDING`) และสร้างบัญชีใน `$transaction` เดียวกัน
- **รหัสผ่าน (D34):** เปลี่ยนรหัสผ่านผ่าน `setPassword` (`user.service.ts`) เท่านั้น เพราะเพิ่ม `users.session_version` ให้ทุก session เดิมหลุด และปิดลิงก์ที่ค้าง · token ของลิงก์แสดงครั้งเดียว ห้ามเก็บหรือ log · `/auth/forgot-password` ห้ามบอกว่ามีบัญชีหรือไม่ · บัญชี ADMIN ใช้ลิงก์ไม่ได้ · แก้อีเมลต้องผ่าน `updateUser` (เขียน `user_email_logs` และยกเลิกลิงก์ที่ส่งไปแล้วใน `$transaction` เดียวกัน) · `recoverAdmin` ใช้จาก `tools/reset-admin.ts` บนเซิร์ฟเวอร์เท่านั้น ห้ามทำเป็น route
- **วัสดุ `SERIAL`:** `currentQuantity` = จำนวน `MaterialUnit` ที่ `IN_STOCK` เสมอ อัปเดตใน DB transaction เดียวกัน · เปลี่ยนสถานะชิ้นแบบมีเงื่อนไข (`updateMany where status = ...` แล้วเช็ก `count`) · S/N ไม่ซ้ำแบบไม่สนตัวพิมพ์ (`DUPLICATE_SERIAL`) · เปลี่ยน `trackingType` ไม่ได้หลังมีรายการ
- **เบิก = คำขอ + อนุมัติ (D17):** ผู้เบิกเซ็นส่งคำขอ (`/inventory/requests`) ยังไม่ตัดสต็อก · STAFF ที่ไม่ใช่ผู้ส่งและไม่ใช่ผู้เบิก หรือ ADMIN คนใดก็ได้ (รวมคำขอของตัวเอง, 2026-12-03) อนุมัติพร้อมเซ็น · เปลี่ยนสถานะแบบมีเงื่อนไข (`updateMany where status = PENDING`) และ `applyTransaction(..., tx)` ใน `$transaction` เดียวกัน ถ้าสต็อกไม่พอคำขอยังรออยู่ · `POST /inventory/transactions` รับเฉพาะ IN · หน้าเว็บ (D21): หยิบวัสดุใส่ตะกร้าจากหน้ารายละเอียดวัสดุ แล้วส่งที่ `/cart` (ตะกร้าอยู่ใน memory ล้างเมื่อปิด/รีเฟรช/เปลี่ยนผู้ใช้) · รับเข้าที่ `/inventory/receive` (ADMIN/STAFF, เลือกจากการ์ดรูป)
- **เซ็นแทน + เซ็นรับ (D25):** เบิกให้คนอื่นต้องส่ง `signedByProxy` (ชื่อที่พิมพ์เองนับเป็นคนอื่นเสมอ) · ชื่อใต้ลายเซ็นต้องเป็นคนที่เซ็นจริง · ใบเซ็นแทนที่อนุมัติแล้วให้ผู้เบิกเซ็นรับได้ครั้งเดียว (`POST /inventory/requests/:id/receive`) โดยล็อกรายการ OUT (`FOR UPDATE`) แล้วอัปเดตแบบมีเงื่อนไข · ห้ามแก้/ลบลายเซ็นรับ · เซ็นรับไม่กระทบสต็อกหรือ `status` · รายการที่ยกเลิกแล้วเซ็นรับไม่ได้ · USER ต้องเป็นผู้เบิกเอง ห้ามใช้สิทธิ์การมองเห็นแทน · ห้ามส่งลายเซ็นใน list/detail
- **รับคืน (D18):** STAFF/ADMIN บันทึก `IN` ที่มี `returnOfId` ผ่าน `applyTransaction(..., tx)` หลังล็อกแถวใบเบิกเดิม (`FOR UPDATE`) · ยอดคืนรวมห้ามเกินที่เบิก, S/N ต้องอยู่ในใบเบิกนั้นและยังไม่คืน · ใบเบิกที่มีรับคืนห้ามยกเลิก (409 `HAS_RETURNS`) · ยกเลิกรับคืนแล้ว S/N กลับเป็น ISSUED · Dashboard ใช้ยอดสุทธิ (`NET_QTY`)
- **เบิก (OUT):** ต้องมีหน่วยงานที่เบิกและหน่วยงานที่ใช้ (ทั้งสองช่องเลือกได้ทั้ง MAIN และ SUB ตั้งแต่ 2026-10-25) · USER เป็นผู้เบิกเอง ส่วน ADMIN/STAFF เลือกผู้ใช้หรือพิมพ์ชื่อ (`requesterName` เก็บเสมอ)
- **ย้ายที่เก็บ (D23):** ผู้ใช้ติ๊กเลือกชิ้นเองเสมอ (ระบบไม่หยิบให้) · เฉพาะชิ้น `IN_STOCK` ล็อกแถว (`FOR UPDATE`) แล้วย้ายทั้งชุดหรือไม่เลย · ทุกครั้งที่ชิ้นเปลี่ยนห้องต้องมีแถวใน `unit_moves` (รวมรับคืนที่เลือกห้องใหม่) · การย้ายไม่แตะ `currentQuantity`
- **เสนอซื้อ (D29):** ห้ามลบแถวจริง การลบ = ตั้ง `deletedAt` และทุก query ต้องกรอง `deletedAt: null` (ยกเว้นรูป, log และกู้คืน) · แก้/ลบ/กู้คืนต้องล็อกแถว (`FOR UPDATE`) และเขียน `purchase_proposal_logs` ใน `$transaction` เดียวกัน · การแก้ต้องส่ง `updatedAt` ที่เห็น ถ้าไม่ตรงได้ 409 `PROPOSAL_CHANGED` · เพิ่มฟิลด์ใหม่ต้องเพิ่มใน `LOGGED_FIELDS` และ `PROPOSAL_FIELD_LABELS` ด้วย · **ห้ามใช้โค้ดก่อน D29 กับ DB ที่ migrate แล้ว** (อาจลบรายการจริงโดยไม่มี log)
- **ตรวจสอบลิงก์ (D33):** ห้ามให้เซิร์ฟเวอร์เปิดลิงก์ที่ผู้ใช้ใส่โดยไม่ผ่าน `fetchLink` (`utils/link-fetch.ts` กันลิงก์ที่ชี้เข้าระบบภายใน ตรวจ IP ในการเชื่อมต่อเดียวกันและทุก redirect) · ห้ามปลอม User-Agent หรือหลบระบบกันบอท · ระยะรอนับที่เซิร์ฟเวอร์: ลิงก์เดิม 24 ชม. (ลิงก์เสีย/เว็บไม่ตอบ 1 ชม.), เว็บเดียวกันห่าง 1 นาที, ได้ 429 หยุดทั้งเว็บอย่างน้อย 24 ชม. · การเข้าคิวเกิดหลัง commit และห้ามทำให้การบันทึกล้มเหลว (`queueAfterSave`) · worker เริ่มจาก `server.ts` เท่านั้น (test จึงไม่ออกอินเทอร์เน็ต) และรองรับ BE 1 process ต่อ DB · ไม่ใส่ `shopUrl` ใน `materialFields` เพราะฟอร์มแก้ไขจะล้างลิงก์
- **Import:** นำเข้าครั้งแรกได้เฉพาะตอนระบบยังไม่มีวัสดุ · ของซื้อใหม่นำเข้าผ่านหน้ารับเข้า (ADMIN) ซึ่งใช้ `applyTransaction` ตัวเดียวกับหน้าเว็บ

## Pending decisions (ต้องถามผู้ใช้ก่อนเขียนส่วนที่เกี่ยวข้อง)

ดู `docs/status.md` §1 · Admin คนแรก username `Admin` รหัสผ่านอยู่ใน `backend/.env` เท่านั้น ห้ามใส่ในโค้ดหรือเอกสาร (S1) · seed สร้างแค่ Admin ส่วนหมวดหมู่/หน่วยงาน/อาคาร/สถานที่มาจาก import · `docs/IT_Inventory.xlsx` เป็นข้อมูลจริง ห้ามใช้ใน test อัตโนมัติ (test สร้างไฟล์ตัวอย่างเอง) · จำนวนเป็นจำนวนเต็มเสมอ (D5) · ADMIN แก้ SKU (`code`) วัสดุได้ถ้าไม่ซ้ำ (D6) · หน้าจอเรียก `code` ว่า "SKU" เสมอ (ไม่ใช่ S/N)

**ลำดับงาน:** Part 1 = Angular FE ที่รันด้วย mock API (interceptor ตอบตามสเปก §4.3 ห้ามคิดรูปแบบ API ขึ้นเอง) ส่วน Part 2 = BE จริงแล้วปิด mock รายละเอียดอยู่ใน `docs/status.md`

Secrets อยู่ใน `.env` เท่านั้น ห้าม commit `.env` ให้ commit แค่ `.env.example`

## Conventions

- TypeScript strict ทั้งสองฝั่ง ห้ามใช้ `any` ถ้าไม่จำเป็นจริงๆ
- ข้อความที่ผู้ใช้เห็นเป็นภาษาไทย ส่วนโค้ด ชื่อตัวแปร และ commit message เป็นภาษาอังกฤษ
- Branch: `feat/...`, `fix/...`, `chore/...` แตกจาก `develop` แล้ว merge กลับเข้า `develop` ส่วน `main` รับ merge จาก `develop` เมื่อพร้อมปล่อยเท่านั้น ห้าม commit ตรงไปที่ `main` หรือ `develop`

## Commands

Frontend (รันใน `frontend/`):
- `npm start`: dev server ที่ http://localhost:4200 (ในโหมด mock มีบัญชีทดสอบ username `admin` / `staff` / `user` รหัสผ่าน `password123`)
- `npm run build`: production build
- `npm test -- --watch=false`: Vitest (test ของ mock API)
- mock ไม่รองรับวัสดุ `SERIAL` และ import (ตอบ 400 ให้ใช้ back-end จริง)
- ไฟล์ component ใช้รูปแบบ Angular 20+ (`login-page.ts` คลาส `LoginPage` ไม่มี suffix `.component`)

Backend (รันใน `backend/`, ต้องเปิด Docker Desktop):
- `npm run db:up`: เปิด PostgreSQL · `npm run dev`: API ที่ http://localhost:3000/api/v1
- `npm test`: Vitest + Supertest กับ DB แยก `inventory_test` (ห้ามชี้ test ไปที่ DB จริง)
- `npm run typecheck`, `npm run db:migrate` (`migrate dev` ใช้ตอนสร้าง migration เท่านั้น), `npm run db:seed`, `npm run db:studio`
- **เวลาใน DB (D28):** ทุกคอลัมน์วันเวลาเป็น `timestamptz` และเก็บเวลาจริง ถ้าเพิ่มคอลัมน์ DateTime ใหม่ต้องใส่ `@db.Timestamptz(3)` · adapter ส่งเวลา UTC โดยไม่มี offset **ทุก client ที่ใช้ `PrismaPg` (รวม script) ต้องตั้ง `options: '-c TimeZone=UTC'`** และห้ามตั้ง timezone อื่นใน `DATABASE_URL` · SQL ที่แบ่งวัน/เดือน/ปีต้องใช้ `AT TIME ZONE 'Asia/Bangkok'` · BE ไม่เปิดถ้ายังไม่ได้รัน migration `20261201120000_fix_stored_times` หรือ timezone ไม่ใช่ UTC (`assertDatabaseReady`) · migrate ก่อนเปิด BE, seed หรือ script เสมอ DB ที่มีข้อมูลอยู่แล้วต้องทำตามข้อ 7–8 ใน `docs/superpowers/specs/2026-12-01-db-time-zone-design.md` และใช้ `npx prisma migrate deploy` · **ห้ามใช้โค้ดก่อน D28 กับ DB ที่ migrate แล้ว** · ข้อยกเว้นที่ให้แก้เวลาของรายการเดิมและ log ใช้ได้กับ migration นี้เท่านั้น
- `prisma migrate reset` ต้องได้รับอนุญาตจากผู้ใช้ก่อนเสมอ
