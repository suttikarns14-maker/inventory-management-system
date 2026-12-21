# ส่งต่องานสำหรับ session ถัดไป

> **วิธีใช้:** เริ่ม session ใหม่แล้วพิมพ์ว่า "อ่าน docs/handoff.md แล้วทำต่อ" · ไฟล์นี้สรุปแค่สิ่งที่ `CLAUDE.md` และ `docs/status.md` ไม่ได้บอก ไม่ต้องย้อนอ่านประวัติแชทเก่า
> **อัปเดตล่าสุด:** 2026-12-21 (D34 ลืมรหัสผ่าน) · ตัวเลข DB เป็นของ 2026-12-15 08:28 ให้ตรวจใหม่ก่อนใช้

## 1. สถานะตอนนี้

### อ่านก่อนเริ่ม
- **ไม่มีโค้ดค้าง:** D25, D27, D28, D29 (migrate DB จริงและ sandbox แล้ว), การแก้ `.bat` ของ sandbox, `.gitattributes` และการปรับเมนู/ตัวกรองคำขอเบิก อยู่ใน `develop` และ **ปล่อยเข้า `main` แล้ว (2026-12-01)** · งานถัดไปให้ผู้ใช้เลือกจากข้อ 2 **ห้ามเริ่มเอง**
- **⚠️ ห้ามเปิด BE จากโค้ดก่อน D29 (รวม `main` ก่อนปล่อย 2026-12-01) กับ DB จริงหรือ sandbox:** โค้ดก่อน D29 แสดงรายการเสนอซื้อที่ลบแล้ว แก้โดยไม่มี log และอาจลบรายการออกจาก DB จริง · ถ้าเก่ากว่า D28 ด้วย เวลาเดิมจะแสดงเร็วไป 7 ชม. และเวลาใหม่จะถูกเก็บช้าไป 7 ชม. ตัวตรวจก่อนเปิด BE กันโค้ดเก่าไม่ได้ · ใช้ `develop`, `main` ล่าสุด หรือ branch ที่แตกหลัง D29 และห้ามสลับ working copy ไป commit เก่าตอนที่ BE เปิดอยู่ (BE โหลดโค้ดใหม่เอง) · ปล่อยเข้า `main` ให้ merge ใน `git worktree` ชั่วคราว ไม่ต้องสลับโฟลเดอร์หลัก
- **⚠️ DB จริงมีการใช้งานจริงแล้ว** (คำขอเบิกถึง `REQ-20261215-002`) · ห้ามแก้ข้อมูลโดยตรง สำรองก่อนทำอะไรกับ DB ทุกครั้ง
- **sandbox ถูก reset แล้ว** (ผู้ใช้ทำเองเมื่อ 2026-12-14 หลังคำขอ `REQ-20261214-001` ของ DB จริง จึงมีใบนั้นติดมาด้วย) ใบเซ็นแทน `REQ-20261201-*` ไม่มีแล้ว · ตอนนี้มีใบเซ็นแทน `REQ-20261214-001` (รอเซ็นรับ) คำขอ `REQ-20261214-002` ที่สร้างใน sandbox และรายการเสนอซื้อ 1 รายการที่ผู้ใช้อาจกำลังทดลอง · **ห้ามรัน `reset-sandbox.bat`** หรือปิด server ที่พอร์ต 3100/4210 ถ้าผู้ใช้ไม่ได้สั่ง
- **Git:** เหลือ branch `develop` และ `main` ทั้งในเครื่องและบน GitHub · ปล่อยเข้า `main` ล่าสุด 2026-12-21 (D34) · ตอนจบ session working copy อยู่ที่ `develop`

### 2026-12-21 D34 ลืมรหัสผ่าน (deploy ระบบจริงและ sandbox แล้ว · ปล่อยเข้า `main` และ push ขึ้น GitHub แล้ว 2026-12-21)
- **sandbox (2026-12-21):** migrate แล้ว (21 ตัว) · สำรองที่ `backend/backups/before-password-reset-inventory_sandbox-20261221-224407.sql` · ชุดเดิมที่ `C:\vHWP\server\rollback-20261221-d34` · ระบบจริงมี migration ครบเท่ากันแล้ว `reset-sandbox.bat` จึงไม่ติดเรื่อง migration (ยังต้องให้ผู้ใช้สั่งก่อน และไม่ได้ build BE ของ sandbox ให้ ดู D33)
- **ระบบจริง (2026-12-21):** `inventory_db` migrate แล้ว (21 ตัว) จำนวนแถวก่อน/หลังตรงกัน · สำรองที่ `backend/backups/before-password-reset-inventory_db-20261221-230221.sql` · ใช้ build ชุดเดียวกับ BE ที่ผู้ใช้ลองบน sandbox · หลัง deploy ตรวจแค่หน้าเว็บ/API ตอบปกติ ยังไม่ได้ล็อกอินหรือออกลิงก์จริง
- **ย้อนกลับ:** `C:\vHWP\server\rollback-20261221-d34` (`backend-live`, `frontend-live`, `backend-sandbox`, `frontend-sandbox`) วางคืนแล้ว restart ไม่ต้องกู้ DB (migration เพิ่มอย่างเดียว)
- **`C:\vHWP\server\reset-admin-password.bat`** (ไม่อยู่ใน repo) เรียก `backend/dist/tools/reset-admin.js` มีเครื่องมือในระบบจริงแล้ว แต่ยังไม่เคยลองไฟล์ `.bat` ผ่าน UAC (ลองเฉพาะตัวเครื่องมือกับ DB ชั่วคราว) · log ที่ `server/logs/admin-recovery.log` · **ห้ามรันเองกับระบบจริง** (เปลี่ยนรหัส ADMIN)
- **บัญชีจริงที่ใช้งานอยู่ไม่มีอีเมล** (ไม่ใช่ ADMIN 2 บัญชี · มี ADMIN แค่ 1 บัญชี) ให้ ADMIN เติมในหน้าจัดการผู้ใช้ (ดินสอ) ก่อนจึงออกลิงก์ได้
- รัน `npx vitest` จากพาธที่ขึ้นต้นด้วย `C:` ตัวใหญ่ ถ้าเจอ "failed to find the runner" ให้ `cd /` ก่อนแล้ว `cd` กลับมา
- **งานถัดไปที่ตกลงแล้ว:** หน้าสรุปลิงก์วัสดุ (ADMIN/STAFF, อ่านผลที่มีอยู่ ไม่เปิดเว็บร้าน, เพิ่มแถวใน `role-help.ts`)

### 2026-12-21 D33 ตรวจสอบลิงก์ + ลิงก์ตัวอย่างของวัสดุ (deploy ระบบจริงและ sandbox แล้ว · อยู่ใน `develop` และ push แล้ว · ปล่อยเข้า `main` แล้ว 2026-12-21)
- **sandbox (2026-12-21):** `inventory_sandbox` migrate แล้ว (19 ตัว) · บริการ `vhwp-sandbox-api` ใช้ **`backend/dist/sandbox/server.js` แยกจากระบบจริง** (build ด้วย `npx tsc -p tsconfig.json --outDir dist/sandbox`) · สำรองที่ `backend/backups/before-link-check-inventory_sandbox-20261221-132855.sql` · FE เดิมที่ `C:\vHWP\server\rollback-20261221-d33\frontend-sandbox`
- **ย้อนกลับ:** ชุดเดิมอยู่ที่ `C:\vHWP\server\rollback-20261221-d33` (`backend-dist`, `frontend-live`, `frontend-sandbox`) วางคืนแล้ว restart (BE รุ่นเก่าใช้กับ DB ที่ migrate แล้วได้ ไม่ต้องกู้ DB)
- **⚠️ `reset-sandbox.bat` ไม่ได้ build BE ของ sandbox ให้** ต้อง build เองทุกครั้งที่โค้ด BE เปลี่ยน · ถ้า sandbox ใช้ migration ที่ระบบจริงยังไม่มี ห้าม reset (DB จริงจะทับ แล้ว BE จะ error) หรือ reset แล้วต้อง `migrate deploy` กับ `inventory_sandbox`
- **ระบบจริง (2026-12-21):** `inventory_db` migrate แล้ว (19 ตัว) จำนวนแถวก่อน/หลังตรงกัน · สำรองที่ `backend/backups/before-link-check-inventory_db-20261221-133601.sql` · ผู้ใช้ลองบน sandbox แล้วบอกว่าใช้ได้ · worker ออกอินเทอร์เน็ตจากเครื่องนี้โดยตรง
- **⚠️ `npx ng build` ใน `frontend/` และ `npm run build` ใน `backend/` เขียนทับ `dist/` ที่ระบบจริงใช้อยู่** ถ้าแค่ตรวจว่า build ผ่าน ให้ใช้ `npx ng build --output-path <โฟลเดอร์ชั่วคราว>` และ `npm run typecheck`
- **ลองกับร้านจริงแล้ว:** Advice, BaNANA, JIB, OfficeMate, Lazada ได้ "พบหน้าสินค้า" · Shopee ได้ "ไม่แน่ใจ" (ปกติ ไม่ใช่บั๊ก)
- **ผล:** BE 376, FE 120 ผ่าน · ลองในเบราว์เซอร์ที่ 1280/390px กับ DB ทดสอบ
- **ยังไม่ได้แก้ (จาก review):** ลิงก์ย่อที่พาไปเว็บซึ่งกำลังหยุดพักยังเปิดเว็บนั้นได้อีกราว 1 ครั้งต่อเว็บลิงก์ย่อ · สินค้าที่ชื่อมีเลข 404 ได้ผล "ไม่แน่ใจ"
- `test/database-ready.test.ts` ต้องรันกับ `inventory_test` เหมือน `time-migration` (ตรวจชื่อ DB ตรงๆ)

