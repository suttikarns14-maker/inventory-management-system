# Full-stack Implementation Design Specification v2.1

**Project:** ระบบฐานข้อมูลคลังวัสดุ (Inventory Management System)
**Architecture:** Decoupled Front-end / Back-end (REST, JSON)
**Stack:** Angular + TypeScript (FE) · Node.js 24 + TypeScript + Express 5 + Prisma + Zod (BE) · PostgreSQL 16 บน Docker
**Supersedes:** Design Spec v2.0.0. ปรับตาม User Stories ใน SRS, การตัดสินใจของเจ้าของโปรเจกต์ และผลตรวจใน [spec-review.md](spec-review.md)

---

## 0. สรุปการเปลี่ยนแปลงจาก v2.0.0

| หัวข้อ | v2.0.0 | v2.1 | อ้างอิง |
|---|---|---|---|
| สิทธิ์ | ADMIN/STAFF บางส่วน ไม่ได้กำหนด USER | กำหนดครบทุก role (§1) | M2, M8 |
| Dashboard | KPI มูลค่าคลังรวม | วัสดุที่ควรสั่งซื้อ, วัสดุที่เบิกมากที่สุด, วัสดุที่ไม่เคยเบิก (§6) | M7 |
| ตัดสต็อก | อ่านยอดแล้วค่อย increment (race condition) | หักแบบมีเงื่อนไขในคำสั่งเดียว + DB `CHECK` (§5.1) | C1 |
| Validation ของจำนวน | ไม่มี | ต้องเป็นจำนวนเต็มบวก และห้ามวัสดุซ้ำในรายการเดียว (§4.4) | C2, C3 |
| `referenceNo` | ไม่ได้ระบุวิธีสร้าง | ตัวนับรายวันใน DB ตามเวลา Asia/Bangkok (§5.2) | C4 |
| แก้รายการผิด | ไม่มี | รายการกลับ (reversal) โดย ADMIN (§5.3) | M6 |
| Endpoint | ไม่มี users, categories, logout | เพิ่มครบ (§4.3) | M5 |
| `/materials/low-stock` | endpoint แยก | ใช้ filter `?lowStock=true` แทน | ลดจำนวน endpoint |
| Error | `AppError(status, message)` | `AppError(status, code, message)` + รายการ code กลาง (§4.2) | M4 |
| Schema | `status` เป็น String, index `code` ซ้ำ, default role STAFF | enum, ลบ index ซ้ำ, default role USER, `isActive` (§3) | m3, m4, M8 |
| สร้างรายการสำเร็จ | 200 OK | 201 Created | m6 |
| Secrets | hardcode ใน compose | `.env` (§9) | C7 |
| Frontend | React / Next.js / Vite + TanStack Query + Zustand | **Angular** + Signals + Reactive Forms + Angular Material (§8) | M1 |
| Login | email + password | **username** (ข้อความธรรมดา ไม่ต้องเป็น email) + password (§2, §3) | D8 |
| Token | localStorage หรือ cookie | **HttpOnly cookie** + origin เดียวผ่าน proxy (§7) | C6, M12 |

---

## 1. Roles & Permissions

| การกระทำ | ADMIN | STAFF | USER |
|---|:-:|:-:|:-:|
| Login / Logout / ดูข้อมูลตัวเอง | ✅ | ✅ | ✅ |
| ดูและค้นหารายการวัสดุ | ✅ | ✅ | ✅ |
| **เพิ่ม**วัสดุ | ✅ | ✅ | ❌ |
| **แก้ไข**วัสดุ | ✅ | ❌ | ❌ |
| ดูหมวดหมู่ | ✅ | ✅ | ✅ |
| เพิ่ม/แก้ไขหมวดหมู่ | ✅ | ❌ | ❌ |
| บันทึก**รับเข้า** (IN) | ✅ | ✅ | ❌ |
| บันทึก**เบิกจ่าย** (OUT) | ✅ | ✅ | ✅ |
| ยกเลิกรายการ (reversal) | ✅ | ❌ | ❌ |
| ดูประวัติรับ-จ่าย | ทั้งหมด | ทั้งหมด | **เฉพาะของตัวเอง** |
| Dashboard | ✅ | ✅ | ❌ |
| จัดการผู้ใช้ | ✅ | ❌ | ❌ |

- สิทธิ์ต้องบังคับที่ **back-end** เสมอ ส่วน front-end ซ่อนเมนูและปุ่มเพื่อ UX เท่านั้น
- หลัง login: USER ไปที่ `/inventory/transactions` ส่วน ADMIN และ STAFF ไปที่ `/dashboard`
- STAFF เห็น Dashboard ได้ เพราะเป็นผู้ดูแลการสั่งซื้อ (D3)

---

## 2. User Stories (ฉบับปรับปรุง)

> 🆕 = story ใหม่ที่ SRS เดิมไม่มี แต่หน้าเว็บใน Sitemap ต้องใช้ · ✏️ = แก้ไขจาก SRS เดิม

### Epic 0: การเข้าสู่ระบบและผู้ใช้งาน

**🆕 US-0.1 เข้าสู่ระบบ / ออกจากระบบ** (ทุก role)
- Login ด้วย **username** + password โดย username ไม่ต้องเป็น email (เช่น `Admin`) และตัวพิมพ์เล็กใหญ่ไม่มีผล ส่วนรหัสผ่านต้องตรงทุกตัว
- ถ้าผิดตอบ 401 `INVALID_CREDENTIALS` โดยไม่บอกว่าผิดที่ username หรือรหัสผ่าน
- บัญชีที่ถูกปิด (`isActive = false`) login ไม่ได้ ตอบ 403 `USER_INACTIVE`
- จำกัดการ login ผิดไว้ที่ 5 ครั้ง / 15 นาที / IP
- Token หมดอายุหรือไม่ถูกต้อง ให้กลับไปหน้า `/login` เข้าหน้าที่ไม่มีสิทธิ์ ให้ไปหน้า `/403`

**🆕 US-0.2 จัดการบัญชีผู้ใช้** (ADMIN) ที่หน้า `/settings/users`
- ดูรายชื่อ, เพิ่มผู้ใช้, แก้ชื่อหรือ role, ปิด/เปิดใช้งาน และตั้งรหัสผ่านใหม่
- **username:** 3-50 ตัวอักษร ใช้ได้เฉพาะ `A-Z a-z 0-9 . _ -` ห้ามซ้ำกัน (ไม่สนตัวพิมพ์เล็กใหญ่) และ**เปลี่ยนภายหลังไม่ได้**
- **รหัสผ่าน (2026-12-17):** รหัสใหม่ (เพิ่มผู้ใช้และตั้งรหัสใหม่) อย่างน้อย 8 ตัวอักษร และต้องมีตัวพิมพ์เล็ก ตัวพิมพ์ใหญ่ ตัวเลข และอักขระพิเศษ (ASCII เช่น `! @ # $ % -`) · รหัสเดิมที่ไม่ผ่านกฎยังล็อกอินได้
- **ตั้งรหัสผ่านใหม่ / เปลี่ยนรหัสผ่านตัวเอง (2026-12-17):** ADMIN ตั้งให้ผู้อื่นที่หน้าจัดการผู้ใช้ (`PUT /users/:id/password`) · ทุก role เปลี่ยนรหัสของตัวเองจากเมนูชื่อผู้ใช้มุมขวาบน (`PUT /auth/password` รหัสใหม่ต้องไม่ซ้ำรหัสปัจจุบัน) · ทั้งสองแบบต้องกรอกรหัสผ่านปัจจุบัน**ของคนที่ล็อกอินอยู่** และกรอกรหัสใหม่ 2 ครั้ง (ช่องยืนยันตรวจที่หน้าเว็บ) · ส่ง `{ currentPassword, password }` ถ้ารหัสปัจจุบันผิดตอบ 400 `VALIDATION_ERROR` ที่ field `currentPassword` · ทำไม่สำเร็จ 5 ครั้งใน 15 นาทีต่อ IP ได้ 429 `TOO_MANY_REQUESTS` · session ที่ล็อกอินอยู่ (รวมเครื่องอื่น) ไม่ถูกออกจากระบบ
- **ลบได้เฉพาะบัญชีที่ไม่เคยมีรายการใดเลย (D32, 2026-12-21)** บัญชีอื่นให้ปิดใช้งาน เพราะประวัติต้องอ้างถึงผู้ทำรายการได้เสมอ · ลบบัญชีตัวเองไม่ได้ · `GET /users` ส่ง `deletable` มาให้แสดงปุ่ม
- ADMIN ห้ามลด role หรือปิดบัญชีของตัวเอง เพื่อกันไม่ให้ระบบเหลือแต่คนที่ไม่มี ADMIN
- Admin คนแรกสร้างจาก seed script

**🆕 US-0.3 สมัครสมาชิกเอง (D31, 2026-12-21)** ที่หน้า `/signup` (ลิงก์จาก `/login`)
- กรอกทุกช่อง: ชื่อ-นามสกุล, เลข พวช. (`staffNo`, ตัวเลข 0-9 เท่านั้น), หน่วยงาน, เบอร์โทร, อีเมล, ชื่อผู้ใช้, รหัสผ่าน 2 ครั้ง · ผู้สมัครเลือกสิทธิ์เองไม่ได้
- เข้าสู่ระบบได้หลัง ADMIN ยืนยันพร้อมเลือกสิทธิ์ที่แท็บ "รอยืนยัน" ของ `/settings/users` · ไม่ยืนยันต้องมีเหตุผล ผู้สมัครเห็นเหตุผลตอนล็อกอินและสมัครใหม่ได้
- ออกแบบ: `docs/superpowers/specs/2026-12-21-member-signup-design.md`

