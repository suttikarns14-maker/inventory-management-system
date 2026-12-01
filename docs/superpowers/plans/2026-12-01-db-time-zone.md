# D28 แก้เวลาใน DB ที่ช้ากว่าจริง 7 ชั่วโมง Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** เวลาใน DB ต้องตรงกับเวลาจริงทั้งข้อมูลเดิมและใหม่ โดยเวลาที่แอปแสดงไม่เปลี่ยน

**Architecture:** Migration บวก 7 ชม. ให้ 20 คอลัมน์ในคำสั่ง `DO` เดียว BE เชื่อมต่อแบบ UTC และตรวจ migration กับ timezone ก่อนเปิด port จากนั้นซ้อมและเทียบทุกแถวบนสำเนา แล้วจึงขออนุญาตทำกับ DB จริง

**Tech Stack:** Prisma 7 + `@prisma/adapter-pg` 7.10, PostgreSQL 16 (Docker), Vitest

**Spec:** `docs/superpowers/specs/2026-12-01-db-time-zone-design.md` (อนุมัติแล้ว 2026-12-01)

## Global Constraints

- ทำบน branch `fix/db-time-zone` · commit ในเครื่องได้หลังผู้ใช้อนุมัติแผน · **ห้าม merge/push จนกว่าผู้ใช้จะสั่ง**
- **ก่อน Task 1 ผู้ใช้ต้องปิด BE ที่ 3000/3100, Studio และ script ที่ใช้ DB** และปิดไว้จนจบ Task 5 ถ้าต้องใช้เว็บก่อน Task 5 Step 5 ให้หยุดงาน กลับไป `develop` ก่อนเปิด BE และปิด BE ก่อนกลับมา branch นี้ · **ตั้งแต่เริ่ม Task 5 Step 5 ห้ามเปิดโค้ดก่อน D28 กับ DB จริง**
- **ห้ามแก้ DB จริงก่อนผู้ใช้อนุญาตใน Task 5 Step 1** ใน Task 4 อ่าน DB จริงได้เพื่อทำสำเนาเท่านั้น
- `backend/.env` ชี้ไป DB จริง ใน Task 1–4 **คำสั่ง Prisma และ script ต้องกำหนด `DATABASE_URL` เอง** ยกเว้น Vitest ที่ใช้ `TEST_DATABASE_URL` อยู่แล้ว · ก่อน deploy ต้องรัน `npx prisma migrate status` และชื่อ DB ในผลลัพธ์ต้องถูก · ห้ามแสดง URL หรือค่าใน `.env`
- ใช้ `npx prisma migrate deploy` เท่านั้น **ห้ามใช้ `migrate dev`, `migrate reset` หรือ `db push`** · ถ้า error กับสำเนาหรือ DB จริง **ห้าม** `migrate resolve` ให้หยุดและรายงาน
- สร้างและลบได้เฉพาะ DB ชื่อ `inventory_d28_check` และ `inventory_d28_restore` · ก่อนสร้างหรือลบต้องตรวจว่าชื่อตรงทุกตัวอักษร ถ้าพบตั้งแต่ก่อนเริ่มงาน ให้ถามผู้ใช้ก่อนลบ
- เปลี่ยนแค่ 20 คอลัมน์ และบวก `interval '7 hours'` พอดี · ไม่แก้ `snapshot`, `reference_counters`, `_prisma_migrations`, `schema.prisma`, `docker-compose.yml`, FE, mock หรือ dependency
- ข้อมูลที่ใช้เทียบและไฟล์ dump ของสำเนามีข้อมูลจริง ให้เก็บใน scratchpad ห้าม commit และลบเมื่อเสร็จ · script ชั่วคราวชื่อ `backend/d28-rehearsal.tmp.ts` ห้าม commit และลบใน Task 5
- คำสั่งรันใน `backend/` ด้วย Bash ยกเว้นคำสั่งที่ระบุไว้ · ตั้ง PATH ของ Git/Docker ตาม handoff §4 · ถ้า Vitest ขึ้น "failed to find the runner" ให้รันจาก PowerShell ตาม handoff §4

## Review Focus

1. **DB ใหม่ที่ยังไม่มี `_prisma_migrations`** → BE ต้องบอกว่ายังไม่ได้ migrate ไม่ใช่แสดง SQL error (Task 2)
2. **migration เคยไม่สำเร็จและถูก mark เป็น rolled back แล้วรันใหม่สำเร็จ** → BE ต้องเปิดได้ (Task 2)
3. **เชื่อมต่อ DB ไม่ได้** → BE ต้องจบด้วย exit code 1 โดยไม่แสดงรหัสผ่านหรือ URL (Task 2)
4. **กู้คืนวัสดุที่ลบก่อน D28** → เวลาต้องตรงกับ `snapshot` ไม่ถูกบวกซ้ำ (Task 3)
5. **กรอง Dashboard วันเดียวตรงเที่ยงคืน** → ต้องรวมรายการ 00:00 น. และไม่รวมรายการก่อนหน้านั้น 1 ms (Task 3)

## File Structure