### 2026-12-21 D32 ลบบัญชีที่ไม่เคยมีรายการ + คำอธิบายสิทธิ์ (deploy ระบบจริงและ sandbox แล้ว)
- **D32:** ปุ่มลบในหน้าจัดการผู้ใช้ขึ้นเฉพาะบัญชีที่ไม่มีอะไรอ้างถึง (`GET /users` ส่ง `deletable`, `DELETE /users/:id` ตรวจซ้ำ) · migration `20261221150000_user_deletion` รันแล้วทั้งสอง DB · สำรองก่อนที่ `backend/backups/before-user-deletion-*-20261221-094134.sql` · log `user_deletion_logs` ยังไม่มีหน้าจอ
- **คำอธิบายสิทธิ์:** `shared/components/role-help.ts` ใต้ช่องเลือกสิทธิ์ทั้ง 3 จุด · FE อย่างเดียว
- **ผล:** BE 225, FE 95 ผ่าน · ลองในเบราว์เซอร์ headless กับ DB ทดสอบ · ระบบจริงตรวจแค่หน้าเว็บ/API ตอบปกติ
- **ย้อนกลับ:** `C:\vHWP\server\rollback-20261221-d31` = BE+FE ก่อน D32 · `rollback-20261221-d32` = FE ก่อนมีคำอธิบายสิทธิ์
- **test เร็วขึ้น:** ชุด BE ใช้ DB ตัวเดียวจึงต้องรันทีละไฟล์ (7 นาที) แบ่งเป็น 4 ชุดโดยสร้าง DB ทดสอบชั่วคราวแล้วตั้ง `TEST_DATABASE_URL` ต่อชุด เหลือ 3 นาที (`time-migration` ต้องรันกับ `inventory_test`) เสร็จแล้วลบ DB ชั่วคราว