### Epic 1: การจัดการข้อมูลหลักวัสดุ

**✏️ US-1.1 เพิ่มและจัดการรายการวัสดุ**
- **ทุก role:** ดู ค้นหา (จาก `code` และ `name` ไม่สนตัวพิมพ์เล็กใหญ่) กรองตามหมวดหมู่หรือสต็อกต่ำ เรียงลำดับ และแบ่งหน้า
- **ADMIN, STAFF:** เพิ่มวัสดุได้ `code` ห้ามซ้ำ ถ้าซ้ำตอบ 409 `DUPLICATE_CODE`
- **ADMIN:** แก้ไขวัสดุได้ · **ไม่มีการปิดใช้งานวัสดุแล้ว** (D16 (2026-10-26) เลิกใช้ `ACTIVE` / `INACTIVE` เพราะผู้ใช้สับสน) วัสดุที่ผิดหรือซ้ำให้แก้ชื่อหรือรหัสแทน
- **ห้าม**กำหนดหรือแก้ `currentQuantity` ในฟอร์มวัสดุ ยอดเริ่มต้นต้องบันทึกผ่านรายการรับเข้า (IN) เพื่อให้มีประวัติ
- Validation: `code`, `name`, `unit` ห้ามว่าง, `categoryId` ต้องมีอยู่จริง, `minStock` เป็นจำนวนเต็ม `>= 0`
- Badge **สีแดง "เตือนสต็อกต่ำ"** เมื่อ `currentQuantity <= minStock` นอกนั้นเป็นสีเขียว · **D30:** วัสดุที่ `discontinued = true` (เลิกสั่งซื้อ) แสดง badge สีเทา "เลิกสั่งซื้อ" แทน และไม่นับเป็นสต็อกต่ำ/หมดสต็อก

**🆕 US-1.2 จัดการหมวดหมู่วัสดุ** (ADMIN) ที่หน้า `/settings/categories`
- เพิ่มหรือแก้ชื่อและคำอธิบาย โดยชื่อห้ามซ้ำ ยังไม่มีการลบ เพราะมีวัสดุอ้างถึงอยู่

### Epic 2: การรับเข้าและเบิกจ่ายวัสดุ

**✏️ US-2.1 รับเข้าและเบิกจ่ายพร้อมตัดสต็อกอัตโนมัติ**
- **IN:** ADMIN, STAFF · **OUT:** ทุก role โดย USER จะเห็นเฉพาะโหมดเบิกจ่าย
- เพิ่มวัสดุได้หลายรายการในครั้งเดียว วัสดุหนึ่งตัวมีได้บรรทัดเดียว และจำนวนต้องเป็นจำนวนเต็มบวก
- **Front-end:** โหมด OUT ถ้าจำนวน > ยอดคงเหลือ ให้แสดงข้อความเตือนสีแดงใต้ช่อง และปิดปุ่ม "ยืนยันรายการ"
- **Back-end:** ตรวจซ้ำเสมอ ถ้าไม่พอตอบ 400 `INSUFFICIENT_STOCK` พร้อมชื่อวัสดุ และ rollback ทั้งรายการ
- สำเร็จแล้วแสดง toast พร้อมเลขอ้างอิง (`TXN-YYYYMMDD-NNN`) และ reset ฟอร์ม
- **ประวัติ (`/inventory/history`):** กรองตามช่วงวันที่, ประเภท, วัสดุ และผู้ทำรายการได้ โดย USER เห็นเฉพาะรายการของตัวเอง

**🆕 US-2.2 ยกเลิกรายการที่บันทึกผิด** (ADMIN)
- **ห้ามลบหรือแก้รายการเดิม** ให้สร้าง "รายการกลับ" ที่มีประเภทตรงข้ามและจำนวนเท่าเดิม แล้วอ้างถึงรายการเดิม โดยต้องระบุเหตุผล
- ยกเลิกรายการเดิมได้ครั้งเดียว และยกเลิกรายการที่เป็นรายการกลับอยู่แล้วไม่ได้
- ถ้ายกเลิกรายการ IN แล้วทำให้สต็อกติดลบ (เพราะเบิกไปแล้ว) ต้องปฏิเสธด้วย `INSUFFICIENT_STOCK`
- ในหน้าประวัติ รายการเดิมจะมีป้าย "ยกเลิกแล้ว" และรายการกลับจะลิงก์ไปหาต้นฉบับ

### Epic 3: Dashboard และการแจ้งเตือน

**✏️ US-3.1 Dashboard ช่วยตัดสินใจสั่งซื้อ** (ADMIN, STAFF)
> **As a** ผู้บริหารคลังหรือหัวหน้างาน **I want to** เห็นว่าวัสดุตัวไหนต้องสั่งซื้อ ตัวไหนใช้มากที่สุด และตัวไหนไม่เคยถูกใช้ **So that** วางแผนสั่งซื้อได้ทันเวลาและไม่ซื้อของที่ไม่ได้ใช้มาเก็บไว้

- **KPI cards:** วัสดุทั้งหมด, ต้องสั่งซื้อ, หมดสต็อก, ไม่เคยเบิก และจำนวนครั้งที่เบิกในเดือนนี้
- **ตาราง "ควรสั่งซื้อ"** เรียงตามความเร่งด่วน แสดงยอดคงเหลือ, จุดสั่งซื้อ, อัตราการใช้ต่อวัน, จำนวนวันที่เหลือโดยประมาณ และ**จำนวนแนะนำให้สั่ง** (สูตรใน §6)
- **อันดับวัสดุที่เบิกมากที่สุด** (Top 10) เลือกช่วงเวลาได้ (30 / 90 / 365 วัน) และสลับการเรียงระหว่าง "จำนวนที่เบิก" กับ "จำนวนครั้งที่เบิก" ได้
- **วัสดุที่ไม่เคยเบิก**: เลือกได้ระหว่าง "ไม่เคยเบิกเลย" หรือ "ไม่ได้เบิกเกิน N วัน" แสดงยอดคงค้างและวันที่เบิกล่าสุด
- ไม่นับรายการที่ถูกยกเลิกแล้ว
- ~~มูลค่าคลังรวม~~: ตัดออกจากขอบเขต

---

## 3. Database Schema (Prisma)

```prisma
datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

generator client {
  provider = "prisma-client-js"
}

enum Role {
  ADMIN
  STAFF
  USER
}

enum TransactionType {
  IN
  OUT
}

model User {
  id                String             @id @default(uuid())
  username          String             @unique
  passwordHash      String             @map("password_hash")
  fullName          String             @map("full_name")
  role              Role               @default(USER)
  isActive          Boolean            @default(true) @map("is_active")
  createdAt         DateTime           @default(now()) @map("created_at")
  updatedAt         DateTime           @updatedAt @map("updated_at")
  stockTransactions StockTransaction[]

  @@map("users")
}

model Category {
  id          String     @id @default(uuid())
  name        String     @unique
  description String?
  materials   Material[]
  createdAt   DateTime   @default(now()) @map("created_at")
  updatedAt   DateTime   @updatedAt @map("updated_at")

  @@map("categories")
}

model Material {
  id               String                 @id @default(uuid())
  code             String                 @unique
  name             String
  categoryId       String                 @map("category_id")
  category         Category               @relation(fields: [categoryId], references: [id])
  unit             String
  currentQuantity  Int                    @default(0) @map("current_quantity")
  minStock         Int                    @default(0) @map("min_stock")
  discontinued     Boolean                @default(false)   // D30: เลิกสั่งซื้อ ยังอยู่ในรายการแต่ไม่แจ้งเตือน
  location         String?
  createdAt        DateTime               @default(now()) @map("created_at")
  updatedAt        DateTime               @updatedAt @map("updated_at")
  transactionItems StockTransactionItem[]

  @@index([categoryId])
  @@index([status])
  @@map("materials")
}

model StockTransaction {
  id           String                 @id @default(uuid())
  type         TransactionType
  referenceNo  String                 @unique @map("reference_no")
  createdById  String                 @map("created_by_id")
  createdBy    User                   @relation(fields: [createdById], references: [id])
  note         String?
  reversalOfId String?                @unique @map("reversal_of_id")
  reversalOf   StockTransaction?      @relation("Reversal", fields: [reversalOfId], references: [id])
  reversedBy   StockTransaction?      @relation("Reversal")
  createdAt    DateTime               @default(now()) @map("created_at")
  items        StockTransactionItem[]

  @@index([type, createdAt])
  @@index([createdById])
  @@map("stock_transactions")
}

model StockTransactionItem {
  id            String           @id @default(uuid())
  transactionId String           @map("transaction_id")
  transaction   StockTransaction @relation(fields: [transactionId], references: [id])
  materialId    String           @map("material_id")
  material      Material         @relation(fields: [materialId], references: [id])
  quantity      Int
  unitPrice     Decimal?         @map("unit_price") @db.Decimal(10, 2)

  @@unique([transactionId, materialId])
  @@index([materialId])
  @@map("stock_transaction_items")
}

model ReferenceCounter {
  date      String @id // YYYYMMDD ตามเวลา Asia/Bangkok
  lastValue Int    @map("last_value")

  @@map("reference_counters")
}
```

**Constraints เพิ่มเติม** ให้ใส่ใน migration SQL เพราะ Prisma schema ไม่รองรับ `CHECK`:

```sql
ALTER TABLE materials
  ADD CONSTRAINT materials_current_quantity_nonneg CHECK (current_quantity >= 0),
  ADD CONSTRAINT materials_min_stock_nonneg        CHECK (min_stock >= 0);
ALTER TABLE stock_transaction_items
  ADD CONSTRAINT items_quantity_positive CHECK (quantity > 0);
-- username ห้ามซ้ำแบบไม่สนตัวพิมพ์เล็กใหญ่ ("Admin" = "admin")
CREATE UNIQUE INDEX users_username_lower_key ON users (lower(username));
```

การค้นหา user ตอน login ใช้ `where: { username: { equals: input, mode: 'insensitive' } }` และเก็บ username ตามที่พิมพ์ไว้ตอนสร้าง

**หมายเหตุ**
- `@@unique([transactionId, materialId])` กันวัสดุซ้ำในรายการเดียวระดับ DB (C3)
- `reversalOfId @unique` ทำให้รายการหนึ่งถูกยกเลิกได้ครั้งเดียว
- ไม่ใช้ `onDelete: Cascade` เพราะรายการรับ-จ่ายจะไม่ถูกลบ
- ทุกคอลัมน์ `DateTime` ใช้ `@db.Timestamptz(3)` **และ** ทุกการเชื่อมต่อผ่าน `PrismaPg` ต้องเป็น UTC (`options: '-c TimeZone=UTC'`) เพราะ adapter ส่งเวลาโดยไม่มี offset ถ้าใช้ `Timestamptz` อย่างเดียว เวลาที่เก็บจะผิดตาม timezone ของ session ([D28](superpowers/specs/2026-12-01-db-time-zone-design.md))
- `unitPrice` เป็น optional ใช้บันทึกราคาตอนรับเข้าไว้อ้างอิงเท่านั้น ไม่ได้ใช้ใน Dashboard และไม่บันทึกในรายการ OUT
- Prisma แปลง `Decimal` เป็น **string** ใน JSON ดังนั้นต้องกำหนด type ฝั่ง front-end ให้ตรงกัน

---

## 4. Back-end

### 4.1 โครงสร้าง (Layered)

**Validation:** controller เรียก `schema.parse()` ของ Zod schema ใน `dtos/index.ts` โดยตรง และ `ZodError` จะถูกแปลงเป็น `VALIDATION_ERROR` ใน error middleware (ไม่มี validate middleware แยก)

**Libraries:** `express` (v5, ส่ง error จาก async handler เข้า error middleware ให้เอง), `@prisma/client` + `prisma` 7 (ต้องใช้ driver adapter `@prisma/adapter-pg` และตั้งค่าใน `prisma.config.ts`), `zod`, `jsonwebtoken`, `cookie-parser`, `bcryptjs`, `helmet`, `express-rate-limit` · **Dev:** `typescript`, `tsx` (รันแบบ watch), `vitest` + `supertest`

```
backend/
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── seed.ts                 # สร้าง ADMIN คนแรก + หมวดหมู่ตัวอย่าง
└── src/
    ├── config/                 # env.ts (ตรวจ env ด้วย Zod), database.ts
    ├── routes/                 # auth, users, categories, materials, inventory, dashboard
    ├── middlewares/            # auth, role, validate, error, rate-limit
    ├── controllers/            # รับ request และ map response เท่านั้น
    ├── services/               # business logic + DB transaction
    ├── dtos/                   # Zod schemas
    ├── utils/                  # app-error.ts, error-codes.ts, reference-no.ts, logger.ts
    └── app.ts
```

### 4.2 Response & Error

```json
{ "success": true, "data": {}, "meta": { "page": 1, "limit": 20, "total": 50, "totalPages": 3 } }
{ "success": false, "error": { "code": "INSUFFICIENT_STOCK", "message": "วัสดุ \"กระดาษ A4\" คงเหลือ 5 รีม ไม่พอเบิก 8 รีม" } }
```

- `meta` มีเฉพาะ endpoint ที่แบ่งหน้า ค่าเริ่มต้น `limit = 20` สูงสุด `100`
- `message` เป็นภาษาไทยสำหรับแสดงผู้ใช้ ส่วน `code` ใช้ให้โปรแกรมตัดสินใจ
- `VALIDATION_ERROR` แนบ `error.details: [{ field, message }]` เพื่อให้ฟอร์มแสดง error ใต้ช่องได้

```ts
// utils/app-error.ts
export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: ErrorCode,
    message: string,
    public readonly details?: { field: string; message: string }[],
  ) {
    super(message);
  }
}
```

| Code | HTTP | ใช้เมื่อ |
|---|---|---|
| `VALIDATION_ERROR` | 400 | input ไม่ผ่าน Zod |
| `INSUFFICIENT_STOCK` | 400 | เบิกเกินยอดคงเหลือ หรือยกเลิก IN แล้วทำให้ยอดติดลบ |
| `INVALID_CREDENTIALS` | 401 | username หรือรหัสผ่านผิด |
| `UNAUTHORIZED` | 401 | ไม่มี token, token ไม่ถูกต้อง หรือหมดอายุ |
| `USER_INACTIVE` | 403 | บัญชีถูกปิด |
| `SIGNUP_PENDING` | 403 | (D31) รหัสผ่านถูกแต่คำขอสมัครยังรอยืนยัน |
| `SIGNUP_REJECTED` | 403 | (D31) คำขอสมัครไม่ผ่าน `message` มีเหตุผล |
| `RESET_LINK_INVALID` | 400 | (D34) ลิงก์ตั้งรหัสผ่านผิด หมดอายุ ใช้แล้ว ถูกแทนที่ หรือบัญชีใช้ลิงก์ไม่ได้ (ตอบเหมือนกันทุกกรณี) |
| `FORBIDDEN` | 403 | role ไม่มีสิทธิ์ |
| `SESSION_CHANGED` | 409 | (D27) header `X-Session-User` (`<userId>:<role>`) ไม่ตรงกับ session หรือไม่มี header ตอนบันทึก (ไม่ใช่ `GET`/`HEAD`) · ตรวจทุก endpoint ยกเว้น `/auth/login`, `/auth/logout`, `/auth/me` และตรวจก่อน role · ถ้าไม่มี session ยังได้ 401 · header นี้ไม่ให้สิทธิ์ |
| `NOT_FOUND` | 404 | ไม่พบข้อมูล |
| `DUPLICATE_CODE` | 409 | `code` วัสดุ, ชื่อหมวดหมู่ หรือ username ซ้ำ |
| `ALREADY_REVERSED` | 409 | ยกเลิกรายการซ้ำ หรือยกเลิกรายการกลับ |
| `TOO_MANY_REQUESTS` | 429 | login ผิดเกินกำหนด |
| `INTERNAL_ERROR` | 500 | error ที่ไม่ได้คาดไว้ ห้ามส่ง stack trace ออกไป |

### 4.3 API Endpoints (`/api/v1`)