| ไฟล์ | หน้าที่ |
|---|---|
| `backend/prisma/migrations/20261201120000_fix_stored_times/migration.sql` (ใหม่) | บวกเวลาเดิมและด่านตรวจ |
| `backend/test/time-columns.ts` (ใหม่) | รายการ 20 คอลัมน์, ข้อมูลตัวอย่าง และฟังก์ชันเก็บข้อมูลไว้เทียบ (ใช้ทั้งใน test และตอนซ้อม) ห้าม import `src/lib/prisma.ts` หรือ `test/helpers.ts` |
| `backend/test/time-migration.test.ts` (ใหม่) | test ของ migration |
| `backend/test/database-ready.test.ts` (ใหม่) | test ของตัวตรวจก่อนเปิด BE |
| `backend/test/time-zone.test.ts` (ใหม่) | test การเชื่อมต่อ ขอบเดือน ปีงบ การกรอง และการกู้คืน |
| `backend/src/lib/prisma.ts` | `assertDatabaseReady` และการเชื่อมต่อ UTC |
| `backend/src/server.ts` | ตรวจ DB ก่อน `listen` |
| `backend/prisma/seed.ts` | การเชื่อมต่อ UTC |
| `backend/d28-rehearsal.tmp.ts` (ชั่วคราว) | เก็บและเทียบข้อมูลก่อน/หลัง |

---

### Task 1: Migration แก้เวลาเดิม

**Files:**
- Create: `backend/test/time-columns.ts`, `backend/test/time-migration.test.ts`, `backend/prisma/migrations/20261201120000_fix_stored_times/migration.sql`

**Interfaces** (`time-columns.ts`):
```ts
export const TIME_COLUMNS: Record<string, readonly string[]>; // 13 ตาราง 20 คอลัมน์ ตามตารางในสเปก §5.2
export type TableState = Record<string, { rest: string; times: Record<string, number | null> }>;
/** Adds linked rows until each of the 20 columns has at least one value. */
export async function seedEveryTimeColumn(db: Tx): Promise<void>;
/** Every row of the 13 tables, keyed by primary key: real instants (epoch ms) and an md5 of all other columns. */
export async function readTimes(db: Pick<Tx, '$queryRawUnsafe'>): Promise<Record<string, TableState>>;
/** Trigger name -> tgenabled of the two append-only triggers; expected 'O' for both. */
export async function readTriggers(db: Pick<Tx, '$queryRawUnsafe'>): Promise<Record<string, string>>;
```
- `Tx` ใช้ `import type` จาก `src/lib/prisma.js` เท่านั้น
- `seedEveryTimeColumn` ใช้ UUID และชื่อ/รหัสที่ขึ้นต้นด้วย `D28-` · สร้างคำขอ 2 ใบ: ใบแรก `decidedAt`/`receivedAt` เป็น `null` ใบที่สองมีค่าทั้งคู่ · `snapshot` เป็น `{ createdAt: '2026-11-30T17:00:00.000Z' }` · สร้างแถวที่ถูกอ้างถึงเอง (รวมหน่วยงานและห้อง) เพื่อให้ใช้กับสำเนา DB จริงได้
- `readTimes` ใช้ `(extract(epoch FROM t."<col>") * 1000)::float8` และ `md5((to_jsonb(t) - ARRAY['<col>', ...]::text[])::text)` · primary key คือ `COALESCE(to_jsonb(t)->>'id', to_jsonb(t)->>'material_id', to_jsonb(t)->>'proposal_id')`

- [ ] **Step 1: ตรวจเครื่อง**
  - ผู้ใช้ยืนยันว่าปิด BE/Studio/script แล้ว และพอร์ต 3000/3100 ว่าง
  - อยู่ branch `fix/db-time-zone` และ Docker พร้อม
  - commit เอกสารที่อนุมัติแล้ว: `git add ../docs && git commit -m "docs: design and plan for D28 stored times"`
  - `npm test` ผ่าน 165 ข้อ · ถ้ารันช่วง 00:00–06:59 ของวันที่ 1 และไม่ผ่านแค่ `compares monthly withdrawals…` ให้บันทึกไว้แล้วทำต่อ ถ้ามีข้ออื่นไม่ผ่านให้หยุด

- [ ] **Step 2: เขียน `time-columns.ts` และ test ที่ยังไม่ผ่าน** ใน `time-migration.test.ts`

อ่าน `sql` จากไฟล์ migration จริงใน `beforeAll` ใช้ `resetDb()` ใน `beforeEach` และสร้างข้อมูลผ่าน `prisma` สร้าง client `bangkok` และ `utc` ด้วย `new PrismaPg({ connectionString: process.env['DATABASE_URL'], options: '-c TimeZone=…' })` แล้ว disconnect ใน `afterAll` ก่อนเริ่มต้องตรวจว่า `current_database()` คือ `inventory_test` ส่วน `inRollback` เปิด `$transaction` แล้ว throw error เฉพาะตอนจบเพื่อ rollback เสมอ และส่ง error อื่นต่อ