### 2026-12-21 D31 สมัครสมาชิกเอง + เลือกห้องตอนยกเลิกรายการเบิก (deploy ระบบจริงและ sandbox แล้ว · ปล่อยเข้า `main` และ push ขึ้น GitHub แล้ว 2026-12-21)
- **D31:** `/signup` → ADMIN ยืนยันที่แท็บ "รอยืนยัน" ของหน้าจัดการผู้ใช้ · เลข พวช. รับเฉพาะตัวเลข 0-9 (ผู้ใช้ยืนยัน) · migration `20261221120000_signup_requests` (เพิ่มตารางใหม่อย่างเดียว) รันแล้วทั้งสอง DB · สำรองก่อนที่ `backend/backups/before-signup-*-20261221-090822.sql`
- **เลือกห้องตอนยกเลิกรายการเบิก (D23, ทำไว้ 2026-12-18):** ตั้งแต่ 18 ธ.ค. FE ขึ้นแล้วแต่ BE ยังเป็นรุ่นเก่า ห้องที่เลือกจึงถูกทิ้งเงียบๆ · แก้แล้วโดย deploy BE · ตรวจ DB ก่อน deploy ไม่มีการยกเลิกรายการในช่วงนั้น จึงไม่มีข้อมูลผิด
- **ผล:** BE 218, FE 93 ผ่าน · ลองทั้งสองเรื่องในเบราว์เซอร์ headless กับ DB ทดสอบ · หลัง deploy ตรวจแค่หน้าเว็บ/API ตอบปกติ ยังไม่ได้ล็อกอินในระบบจริง (ไม่มีรหัส Admin)
- **ย้อนกลับ:** build รุ่นก่อนอยู่ที่ `C:\vHWP\server\rollback-20261221` (ใช้กับ DB ปัจจุบันได้ เพราะ migration แค่เพิ่มตาราง) · ลบได้เมื่อใช้งานปกติแล้ว
- **บทเรียน:** build ลงโฟลเดอร์ `*-new` แล้วสลับ FE และ BE พร้อมกันเสมอ · รัน test จาก path ที่ขึ้นต้นด้วย `C:\` ตัวใหญ่ ถ้าเป็น `c:\` Vitest ขึ้น "failed to find the runner"

### 2026-12-18 D30 วัสดุเลิกสั่งซื้อ (deploy ระบบจริงและ sandbox แล้ว · ปล่อยเข้า `main` แล้ว 2026-12-21)
- ผู้ใช้ขอ: ของหมดที่ไม่ซื้อแล้วให้รายการ/การ์ดยังอยู่แต่ไม่แจ้งเตือน · ADMIN ติ๊ก "เลิกสั่งซื้อ (ไม่ซื้อเพิ่มแล้ว)" ในหน้าแก้ไขวัสดุ → badge เทา "เลิกสั่งซื้อ" · ไม่อยู่ในตัวกรองสต็อกต่ำ/ของหมด, ตัวเลขหมดสต็อก, รายการควรสั่งซื้อ, ตัวนับจุดสั่งซื้อค่าเริ่มต้น · หน้ารายการมีตัวกรอง "เฉพาะที่เลิกสั่งซื้อ" (ติ๊กแล้วล้างสต็อกต่ำ/ของหมด และกลับกัน) · `PUT /materials/:id` ไม่ส่ง `discontinued` = ไม่เปลี่ยน
- migration `20261218120000_material_discontinued` (เพิ่มคอลัมน์ `discontinued` default false) `migrate deploy` แล้วทั้ง `inventory_db` และ `inventory_sandbox` · สำรองก่อนที่ `backend/backups/before-discontinued-*-20261218-084254.sql`
- **ผล:** BE 203, FE 90 ผ่าน · build BE → restart `vhwp-api` + `vhwp-sandbox-api` → build FE ทั้งสองลง `*-new` แล้วสลับโฟลเดอร์ · **ยังไม่ได้ลองในเบราว์เซอร์** (ไม่มีรหัส Admin)
- เครื่องนี้ไม่มี git identity: commit ใช้ `git -c user.name=... -c user.email=...` ตาม commit เดิม (ไม่ได้ตั้ง global)

### 2026-12-17 Dashboard ใหม่: กราฟ + เลือกช่วงวันที่แบบ Looker (deploy ระบบจริงแล้ว · merge เข้า `develop` แล้ว)
- **แทนตัวเลือกปีงบที่ทำก่อนหน้าในวันเดียวกัน** (ลบ `GET /dashboard/fiscal-years` และ `?fiscalYear=` แล้ว) · commit `a0d7d2f` บน branch `feat/dashboard-fiscal-year` (งานรหัสผ่านด้านล่างแยกเป็น commit `05f2a24`) แล้ว merge เข้า `develop` ที่ `bbec4fb` · ยังไม่ push และยังไม่เข้า `main`
- ปุ่มช่วงข้อมูลแบบ Looker (`date-range-picker.ts`): ทุกปี (ค่าเริ่มต้น) / ปีงบนี้ / ปีงบที่แล้ว / 12 เดือน / 90 / 30 วัน / กำหนดเอง · ไม่จำค่าเมื่อรีเฟรช · หน้าแบ่งโซน "ในช่วงที่เลือก" กับ "สถานะปัจจุบัน" · กราฟ SVG วาดเอง (`features/dashboard/charts/`) ไม่มี chart library · กดการ์ด/ปุ่ม "ดูตาราง" เปิด MatDialog ตารางเต็ม
- BE: `GET /dashboard/withdrawal-trend?from&to` (รายเดือน เติมเดือนว่างเป็น 0), `GET /dashboard/data-range` (วันที่รายการแรก), `by-department` รับ `from/to` · `monthly-withdrawals` เหลือใช้ใน Excel export เท่านั้น · สเปก §4.3/§6.6/§6.7/§8.6 อัปเดตแล้ว · ไม่มี migration
- แผน/ออกแบบ: `docs/superpowers/plans/2026-12-17-dashboard-charts.md`, `docs/superpowers/specs/2026-12-17-dashboard-charts-design.md`
- **ผล:** BE 201, FE 90 ผ่าน · ลองในเบราว์เซอร์ headless กับ DB ทดสอบ (ทุกปี, ปีงบที่แล้ว, 30 วัน, dialog, จอ 390px) · deploy ระบบจริงแล้ว (build BE → restart `vhwp-api` → build FE) · sandbox ยังเป็นตัวเก่าจนกว่าผู้ใช้จะกด reset · ยังไม่ได้เห็นการ์ดจัดซื้อแบบแท่งซ้อนกับข้อมูลจริง (ข้อมูลทดสอบไม่มีวัสดุ SERIAL)
- ค้างไว้ (เล็ก): ช่วง 30 วันแสดงเป็นรายเดือนแค่ 2 แท่ง ยังไม่มีแบบรายวัน/รายสัปดาห์
- **บทเรียน:** `npm run build`/`ng build` ใน `frontend/` เขียนทับ `frontend/dist` ที่ใช้งานจริงทันที ถ้าแค่จะตรวจว่า build ผ่าน ให้ใช้ `--output-path` ไปที่อื่น · deploy ต้อง BE ก่อน FE เสมอ

### 2026-12-17 ตั้งรหัสผ่านใหม่ต้องยืนยันรหัส ADMIN + กฎรหัสผ่าน (deploy แล้วทั้งระบบจริงและ sandbox)
- หน้าจัดการผู้ใช้ → ปุ่มกุญแจเปิด `PasswordResetDialog` (รหัสของ ADMIN + รหัสใหม่ 2 ครั้ง) · รหัสใหม่ทุกจุด (เพิ่มผู้ใช้/ตั้งใหม่) ต้อง ≥ 8 ตัว มีเล็ก ใหญ่ ตัวเลข อักขระพิเศษ ASCII (`shared/utils/password.ts` คู่กับ `password` ใน `dtos/index.ts`) · รหัสผิด 5 ครั้ง/15 นาทีได้ 429 · ไม่มี migration · ไม่ได้แก้ mock
- **ผล:** BE 199, FE 54, `ng build` ผ่าน (build ลง `frontend/dist` ซึ่ง Caddy ใช้อยู่) · build BE + FE sandbox แล้ว restart `vhwp-api` และ `vhwp-sandbox-api` (ผ่าน UAC) แล้ว ทั้งสองตอบ `/auth/me` = 401 ตามปกติ · ยังไม่ได้ลองตั้งรหัสผ่านจริงในเบราว์เซอร์
- **รอบ 2 (2026-12-17): ทุก role เปลี่ยนรหัสตัวเองได้** ที่เมนูชื่อผู้ใช้มุมขวาบน (`PUT /auth/password`) · dialog รวมเป็น `shared/components/password-dialog.ts` ใช้ทั้งสองที่ · field รหัสปัจจุบันเปลี่ยนชื่อจาก `adminPassword` เป็น `currentPassword` ทั้งสอง endpoint (FE/BE ต้อง deploy พร้อมกัน) · BE 200, FE 54 ผ่าน · deploy ระบบจริงแล้ว (build BE/FE + restart `vhwp-api`) · sandbox รอผู้ใช้กด `reset-sandbox.bat` · ยังไม่ได้ลองในเบราว์เซอร์
- **`C:\vHWP\server\reset-sandbox.bat` (2026-12-17) ทำให้ sandbox ตรงกับระบบจริงทั้ง FE/BE/DB:** build `frontend/dist/sandbox` จากโค้ดปัจจุบัน (ลง `sandbox-new` ก่อน ถ้า build พังไม่เปลี่ยนอะไร) → คัดลอก DB → restart `vhwp-sandbox-api` (ใช้ `backend/dist` ตัวเดียวกับระบบจริง) → สลับโฟลเดอร์ FE · สำรองสคริปต์เดิมเป็น `*.bak-20261217` · parse ผ่าน แต่ยังไม่ได้รันจริง · **หลังแก้โค้ดจึงต้อง deploy เฉพาะระบบจริง** (build BE + FE แล้ว restart `vhwp-api`) แล้วให้ผู้ใช้กด reset เอง (กด reset ก่อน deploy BE จะได้ FE ใหม่กับ BE เก่า)

### ✅ ย้ายเสร็จแล้ว (2026-12-15) · เครื่องนี้คือ server จริง https://vhwp.vajira.ac.th
- กู้ `move-inventory_db-20261215-083356.sql` และ `move-inventory_sandbox-20261215-083356.sql` ลง PostgreSQL 16 ที่ติดตั้งตรง (ไม่ใช้ Docker) · ตัวเลขทุกช่องในตาราง "DB, server และบัญชี" ตรง · `migrate status` = 15 ตัวครบ
- build BE (`dist/`) แล้ว · บริการ NSSM `vhwp-api` (port 3000, production) ตั้งเป็น Automatic และเปิดอยู่ · `vhwp-caddy` ให้บริการ FE จาก `frontend/dist` และส่ง `/api` ไป 3000 · ตั้งค่าบริการต้องใช้สิทธิ์ Administrator
- เครื่องนี้ไม่มี Docker และ Git: `.bat` ใน repo ทั้งหมด, `npm run db:up` และคำสั่ง `docker exec` ในไฟล์นี้ใช้ไม่ได้ ให้ใช้ `C:\Program Files\PostgreSQL\16\bin\psql.exe` / `pg_dump.exe`
- **sandbox (2026-12-15): https://vhwp.vajira.ac.th:8443** ทุกเครื่องในเครือข่ายเข้าได้ · บริการ `vhwp-sandbox-api` (port 3100, `SANDBOX=true`, Automatic, ใช้ `backend/dist/sandbox` ตั้งแต่ D33) · FE build ด้วย `npx ng build --configuration production,sandbox --output-path dist/sandbox` · Caddyfile มี site 8443 (สำรองไฟล์เดิมที่ `Caddyfile.bak-20261215`) · Firewall rule `vHWP Sandbox HTTPS (Caddy 8443)` · cookie คนละชื่อ ล็อกอินพร้อมกันสองระบบได้ · ยังไม่ได้ลองจากเครื่องอื่น (ถ้าเข้าไม่ได้ อาจติด firewall ของเครือข่ายโรงพยาบาลที่พอร์ต 8443)
- **reset sandbox บนเครื่องนี้:** `C:\vHWP\server\reset-sandbox.bat` (ขอสิทธิ์ admin, สำรอง sandbox เดิมลง `backend/backups/before-reset-*` ก่อน, คัดลอกจาก DB จริง แล้ว restart `vhwp-sandbox-api`) · ทดสอบกับ DB ชื่ออื่นแล้ว ยังไม่ได้รันกับ sandbox จริง · ห้าม Claude รันเองถ้าผู้ใช้ไม่สั่ง
- แก้โค้ดแล้ว: `npm run build` ใน `backend/` และ `frontend/` + build sandbox ตามข้างบน (BE ของ sandbox: `npx tsc -p tsconfig.json --outDir dist/sandbox`) → `migrate deploy` กับทั้ง `inventory_db` และ `inventory_sandbox` (ถ้ามี) → restart `vhwp-api` และ `vhwp-sandbox-api`
- ยังไม่ได้ล็อกอินทดสอบผ่านหน้าเว็บหลังย้าย (ไม่มีรหัส Admin)

### ย้ายไปเครื่องใหม่ (บันทึกเดิมก่อนย้าย)
- **ไฟล์สำรองสำหรับย้าย:** `backend/backups/move-inventory_db-20261215-082816.sql` และ `move-inventory_sandbox-20261215-082816.sql` (ลองกู้ลง DB ชั่วคราวแล้ว ไม่มี error จำนวนแถวตรงทุกตาราง) · **DB จริงยังมีคนใช้ ก่อนย้ายจริงต้องปิด server แล้วสำรองใหม่** · ยังไม่ได้สำรอง `inventory_manual`
- **ของที่ไม่อยู่ใน Git ต้องเอาไปเอง:** ไฟล์สำรองข้างบน, `backend/.env` (ย้ายด้วย USB เท่านั้น), `docs/IT_Inventory.xlsx`, คู่มือ `.docx` · ไม่บังคับ: `backend/backups/` เก่า (123 MB)
- **ขั้นตอนที่เครื่องใหม่:** ติดตั้ง Git, Node.js ≥ 24, Docker Desktop → `git clone` แล้วใช้ `develop` → วาง `.env` และ xlsx → `npm ci` ทั้ง `backend/` และ `frontend/` แล้ว `npx prisma generate` → `npm run db:up` → **กู้ไฟล์สำรองลง `inventory_db` ที่ยังว่างทันที ก่อนเปิด BE หรือรัน migrate/seed** (`docker exec -i inventory_db psql -U postgres -v ON_ERROR_STOP=1 -d inventory_db < <ไฟล์>`) ถ้า DB ไม่ว่างให้ทำตาม `backend/README.md` → `npx prisma migrate status` ต้องเห็น `inventory_db` และ migration 15 ตัวครบ → `npm test` → `start-dev.bat` ล็อกอินแล้วเทียบตัวเลข · sandbox: ถ้าจะเก็บข้อมูลทดลอง ให้สร้าง DB `inventory_sandbox` แล้วกู้ไฟล์ sandbox ก่อนเปิด `start-sandbox.bat` (ไม่งั้นมันจะคัดลอกจาก DB จริงให้เอง)
- **หลังย้าย:** ข้อ 4 ของไฟล์นี้เป็น path ของเครื่องเดิม (`C:\Users\Suttikarn\...`, Docker, `npm.ps1`) ต้องตรวจและแก้ใหม่ · ติดตั้ง plugin superpowers, ponytail, frontend-design และ MCP `chrome-devtools` ใหม่

### DB, server และบัญชี

| | DB จริง `inventory_db` | sandbox `inventory_sandbox` |
|---|---|---|
| Migration | 15 ตัว (ล่าสุด `20261201190000_proposal_logs`) | เท่ากัน **ไม่ต้อง reset** |
| วัสดุ / ชิ้น / รูป / หน่วยงาน (มีอาคาร) | 170 (SERIAL ทั้งหมด) / 4,669 / 147 / 289 (130) | เท่ากัน |
| สต็อกรวม / รายการรับ-จ่าย / คำขอเบิก | 3,126 / 444 / 7 (อนุมัติแล้วทั้งหมด) | 3,128 / 444 / 6 |
| ประวัติการย้าย / เสนอซื้อ | 3 / 0 | 3 / 1 |
| ใบเซ็นแทน / เซ็นรับแล้ว | 2 (`REQ-20261214-001`, `REQ-20261215-002`) / 0 | 1 / 0 |

- **2026-12-04 เติมอาคาร/ชั้นประจำหน่วยงาน 56 หน่วยงานใน DB จริงจาก `Book1.xlsx`** (ลบไฟล์แล้ว · สำรองไว้ที่ `backups/before-department-places-20261204-000216.sql`) · เติมเฉพาะช่องว่าง ไม่ทับค่าเดิม (หอผู้ป่วยมหาวชิราวุธ 10 C ใช้ชั้น 10 แทน 1 ตาม Book1 ผู้ใช้ยืนยันแล้ว) · sandbox ได้ค่าเหล่านี้แล้วจากการ reset · ผู้ใช้จะแก้เองผ่านหน้าเว็บ: 5 หน่วยงานที่ค่าไม่ตรงกับ Book1 (เวชศาสตร์ฉุกเฉิน, งานเวชภัณฑ์ปลอดเชื้อ, คลินิกพัฒนาการเด็กและวัยรุ่น, ห้องตรวจมะเร็งวิทยา, ห้องตรวจเวชกรรมฟื้นฟูและคลินิกฝังเข็ม) · ผู้ใช้แจ้ง: อาคารสูติกรรม/สูตินรีเวชถูกทุบแล้ว (แต่หน่วยงาน MRI และหอผู้ป่วยระยะสั้นยังชี้ `อาคารสูตินรีเวช`), "อาคารมะเร็ง" = อาคารมงคลสุขพิพัฒน์, "กายภาพ" = อาคารเวชศาสตร์ฟื้นฟู
- **2026-12-04 ทำคู่มือการใช้งาน** (Word 52 หน้า 49 รูป แยก User/Staff/Admin) ไว้ที่ `C:\Users\Suttikarn\Documents\คู่มือการใช้งาน Inventory management system.docx` (ไม่อยู่ใน repo) · ภาพหน้าจอถ่ายจาก DB `inventory_manual` ซึ่งคัดลอกจาก sandbox และเพิ่มบัญชี `demo_admin`/`demo_staff`/`demo_user` (รหัส `password123`) มีรายการทดลองที่ถ่ายภาพไว้ · ไม่มีแอปใดชี้ไป DB นี้ ลบได้ถ้าไม่ต้องถ่ายภาพใหม่ (`DROP DATABASE inventory_manual`) · ถ้าแก้หน้าจอแล้วต้องอัปเดตคู่มือ ให้ถ่ายภาพใหม่ด้วย BE 3001 + FE 4300 ชี้ DB นี้
- import `IT_Inventory.xlsx` เข้า DB จริงล่าสุดเมื่อ 2026-11-29 (คำขอเบิกและประวัติการลบถูกล้างตอนนั้น)
- **server:** ผู้ใช้เปิดเอง และโค้ดมาจาก working copy · `start-dev.bat` = DB จริง (BE 3000 / FE 4200, ปิดอยู่ตอนตรวจ) · `start-sandbox.bat` = sandbox (BE 3100 / FE 4210, ปิดอยู่ตอนตรวจ) · `start-sandbox-mobile.bat` = sandbox แบบที่มือถือใน Wi-Fi เดียวกันเปิดได้ (เรียก `start-sandbox.bat mobile` ซึ่งเปิด FE ด้วย `--host 0.0.0.0`) **ใช้เฉพาะ Wi-Fi ที่เชื่อถือได้** · ถ้า error หลังสลับ branch ให้รัน `npx prisma generate` ใน `backend/` แล้ว restart BE
- **sandbox:** เมื่อ migrate DB จริงครั้งต่อไป ต้อง migrate sandbox ด้วย · ถ้ามีข้อมูลทดลองให้ใช้ `migrate deploy` โดยตั้ง env `DATABASE_URL` ให้ชี้ `inventory_sandbox` เฉพาะคำสั่งนั้น (วิธีที่ใช้กับ D29 ข้อมูลไม่หาย) และตรวจชื่อ DB จาก `migrate status` ก่อน · ถ้าจะเริ่มใหม่ ให้ผู้ใช้ปิด sandbox แล้วรัน `reset-sandbox.bat` เอง (ระบบเคยไม่ให้ Claude รัน)
- **ไฟล์สำรอง** (`backend/backups/`, ไม่ขึ้น Git): ล่าสุด `move-*-20261215-082816.sql` (ดู "ย้ายไปเครื่องใหม่") และ `before-department-places-20261204-000216.sql` · ก่อนหน้า `before-proposal-logs-20261201-222801.sql` (DB จริง) และ `before-proposal-logs-sandbox-20261201-222801.sql` (ทดลองกู้แล้วตรงทุกแถวทั้งคู่ เวลาถูกต้อง แต่ต้อง migrate D29 ก่อนเปิด BE) · ก่อนหน้า `before-fix-stored-times-20261201-104650.sql`, `before-request-receipt-20261130-220552.sql`, `before-purchase-proposals-20261129-221534.sql` และ `before-*` เก่ากว่า · **ไฟล์ก่อน D28 ทุกไฟล์ (ตั้งแต่ `before-fix-stored-times` ลงไป) มีเวลาช้าไป 7 ชม.** ถ้าจะกู้ ให้ทำตาม `backend/README.md` และ migrate ก่อนเปิด BE
- **บัญชี:** `Admin`, `Admin2` และผู้ใช้อื่นรวม 4 คน · ผู้ใช้ตั้งรหัส `Admin`/`Admin2` เอง (ห้ามเขียนลงเอกสาร) · `SEED_ADMIN_PASSWORD` ใน `backend/.env` เป็นค่าเก่า ใช้แค่ตอน seed **ห้ามพิมพ์ค่านี้ในแชท โค้ด หรือเอกสาร** · login ผิด 5 ครั้งโดนล็อก 15 นาที (เก็บในหน่วยความจำ restart BE แล้วหาย) · Admin อนุมัติคำขอของตัวเองได้ (2026-12-03) ส่วน STAFF ยังอนุมัติของตัวเองไม่ได้

### งานที่ปล่อยเข้า `main` ล่าสุด (2026-12-01)

**D29 log และกู้คืนรายการเสนอซื้อ (2026-12-01)**
- **migrate แล้วทั้ง DB จริงและ sandbox:** กู้ไฟล์สำรองลง DB ชั่วคราวและซ้อมก่อน · ข้อมูลเดิม 21 ตาราง (12,829 และ 12,843 แถว) ไม่ตรง 0 · trigger กันแก้ log เปิดอยู่ · schema ตรง
- **เครื่องอื่น:** ปิด BE/FE → สำรอง → ดึงโค้ด → ตรวจชื่อ DB แล้วรัน `npx prisma migrate deploy` และ `npx prisma generate` → เปิดใหม่และรีเฟรชทุกแท็บ (หน้าเว็บรุ่นเก่าแก้รายการเสนอซื้อไม่ได้ ตอบ 400) · ถ้ายังไม่ได้ทำ D28 ต้องทำตามขั้นตอน "เครื่องอื่น" ของ D28 ให้ครบก่อน เพราะ `migrate deploy` จะรัน D28 ด้วย
- **แก้งานที่มี migration ตอน sandbox เปิดอยู่:** ใช้ `git worktree` (เช่น `.worktrees/<งาน>` ซึ่งซ่อนด้วย `.git/info/exclude`) และตั้ง `DATABASE_URL` ใน `backend/.env` ของสำเนาเป็น `inventory_test` เพราะ sandbox โหลดโค้ดจากโฟลเดอร์หลักเอง
- **ผล:** BE 197, FE 54, browser 23 จุดตรวจบน DB ทดสอบ · กับ DB จริงและ sandbox Claude ลองแค่อ่านรายการและ log · ผู้ใช้ลองแล้วบอกว่าใช้ได้ (2026-12-01 ไม่ได้ระบุว่าลองอะไรบ้าง หรือลองบนมือถือหรือไม่) · หน้า log บนจอ 390px ต้องเลื่อนตารางไปทางขวาเพื่อดูสิ่งที่เปลี่ยนและปุ่มกู้คืน
- **ข้อจำกัด:** log ไม่มีช่องเหตุผลหรือค้นหาชื่อ (กรองตามการทำรายการ และตามรายการผ่านปุ่มของแถวได้) · การเพิ่มรายการไม่มีแถวใน log (ดูจาก `created_by_id`/`created_at`) · รูปเดิมเก็บไว้ถาวร ทำให้ DB โตขึ้นทุกครั้งที่เปลี่ยนรูป
- **เทียบข้อเสนอโครงการ VIMS-69-0212 แล้ว:** ผู้ใช้ยืนยันว่า "Catalog" กับ "สถิติการเบิก" เป็นคนละเรื่อง จึงไม่เพิ่มสถิติในหน้าวัสดุ · D29 ปิดช่องว่างเรื่อง log การขอจัดซื้อ · เหลือขึ้นระบบจริงและเก็บตัวเลขก่อน-หลัง (ควรเก็บจาก Google Sheet ก่อนเลิกใช้)

**ปรับเมนูและหน้าคำขอเบิก (2026-12-01)**
- เมนู "ค้นหา S/N" อยู่ใต้ "ภาพรวมคลัง" · หน้าคำขอเบิกเริ่มที่สถานะ "ทั้งหมด" ทุก role (แผน D17 ที่เขียนว่า "รออนุมัติ" เป็นบันทึกการออกแบบเดิม) · ใบรออนุมัติเก่าอาจอยู่หน้าถัดไปถ้ามีเกิน 20 ใบ ให้ดูตัวเลขบนเมนูแล้วกรอง
- **ผล:** FE 52 ข้อ และ build ผ่าน · ยังไม่ได้ลองในเบราว์เซอร์ · ไม่มี migration และไม่ได้แก้ BE
- ปุ่ม "เซ็นรับ" ในหน้าใบเบิก: **ผู้ใช้ตัดสินใจไม่ทำ** (ตอนแรกหาไม่เจอว่าเซ็นรับที่ไหน ตอนนี้รู้แล้ว)

**D28 แก้เวลาใน DB (2026-12-01)** · เอกสาร `docs/superpowers/specs/2026-12-01-db-time-zone-design.md` · แผน `docs/superpowers/plans/2026-12-01-db-time-zone.md`
- **ผล:** BE 188 ข้อ · ซ้อมบนสำเนา 10,283 ค่า ไม่ตรง 0 · DB จริง 5,423 แถว เวลา 10,262 ค่าเพิ่ม 7 ชม. พอดี เวลาที่แอปเห็นและข้อมูลอื่นไม่ตรง 0 · trigger เปิดอยู่ · ไฟล์สำรองทดลองกู้แล้วตรงทุกแถว · ลองเปิด BE กับ DB จริงแล้ว แต่ไม่ได้ล็อกอิน · เวลาของใบเซ็นแทนใน sandbox (ส่ง 14:31, อนุมัติ 14:33) สอดคล้องกับนาฬิกาเครื่อง
- Prisma Studio แสดง UTC (`Z`) ตรง 3/3 แถวบนสำเนา แต่ยังไม่ได้ลองแก้เวลา **อย่าแก้เวลาผ่าน Studio** · **ห้ามแก้ไฟล์ migration นี้** เพราะรันกับ DB จริงแล้ว
- **เครื่องอื่นที่ใช้ `main`** (ปล่อยแล้ว ต้องทำก่อนเปิด BE ด้วยโค้ดใหม่): ปิด BE → ตรวจว่าเวลาเดิมช้าไป 7 ชม. จริง (ข้อ 4 และ 7 ของเอกสาร) → สำรองและทดลองกู้ → ขออนุญาต → ใช้โค้ดที่ปล่อยแล้ว ตรวจชื่อ DB แล้วรัน `npx prisma migrate deploy` (รวม D25 และ D29) แล้ว `npx prisma generate` → เทียบข้อมูล → เปิด BE/FE พร้อมกันและรีเฟรชทุกแท็บ (D27) **ห้ามใช้ `npm run db:migrate`** · ถ้าข้อมูลเคยเขียนด้วย UTC ห้าม migrate
- ถ้า migrate หลุดกลางทาง ห้าม `migrate resolve` ก่อนเทียบข้อมูล (ข้อ 5.2)
- **ยังไม่แก้:** `npm run typecheck` ไม่ตรวจไฟล์ test (type error 4 จุดใน `time-migration.test.ts` ไม่กระทบการทำงาน) · test กู้คืนวัสดุตรวจแค่เวลาสร้างวัสดุ

**ไฟล์ `.bat` (2026-12-01)**
- `reset-sandbox.bat` คัดลอกลง `inventory_sandbox_new` ก่อน และแทนที่ sandbox เดิมเมื่อคัดลอกครบเท่านั้น · ถ้าขึ้นว่า `replacing the old practice data failed` ให้รันซ้ำ (sandbox เดิมอาจถูกลบไปแล้ว แต่ DB จริงไม่ถูกแก้)
- `start-sandbox.bat` หยุดถ้าเปิดหรือเช็ก DB ไม่ได้ และคัดลอกให้เฉพาะเมื่อยืนยันว่ายังไม่มี sandbox
- **ผล:** ทดสอบสำเนาของไฟล์กับ DB ชั่วคราวผ่าน 14/14 (ของเดิมไม่ผ่าน 7 ข้อ) และลอง `start-dev.bat` กับ `start-sandbox.bat` จริงแล้ว · Claude ไม่ได้รัน `reset-sandbox.bat` ตัวจริง แต่พบว่า DB sandbox ถูกสร้างใหม่เมื่อ 14:25 หลังแก้สคริปต์ (น่าจะเป็นผู้ใช้รัน ยังไม่ได้ถามยืนยัน) · ยังไม่ได้ทดสอบกรณีแทนที่ไม่สำเร็จ
- `.gitattributes` บังคับให้ `.bat` เป็น CRLF ตอน checkout (clone ใหม่ที่ตั้ง `core.autocrlf` เป็น `false`/`input` ได้ CRLF ทั้ง 3 ไฟล์) · เครื่องที่มีไฟล์ LF อยู่แล้ว การ pull อาจไม่เปลี่ยนให้ ถ้าไม่มีงานที่ยังไม่ได้ commit ในไฟล์นั้น ให้ลบแล้วรัน `git checkout -- <ไฟล์>` · วิธีแก้ `.bat` อยู่ในข้อ 4

**D27 กันบันทึกผิดบัญชี (2026-11-30)** · แผน `docs/superpowers/plans/2026-11-30-session-guard.md`
- แท็บที่บัญชีหรือสิทธิ์ไม่ตรงกับ session บันทึกไม่ได้ (409 `SESSION_CHANGED`) และถูกบังด้วยหน้าจอเตือน · ไม่มี migration · แท็บรุ่นเก่าดูได้แต่บันทึกไม่ได้
- **ผล:** BE 165, FE 52 (ณ ตอนนั้น) · browser 10 ข้อ (42 จุดตรวจ) บน DB ทดสอบ · review แก้แล้ว 4 ข้อ · ยังไม่ได้ลองกับ DB จริง มือถือจริง หรือ reverse proxy จริง (ต้องส่ง header `X-Session-User` ต่อ)
- **จุดเล็กที่ยังไม่แก้:** ไม่ได้เรียก `req.unpipe()` ก่อนอ่าน body ทิ้ง (ยังไม่พบกรณีที่ค้าง) · test อัปโหลดใหญ่ใช้ไฟล์ที่ระบบไม่รับอยู่แล้ว จึงพิสูจน์ได้แค่ 409 · ปุ่มบนแถบแจ้งเตือนยังเปลี่ยน URL ได้ช่วงสั้นๆ หลังจอถูกบัง · ตอนหน้าต่างกำลังปิดยังกดยืนยันได้ชั่วครู่ (บันทึกเป็นบัญชีอื่นไม่ได้) · ดาวน์โหลดไฟล์ตัวอย่างไม่สำเร็จด้วยสาเหตุอื่นไม่แสดงข้อความ

**D25 เซ็นแทน + เซ็นรับของ (2026-11-30)** · แผน `docs/superpowers/plans/2026-11-30-proxy-signature.md`
- **ผล:** BE 153, FE 41 (ณ ตอนนั้น) · browser 12 ข้อ (42 จุดตรวจ) บน DB ทดสอบ รวม PDF A4 และจอ 390px · review ไม่มี Critical · ยังไม่ได้ลองบนมือถือจริงหรือกับ DB จริง
- **ข้อควรรู้:** เมื่อมีใบเซ็นแทนแล้ว ห้ามใช้โค้ดเก่าพิมพ์ใบเบิกหรือลบวัสดุ (ชื่อผู้เซ็นจะผิด และ snapshot จะไม่มีข้อมูลเซ็นรับ) · หน้าเว็บรุ่นเก่าส่งคำขอให้คนอื่นจะได้ 400 · ถ้าผู้เบิกไม่มารับของ ให้ ADMIN ยกเลิกรายการเบิก ไม่ใช่รับคืน (รับคืนแล้วใบยังค้าง "รอเซ็นรับ") · การเซ็นบนเครื่องเจ้าหน้าที่ยืนยันตัวผู้เซ็นไม่ได้ · PDF ที่บันทึกก่อนเซ็นรับไม่อัปเดตเอง
- **จุดเล็กที่ยังไม่แก้:** ลบวัสดุพร้อมกับเซ็นรับอาจทำให้ลายเซ็นไม่อยู่ใน snapshot หรือเกิด deadlock (500) · error `signedByProxy` จาก server ไม่แสดงเมื่อไม่มีตัวเลือกบนจอ · เซ็นก่อนเลือกได้ แต่ลายเซ็นถูกล้างและไม่มีข้อความให้เซ็นใหม่ · ข้อความเตือนไม่ผูกกับตัวเลือกสำหรับ screen reader · ไม่มี test ที่พิสูจน์ว่าต้องล็อกรายการ OUT ตอนเซ็นรับ

### งานที่อยู่ใน `main` ก่อนหน้านั้น
D17–D24, ที่อยู่ประจำหน่วยงาน, ไฟล์ตัวอย่างนำเข้า + กันนำเข้าซ้ำ และรูปในหน้าค้นหา S/N (ปล่อยถึง 2026-11-30 รายละเอียดส่วนใหญ่อยู่ใน `docs/status.md`) ข้อควรรู้:
- **รูปในหน้าค้นหา S/N:** `UnitTable` แสดงรูป 64px เฉพาะเมื่อ `showMaterial` · ลองแบบจำลอง API ที่จอ 1280/390px แล้ว ยังไม่ได้ลองกับ DB จริง · หัวตารางที่ไม่ตัดบรรทัดมีผลกับหน้ารายละเอียดวัสดุด้วย (ยังไม่ได้เปิดดู)
- **นำเข้าจาก Excel:** นำเข้าของซื้อใหม่ซ้ำวัสดุ + ปีงบ + โครงการเดิมที่ยังไม่ถูกยกเลิก จะได้ 409 `DUPLICATE_RECEIPT` ทั้งไฟล์ · ระบบแยกรายการจากไฟล์ด้วยหมายเหตุที่ขึ้นต้นด้วย "นำเข้า" หรือ `"` (`shortcut:` ในโค้ด) จึงนับรายการที่รับเข้าด้วยมือและมีหมายเหตุแบบนี้ด้วย ถ้าเป็นปัญหาให้เพิ่มคอลัมน์ source · ยังไม่ได้ลองผ่านหน้าเว็บจริง และยังไม่ได้เปิดไฟล์ตัวอย่างใน Excel เพื่อดู dropdown
- **D24 เสนอซื้อ:** จุดเล็กจาก review แก้ครบ 5 ข้อ แต่ยังไม่ได้ลองในเบราว์เซอร์ · การตัดสินต้องส่ง `updatedAt` ที่ ADMIN เห็น ถ้ามีคนแก้ระหว่างนั้นได้ 409 `PROPOSAL_CHANGED` · การลบใช้ `confirm()` เหมือนหน้าอื่น (ไม่ใช่ MatDialog ตามสเปก) · เมนูอยู่ใต้ "ข้อมูลอ้างอิง" (STAFF เห็นต่อจาก "ประวัติการย้าย") ต่างจากสเปก D24 ซึ่งเก็บไว้เป็นบันทึกการออกแบบเดิม · "ประวัติการลบวัสดุ" ไม่รวมการลบข้อมูลอ้างอิง รายการเสนอซื้อ หรือรูป
- **D23 ย้ายที่เก็บ:** หน้าประวัติการย้ายกรองวัสดุได้จาก URL (`?materialId=`) เท่านั้น · เมนู "ค้นหา S/N" ใช้ `exact` match เพื่อไม่ให้ไฮไลต์ซ้อนกับ "ประวัติการย้าย" · กู้คืนวัสดุ (D19) จะ error ถ้าห้องในประวัติการย้ายหรือห้องของชิ้นถูกลบไปหลังลบวัสดุ