| Module | Method | Path | Role | หมายเหตุ |
|---|---|---|---|---|
| **Auth** | POST | `/auth/login` | Public | rate limited, set cookie (ดู §7) |
| | POST | `/auth/logout` | ทุก role | ล้าง cookie |
| | GET | `/auth/me` | ทุก role | |
| | PUT | `/auth/password` | ทุก role | เปลี่ยนรหัสผ่านตัวเอง (body `{ currentPassword, password }`, US-0.2) |
| | GET | `/auth/signup-options` | Public | (D31) หน่วยงานที่เปิดใช้งาน `{ departments: [{ id, name }] }` |
| | POST | `/auth/signup` | Public | (D31) 201 `null` · 20 ครั้ง/ชั่วโมง/IP |
| | POST | `/auth/forgot-password` | Public | (D34) body `{ username }` → 200 `null` เสมอ ไม่บอกว่ามีบัญชีหรือไม่ · 10 ครั้ง/ชั่วโมง/IP |
| | POST | `/auth/reset-password` | Public | (D34) body `{ token, password }` · 400 `RESET_LINK_INVALID` · ผิดได้ 5 ครั้ง/15 นาที/IP |
| **Password resets** | GET | `/password-resets` | ADMIN | (D34) `status` = `OPEN` (ค่าเริ่มต้น) / `WAITING` (ต้องให้ ADMIN ทำ) / `CLOSED`, `page`, `limit` |
| | POST | `/password-resets/:id/issue` | ADMIN | → `{ token, email, expiresAt }` (token อ่านได้ครั้งเดียว) · 400 ถ้าเป็น ADMIN/ปิดใช้งาน/ไม่มีอีเมล · 409 `REQUEST_NOT_PENDING` |
| | POST | `/password-resets/:id/reject` | ADMIN | ปิดคำขอและลิงก์ที่ส่งไปแล้ว |
| **Signups** | GET | `/signup-requests` | ADMIN | (D31) `status` = `PENDING` (ค่าเริ่มต้น) / `DECIDED`, `page`, `limit` |
| | POST | `/signup-requests/:id/approve` | ADMIN | body `{ role }` สร้างบัญชี · 409 `REQUEST_NOT_PENDING` ถ้าตัดสินแล้ว |
| | POST | `/signup-requests/:id/reject` | ADMIN | body `{ reason }` |
| **Users** | GET | `/users` | ADMIN | `search`, `role`, `isActive`, `page`, `limit` |
| | POST | `/users` | ADMIN | 201 |
| | PUT | `/users/:id` | ADMIN | `fullName`, `role`, `isActive` (ห้ามแก้ตัวเอง) · (D34) `email`, `phone`, `staffNo`, `departmentId` ไม่บังคับ: ไม่ส่ง = คงเดิม, `null` = ล้าง (ใช้กับ `POST /users` ด้วย) |
| | GET | `/users/:id/email-logs` | ADMIN | (D34) ประวัติการแก้อีเมล ใหม่สุดก่อน |
| | DELETE | `/users/:id` | ADMIN | (D32) 409 `IN_USE` ถ้าบัญชีเคยมีรายการ |
| | PUT | `/users/:id/password` | ADMIN | ตั้งรหัสผ่านใหม่ (body `{ currentPassword, password }`, US-0.2) |
| **Categories** | GET | `/categories` | ทุก role | ไม่แบ่งหน้า · มี `codePrefix` = ส่วนหน้า `-` ของรหัสวัสดุที่ใช้มากสุดในหมวด (null ถ้ายังไม่มีวัสดุ) |
| | POST | `/categories` | ADMIN | 201 |
| | PUT | `/categories/:id` | ADMIN | |
| **Materials** | GET | `/materials` | ทุก role | `search`, `categoryId`, `lowStock=true`, `outOfStock=true` (สองตัวนี้ไม่รวมวัสดุ `discontinued` D30), `inStock=true` (คงเหลือ > 0), `noImage=true`, `discontinued=true\|false` (D30, ไม่มีผลเมื่อใช้คู่กับ lowStock/outOfStock), `sortBy` (`code`\|`name`\|`currentQuantity`\|`updatedAt`), `sortOrder`, `page`, `limit` |
| | GET | `/materials/:id` | ทุก role | |
| | POST | `/materials` | ADMIN, STAFF | 201 · ไม่รับ `currentQuantity` |
| | PUT | `/materials/:id` | ADMIN | ไม่รับ `currentQuantity` · แก้ `code` ได้ถ้าไม่ซ้ำ (D6) โดยประวัติอ้างถึงวัสดุด้วย `id` จึงไม่กระทบ แต่จะแสดงรหัสใหม่ |
| **Inventory** | POST | `/inventory/transactions` | IN: ADMIN, STAFF · OUT: ทุก role | 201 |
| | GET | `/inventory/transactions/:id` | ทุก role | USER ดูได้เฉพาะของตัวเอง |
| | PATCH | `/inventory/transactions/:id/departments` | ADMIN | เติมหน่วยงานที่ยังว่างของรายการเบิก (D14) ช่องที่มีค่าแล้วตอบ 400 `VALIDATION_ERROR` · history รับ `missingDepartment=true` |
| | POST | `/inventory/transactions/:id/reverse` | ADMIN | body: `{ note }` (บังคับ) · 201 |
| | GET | `/inventory/history` | ทุก role | `from`, `to`, `type`, `materialId`, `createdById`, `requestingDepartmentId`, `usingDepartmentId`, `serial`, `requester` (บางส่วนของชื่อผู้เบิก ไม่สนตัวพิมพ์), `missingDepartment`, `page`, `limit` · USER ถูกบังคับเป็นของตัวเอง |
| **Dashboard** | GET | `/dashboard/summary` | ADMIN, STAFF | KPI |
| | GET | `/dashboard/reorder-suggestions` | ADMIN, STAFF | |
| | GET | `/dashboard/top-withdrawn` | ADMIN, STAFF | `from`, `to` (ค่าเริ่มต้น 30 วันล่าสุด), `sortBy` (`quantity`\|`count`), `limit` (ค่าเริ่มต้น 10) |
| | GET | `/dashboard/unused` | ADMIN, STAFF | `days` ถ้าไม่ส่งหมายถึง "ไม่เคยเบิกเลย" |
| | GET | `/dashboard/procurement` | ADMIN, STAFF | ไม่มี query · ดู §6.5 |
| | GET | `/dashboard/monthly-withdrawals` | ADMIN, STAFF | ไม่มี query (ใช้ในไฟล์ Excel) · ดู §6.6 |
| | GET | `/dashboard/by-department` | ADMIN, STAFF | `from`, `to` (YYYY-MM-DD รวมทั้งสองวัน) หรือ `days` · ไม่ส่งเลย = ทั้งหมด · ดู §6.7 |
| | GET | `/dashboard/withdrawal-trend` | ADMIN, STAFF | `from`, `to` (ไม่ส่ง = ตั้งแต่รายการแรกถึงวันนี้, from > to ได้ 400) · `{ month, quantity, count }[]` ทุกเดือนในช่วง เก่าไปใหม่ เดือนที่ไม่มีเป็น 0 · `count` = จำนวนใบเบิกจริง |
| | GET | `/dashboard/data-range` | ADMIN, STAFF | ไม่มี query · `{ firstDate }` วันที่ (เวลาไทย) ของรายการสต็อกแรก หรือ null · ใช้เป็นจุดเริ่มของ "ทุกปี" |
| | GET | `/dashboard/by-location` | ADMIN, STAFF | ไม่มี query · ดู §6.8 |
| | GET | `/dashboard/by-location/:id/materials` | ADMIN, STAFF | `:id` = `none` สำหรับไม่ระบุสถานที่ · ดู §6.8 |
| | GET | `/dashboard/export` | ADMIN, STAFF | ไฟล์ `.xlsx` · ดู §6.9 |
| **Purchase proposals (D24)** | GET | `/purchase-proposals` | ADMIN, STAFF | `fiscalYear`, `status` (PENDING\|APPROVED\|REJECTED), `search` (ชื่อ/ยี่ห้อ/รุ่น/ผู้เสนอ/เหตุผล), `page`, `limit` · แถวมี `purpose` (D36, `null` = รายการก่อน D36), `imageUpdatedAt`, `lastReason` ไม่มี bytes รูป |
| | GET | `/purchase-proposals/years` | ADMIN, STAFF | ปีงบที่มีข้อมูล (มากไปน้อย) |
| | GET | `/purchase-proposals/:id` | ADMIN, STAFF | + `decisions[]` ใหม่สุดก่อน |
| | GET | `/purchase-proposals/:id/image` | ADMIN, STAFF | `image/jpeg` · cache ยาวเมื่อมี `?v=` |
| | POST | `/purchase-proposals` | ADMIN, STAFF | `fiscalYear`, `proposerName`, `name`, `shopUrl` (http/https), `purpose` (D36 เหตุผลที่ขอซื้อ ≤ 1000 ตัวอักษร, PUT ก็บังคับ), `image` (JPEG data URL) บังคับ · `brand`, `model`, `estimatedUnitPrice` ไม่บังคับ · body ≤ 512 KB → 201 |
| | PUT | `/purchase-proposals/:id` | ADMIN, STAFF | เฉพาะ PENDING (ไม่งั้น 409 `PROPOSAL_DECIDED`) · ไม่ส่ง `image` = ใช้รูปเดิม · (D29) ต้องส่ง `updatedAt` ของแถวที่เห็น ถ้ามีคนแก้ก่อน → 409 `PROPOSAL_CHANGED` · ไม่มีอะไรเปลี่ยน = ไม่บันทึก log |
| | DELETE | `/purchase-proposals/:id` | ADMIN, STAFF | เฉพาะ PENDING (ไม่งั้น 409 `PROPOSAL_DECIDED`) · (D29) ซ่อนด้วย `deleted_at` ไม่ลบจริง · endpoint อื่นตอบ 404 ยกเว้นรูป, log และกู้คืน |
| | POST | `/purchase-proposals/:id/restore` | ADMIN, STAFF | (D29) กู้คืนเป็นรายการเดิม (id, รูป, ผู้บันทึกเดิม) → แถวรายการ · ไม่ได้ถูกลบอยู่ → 409 `ALREADY_RESTORED` |
| | GET | `/purchase-proposals/logs` | ADMIN, STAFF | (D29) `proposalId`, `action` (UPDATED\|DELETED\|RESTORED), `page`, `limit` · ใหม่สุดก่อน · `changes[]` = `{ field, from, to }` (เฉพาะ UPDATED · `image` ไม่มี from/to), `user`, `proposal` (ข้อมูลปัจจุบัน), `canRestore` |
| | GET | `/purchase-proposals/logs/:id/image` | ADMIN, STAFF | (D29) รูปเดิมก่อนถูกเปลี่ยน · `image/jpeg` |
| | POST | `/purchase-proposals/:id/decision` | ADMIN | `{ status: APPROVED\|REJECTED, reason?, updatedAt }` (updatedAt ของแถวที่ ADMIN เห็น ถ้ามีคนแก้ไขระหว่างนั้น → 409 `PROPOSAL_CHANGED`) · ราคาทศนิยมไม่เกิน 2 ตำแหน่ง · เหตุผลบังคับเมื่อไม่อนุมัติหรือเปลี่ยนผล · สถานะเดิมซ้ำ 409 `PROPOSAL_SAME_STATUS` · ชนกัน 409 `PROPOSAL_CHANGED` · เก็บประวัติใน `purchase_proposal_decisions` |
| | GET | `/purchase-proposals/:id/link-check` | ADMIN, STAFF | (D33) `{ status, title, checkedAt, nextCheckAt }` หรือ `null` ถ้ายังไม่เคยตรวจ · status: PENDING\|PRODUCT\|UNSURE\|BROKEN\|UNREACHABLE\|BLOCKED · อยู่ใน `linkCheck` ของรายการด้วย |
| | POST | `/purchase-proposals/:id/link-check` | ADMIN, STAFF | (D33) เข้าคิวตรวจ → 202 · ยังไม่ครบเวลา 429 `TOO_MANY_REQUESTS` |
| **Material shop link (D33)** | PUT | `/materials/:id/shop-link` | ADMIN, STAFF | `{ shopUrl }` (http/https, `null` = ลบ) → `{ shopUrl, linkCheck }` · `GET /materials/:id` ส่ง `shopUrl` และ `linkCheck` |
| | GET | `/materials/:id/link-check` | ทุก role | ผลล่าสุด หรือ `null` |
| | POST | `/materials/:id/link-check` | ADMIN, STAFF | เหมือนของเสนอซื้อ · ไม่มีลิงก์ 404 |
| **Material link summary (D35)** | GET | `/materials/links?status=&page=&limit=` | ADMIN, STAFF | อ่านผลที่มีอยู่เท่านั้น (ไม่เปิดเว็บร้าน ไม่เข้าคิว) · `data` = `{ items: [{ id, code, name, shopUrl, linkCheck }], counts, total, withoutLink, lastCheckedAt }` · `counts` นับเป็นจำนวนวัสดุต่อสถานะ 6 แบบ + `UNCHECKED` (ยังไม่เคยตรวจ, `linkCheck: null`) รวมกันเท่า `total` · `status` กรองรายการ (ไม่กระทบ `counts`) · `meta` แบ่งหน้าของรายการที่กรองแล้ว · เรียง SKU · route อยู่ก่อน `/materials/:id` |
| | POST | `/materials/links/check` | ADMIN, STAFF | (D35) ตรวจลิงก์ทั้งหมด: เข้าคิวเฉพาะลิงก์ที่ครบเวลา ผ่าน `requestCheck` ตัวเดียวกับปุ่มรายวัสดุ (ระยะรอเดิมทุกข้อ) → 202 `{ queued, alreadyQueued, waiting, nextCheckAt }` นับเป็นจำนวนวัสดุ · `nextCheckAt` = เวลาที่เร็วที่สุดที่ลิงก์ที่ยังรอจะตรวจได้ |