```ts
const HOURS_7 = 7 * 3_600_000;

it('moves all 20 columns by exactly 7 hours and changes nothing else', async () => {
  await seedEveryTimeColumn(prisma);
  expect(Object.values(TIME_COLUMNS).flat()).toHaveLength(20);
  await inRollback(async (tx) => {
    await tx.$executeRawUnsafe(`SET LOCAL TimeZone = 'Asia/Bangkok'`);
    const before = await readTimes(tx);
    for (const [table, cols] of Object.entries(TIME_COLUMNS)) {
      for (const col of cols) expect(Object.values(before[table]!).some((r) => r.times[col] !== null), `${table}.${col}`).toBe(true);
    }
    await tx.$executeRawUnsafe(sql);
    const expected = structuredClone(before);
    for (const rows of Object.values(expected)) for (const r of Object.values(rows)) {
      for (const [c, v] of Object.entries(r.times)) if (v !== null) r.times[c] = v + HOURS_7;
    }
    expect(await readTimes(tx)).toEqual(expected); // nulls and the md5 of the other columns (snapshot included) are equal
    expect(await readTriggers(tx)).toEqual({ deletion_logs_append_only: 'O', deletion_restores_append_only: 'O' });
  });
});
```

test อื่นในไฟล์เดียวกัน:

| ชื่อ test | สิ่งที่ตรวจ |
|---|---|
| `keeps both logs append-only afterwards` | `it.each` ของ `deletion_logs`/`deletion_restores` × `UPDATE`/`DELETE` (4 กรณี) · แต่ละกรณีใช้ `inRollback` แยก เพราะ error ทำให้ transaction ใช้ต่อไม่ได้: seed, ตั้ง session Bangkok, รัน `sql` แล้ว `rejects.toThrow(/append-only/)` |
| `refuses data outside an Asia/Bangkok session` | seed แล้ว `utc.$executeRawUnsafe(sql)` ต้อง error `/Asia\/Bangkok/` · `readTimes` และ `readTriggers` ก่อน/หลังเท่ากัน |
| `accepts an empty database in any time zone` | หลัง `resetDb()` ใน `inRollback` ตั้ง session เป็น UTC แล้ว `sql` ต้อง `resolves` |
| `undoes everything when a step fails` | ใช้ `const broken = sql.replace(/END;\s*\$\$;\s*$/, () => "RAISE EXCEPTION 'D28 test failure'; END; $$;")` · `broken !== sql` · seed แล้ว `bangkok.$executeRawUnsafe(broken)` ต้อง error `/D28 test failure/` · `readTimes` และ `readTriggers` ก่อน/หลังเท่ากัน · ห้ามครอบด้วย transaction เพราะต้องพิสูจน์ว่าคำสั่งเดียวย้อนกลับเองได้ |

- [ ] **Step 3: รัน test** `npx vitest run test/time-migration.test.ts` → ต้องไม่ผ่านด้วย `ENOENT` เพราะยังไม่มีไฟล์ migration

- [ ] **Step 4: สร้าง `migration.sql`** ให้เหมือนข้างล่างทุกตัวอักษร (2026-12-01 ลองบน `inventory_test` แล้ว rollback: session Bangkok บวก 7 ชม. พอดีและ trigger เปิดอยู่ ส่วน session UTC ถูกปฏิเสธ)

```sql
-- D28: Prisma stored every time 7 hours early (UTC digits read in an Asia/Bangkok session).
-- Data from before this migration only; the code that goes with it connects in UTC.
-- One DO statement, so any error undoes everything, including the trigger changes.
-- Before running on any database with data: docs/superpowers/specs/2026-12-01-db-time-zone-design.md
DO $$
BEGIN
  LOCK TABLE users, categories, materials, material_units, purchase_proposals, stock_transactions,
    unit_moves, withdrawal_requests, deletion_logs, deletion_restores, material_images,
    purchase_proposal_images, purchase_proposal_decisions IN ACCESS EXCLUSIVE MODE;

  IF EXISTS (SELECT 1 FROM users) AND current_setting('TimeZone') <> 'Asia/Bangkok' THEN
    RAISE EXCEPTION 'D28: expected TimeZone Asia/Bangkok but found %. Nothing was changed. See docs/superpowers/specs/2026-12-01-db-time-zone-design.md',
      current_setting('TimeZone');
  END IF;

  ALTER TABLE deletion_logs DISABLE TRIGGER deletion_logs_append_only;
  ALTER TABLE deletion_restores DISABLE TRIGGER deletion_restores_append_only;

  UPDATE users SET created_at = created_at + interval '7 hours', updated_at = updated_at + interval '7 hours';
  UPDATE categories SET created_at = created_at + interval '7 hours', updated_at = updated_at + interval '7 hours';
  UPDATE materials SET created_at = created_at + interval '7 hours', updated_at = updated_at + interval '7 hours';
  UPDATE material_units SET created_at = created_at + interval '7 hours', updated_at = updated_at + interval '7 hours';
  UPDATE purchase_proposals SET created_at = created_at + interval '7 hours', updated_at = updated_at + interval '7 hours';
  UPDATE stock_transactions SET created_at = created_at + interval '7 hours';
  UPDATE unit_moves SET created_at = created_at + interval '7 hours';
  UPDATE withdrawal_requests SET created_at = created_at + interval '7 hours',
    decided_at = decided_at + interval '7 hours', received_at = received_at + interval '7 hours';
  UPDATE deletion_logs SET deleted_at = deleted_at + interval '7 hours';
  UPDATE deletion_restores SET restored_at = restored_at + interval '7 hours';
  UPDATE material_images SET updated_at = updated_at + interval '7 hours';
  UPDATE purchase_proposal_images SET updated_at = updated_at + interval '7 hours';
  UPDATE purchase_proposal_decisions SET decided_at = decided_at + interval '7 hours';

  ALTER TABLE deletion_logs ENABLE TRIGGER deletion_logs_append_only;
  ALTER TABLE deletion_restores ENABLE TRIGGER deletion_restores_append_only;
END;
$$;
```