## 2. งานที่รออยู่ (เรียงตามความสำคัญ)

| # | งาน | รายละเอียด |
|---|---|---|
| 0 | **ย้ายไปเครื่องใหม่** | ดูข้อ 1 "ย้ายไปเครื่องใหม่" · สำรองใหม่หลังปิด server ก่อนย้ายจริง |
| 1 | **ลอง D25, D27 และ D28** (ผู้ใช้ทำเอง) | **sandbox:** มีใบเซ็นแทน `REQ-20261214-001` ที่อนุมัติแล้ว เหลือเซ็นรับ (ตรวจสถานะล่าสุดก่อน) → เปิดใบเบิกดูเวลาและชื่อผู้เซ็น → เปิดสองแท็บแล้วล็อกเอาต์ · ถ้าลอง `Admin` และ `Admin2` พร้อมกัน ให้แยกเบราว์เซอร์หรือใช้หน้าต่างไม่ระบุตัวตน · ถ้าจอถูกบังหลังกดบันทึก ให้เช็กประวัติก่อนทำซ้ำ · **ระบบจริง:** เปิด BE/FE จาก `develop` พร้อมกันด้วย `start-dev.bat` และรีเฟรชทุกแท็บ · ลองเซ็นด้วยนิ้วบนมือถือจริง |
| 1.5 | **ADMIN อนุมัติ/ไม่อนุมัติคำขอเบิกของตัวเองได้** (ทำแล้ว 2026-12-03 · ปล่อยเข้า `main` และ push แล้ว 2026-12-03) | STAFF ยังห้ามเหมือนเดิม · ADMIN เห็นคำขอของตัวเองในตัวนับ "รออนุมัติ" (`decidable=true`) ด้วย · ไม่มี migration · BE test 197 ผ่าน, FE build ผ่าน · ยังไม่ได้ลองในเบราว์เซอร์ |
| 2 | **ปล่อย `develop` → `main`** | ทำเมื่อผู้ใช้สั่งเท่านั้น (ครั้งล่าสุด 2026-12-03 ตอนนี้ไม่มีงานค้างปล่อย) · เครื่องที่ใช้ `main` และมี DB อยู่แล้ว ต้องทำขั้นตอน "เครื่องอื่น" ใน D28 (ข้อ 1) ก่อนเปิด server |
| 3 | **เปลี่ยนรหัสผ่าน Admin / DB** (S3) | ผู้ใช้ให้ละไว้ก่อนเพราะยังอยู่ในขั้นทดสอบ · ต้องทำก่อนใช้งานจริง |
| 4 | **วัสดุที่ยังไม่มีรูป 23 ตัว** | ผู้ใช้ใส่เองผ่านหน้ารายละเอียดวัสดุได้ · ผู้ใช้ไม่เลือกรูปจากเว็บ 22 ตัว (RAM/SSD/HDD HW-001/004/005/008/009/010/013, CON-046, สายใยแก้ว NET-034–047) และ CON-082 เว็บต้นทางบล็อก (403) · วิธีที่ใช้กับ 28 ตัวก่อนหน้า: ค้น Bing Images ด้วย Playwright → ให้ผู้ใช้เลือก → ย่อ 800×800 ด้วย Chrome → `saveImage` ในนาม Admin (สำรอง DB ก่อน) |
| 5 | D20 จุดเล็กจาก review (รอผู้ใช้เลือก) | ยังไม่ได้ลองถ่ายรูปจากมือถือจริง · กล่องรายละเอียดตอนชี้เมาส์ปิดด้วย Esc ไม่ได้ + `aria-hidden` (ตารางมีข้อมูลครบ) · `<img alt>` ในการ์ดทำให้ screen reader อ่านชื่อซ้ำ (ใช้ `alt=""`) · รูปความละเอียดสูงมาก decode เต็มก่อนย่อ อาจล้มบนมือถือ RAM น้อย (ใช้ `resizeWidth/Height` ใน `createImageBitmap`) · อัปโหลดพร้อมวัสดุถูกลบ → 500 / อัปโหลดแรกพร้อมกัน 2 คน → 409 `DUPLICATE_CODE` · ลบรูปใช้ `confirm()` ไม่ใช่ MatDialog · GET รูปไม่มี `?v=` ก็ cache 1 ปี · snapshot D19 มีรูป base64 (ไฟล์ดาวน์โหลดใหญ่ขึ้น) |
| 6 | **เคลียร์ข้อมูล** (ผู้ใช้ทำเองผ่านหน้าเว็บ · ตัวเลขยังไม่ได้ตรวจใหม่ใน session นี้) | จุดสั่งซื้อเป็นค่าเริ่มต้น 5 ทั้ง 169 วัสดุ · หน่วยนับเป็น "ชิ้น" ทั้งหมด · S/N ชั่วคราว 2,102 ตัว (แก้เมื่อรู้ S/N จริง ไม่แก้ก็เบิกได้) · ไม่มีราคา 434 แถว (มูลค่าคลังต่ำกว่าจริง) · 25 ชิ้นไม่มีสถานที่เก็บ |
| 7 | ทดสอบฟีเจอร์เดิมให้ครบ | 2026-11-29 ผ่าน 15 ข้อบน DB ทดสอบ (รับเข้า, อนุมัติ, รับคืนบนจอ 390px, ใบเบิก/PDF, ประวัติการย้าย) · เหลือลองกับ DB จริง (ผู้ใช้ทำเอง) และส่วนที่ยังไม่ได้ลองของ D24, หน้า S/N, หน้ารายละเอียดวัสดุ และนำเข้า Excel (ดู "งานที่อยู่ใน `main` ก่อนหน้านั้น") · ข้อสังเกต: S/N ซ้ำตอนรับเข้า (409) แสดงเป็นแถบแดงด้านล่าง ไม่ได้อยู่ใต้ช่อง S/N · ลายเซ็นใน fixture (`SIG`) เป็น PNG ไม่สมบูรณ์ ใบเบิกใน test จึงแสดงรูปเสีย ไม่ใช่บั๊ก |
| 8 | ปุ่มใช้ S/N ชั่วคราวหยิบได้ทีละ 100 | อยู่ในหน้าอนุมัติ (ปุ่ม "ใช้ S/N ชั่วคราวอีก N ชิ้น") · ติดเพดาน 100 ต่อครั้งของ API ถ้าอนุมัติเกิน 100 ชิ้นต้องกดซ้ำ |
| 9 | วันที่ ค.ศ. / พ.ศ. ปนกัน | กราฟรายเดือนใช้ พ.ศ. (ต.ค. 69) แต่วันที่ทั้งเว็บเป็น ค.ศ. (22 ต.ค. 2026) · แจ้งผู้ใช้แล้ว ยังไม่ได้สั่งให้เปลี่ยน |
| 10 | **ลด token** | ผู้ใช้ยังไม่ได้ตัดสินใจ: ปิด plugin ponytail/superpowers เฉพาะโปรเจกต์นี้ และย่อ `CLAUDE.md` โดยคงภาษาไทยไว้ |
| 11 | **D26 Google Login** (ทำหลังขึ้น server จริง) | เฉพาะบัญชี `@nmu.ac.th` · ต้องถามผู้ใช้ตามข้อ 9 ของเอกสารออกแบบ D25 ก่อนเริ่ม · หลังล็อกอินต้องแจ้งแท็บอื่นเหมือน `AuthService.login()` (D27) รวมถึงกรณีที่ Google พากลับมาด้วยการโหลดหน้าใหม่ |