Filter สต็อกต่ำเทียบสอง column จึงใช้ field reference ของ Prisma:
`where: { currentQuantity: { lte: prisma.material.fields.minStock } }`

### 4.3.1 รูปแบบข้อมูลใน response

รูปแบบของแต่ละ entity (เช่น `Material` มี `category: { id, name }` และ `StockTransaction` มี `createdBy`, `reversalOf`, `reversedBy` และ `items[].material`) กำหนดไว้เป็น TypeScript ใน `frontend/src/app/shared/models/` ไฟล์เหล่านี้คือ **API contract** ที่ back-end ต้องตอบให้ตรงกัน ส่วน mock API ใน Part 1 ตอบตาม contract นี้แล้ว

### 4.4 DTO หลัก

```ts
// dtos/transaction.dto.ts
export const createTransactionSchema = z.object({
  type: z.enum(['IN', 'OUT']),
  note: z.string().trim().max(500).optional(),
  items: z
    .array(
      z.object({
        materialId: z.string().uuid(),
        quantity: z.number().int().positive(),
        unitPrice: z.number().nonnegative().optional(), // ใช้เฉพาะ IN
      }),
    )
    .min(1)
    .max(100)
    .refine((items) => new Set(items.map((i) => i.materialId)).size === items.length, {
      message: 'มีวัสดุซ้ำในรายการ',
    }),
});
export type CreateTransactionDto = z.infer<typeof createTransactionSchema>;
```

---

## 5. Core Business Logic

### 5.1 บันทึกรับเข้า / เบิกจ่าย

```ts
// services/transaction.service.ts
export class TransactionService {
  async create(user: AuthUser, dto: CreateTransactionDto, reversalOfId?: string) {
    if (dto.type === 'IN' && user.role === 'USER') {
      throw new AppError(403, 'FORBIDDEN', 'ไม่มีสิทธิ์บันทึกรับเข้า');
    }

    // เรียงตาม id ให้ทุกคำขอ lock แถวในลำดับเดียวกัน เพื่อกัน deadlock
    const items = [...dto.items].sort((a, b) => a.materialId.localeCompare(b.materialId));

    return prisma.$transaction(async (tx) => {
      const materials = await tx.material.findMany({
        where: { id: { in: items.map((i) => i.materialId) } },
        select: { id: true, name: true, unit: true, status: true },
      });
      const byId = new Map(materials.map((m) => [m.id, m]));

      for (const item of items) {
        const m = byId.get(item.materialId);
        if (!m) throw new AppError(404, 'NOT_FOUND', 'ไม่พบวัสดุบางรายการ');
      }

      for (const item of items) {
        if (dto.type === 'IN') {
          await tx.material.update({
            where: { id: item.materialId },
            data: { currentQuantity: { increment: item.quantity } },
          });
          continue;
        }
        // ตรวจและหักในคำสั่งเดียว ปลอดภัยเมื่อมีคำขอพร้อมกัน (C1)
        const { count } = await tx.material.updateMany({
          where: { id: item.materialId, currentQuantity: { gte: item.quantity } },
          data: { currentQuantity: { decrement: item.quantity } },
        });
        if (count === 0) {
          const m = byId.get(item.materialId)!;
          const current = await tx.material.findUniqueOrThrow({
            where: { id: m.id },
            select: { currentQuantity: true },
          });
          throw new AppError(
            400,
            'INSUFFICIENT_STOCK',
            `วัสดุ "${m.name}" คงเหลือ ${current.currentQuantity} ${m.unit} ไม่พอเบิก ${item.quantity} ${m.unit}`,
          );
        }
      }

      return tx.stockTransaction.create({
        data: {
          type: dto.type,
          referenceNo: await nextReferenceNo(tx),
          createdById: user.id,
          note: dto.note,
          reversalOfId,
          items: {
            create: items.map((i) => ({
              materialId: i.materialId,
              quantity: i.quantity,
              unitPrice: dto.type === 'IN' ? i.unitPrice : undefined,
            })),
          },
        },
        include: { items: true },
      });
    });
  }
}
```

ถ้ามี error ใดๆ ใน callback ของ `$transaction` Prisma จะ rollback ทั้งหมด ทั้งยอดวัสดุ, header, items และตัวนับเลขอ้างอิง

### 5.2 เลขอ้างอิง `TXN-YYYYMMDD-NNN`

```ts
// utils/reference-no.ts
export async function nextReferenceNo(tx: Prisma.TransactionClient): Promise<string> {
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' })
    .format(new Date())
    .replaceAll('-', '');
  const [{ last_value }] = await tx.$queryRaw<{ last_value: number }[]>`
    INSERT INTO reference_counters (date, last_value) VALUES (${date}, 1)
    ON CONFLICT (date) DO UPDATE SET last_value = reference_counters.last_value + 1
    RETURNING last_value`;
  return `TXN-${date}-${String(last_value).padStart(3, '0')}`;
}
```

- แถวของตัวนับถูก lock จนกว่ารายการจะ commit การสร้างรายการในวันเดียวกันจึงทำทีละรายการ ซึ่งพอสำหรับคลังขนาดนี้
- ถ้าเกิน 999 รายการต่อวัน เลขจะยาวขึ้นเป็น 4 หลักเองโดยไม่ชนกัน

### 5.3 ยกเลิกรายการ (Reversal)

```ts
async reverse(admin: AuthUser, id: string, note: string) {
  const original = await prisma.stockTransaction.findUnique({
    where: { id },
    include: { items: true, reversedBy: { select: { id: true } } },
  });
  if (!original) throw new AppError(404, 'NOT_FOUND', 'ไม่พบรายการ');
  if (original.reversedBy || original.reversalOfId) {
    throw new AppError(409, 'ALREADY_REVERSED', 'รายการนี้ถูกยกเลิกไปแล้ว หรือเป็นรายการยกเลิก');
  }
  return this.create(
    admin,
    {
      type: original.type === 'IN' ? 'OUT' : 'IN',
      note: `ยกเลิก ${original.referenceNo}: ${note}`,
      items: original.items.map((i) => ({ materialId: i.materialId, quantity: i.quantity })),
    },
    original.id, // ถ้ามีคำขอยกเลิกพร้อมกัน reversalOfId @unique จะกันไว้ (P2002 → ALREADY_REVERSED)
  );
}
```

`error.middleware.ts` ต้องแปลง Prisma error `P2002` (unique ชนกัน) เป็น `409` ตาม field เช่น `DUPLICATE_CODE` หรือ `ALREADY_REVERSED`

---

## 6. Dashboard Logic

**ทุก query:** ไม่นับรายการ OUT ที่ถูกยกเลิกแล้ว และไม่นับรายการกลับ ใช้เงื่อนไขนี้ซ้ำ:

```sql
t.reversal_of_id IS NULL
AND NOT EXISTS (SELECT 1 FROM stock_transactions r WHERE r.reversal_of_id = t.id)
```

### 6.1 `GET /dashboard/summary`
| Field | ความหมาย |
|---|---|
| `totalMaterials` | จำนวนวัสดุทั้งหมด |
| `reorderCount` | จำนวนวัสดุในตาราง "ควรสั่งซื้อ" (§6.2) |
| `outOfStockCount` | `currentQuantity = 0` และไม่ใช่ `discontinued` (D30) |
| `neverWithdrawnCount` | `ACTIVE` และไม่เคยมีรายการ OUT |
| `withdrawalsThisMonth` | จำนวนรายการ OUT ในเดือนนี้ (Asia/Bangkok) |
| `stockValue` | มูลค่าคลังคงเหลือ (บาท) = Σ `currentQuantity` × ราคาล่าสุด ของวัสดุ `ACTIVE` |
| `unpricedCount` | วัสดุ `ACTIVE` ที่มีของ แต่ไม่เคยรับเข้าพร้อมราคา (นับมูลค่าเป็น 0) |
| `valueByCategory` | `[{ id, name, value }]` มูลค่าแยกตามหมวดหมู่ เรียงมากไปน้อย |
| `dataQuality` | `{ tempSerials, defaultMinStock, missingDepartments, noImage }`: S/N ชั่วคราวที่ไม่ใช่ VOID · วัสดุที่จุดสั่งซื้อยังเป็นค่าเริ่มต้นของ import (5) · รายการเบิกที่ไม่มีหน่วยงานที่เบิกหรือหน่วยงานที่ใช้ · วัสดุที่ยังไม่มีรูป (D20) |