- [ ] **Step 5: รัน test** `npx vitest run test/time-migration.test.ts` → ผ่าน 8 ข้อ (`globalSetup` จะ deploy ลง `inventory_test`) · ถ้า deploy ไม่สำเร็จให้หยุด ห้ามใช้ `resolve` หรือ `reset`

- [ ] **Step 6: Commit** `git add test/time-columns.ts test/time-migration.test.ts prisma/migrations && git commit -m "fix: add migration that corrects stored times (D28)"`

---

### Task 2: ตรวจ DB ก่อนเปิด BE

ต้องทำก่อน Task 3 หลัง Task นี้ BE จะยังไม่เปิดกับ DB ใดเลย เพราะการเชื่อมต่อยังเป็น Bangkok ซึ่งตั้งใจให้เป็นแบบนั้น

**Files:**
- Create: `backend/test/database-ready.test.ts`
- Modify: `backend/src/lib/prisma.ts`, `backend/src/server.ts`

**Interfaces:**
- Consumes: ชื่อ migration `20261201120000_fix_stored_times`
- Produces: `export async function assertDatabaseReady(db: Pick<Tx, '$queryRaw'> = prisma): Promise<void>` ถ้าไม่พร้อมให้ throw `Error` ด้วยข้อความนี้ (`<tz>` คือค่าที่พบ):
  - `ฐานข้อมูล <ชื่อ DB> ยังไม่ได้รัน migration 20261201120000_fix_stored_times (D28) …` (รวมคำแนะนำของ sandbox ดู `lib/prisma.ts`)
  - `การเชื่อมต่อ DB ใช้ TimeZone=<tz> แต่ต้องเป็น UTC (D28) ให้ตรวจ options ใน DATABASE_URL หรือ connection pooler`

- [ ] **Step 1: เขียน test ที่ยังไม่ผ่าน** ใช้ `inRollback` แบบ Task 1 (คัดลอกมาเป็นฟังก์ชันในไฟล์นี้ได้) และ `SET LOCAL TimeZone` ก่อนเรียก `assertDatabaseReady(tx)` ทุกกรณี

| ชื่อ test | เตรียม | ผลที่ต้องได้ |
|---|---|---|
| `accepts a migrated database in a UTC session` | UTC | `resolves.toBeUndefined()` |
| `rejects a session that is not UTC` | Bangkok | error มี `TimeZone=Asia/Bangkok` |
| `rejects when the migration has no row` | UTC + ลบแถวนี้ | error มี `ยังไม่ได้รัน migration` |
| `rejects an unfinished migration` | UTC + `finished_at = NULL` | เหมือนข้อบน |
| `rejects a rolled-back migration` | UTC + `rolled_back_at = now()` | เหมือนข้อบน |
| `accepts a later success after a rolled-back try` | UTC + เพิ่มแถวชื่อเดียวกันที่ `rolled_back_at` มีค่าและ `finished_at` ว่าง | `resolves.toBeUndefined()` |
| `explains a database without migrations` | UTC + `ALTER TABLE _prisma_migrations RENAME TO d28_hidden` | error มี `ยังไม่ได้รัน migration` |

ทดสอบ `server.ts` เป็น process แยก: ใช้ `execFile(process.execPath, ['--import', 'tsx', 'src/server.ts'], { cwd, env, timeout: 20_000 })` โดยหา `cwd` ของ `backend/` จาก `import.meta.url` และตั้ง `PORT: '3999'`, `SANDBOX: 'false'`, `NODE_ENV: 'test'` แก้ URL ด้วย `new URL(process.env['DATABASE_URL']!)`

```ts
it('exits before listening when DATABASE_URL overrides UTC', async () => {
  // url.searchParams.set('options', '-c TimeZone=Asia/Bangkok')
  expect(result.code).toBe(1);
  expect(result.stderr).toContain('TimeZone=Asia/Bangkok');
  expect(result.stdout).not.toContain('API listening');
});

it('exits without showing the password when the database is unreachable', async () => {
  // url.hostname = '127.0.0.1'; url.port = '1'; url.password = 'D28-secret'
  expect(result.code).toBe(1);
  expect(result.stdout + result.stderr).not.toContain('D28-secret');
  expect(result.stdout + result.stderr).not.toContain('postgresql://');
  expect(result.stdout).not.toContain('API listening');
});
```

- [ ] **Step 2: รัน test** `npx vitest run test/database-ready.test.ts` → ต้องไม่ผ่านเพราะยังไม่มี `assertDatabaseReady`
- [ ] **Step 3: เขียน `assertDatabaseReady`** ใช้ `to_regclass('_prisma_migrations')` เช็กว่ามีตารางก่อนค้นหา ต้องมีแถวที่ `finished_at IS NOT NULL AND rolled_back_at IS NULL` เช็ก migration ก่อน แล้วค่อยเช็ก `current_setting('TimeZone') = 'UTC'`
- [ ] **Step 4: แก้ `server.ts`** เรียก `await assertDatabaseReady()` ก่อน `createApp().listen` ถ้า error ให้ `console.error` เฉพาะ `error.message` (ห้าม log ทั้ง object) แล้ว `await prisma.$disconnect()` และ `process.exit(1)` ห้ามเรียกการตรวจนี้ใน `createApp()`
- [ ] **Step 5: รัน test** `npx vitest run test/database-ready.test.ts && npm run typecheck` → ผ่าน 9 ข้อ และ typecheck ผ่าน
- [ ] **Step 6: Commit** `git add src/lib/prisma.ts src/server.ts test/database-ready.test.ts && git commit -m "fix: refuse to start on a database that is not ready for D28"`