## 3. วิธีทำงานที่ผู้ใช้ต้องการ

- **mock API:** เลิกอัปเดตแล้ว ทำที่ BE จริงอย่างเดียว
- **ภาษา:** คุยและเขียนเอกสารเป็นภาษาไทย ส่วนโค้ดและ commit message เป็นภาษาอังกฤษ
- **ขั้นตอน:** เสนอก่อนทำงานใหญ่ ถ้าผู้ใช้พิมพ์ว่า "แค่เสนอ" ห้ามลงมือ · ถามก่อนถ้าขัดกับกติกาใน `CLAUDE.md` · ถ้าคำสั่งตีความได้หลายแบบและผลต่างกันมาก ให้ถามด้วยตัวเลือก (เช่น ขอบเขต "แบบ A ทั้งหมด")
- **merge/push:** ทำเมื่อผู้ใช้สั่ง · "merge เลย" = merge ในเครื่อง ไม่ push · "merge แล้ว push" = merge เข้า `develop` แล้ว push `develop` · ทำงานใน branch `feat/` `fix/` `chore/` ที่แตกจาก `develop` เสมอ
- **ตัวเลือกที่แนะนำ:** เวลาถามด้วยตัวเลือก ผู้ใช้มักเลือกข้อ "(แนะนำ)" · ถ้ามีตัวเลขที่ซ้ำกัน ผู้ใช้ชอบรวมเป็นการ์ดเดียว
- **ผู้ใช้ชอบ:** สรุปเป็นตาราง, บอกผลทดสอบเป็นตัวเลข, บอกตรงๆ เมื่อมีอะไรผิดพลาด
- **ผู้ใช้ไม่ถนัดเปิด database:** การแก้ข้อมูลควรทำผ่านหน้าเว็บได้ · ถ้าผู้ใช้ขอให้ import ให้ ใช้ script ชั่วคราวเรียก `previewInitialImport` / `commitInitialImport` ในนาม Admin (สำรอง DB ก่อนเสมอ)
- **ข้อมูลจริง:** `docs/*.xlsx` และ `backend/backups/` มีข้อมูลองค์กร ห้าม commit (อยู่ใน `.gitignore` แล้ว)