**ราคาล่าสุด** (P4-Q2) = `unit_price` ของรายการ IN ล่าสุดที่มีราคาและไม่ถูกยกเลิก
### 6.2 `GET /dashboard/reorder-suggestions`

ค่าคงที่ใน `config/dashboard.ts` (D4):

| ค่าคงที่ | ค่าเริ่มต้น | ความหมาย |
|---|---|---|
| `USAGE_WINDOW_DAYS` | 90 | ใช้ข้อมูลการเบิกย้อนหลังกี่วันในการคำนวณอัตราการใช้ |
| `ALERT_DAYS` | 14 | เตือนเมื่อคาดว่าของจะหมดภายในกี่วัน |
| `COVERAGE_DAYS` | 30 | สั่งซื้อให้พอใช้ต่อได้กี่วัน |

สำหรับวัสดุ `ACTIVE` แต่ละตัว:
- `avgDailyUsage` = ยอด OUT ใน `USAGE_WINDOW_DAYS` วัน ÷ `USAGE_WINDOW_DAYS`
- `daysLeft` = `currentQuantity ÷ avgDailyUsage` (เป็น `null` ถ้าไม่มีการใช้)
- **อยู่ในรายการ** เมื่อ `currentQuantity <= minStock` **หรือ** `daysLeft <= ALERT_DAYS` · ไม่รวมวัสดุ `discontinued` (D30)
- `suggestedQty` = `max(0, ceil(minStock + avgDailyUsage × COVERAGE_DAYS) − currentQuantity)`
- **เรียงลำดับ:**
  1. หมดสต็อก (`currentQuantity = 0`)
  2. `daysLeft` น้อยไปมาก โดยให้ `null` อยู่ท้าย
  3. `currentQuantity / minStock` น้อยไปมาก

ถ้า `suggestedQty = 0` แต่อยู่ในรายการ (ถึงจุดสั่งซื้อแต่ไม่มีประวัติการใช้) หน้าเว็บจะแสดงว่า "ถึงจุดสั่งซื้อ ยังไม่มีข้อมูลการใช้"

### 6.3 `GET /dashboard/top-withdrawn`

```sql
SELECT m.id, m.code, m.name, m.unit,
       SUM(i.quantity)::int        AS total_quantity,
       COUNT(DISTINCT t.id)::int   AS withdrawal_count
FROM stock_transaction_items i
JOIN stock_transactions t ON t.id = i.transaction_id
JOIN materials m          ON m.id = i.material_id
WHERE t.type = 'OUT' AND t.created_at >= $from AND t.created_at < $to
  AND <exclude reversed>
GROUP BY m.id
ORDER BY <total_quantity | withdrawal_count> DESC
LIMIT $limit;
```

วัสดุแต่ละตัวใช้หน่วยต่างกัน (ชิ้น กล่อง ชุด) การเรียงด้วย "จำนวนที่เบิก" จึงเทียบข้ามหน่วยได้ไม่ตรงนัก หน้าเว็บจึงให้สลับไปเรียงด้วย "จำนวนครั้งที่เบิก" ได้ ซึ่งเทียบข้ามหน่วยได้

### 6.4 `GET /dashboard/unused`

```sql
SELECT m.id, m.code, m.name, m.unit, m.current_quantity, m.created_at, lo.last_out_at
FROM materials m
LEFT JOIN LATERAL (
  SELECT MAX(t.created_at) AS last_out_at
  FROM stock_transaction_items i
  JOIN stock_transactions t ON t.id = i.transaction_id
  WHERE i.material_id = m.id AND t.type = 'OUT' AND <exclude reversed>
) lo ON true
WHERE (lo.last_out_at IS NULL OR ($days::int IS NOT NULL AND lo.last_out_at < now() - make_interval(days => $days::int)))
ORDER BY lo.last_out_at NULLS FIRST, m.current_quantity DESC;
```

### 6.5 `GET /dashboard/procurement` (จัดซื้อตามปีงบ / อายุสต็อก)

1 แถวต่อ ปีงบ + ชื่อโครงการ (TOR) จากใบรับเข้า (IN) ที่ไม่ถูกยกเลิก เรียงปีงบใหม่ไปเก่า · **นับเป็นรายชิ้น** (`transaction_units` → `material_units`) จึงใช้ได้กับวัสดุ `SERIAL` เท่านั้น (ทุกวัสดุเป็น SERIAL ตาม D15) · มูลค่าของแต่ละชิ้นใช้ราคาในบรรทัดใบรับเข้าของชิ้นนั้น (ไม่ใช่ราคาล่าสุด) ชิ้นที่ไม่มีราคานับเป็น 0 · ใบรับเข้าที่ไม่ได้ระบุปีงบใช้ปีงบตามวันที่ (เริ่ม 1 ต.ค.)

Response: `ProcurementRow[]` = `{ fiscalYear, projectName, receivedQty, receivedValue, unpricedQty, remainingQty, remainingValue }` โดย `remaining*` คือชิ้นที่ยัง `IN_STOCK`

### 6.6 `GET /dashboard/monthly-withdrawals` (แนวโน้มการเบิกรายเดือน)

12 เดือนล่าสุดตามเวลาไทย (เก่าไปใหม่) จำนวนชิ้นที่เบิกจริง (ไม่นับรายการที่ยกเลิก) เทียบกับเดือนเดียวกันของปีก่อน · หน้า dashboard ใช้ `withdrawal-trend` แทน endpoint นี้ใช้ในไฟล์ Excel

Response: `MonthlyWithdrawals[]` = `{ month: "YYYY-MM", quantity, previousYearQuantity }`

### 6.7 `GET /dashboard/by-department` (การเบิกแยกตามหน่วยงานที่ใช้)

รวมการเบิกจริงตาม `usingDepartment` ในช่วง `from`–`to` (วันตามเวลาไทย) หรือ `days` วันล่าสุด (ไม่ส่งเลย = ทั้งหมด ซึ่งก็คืออุปกรณ์ที่อยู่กับแต่ละหน่วยงาน) เรียงจำนวนชิ้นมากไปน้อย · มูลค่า = ชิ้น × ราคารับเข้าล่าสุด · แถวที่ไม่มีหน่วยงานมี `id: null` อยู่ท้าย

Response: `DepartmentUsage[]` = `{ id, name, withdrawalCount, quantity, value }` · FE กดชื่อหน่วยงานไปที่ `/inventory/history?type=OUT&usingDepartmentId=`

### 6.8 `GET /dashboard/by-location` (สต็อกแยกตามสถานที่เก็บ)

ของในคลังแยกตามสถานที่: วัสดุ SERIAL ใช้สถานที่ของแต่ละชิ้น (`material_units.storage_location_id`) วัสดุ QUANTITY ใช้สถานที่ของวัสดุ · มูลค่าใช้ราคาล่าสุด รวมทุกแถวจึงเท่ากับ `stockValue` ใน summary · แถวไม่ระบุสถานที่ (`id: null`) อยู่ท้าย · สถานที่ที่ไม่มีของไม่แสดง

Response: `LocationStock[]` = `{ id, name, materials, quantity, value }`

`GET /dashboard/by-location/:id/materials` (`:id` = `none` สำหรับไม่ระบุสถานที่): วัสดุที่เก็บอยู่ที่สถานที่นั้น นับชิ้นแบบเดียวกัน เรียงจำนวนชิ้นมากไปน้อย รวมแล้วเท่ากับแถวของสถานที่นั้น · Response: `LocationMaterial[]` = `{ id, code, name, brand, model, unit, quantity, value }` · FE กดชื่อสถานที่แล้วกางรายการใต้แถว (เปิดได้ทีละสถานที่)

### 6.9 `GET /dashboard/export` (ส่งออก Excel)

ไฟล์ `dashboard-YYYY-MM-DD.xlsx` 7 ชีต: สรุป (KPI + มูลค่าตามประเภท), ควรสั่งซื้อ, จัดซื้อตามปีงบ, เบิกรายเดือน, แยกตามหน่วยงาน (365 วันล่าสุด), แยกตามสถานที่เก็บ, ไม่เคยถูกเบิก · ใช้ข้อมูลจาก §6.1–6.8 ชุดเดียวกับหน้าเว็บ · FE ใช้ลิงก์ `<a href download>` ธรรมดา (origin เดียวกัน cookie ส่งไปเอง)

ใช้ `prisma.$queryRaw` แบบ tagged template สำหรับ §6.3–6.8 ห้ามต่อ string ของ SQL เอง ส่วน parameter ที่เป็น `null` ได้ต้อง cast type (`::int`) เพราะ Postgres อนุมาน type จาก `null` ไม่ได้

---

## 7. Authentication

**✅ ตัดสินใจแล้ว:** ใช้ HttpOnly cookie โดยให้ front-end และ API อยู่ origin เดียวกัน วิธีนี้ใช้ได้ทั้งตอนพัฒนาบนเครื่องและตอนย้ายขึ้น server โดยไม่ต้องแก้โค้ด