---

### Task 3: เชื่อมต่อแบบ UTC

**Files:**
- Create: `backend/test/time-zone.test.ts`
- Modify: `backend/src/lib/prisma.ts`, `backend/prisma/seed.ts`

**Interfaces:**
- Consumes: `assertDatabaseReady()` จาก Task 2
- Produces: `prisma` ที่ใช้ `TimeZone=UTC` ทุกการเชื่อมต่อ โดย type เดิมไม่เปลี่ยน

- [ ] **Step 1: เขียน test** ใช้ `seedBasics()` ใน `beforeEach` และ `vi.useRealTimers()` ใน `afterEach` สร้างรายการด้วย Prisma โดยตรงเพื่อกำหนด `createdAt` ส่วน `instant(d)` คือ `new Date('…+07:00')`

| ชื่อ test | ข้อมูล | ผลที่ต้องได้ |
|---|---|---|
| `sends and stores exact instants` | `2026-11-30T18:00:00.123Z` ทั้งใน raw SQL (`::timestamptz`) และ `category.createdAt` | `TimeZone` เป็น `UTC` · epoch ms ใน SQL ทั้งสองแบบเท่ากับ `d.getTime()` · Prisma อ่าน category กลับได้เท่า `d` |
| `stores default times on the real clock` | category ที่ไม่ระบุ `createdAt` | SQL `abs(extract(epoch FROM created_at - clock_timestamp()))::float8` < 60 |
| `splits months at Bangkok midnight` | `vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-15T05:00:00Z') })` · OUT กระดาษ 1 รีม เมื่อ 30 พ.ย. 23:59:59.999, 2 รีม เมื่อ 1 ธ.ค. 00:00, 4 รีม เมื่อ 1 ธ.ค. 06:59 | `monthlyWithdrawals()`: `2026-11` = 1 และ `2026-12` = 6 |
| `splits fiscal years at Bangkok midnight` | IN แบบ SERIAL ที่ไม่ระบุปีงบ ใบละ 1 ชิ้น (มี item และ `transaction_units`): 30 ก.ย. 2026 23:59:59.999, 1 ต.ค. 00:00, 1 ต.ค. 06:59 | `procurement()`: ปี 2570 `receivedQty` = 2 และปี 2569 = 1 |
| `filters one Bangkok day exactly` | OUT ชุดเดียวกับ test เดือน | `topWithdrawn({ from: '2026-12-01', to: '2026-12-01', sortBy: 'quantity', limit: 10 })` ได้กระดาษ `totalQuantity` = 6 |
| `restores a pre-D28 snapshot at its original time` | ตั้ง `createdAt` ของกระดาษเป็น `2026-11-30T17:00:00.000Z` · ลบผ่าน API (`confirmCode: 'OFF-001'`, `reason: 'ข้อมูลทดสอบ'`) · ตรวจว่า `snapshot.material.createdAt` เป็น ISO เดียวกัน · กู้คืนผ่าน API ด้วย `reason: 'กู้'` | ลบและกู้คืนสำเร็จ (200) · epoch ms ของ `materials.created_at` ใน SQL เท่ากับเวลานั้น |

- [ ] **Step 2: รัน test กับการเชื่อมต่อแบบเดิม** `npx vitest run test/time-zone.test.ts` → test เดือน ปีงบ เวลาที่ส่ง เวลา default และการกู้คืน **ต้องไม่ผ่าน 5 ข้อ** ส่วน test การกรองผ่านได้ เพราะทั้งสองฝั่งช้าเท่ากัน · ถ้า test เดือนหรือปีงบผ่าน ให้หยุดตรวจ เพราะ test ยังจับบั๊กไม่ได้
- [ ] **Step 3: ตั้งการเชื่อมต่อเป็น UTC** เพิ่ม `options: '-c TimeZone=UTC'` ใน `PrismaPg` ทั้งสองไฟล์ และใส่คอมเมนต์ใน `lib/prisma.ts` ว่า `// D28: the adapter sends UTC digits without an offset, so the session must be UTC.` ห้ามแก้ `dashboard.service.ts`
- [ ] **Step 4: รัน test** `npx vitest run test/time-zone.test.ts` → ผ่าน 6 ข้อ · `npm test` → ผ่านทั้งหมด **188 ข้อ** (165 + 8 + 9 + 6) · `npm run typecheck` → ผ่าน
- [ ] **Step 5: Commit** `git add src/lib/prisma.ts prisma/seed.ts test/time-zone.test.ts && git commit -m "fix: connect to PostgreSQL in UTC so stored times are real (D28)"`
- [ ] **Step 6: Review โค้ดก่อนซ้อม** ตรวจ diff ของ Task 1–3 เทียบกับสเปก แก้ปัญหาที่พบและรัน Step 4 ซ้ำก่อนไป Task 4 · ถ้ามีคนแก้ migration หลังจากซ้อมแล้ว ต้องเริ่ม Task 4 ใหม่