## 4. ข้อควรรู้เรื่องเครื่องนี้ (ประหยัดเวลาลองผิดลองถูก)

| เรื่อง | วิธีที่ใช้ได้ |
|---|---|
| Git ใน Bash tool | ใส่ `export PATH="/c/Program Files/Git/cmd:$PATH"` ก่อนใช้ `git` |
| `docker` ไม่อยู่ใน PATH (เครื่องใหม่) | Docker Desktop ติดตั้งที่ `C:\Users\Suttikarn\AppData\Local\Programs\DockerDesktop\` · ใน PowerShell ให้ใส่ `$env:Path = "C:\Users\Suttikarn\AppData\Local\Programs\DockerDesktop\resources\bin;$env:Path"` ก่อนใช้ `docker` (ต้องใส่ทุกคำสั่ง เพราะ shell state ไม่ค้าง) · `npm run db:up` ก็ต้องใช้ PATH นี้ |
| `npm` / `npx` ใน PowerShell | execution policy บล็อก `npm.ps1` (ตั้งค่าเองไม่ได้ ระบบตรวจสิทธิ์บล็อก `Set-ExecutionPolicy`) ให้ใช้ `npm.cmd` / `npx.cmd` แทน · ใน Bash tool ใช้ `npm` ได้ตามปกติ |
| `claude` CLI | ติดตั้งด้วย `npm.cmd install -g @anthropic-ai/claude-code` และลบ `%APPDATA%\npm\claude.ps1` เพื่อให้ PowerShell ใช้ `claude.cmd` (ถ้าอัปเดตแล้ว error เรื่อง script ให้ลบซ้ำ) · plugin: superpowers, ponytail (ยังไม่ได้ตั้งค่า 4 ค่า), frontend-design · MCP `chrome-devtools` ระดับ user (บน Windows ต้องเป็น `cmd /c npx ...`) |
| Docker Desktop | มักปิดอยู่ตอนเริ่ม session · เปิดด้วย PowerShell `Start-Process "C:\Users\Suttikarn\AppData\Local\Programs\DockerDesktop\Docker Desktop.exe"` แล้วรอ `docker info` · container `inventory_db` เปิดเองเมื่อ Docker พร้อม (`docker start` อาจแจ้งว่าพอร์ตถูกใช้ ซึ่งหมายถึงเปิดอยู่แล้ว) · query อ่านอย่างเดียว: `docker exec inventory_db psql -U postgres -d inventory_db -c "..."` |
| heredoc ใน Bash tool | พังบ่อยเมื่อมี backtick หรือ `'` ปนอยู่ ให้ใช้ Write tool เขียนไฟล์ หรือเขียน script `.cjs` ใน scratchpad แล้วรันด้วย `node` · **ห้ามเขียน `cat > file` โดยไม่มี heredoc** (ค้างรอ stdin จนหมดเวลา เคยเกิดซ้ำใน session นี้) |
| แก้ไฟล์ด้วย script | ใช้ `s.replace(a, () => b)` **ห้าม** `s.replace(a, b)` เพราะ `$'` `$&` ในข้อความใหม่ (เช่น regex SQL `'^[0-9]+$'`) จะถูกตีความ และวางส่วนท้ายไฟล์ซ้ำเข้าไป · ตรวจ `git diff --stat` หลังแก้เสมอ |
| ไฟล์ CRLF | ไฟล์ที่ git checkout มาเป็น CRLF ถ้าแก้ด้วย script ให้ `.replaceAll('\r\n', '\n')` ก่อนค้นหาข้อความ · warning "LF will be replaced by CRLF" ตอน commit ไม่ต้องสนใจ |
| แก้ไฟล์ `.bat` | ต้องเป็น CRLF · `sed -i` เปลี่ยนไฟล์ในเครื่องเป็น LF ให้ใช้ `node` script ที่เขียน CRLF แล้วตรวจด้วย `git ls-files --eol -- '*.bat'` (ต้องได้ `w/crlf`) · ห้ามใช้ `findstr /x` กับผลจาก `docker exec` (ขึ้นบรรทัดใหม่แบบ LF) · ทดสอบด้วยสำเนาที่ชี้ไป DB ชั่วคราว ห้ามลองกับ sandbox หรือ DB จริง |
| `.env` | ห้าม `grep`/`cat` ทั้งไฟล์ (จะแสดงรหัสผ่าน) ให้อ่านเฉพาะ key ที่ต้องใช้ใส่ตัวแปรโดยไม่ echo · login API ด้วยรหัส Admin: อ่าน `SEED_ADMIN_PASSWORD` ใส่ตัวแปร แล้วสร้าง JSON ด้วย `node -e` เขียนลงไฟล์ชั่วคราว ส่งด้วย `curl --data @file` แล้วลบไฟล์ · ถ้าใช้ `curl` บันทึกข้อมูล (ไม่ใช่ `GET`) ต้องส่ง `X-Session-User: <id>:<role>` จาก response ของ login (D27) · ถ้าใช้ Playwright `request` ก็ต้องส่งเอง |
| สร้าง migration | **`backend/.env` ชี้ไป DB จริง และ Prisma CLI ไม่สนใจ `SANDBOX`** ให้ตรวจชื่อ DB ก่อนทุกคำสั่ง · อัปเดต DB ที่มีข้อมูลด้วย `migrate deploy` เท่านั้น ส่วน `migrate dev` ใช้ตอนพัฒนากับ DB ทดสอบ · (2026-11-09) `npx prisma migrate dev --name <ชื่อ> --create-only` แล้ว `npx prisma migrate dev` **ใช้ได้** ถ้าไม่มี drift (เพิ่มตารางล้วน) · Prisma 7 ไม่ generate ให้เอง ต้อง `npx prisma generate` ต่อ · `prisma format` เติม back-relation เป็น array ให้เอง ตรวจว่า 1:1 เป็น `Model?` · ถ้ามันถามให้ reset ห้ามตอบ ให้ใช้วิธีเดิม: เขียน `prisma/migrations/<timestamp>_<name>/migration.sql` เอง → `npx prisma migrate deploy` → ตรวจด้วย `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script` (ต้องได้ empty) → `npx prisma generate` · test DB รัน migrate deploy เองตอนเริ่ม test |
| Playwright กับหน้า zoneless | หลังคลิกให้รอ 300–500 ms หรือรอ response ก่อนอ่าน DOM ไม่งั้นได้ค่าเก่าหรือแถว "กำลังโหลด" · ดาวน์โหลดไฟล์ใช้ `page.waitForEvent('download')` |
| ไม่มี Python | เครื่องนี้ไม่มี `python` ใช้ `node` script แทน · `sed -i` ใช้ได้ใน Bash tool แต่ข้อความไทยหลายบรรทัดใช้ `.cjs` ปลอดภัยกว่า · ไฟล์ใน repo ปน LF/CRLF: script แทนที่ข้อความต้องแปลง `\r\n` ก่อนเทียบ (หรือใช้ Edit tool ซึ่งจัดการให้) |
| `pg_dump` สำรอง DB | `docker exec inventory_db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB"' > backups/<ชื่อ>-$(date +%Y%m%d-%H%M%S).sql` (ใน Bash tool) |
| snapshot ของ D19 | กู้คืนใช้ JSON ตามชื่อคอลัมน์ตอนลบ ถ้าเปลี่ยนชื่อ/ลบคอลัมน์ของ materials, material_units, stock_transactions(+items, units), withdrawal_requests(+items) ต้องแก้ `restoreDeletion` ให้แปลง log เก่าด้วย |
| `prisma migrate reset` | Prisma ไม่ยอมให้ AI รันเองถ้าไม่ได้รับอนุญาต ต้องถามผู้ใช้ แล้วตั้ง env `PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION` เป็นข้อความที่ผู้ใช้ตอบตามตัวอักษร · ล้างข้อมูลโดยเก็บโครงสร้างใช้ `TRUNCATE ... RESTART IDENTITY` ทุกตารางยกเว้น `users` และ `_prisma_migrations` (สำรองก่อน) |
| vitest "failed to find the runner" | (2026-11-29) เกิดเมื่อ cwd เป็น `c:\` ตัวเล็ก (Bash tool บางครั้ง) ให้รันจาก PowerShell: `Set-Location C:\Project\inventory-management-system\backend; npx.cmd vitest run` |
| warning ของ pg | `DeprecationWarning: Calling client.query()...` มาจากภายใน `@prisma/adapter-pg` 7.10 ไม่ใช่โค้ดเรา ไม่ต้องแก้ |
| server ทดสอบที่ Claude เปิด | `TaskStop` **ไม่ฆ่า** process ลูกของ `ng serve`/`tsx` ให้ปิดด้วย PowerShell `Get-NetTCPConnection -LocalPort 3001,4300 -State Listen \| % { Stop-Process -Id $_.OwningProcess -Force }` แล้วตรวจว่าพอร์ตว่างก่อนเปิดใหม่ · หลังปิดแบบนี้ งานเบื้องหลังแจ้ง `failed ... exit code 127` ทั้ง 3 ครั้งที่ลอง (2026-11-30, หน้าเว็บโหลดได้ปกติก่อนปิด) |
| server ของผู้ใช้ | `cd backend && npm run dev` และ `cd frontend && npm start` (3000/4200) ทั้งคู่โหลดโค้ดใหม่เองเมื่อสลับ branch · session 2026-10-26 Claude เปิดทั้งสองตัวไว้เบื้องหลังให้ผู้ใช้ดูเว็บ |
| scratchpad | ถูกล้างระหว่าง session ไฟล์ทดสอบที่ต้องใช้ซ้ำต้องสร้างใหม่ |
| Material autocomplete + `requireSelection` | ค่าใน form control ไม่เปลี่ยนระหว่างพิมพ์ ตัวกรองต้องอ่านจาก `(input)` ของช่อง ไม่ใช่ `valueChanges` |

## 5. วิธีทดสอบที่ใช้มา

- **BE:** `cd backend && npm test` ใช้ DB `inventory_test` (ห้ามชี้ไป DB จริง) ตอนนี้ **197 ข้อ** (D29 อยู่ใน `test/proposals.test.ts` · D28 ใน `test/time-zone.test.ts`, `test/time-migration.test.ts` และ `test/database-ready.test.ts` · D27 ใน `test/session-guard.test.ts` · `loginAs` ส่ง header D27 ให้เอง · D25 ใน `test/requests.test.ts` และ `test/deletion.test.ts`) (import รวมไฟล์ตัวอย่าง/กันนำเข้าซ้ำใน `test/import.test.ts`) (D24 ใน `test/proposals.test.ts`, D23 ย้ายห้องใน `test/moves.test.ts`) (D19 อยู่ใน `test/deletion.test.ts`, D20 รูปวัสดุใน `test/images.test.ts`) · test ที่ต้องการรายการเบิกใช้ `withdraw(username, body)` ใน `test/helpers.ts` (สร้างคำขอแล้วให้คนอื่นอนุมัติ) · รับคืนอยู่ใน `test/returns.test.ts`
- **FE:** `cd frontend && npm test -- --watch=false` (54 ข้อ เช่น D29 `proposal-form.spec.ts`, D27 `auth.spec.ts`/`app.spec.ts`, mock + ช่องเซ็นชื่อ + payload รับคืน + D25 ตะกร้า/เซ็นรับ) และ `npx ng build`
- **Playwright กับปุ่มที่ชื่อซ้ำบางส่วน:** `getByRole('link', { name: 'อนุมัติ' })` จะเจอเมนู "คำขอเบิก" ที่มีป้าย "รออนุมัติ" ด้วย ให้ใส่ `exact: true`
- **ตรวจไฟล์ Excel ก่อน import (อ่านอย่างเดียว):** script ชั่วคราวใน `backend/` เรียก `previewInitialImport(admin, buffer)` แล้วพิมพ์ `summary`, `unmatched`, `issues` (DB ต้องไม่มีวัสดุ ไม่งั้นเรียกไม่ได้) · ตรวจเพิ่มเอง: หัวคอลัมน์ครบไหม (ถ้าชื่อไม่ตรง ระบบไม่ error แต่ข้อมูลคอลัมน์นั้นจะหายไปเฉยๆ เช่น "สถานะการเบิก"), S/N ซ้ำข้ามวัสดุ, แถวที่ไม่มีประเภท
- **ทดสอบในเบราว์เซอร์:** ติดตั้ง `playwright-core` ใน scratchpad ใช้ `chromium.launch({ channel: 'chrome' })` (มี Chrome ในเครื่อง ไม่ต้องดาวน์โหลด browser)
  - **ถ้าดูแค่หน้าตา:** ไม่ต้องใช้ BE หรือ DB · เปิด `ng serve --port 4300` แล้วใช้ `page.route(u => u.pathname.startsWith('/api/'), ...)` ตอบ JSON เอง (อย่างน้อย `/auth/me` + endpoint ของหน้านั้น) · ไม่ได้ทดสอบการต่อกับ BE จริง ต้องมี BE test คู่กัน
  - **ถ้าทดสอบที่มีการเขียนข้อมูล ต้องใช้ DB ทดสอบเท่านั้น:** สร้าง fixture ด้วย script ชั่วคราวใน `backend/` ที่เรียก `seedBasics()` จาก `test/helpers.js` (บัญชี `admin`/`staff`/`user` รหัส `password123`) โดยเช็กว่า `DATABASE_URL` มี `inventory_test` แล้วลบ script ทิ้งหลังใช้
  - เปิด BE ทดสอบด้วย `DATABASE_URL=<TEST_DATABASE_URL> PORT=3001 npx tsx --env-file=.env src/server.ts`
  - เปิด FE ด้วย `ng serve --port 4300 --proxy-config <ไฟล์ที่ชี้ /api ไป 3001>` จะได้ไม่ชนกับ server ของผู้ใช้ที่ 3000/4200
  - หน้า login: ใช้ `page.locator('input').nth(0/1)` (`getByLabel` หาไม่เจอ)
  - autocomplete: ใช้ `getByRole('combobox', { name })` · ทดสอบการกรองด้วย `pressSequentially()` ไม่ใช่ `fill()`
  - ข้อความ "Failed to load resource" (401) ใน console คือ `/auth/me` ก่อน login ไม่ใช่บั๊ก
- **ตรวจตัวเลขกับ DB จริง (อ่านอย่างเดียว):** เขียน script ชั่วคราวใน `backend/` ที่ import service แล้วรัน `npx tsx --env-file=.env <script>` จากนั้นลบทิ้ง หรือเรียก API ด้วย curl (ดูแถว `.env` ในข้อ 4)

## 6. ประหยัด token ใน session ถัดไป

- เริ่ม session ใหม่ทุกครั้งที่จบงานหนึ่งชิ้น และใช้ `/compact` ตอนจบช่วงงานถ้าจะคุยต่อ
- ดูผลลัพธ์ของคำสั่งแค่ส่วนที่ต้องการ (`grep`, `tail`) และใช้ภาพหน้าจอเท่าที่จำเป็น
- อัปเดต `CLAUDE.md` / `status.md` ตอนจบงาน ไม่ต้องแก้บ่อยระหว่างทำ
- ใช้ `/context` และ `/cost` ดูว่าอะไรกิน token