- **ตอนพัฒนา:** Angular dev server ใช้ `proxy.conf.json` ส่ง `/api/*` ไปที่ back-end (`http://localhost:3000`) ทำให้ browser เห็นเป็น origin เดียว **ไม่ต้องตั้ง CORS**
  ```json
  { "/api": { "target": "http://localhost:3000", "secure": false } }
  ```
- **บน server:** ใช้ reverse proxy (เช่น Nginx หรือ Caddy) เสิร์ฟไฟล์ static ของ Angular ที่ `/` และส่ง `/api` ไปที่ back-end ภายใต้ domain เดียวกัน
- **Cookie:** `HttpOnly; SameSite=Lax; Path=/api; Secure` (เปิด `Secure` เมื่อ `NODE_ENV=production`) ใช้ JWT แบบ access token อย่างเดียว อายุ 8 ชั่วโมง (1 กะทำงาน)
- **ความปลอดภัย:** `SameSite=Lax` + origin เดียว + API รับแค่ `application/json` เพียงพอสำหรับป้องกัน CSRF ในระบบภายใน
- Front-end **ไม่ต้องจัดการ token** browser ส่ง cookie ให้เองเพราะเป็น origin เดียว interceptor ทำแค่ redirect ไป `/login` เมื่อได้ 401
- `auth.middleware.ts` ตรวจ JWT แล้วโหลด user จาก DB ทุก request เพื่อให้การปิดบัญชีมีผลทันที
- **รหัสผ่าน:** hash ด้วย `bcryptjs` (cost 12) เป็น JavaScript ล้วน จึงติดตั้งบน Windows ได้โดยไม่ต้องใช้ build tools
- **Refresh token:** ยังไม่ทำ ค่อยเพิ่มเมื่อผู้ใช้บ่นว่าต้อง login บ่อย

---

## 8. Front-end (Angular)

**Stack:** Angular (เวอร์ชันล่าสุดจาก Angular CLI) + TypeScript strict, standalone components, Signals, Reactive Forms, Angular Material

| ความต้องการ | v2.0.0 (React) | v2.1 (Angular) |
|---|---|---|
| Routing + guard | React Router + `ProtectedRoute` | Angular Router + functional guard (`CanActivateFn`) |
| เรียก API | Axios + interceptor | `HttpClient` + `HttpInterceptorFn` (มีในตัว) |
| Server state / cache | TanStack Query | Service + Signals โดยแต่ละหน้าโหลดข้อมูลใหม่ตอนเปิด (ไม่ทำ global cache) |
| Client state | Zustand | `signal()` ใน service (`AuthService`) |
| Forms + validation | React Hook Form + Zod | Reactive Forms + validators ของ Angular |
| UI components | Tailwind + เขียนเอง | Angular Material: table, paginator, sort, autocomplete, snackbar, dialog |
| กราฟ Top 10 | ไม่ระบุ | แท่งแนวนอนด้วย CSS (ความกว้างเป็น %) ไม่ต้องเพิ่ม chart library |

ไม่ต้องใช้ TanStack Query เพราะข้อมูลเปลี่ยนหลังทำรายการเท่านั้น และหน้าที่เกี่ยวข้อง (รายการวัสดุ, ประวัติ, dashboard) ก็โหลดใหม่ทุกครั้งที่เปิดอยู่แล้ว ถ้าภายหลังมีปัญหาเรื่องความเร็วค่อยเพิ่ม cache

### 8.1 โครงสร้าง

```
frontend/
├── proxy.conf.json
├── public/                           # favicon, รูป
└── src/
    ├── main.ts
    ├── styles.scss                   # Material theme + ฟอนต์
    └── app/
        ├── app.config.ts             # provideRouter, provideHttpClient(withInterceptors), provideAppInitializer
        ├── app.routes.ts
        ├── core/
        │   ├── auth/                 # auth.service.ts, auth.guard.ts, auth.interceptor.ts
        │   └── layout/               # shell (sidebar ตาม role + header)
        ├── shared/
        │   ├── components/           # status-badge, stat-card, confirm-dialog
        │   ├── models/               # api.ts, user.ts, material.ts, transaction.ts, dashboard.ts
        │   └── utils/                # date.ts (Asia/Bangkok), api-error.ts
        └── features/
            ├── auth/login/
            ├── errors/forbidden/     # หน้า 403
            ├── dashboard/            # dashboard.page + reorder-table, top-withdrawn, unused-list
            ├── materials/            # material-list, material-form (ใช้ทั้งหน้าเพิ่มและแก้ไข), material.service.ts
            ├── inventory/            # transaction-form, history, inventory.service.ts
            └── settings/             # users, categories
```

- **feature-first:** แต่ละ feature มี component และ service ของตัวเอง ส่วน `shared/` เก็บเฉพาะสิ่งที่ใช้มากกว่า 1 feature
- ทุกหน้าใช้ `loadComponent` (lazy load)
- ใช้ `ChangeDetectionStrategy.OnPush` และ control flow แบบใหม่ (`@if`, `@for`)

### 8.2 Sitemap

| Path | Role | หมายเหตุ |
|---|---|---|
| `/login` | Public | |
| `/403` | Public | |
| `/dashboard` | ADMIN, STAFF | |
| `/materials` | ทุก role | ใช้ path นี้แทน `/materials/list` ใน SRS |
| `/materials/new` | ADMIN, STAFF | |
| `/materials/:id/edit` | ADMIN | |
| `/inventory/transactions` | ทุก role | USER เห็นเฉพาะโหมด OUT |
| `/inventory/history` | ทุก role | USER เห็นเฉพาะของตัวเอง, ADMIN มีปุ่ม "ยกเลิกรายการ" |
| `/settings/users` | ADMIN | |
| `/settings/categories` | ADMIN | 🆕 |
| `/` | ทุก role | redirect ตาม role: USER ไป `/inventory/transactions` ส่วน ADMIN และ STAFF ไป `/dashboard` |

### 8.3 Auth, Guard & Interceptor

```ts
// core/auth/auth.service.ts
@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  readonly user = signal<User | null>(null);

  // เรียกตอนเปิดแอปผ่าน provideAppInitializer ถ้ายังไม่ login จะได้ 401 และ user เป็น null
  loadMe() {
    return firstValueFrom(this.http.get<ApiSuccess<User>>('/api/v1/auth/me'))
      .then((res) => this.user.set(res.data))
      .catch(() => this.user.set(null));
  }
  // login() / logout() ตั้งค่า user.set(...) ตามผลลัพธ์
}
```

```ts
// core/auth/auth.guard.ts
export const authGuard: CanActivateFn = (route) => {
  const user = inject(AuthService).user();
  const router = inject(Router);
  if (!user) return router.createUrlTree(['/login']);
  const roles = route.data['roles'] as Role[] | undefined;
  return !roles || roles.includes(user.role) ? true : router.createUrlTree(['/403']);
};
```

```ts
// core/auth/auth.interceptor.ts
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const router = inject(Router);
  const auth = inject(AuthService);
  return next(req).pipe(
    catchError((err: HttpErrorResponse) => {
      if (err.status === 401 && !req.url.endsWith('/auth/me') && !req.url.endsWith('/auth/login')) {
        auth.user.set(null);
        router.navigate(['/login']);
      }
      return throwError(() => err);
    }),
  );
};
```

```ts
// app.routes.ts (ย่อ)
export const routes: Routes = [
  { path: 'login', loadComponent: () => import('./features/auth/login/login.page') },
  { path: '403', loadComponent: () => import('./features/errors/forbidden/forbidden.page') },
  {
    path: '',
    component: ShellComponent,
    canActivate: [authGuard],
    canActivateChild: [authGuard],
    children: [
      { path: 'dashboard', data: { roles: ['ADMIN', 'STAFF'] }, loadComponent: /* ... */ },
      { path: 'materials', loadComponent: /* ... */ },
      { path: 'materials/new', data: { roles: ['ADMIN', 'STAFF'] }, loadComponent: /* ... */ },
      { path: 'materials/:id/edit', data: { roles: ['ADMIN'] }, loadComponent: /* ... */ },
      { path: 'inventory/transactions', loadComponent: /* ... */ },
      { path: 'inventory/history', loadComponent: /* ... */ },
      { path: 'settings/users', data: { roles: ['ADMIN'] }, loadComponent: /* ... */ },
      { path: 'settings/categories', data: { roles: ['ADMIN'] }, loadComponent: /* ... */ },
      { path: '', pathMatch: 'full', redirectTo: () =>
          inject(AuthService).user()?.role === 'USER' ? '/inventory/transactions' : '/dashboard' },
    ],
  },
  { path: '**', redirectTo: '' },
];
```

- เมนูใน sidebar ซ่อนตาม role โดยใช้ข้อมูล role ชุดเดียวกับ `data.roles` ของ route แต่ back-end ยังเป็นตัวบังคับสิทธิ์จริง
- Error จาก API: `shared/utils/api-error.ts` ดึง `error.message` ไปแสดงใน `MatSnackBar` ส่วน `VALIDATION_ERROR` ใช้ `error.details` ใส่ error ให้แต่ละช่องในฟอร์ม (`control.setErrors({ server: message })`)

### 8.4 Transaction Form (Reactive Forms)