---

### Task 4: ซ้อมบนสำเนา DB จริง

ไม่มี commit ผลลัพธ์ของ Task นี้คือรายงานที่ผู้ใช้ใช้ตัดสินใจ

**Files:** Create (ชั่วคราว): `backend/d28-rehearsal.tmp.ts`

**Interfaces** (script อ่าน `DATABASE_URL`, ใช้ `readTimes`/`readTriggers`/`seedEveryTimeColumn` และห้ามแสดง URL):
- `seed`: เพิ่มข้อมูลตัวอย่างผ่านการเชื่อมต่อ Bangkok ใน transaction เดียว และปฏิเสธทุก DB ที่ไม่ใช่ `inventory_d28_check`
- `snapshot <Asia/Bangkok|UTC> <file>`: อ่านอย่างเดียว (`-c default_transaction_read_only=on`) และอ่านทั้งหมดใน `$transaction` เดียวแบบ `RepeatableRead` (ตั้ง `timeout: 120_000`) บันทึก `{ db, times, app, others, triggers }`
  - `times` = `readTimes()` · `triggers` = `readTriggers()`
  - `app` = เวลาที่แอปเห็น อ่านทุกคอลัมน์ใน `TIME_COLUMNS` ผ่าน adapter ด้วย timezone ที่ระบุ แปลงเป็น ISO และใช้ primary key แบบเดียวกับ `readTimes`
  - `others` = จำนวนแถวและ `md5(string_agg(to_jsonb(t)::text, '' ORDER BY to_jsonb(t)::text))` ของตารางอื่นใน schema `public` ยกเว้น `_prisma_migrations`
  - ถ้าคอลัมน์ `timestamp…` ใน `information_schema` (ไม่รวม `_prisma_migrations`) ไม่ตรงกับ `TIME_COLUMNS` ให้จบด้วย exit code 1
- `compare <before> <after> <0|7> [--all-columns]`: ตรวจว่า primary key, `rest`, `app` และ `others` ตรงกัน · `times` ทุกค่าที่ไม่ใช่ `null` ต่างกัน 0 หรือ 7 ชม. พอดี · trigger เป็น `'O'` ทั้งคู่ · `--all-columns` บังคับให้ทั้ง 20 คอลัมน์มีอย่างน้อย 1 ค่า · แสดงจำนวนแถว จำนวนค่า และจำนวนที่ไม่ตรง ถ้ามีจุดใดไม่ตรงให้จบด้วย exit code 1

**URL ของ DB ชั่วคราว** (ทำซ้ำในทุก Bash call เพราะตัวแปรไม่คงอยู่ และเปลี่ยนชื่อเป็น `inventory_d28_restore` เมื่อใช้ DB นั้น):
```bash
export DATABASE_URL="$(node --env-file=.env -e "const u=new URL(process.env.DATABASE_URL);u.pathname='/inventory_d28_check';process.stdout.write(u.href)")"
[ "$(node -p 'new URL(process.env.DATABASE_URL).pathname')" = "/inventory_d28_check" ] || { echo "wrong DB"; exit 1; }
npx prisma migrate status   # ดูรายการที่ค้าง
```
**ทุก `migrate deploy` ใน Step 4–7 ต้องตั้ง URL และตรวจชื่อแบบตรงตัวใน Bash call เดียวกับ deploy** รวมถึงการรันซ้ำ (ใช้ `/inventory_d28_restore` ใน Step 6–7) เพราะถ้าลืม `export` Prisma จะใช้ DB จริงจาก `.env`