- `FormGroup { type, note, items: FormArray<FormGroup{ material, quantity, unitPrice }> }`
- **Toggle IN/OUT** แสดงเฉพาะ ADMIN และ STAFF ส่วน USER ถูกกำหนดเป็น `OUT` ตายตัว
- **ค้นหาวัสดุ:** `mat-autocomplete` + `valueChanges.pipe(debounceTime(300), distinctUntilChanged(), switchMap(...))` เรียก `GET /materials?search=&limit=10`
- ถ้าเลือกวัสดุที่อยู่ในรายการแล้ว **ให้ focus ที่บรรทัดเดิม** แทนการเพิ่มบรรทัดใหม่
- ตอนเลือกวัสดุให้เก็บ `currentQuantity` ล่าสุดจากผลค้นหาไว้ในบรรทัดนั้น
- **Validators ของ `quantity`:** `required`, `min(1)`, `pattern(/^\d+$/)` และในโหมด OUT มี validator `maxStock` ที่เทียบกับ `currentQuantity` ของบรรทัด โดยต้องเรียก `updateValueAndValidity()` ทุกบรรทัดเมื่อสลับ IN/OUT
- ถ้าเกินยอด แสดง `<mat-error>` สีแดง และปุ่ม "ยืนยันรายการ" ใช้ `[disabled]="form.invalid || saving()"`
- ช่อง `unitPrice` แสดงเฉพาะโหมด IN และไม่บังคับกรอก
- **สำเร็จ:** snackbar "บันทึกรายการสำเร็จ (TXN-...)" แล้ว reset ฟอร์ม
- **ได้ `INSUFFICIENT_STOCK` จาก server** (ยอดเปลี่ยนระหว่างกรอก): แสดง message จาก server และโหลดยอดของวัสดุในฟอร์มใหม่

### 8.5 Material List

- `mat-table` + `mat-paginator` + `mat-sort` แบบ server-side โดย map `page`, `limit`, `sortBy`, `sortOrder` ไปที่ query string
- ช่องค้นหา debounce 300ms, dropdown หมวดหมู่ และ checkbox "เฉพาะสต็อกต่ำ" (`lowStock=true`)
- เก็บ filter และหน้าปัจจุบันไว้ใน query params ของ URL เพื่อให้กดย้อนกลับหรือแชร์ลิงก์แล้วได้หน้าเดิม
- `status-badge`: สีแดง "เตือนสต็อกต่ำ" เมื่อ `currentQuantity <= minStock` นอกนั้นเป็นสีเขียว
- ปุ่ม "เพิ่ม" แสดงเฉพาะ ADMIN และ STAFF ส่วนปุ่ม "แก้ไข" แสดงเฉพาะ ADMIN

### 8.6 Dashboard UI

หน้าเน้นกราฟ (SVG วาดเอง ไม่ใช้ chart library) กดการ์ดหรือปุ่ม "ดูตาราง" เพื่อเปิดตารางเต็มใน dialog · ชี้/โฟกัสกราฟแสดง tooltip · แบ่ง 2 โซน: "ในช่วงที่เลือก" (เปลี่ยนตามช่วงวันที่) และ "สถานะปัจจุบัน" (ยอด ณ วันนี้)

| Widget | ข้อมูลจาก | รายละเอียด |
|---|---|---|
| ตัวเลือกช่วงข้อมูล (บนสุด) | `/dashboard/data-range` | แบบ Looker: ทุกปี (ค่าเริ่มต้น = ตั้งแต่รายการแรก), ปีงบนี้, ปีงบที่แล้ว, 12 เดือน, 90 วัน, 30 วัน หรือกำหนดวันที่เอง · ไม่จำค่าเมื่อรีเฟรช |
| KPI ×5 | `/dashboard/summary` + ช่วงที่เลือก | มูลค่าคงเหลือ (→ ตารางตามหมวด), ต้องสั่งซื้อ (→ ตารางควรสั่งซื้อ), หมดสต็อก (→ รายการวัสดุ), เบิกในช่วงนี้ + sparkline (→ รายการเบิกล่าสุด 10 รายการ ลิงก์ไปหน้าประวัติที่กรองช่วงไว้), ไม่เคยถูกเบิก (→ `/dashboard/unused` ไม่เคยเลย / 90 / 180 วัน) |
| แนวโน้มการเบิก | `/dashboard/withdrawal-trend` | แท่งแนวตั้ง · ≤ 18 เดือนแสดงรายเดือน, ≤ 60 เดือนรายไตรมาสปีงบ, ยาวกว่านั้นรายปีงบ |
| เบิกมากที่สุด 10 อันดับ | `/dashboard/top-withdrawn?from&to` | แท่งแนวนอน · ตารางสลับจำนวน/ครั้งได้ |
| การเบิกแยกตามหน่วยงานที่ใช้ | `/dashboard/by-department?from&to` | แท่งแนวนอน 7 อันดับ + "อื่น ๆ" · ตารางมีครั้งและมูลค่า กดไปหน้าประวัติที่กรองไว้ |
| จัดซื้อตามปีงบ / อายุสต็อก | `/dashboard/procurement` | แท่งซ้อนต่อปีงบที่ช่วงครอบคลุม: เบิกไปแล้ว / ยังเหลือ · ⚠ อายุ ≥ 3 ปีและยังมีของ · ตารางแยกโครงการ |
| มูลค่าคลังตามหมวด | `/dashboard/summary` (`valueByCategory`) | โดนัท 5 หมวด + "อื่น ๆ" |
| สต็อกตามสถานที่เก็บ | `/dashboard/by-location` | แท่งแนวนอน · ตารางกางรายการวัสดุต่อสถานที่ (`/dashboard/by-location/:id/materials`) |
| ควรสั่งซื้อ | `/dashboard/reorder-suggestions` | 5 รายการแรกพร้อม chip สถานะ · ตารางเต็มใน dialog |
| งานค้างด้านคุณภาพข้อมูล | `/dashboard/summary` | 4 ช่อง · ตารางพร้อมลิงก์ไปแก้ |
| ปุ่ม "ส่งออก Excel" | `/dashboard/export` | หัวหน้า Dashboard (ไม่ขึ้นกับช่วงที่เลือก) |

### 8.7 Decimal และวันที่

- `unitPrice` มาจาก API เป็น **string** เพราะ Prisma Decimal ดังนั้นใน model ต้องกำหนดเป็น `string | null` และแสดงผลด้วย `DecimalPipe` หลังแปลงเป็นตัวเลข
- แสดงวันที่ด้วย `DatePipe` โดยตั้ง timezone เป็น `Asia/Bangkok` และ locale `th` ผ่าน `DATE_PIPE_DEFAULT_OPTIONS` และ `LOCALE_ID`

---

## 9. Infrastructure

`backend/docker-compose.yml` (ย่อ ดูไฟล์จริงสำหรับ healthcheck และ DB สำหรับ test):

```yaml
# backend/docker-compose.yml
services:
  postgres:
    image: postgres:16-alpine
    container_name: inventory_db
    restart: unless-stopped
    env_file: .env
    ports:
      - "5432:5432"
    volumes:
      - postgres_data:/var/lib/postgresql/data

volumes:
  postgres_data:
```

`.env.example` (commit ไฟล์นี้ได้ แต่ห้าม commit `.env`):

```dotenv
POSTGRES_USER=postgres
POSTGRES_PASSWORD=change-me
POSTGRES_DB=inventory_db
DATABASE_URL=postgresql://postgres:change-me@localhost:5432/inventory_db
TEST_DATABASE_URL=postgresql://postgres:change-me@localhost:5432/inventory_test
JWT_SECRET=change-me-to-a-long-random-string
SESSION_HOURS=8
PORT=3000
NODE_ENV=development
SEED_ADMIN_USERNAME=Admin
SEED_ADMIN_PASSWORD=change-me
SEED_ADMIN_NAME=ผู้ดูแลระบบ
```

---

## 10. การตัดสินใจ

| # | เรื่อง | ผล / ข้อเสนอ | สถานะ |
|---|---|---|---|
| D1 | Frontend framework | Angular + TypeScript | ✅ ตัดสินใจแล้ว |
| D2 | ที่เก็บ token | HttpOnly cookie + ให้ front-end และ API อยู่ origin เดียว | ✅ ตัดสินใจแล้ว |
| D7 | Back-end | Node.js + TypeScript + Express 5 + Prisma | ✅ ตัดสินใจแล้ว |
| D3 | STAFF เห็น Dashboard ได้ไหม | ได้ | ✅ ตัดสินใจแล้ว |
| D4 | ค่าคงที่ในการแนะนำการสั่งซื้อ | 90 / 14 / 30 วัน | ✅ ตัดสินใจแล้ว |
| D5 | จำนวนเป็นจำนวนเต็มเสมอไหม | จำนวนเต็มเสมอ (`Int`) | ✅ ตัดสินใจแล้ว |
| D6 | แก้ `code` วัสดุหลังสร้างแล้วได้ไหม | ได้ (ADMIN) ถ้าไม่ซ้ำ | ✅ ตัดสินใจแล้ว |

| D8 | Login ด้วยอะไร | username ข้อความธรรมดา (ไม่ใช้ email ในระบบเลย) | ✅ ตัดสินใจแล้ว |
| S1 | Admin คนแรก | username `Admin` · รหัสผ่านกำหนดใน `backend/.env` (ไม่ขึ้น Git) ควรเปลี่ยนหลัง login ครั้งแรก | ✅ ตัดสินใจแล้ว |

ยังไม่ได้ยืนยัน: หมวดหมู่ตั้งต้น (ข้อเสนอ: 5 หมวดเดียวกับข้อมูลจำลอง) ใช้ใน seed ของ Part 2

*Document Version: 2.1.0 | 2026-09-28*