- [ ] **Step 1: ทำสำเนา** ตรวจว่ายังไม่มี DB ชั่วคราวทั้งสองตัว สร้าง `inventory_d28_check` แล้วใช้ `pg_dump` DB จริงลงไฟล์ใน scratchpad กู้ด้วย `psql -v ON_ERROR_STOP=1` ตรวจ exit code ของทั้งสองคำสั่ง แล้วลบไฟล์ dump ของ DB จริงทันที (อย่า pipe เพราะอาจไม่เห็น error ของ `pg_dump`)
- [ ] **Step 2: พิสูจน์ว่า BE ไม่เปิดก่อน migrate** รัน `SANDBOX=false PORT=3999 npx tsx --env-file=.env src/server.ts` ด้วย URL ของสำเนา → exit code 1 และมี `ยังไม่ได้รัน migration`
- [ ] **Step 3: เพิ่มตัวอย่างและเก็บข้อมูลก่อน migrate** `npx tsx d28-rehearsal.tmp.ts seed` → `snapshot Asia/Bangkok <scratchpad>/check-before.json` → `pg_dump` สำเนาเป็น `<scratchpad>/check-before.sql`
- [ ] **Step 4: Migrate และเทียบ** `npx prisma migrate status` ต้องเห็น `inventory_d28_check` และค้างแค่ `20261201120000_fix_stored_times` → `npx prisma migrate deploy` → `snapshot UTC …/check-after.json` → `compare …/check-before.json …/check-after.json 7 --all-columns` → exit code 0 และไม่ตรง 0 · ผลนี้ยืนยันด้วยว่า Prisma CLI ใช้ session Bangkok
- [ ] **Step 5: รันซ้ำ** `npx prisma migrate deploy` → `No pending migrations to apply` → `snapshot UTC …/check-again.json` → `compare …/check-after.json …/check-again.json 0 --all-columns` → exit code 0
- [ ] **Step 6: กู้ไฟล์ก่อน migrate** กู้ `check-before.sql` ลง `inventory_d28_restore` ที่สร้างใหม่ → ตรวจ `migrate status` → `deploy` → `snapshot UTC …/restore-before.json` → `compare …/check-before.json …/restore-before.json 7 --all-columns` → exit code 0
- [ ] **Step 7: กู้ไฟล์หลัง migrate** dump `inventory_d28_check` เป็น `<scratchpad>/check-after.sql` → ลบ `inventory_d28_restore`, สร้างใหม่ แล้วกู้ไฟล์นี้ → ตรวจ `migrate status` → `deploy` ต้องไม่มี migration ค้าง → `snapshot UTC …/restore-after.json` → `compare …/check-after.json …/restore-after.json 0 --all-columns` → exit code 0
- [ ] **Step 8: BE และ Studio**
  - เปิด BE กับสำเนาที่พอร์ต 3999 ต้องเห็น `API listening` และ `GET /api/v1/auth/me` ได้ 401 แล้วปิด BE
  - เปิด `npx prisma studio --port 5560 --browser none` กับสำเนา เทียบ `stock_transactions.created_at` 1 แถวกับ `check-after.json` โดยไม่แก้ข้อมูล แล้วปิด Studio
  - พอร์ต 3999/5560 ต้องว่าง ถ้าเวลาใน Studio ไม่ตรงให้รายงานและเพิ่มข้อห้ามใช้ Studio แก้เวลาในเอกสาร ไม่ต้องแก้ Studio
- [ ] **Step 9: เก็บกวาดและรายงาน** ลบ DB ชั่วคราวทั้งสองตัว รวมถึงไฟล์ JSON และ dump ของสำเนา แต่เก็บ script ไว้ใช้ใน Task 5 และจด SHA-256 ของ script กับ commit ที่ซ้อมลง ledger · `git status --short` ต้องเห็นแค่ script นี้ · สรุปจำนวนแถว จำนวนค่า จำนวนที่ไม่ตรง ผลการรันซ้ำ ผลการกู้ไฟล์ทั้งสองแบบ ผลของ BE และ Studio

**ถ้าผลข้อใดใน Step 2–7 ไม่ตรง ให้หยุดและรายงาน ห้ามไป Task 5** ก่อนซ้อมใหม่ให้ลบ DB ชั่วคราวและไฟล์ของรอบเดิม แล้วเริ่ม Step 1 ใหม่

---

### Task 5: DB จริงและเอกสาร

**Files:**
- Modify: `CLAUDE.md`, `backend/README.md`, `docs/implementation-spec-v2.1.md` (§3 หัวข้อ `timestamptz`), `docs/status.md`, `docs/handoff.md`
- Delete: `backend/d28-rehearsal.tmp.ts`

**Interfaces:**
- Consumes: script และผลซ้อมที่ผ่านแล้วจาก Task 4
- Produces: DB จริงที่ migrate แล้ว ไฟล์สำรองที่กู้ได้จริง และเอกสารตรงกับผลที่ทำ

คำสั่งที่ใช้กับ DB จริงต้อง `unset DATABASE_URL` ก่อน และ `npx prisma migrate status` ต้องแสดง `inventory_db` ส่วน script ให้รันด้วย `npx tsx --env-file=.env d28-rehearsal.tmp.ts …` และ `db` ใน snapshot ต้องเป็น `inventory_db`

- [ ] **Step 1: ⛔ ขออนุญาต** ส่งผลซ้อม แล้วถามว่า: **"อนุญาตให้สำรองและ migrate DB จริง (`inventory_db`) ตาม Task 5 ไหมครับ"** หยุดจนกว่าผู้ใช้จะตอบอนุญาต การอนุมัติสเปก แผน หรือวิธีทำงาน **ไม่นับ**
- [ ] **Step 2: ตรวจก่อนเริ่ม** ผู้ใช้ยืนยันว่าปิด BE/Studio/script แล้ว · พอร์ต 3000/3100 ว่าง · ไม่มี client อื่นของ `inventory_db` ใน `pg_stat_activity` · `git status --short` มีแค่ script ชั่วคราว · `git diff <commit ที่ซ้อม> -- .` (ทั้ง `backend/`) ว่าง และ SHA-256 ของ script ตรงกับตอนซ้อม ถ้าไม่ตรงให้ซ้อมใหม่ · `migrate status` ค้างแค่ `20261201120000_fix_stored_times`
- [ ] **Step 3: เก็บข้อมูลและสำรอง** `snapshot Asia/Bangkok <scratchpad>/real-before.json` แล้วสำรองเป็น `backups/before-fix-stored-times-$(date +%Y%m%d-%H%M%S).sql` ด้วยคำสั่งใน handoff §4 · exit code ต้องเป็น 0 ไฟล์ต้องไม่ว่าง และมี `PostgreSQL database dump complete`
- [ ] **Step 4: พิสูจน์ว่าไฟล์สำรองกู้ได้** กู้ลง `inventory_d28_restore` ด้วย `ON_ERROR_STOP=1` → `snapshot Asia/Bangkok …/backup-check.json` → `compare …/real-before.json …/backup-check.json 0` → exit code 0 แล้วลบ DB ชั่วคราว
- [ ] **Step 5: Migrate** ตรวจ `pg_stat_activity` อีกครั้ง → `snapshot Asia/Bangkok …/real-last.json` → `compare …/real-before.json …/real-last.json 0` → exit code 0 · ถ้าไม่ผ่านแปลว่าข้อมูลเปลี่ยนหลังสำรอง ให้หยุด หาสาเหตุ แล้วกลับไป Step 2 · ถ้าผ่าน `unset DATABASE_URL` แล้วรัน `npx prisma migrate status` ต้องเห็น `inventory_db` และค้างแค่ migration นี้ → รัน `npx prisma migrate deploy` แยกอีกคำสั่ง โดยตรวจใน Bash call เดียวกันว่าชื่อ DB ใน URL ที่โหลดจาก `.env` คือ `/inventory_db` พอดี (ห้ามต่อด้วย `&&` เพราะ `status` จบด้วย exit code 1 เมื่อมี migration ค้าง)
- [ ] **Step 6: เทียบข้อมูล** `snapshot UTC …/real-after.json` → `compare …/real-before.json …/real-after.json 7` → exit code 0 · ไม่ใส่ `--all-columns` เพราะบางตารางยังว่าง · **ถ้าไม่ตรง ห้ามเปิด BE, กู้ทับ หรือ `resolve`** ให้รายงานและรอผู้ใช้
- [ ] **Step 7: ลองเปิด BE** `SANDBOX=false PORT=3999 npx tsx --env-file=.env src/server.ts` ต้องเห็น `API listening` และ `GET /api/v1/auth/me` ได้ 401 แล้วปิด BE โดยไม่ล็อกอินหรือบันทึกข้อมูล
- [ ] **Step 8: อัปเดตเอกสาร**
  - `CLAUDE.md`: แทนข้อความบั๊ก D28 ด้วยกติกาใหม่: DB เก็บเวลาจริง · ทุก client ที่ใช้ `PrismaPg` ต้องตั้ง `TimeZone=UTC` · ห้ามใช้โค้ดก่อน D28 กับ DB ที่ migrate แล้ว · migrate ก่อนเปิด BE · ข้อยกเว้นการแก้ log ใช้ได้กับ migration นี้เท่านั้น
  - `backend/README.md` และ `docs/handoff.md`: แทนคำแนะนำเดิมที่ให้อัปเดตด้วย `npm run db:migrate` (คือ `migrate dev`) ด้วยขั้นตอน D28 และ `npx prisma migrate deploy`
  - `backend/README.md`: วิธีกู้ไฟล์สำรองคือปิด BE → กู้ลง DB ใหม่ที่ว่างด้วย `ON_ERROR_STOP=1` → เปลี่ยนชื่อ DB เดิมเพื่อเก็บไว้ → เปลี่ยนชื่อ DB ใหม่เป็น `inventory_db` → `npx prisma migrate deploy` → เปิด BE · ห้ามกู้ทับ DB เดิม · ไฟล์ต้องมี `_prisma_migrations` · ถ้า server ไม่ใช่ Bangkok ให้ทำตามสเปก D28 ข้อ 7 ก่อน migrate
  - สเปก v2.1: ต้องใช้ทั้ง `@db.Timestamptz(3)` และการเชื่อมต่อ UTC
  - `status.md`: ย้าย D28 ไปส่วนที่เสร็จแล้ว พร้อมจำนวน test และผลเทียบข้อมูล
  - `handoff.md`: ไฟล์สำรอง, migration 14 ตัว, ผล Studio, สิ่งที่ผู้ใช้ต้องทำ (เปิด BE จากโค้ด D28, รีเฟรชหน้าเว็บ, รัน `reset-sandbox.bat`), ข้อห้ามใช้โค้ดเก่า และขั้นตอนของเครื่องอื่นที่ใช้ `main`
- [ ] **Step 9: เก็บกวาดและ commit** ลบ `d28-rehearsal.tmp.ts` และไฟล์ JSON ใน scratchpad แต่ **เก็บไฟล์สำรอง** → `npm test` (188 ข้อ) และ `npm run typecheck` ต้องผ่าน → ที่ root ของ repo รัน `git add CLAUDE.md backend/README.md docs && git commit -m "docs: record the D28 rollout"` → `git status --short` ต้องว่าง
- [ ] **Step 10: รายงานและถามเรื่อง merge** รายงานผล แล้วรอคำสั่ง merge เข้า `develop` · **ก่อน merge ให้เปิด BE จาก `fix/db-time-zone` เท่านั้น** หลัง merge ผู้ใช้เปิด BE จาก `develop`, รีเฟรชหน้าเว็บ และรัน `reset-sandbox.bat` ก่อนเปิด sandbox

**ถ้าต้องย้อนกลับ:** ทำตามสเปก §8 และขออนุญาตก่อน ห้ามกู้ทับเมื่อมีข้อมูลใหม่แล้ว
