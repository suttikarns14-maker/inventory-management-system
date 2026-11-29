# ส่งต่องานสำหรับ session ถัดไป

> **วิธีใช้:** เริ่ม session ใหม่แล้วพิมพ์ว่า "อ่าน docs/handoff.md แล้วทำต่อ" · ไฟล์นี้สรุปแค่สิ่งที่ `CLAUDE.md` และ `docs/status.md` ไม่ได้บอก ไม่ต้องย้อนอ่านประวัติแชทเก่า
> **อัปเดตล่าสุด:** 2026-11-29 (D23 ส่วน 2 ที่เก็บรายชิ้น + ย้าย + ประวัติการย้าย เสร็จใน branch `feat/sku-unit-locations` · ยังไม่ merge · migration รันกับ DB จริงแล้ว)

## 1. สถานะตอนนี้

- **merge (2026-11-29):** `feat/sku-unit-locations` merge เข้า `develop` ในเครื่องแล้ว (ได้ D20 รูปวัสดุ + D21 ตะกร้า + D23 ทั้งสองส่วนไปด้วย) · **push `develop` แล้ว (2026-11-29)** · **merge `develop` → `main` และ push แล้ว (2026-11-29, `3603ea1`)**
- **งานล่าสุด (2026-11-29): D23 ส่วน 2 ที่เก็บรายชิ้น + ย้าย + ประวัติการย้าย** commit แล้วใน `feat/sku-unit-locations` (`da1859d` BE, `0bcb5f3` FE) · ไม่ได้เขียนแผนแยก ทำตามเอกสารออกแบบตรงๆ · BE 119, FE 29, browser 13 ข้อบน DB ทดสอบ · **migration `20261129200000_unit_moves` รันกับ DB จริงแล้ว** (สำรอง `backups/before-unit-moves-20261129-183215.sql`) · sandbox reset แล้ว
  - ไม่ได้ทดสอบในเบราว์เซอร์: ห้องที่แสดงในหน้าอนุมัติคำขอ (เช็กแค่ build) · ปุ่ม "ประวัติการย้าย" มีตัวกรองวัสดุจาก URL เท่านั้น (ไม่มีช่องเลือกวัสดุในหน้า)
  - ข้อจำกัดที่รู้: กู้คืนวัสดุ (D19) จะ error ถ้าห้องในประวัติการย้ายถูกลบไปหลังลบวัสดุ (ปัญหาเดียวกับห้องของชิ้นที่มีอยู่เดิม) · เมนู "ค้นหา S/N" ใช้ `exact` match เพื่อไม่ให้ติดไฮไลต์ตอนอยู่หน้าประวัติการย้าย
- **งานล่าสุด (2026-11-29): D23 ส่วน 1 SKU อัตโนมัติ** ใน branch `feat/sku-unit-locations` (แตกจาก `feat/catalog-cart` ← `feat/material-images`) · migration `category_code_prefix` **รันกับ DB จริงแล้ว** (สำรอง `backups/before-category-code-prefix-20261129-180738.sql`) · sandbox reset แล้ว · **ส่วน 2 (ที่เก็บรายชิ้น + ย้าย + หน้าประวัติการย้าย) ยังไม่เริ่ม** เอกสารออกแบบอยู่ที่ `docs/superpowers/specs/2026-11-29-sku-and-unit-locations-design.md` (ส่วน 2 ทำแล้ว ดูข้อบน) · ทั้ง 3 branch ยังไม่ merge เข้า `develop`
- **งานล่าสุด (2026-11-29): D21 เบิกผ่านตะกร้า** ใน branch `feat/catalog-cart` (แตกจาก `feat/material-images` ที่ commit งานค้างแล้ว) · เมนู "รับเข้า / เบิกจ่าย" ถูกแทนด้วยตะกร้า (`/cart`) + "รับเข้า" (`/inventory/receive`) · ไม่แก้ BE · FE 24, BE 103, browser 22 ข้อบน DB ทดสอบ · ทั้งสอง branch ยังไม่ merge เข้า `develop` รอผู้ใช้สั่ง (merge `feat/catalog-cart` จะได้ D20 ไปด้วย)
- **งานล่าสุด (2026-11-10): D20 รูปวัสดุ + หน้า catalog อยู่ใน branch `feat/material-images` (แตกจาก `develop`) commit แล้ว ผู้ใช้ขอเก็บ branch ไว้ลองใช้ก่อน (ยังไม่ merge/push)** · ตอนนี้ working copy อยู่ที่ branch นี้ (server 3000/4200 รันโค้ด D20 อยู่) · หน้ารายการวัสดุเป็นการ์ดรูปเหมือนเว็บ catalog (สลับเป็นตารางได้), ชี้เมาส์ดูรายละเอียด, ตัวกรอง "ยังไม่มีรูป" · ADMIN/STAFF ใส่รูปที่หน้ารายละเอียดวัสดุ เบราว์เซอร์ย่อเป็น 800×800 พื้นขาว · รูปเก็บใน PostgreSQL (`pg_dump` ได้รูปด้วย) · migration `20261109164953_material_images` **รันกับ DB จริงแล้ว** · BE 102, FE 21, browser 18 ข้อบน DB ทดสอบ · review ทั้ง branch แล้ว ไม่มีเรื่องร้ายแรง · เอกสาร: `docs/superpowers/specs/2026-11-09-material-catalog-images-design.md`, `docs/superpowers/plans/2026-11-09-material-catalog-images.md`
- **งานล่าสุด (2026-11-05): D19 ลบวัสดุทดสอบ commit และ merge เข้า `develop` ในเครื่องแล้ว (2026-11-09) ยังไม่ push** · ผู้ใช้เลือกแบบ B แต่ต้องตรวจย้อนหลังได้ · ADMIN กดปุ่ม "ลบ" ในหน้ารายละเอียดวัสดุ แล้วระบบลบวัสดุพร้อมรายการ/คำขอที่มีแค่วัสดุนั้น และเก็บ log + สำเนา JSON (เมนู "ประวัติการลบ") · migration `20261105120000_deletion_logs` **รันกับ DB จริงแล้ว** · **ปุ่มกู้คืน** ในหน้าประวัติการลบ (ใส่ทุกแถวกลับด้วย id/เลขที่เดิม, ครั้งเดียวต่อ log, ปฏิเสธถ้ารหัส/S/N ถูกใช้ซ้ำ) migration `20261105150000_deletion_restores` รันกับ DB จริงแล้ว · BE 89, FE 17, browser 10 + 7 ข้อบน DB ทดสอบ
- **`feat/department-location` commit และ merge เข้า `develop` ในเครื่องแล้ว (2026-11-05) ยังไม่ push** · `develop` นำ origin อยู่ 4 commit
- **งานก่อนหน้า (2026-11-04): branch `fix/d17-d18-review` merge เข้า `develop` ในเครื่องแล้ว ยังไม่ push** · แก้ 8 เรื่องจาก review D17/D18 · ช่องเลือกที่รายการยาว (อาคาร/ชั้น, สถานที่เก็บของ, ตัวกรองวัสดุ/หน่วยงานในประวัติ) เป็นพิมพ์ค้นหา · ช่องค้นหาหน้าผู้ใช้ไม่ถูก Chrome กรอก username เอง
- **ที่อยู่ประจำหน่วยงาน (2026-11-04, branch `feat/department-location`) ทำเสร็จแล้วแต่ยังไม่ commit** (BE 80 ข้อผ่าน, FE 17 ข้อผ่าน, `ng build` ผ่าน, Playwright 10/10 แบบอ่านอย่างเดียว) รอผู้ใช้สั่ง commit/merge: หน่วยงานมีอาคาร/ชั้นประจำ ตั้งในหน้าข้อมูลอ้างอิง (ไอคอนหมุด) · หน้าเบิกเลือกหน่วยงานที่ใช้แล้วเติมอาคาร/ชั้นให้ (ทับทุกครั้งตามที่ผู้ใช้เลือก) · migration `20261104120000_department_location` **รันกับ DB จริงแล้ว** เติมค่าเริ่มต้นจากประวัติเบิกที่ไปบ่อยสุด ได้ 73 จาก 289 หน่วยงาน (ที่เหลือยังไม่เคยเบิก ต้องตั้งเอง)
- **บัญชี (2026-11-04):** ผู้ใช้ขอให้ตั้งรหัส `Admin` และ `Admin2` ใหม่ (ผู้ใช้รู้รหัสเอง ห้ามเขียนลงเอกสาร) · `SEED_ADMIN_PASSWORD` ใน `.env` ยังเป็นค่าเก่า ใช้แค่ตอน seed · login ผิด 5 ครั้งโดนล็อก 15 นาที (เก็บในหน่วยความจำ restart BE แล้วหาย)
- **ลบวัสดุทดสอบ PEN-APPLE-01** พร้อมรายการ 2 รายการและคำขอ 1 รายการ (ผู้ใช้สั่ง) สำรองที่ `backups/before-delete-test-material-20261104-184046.sql` · ระบบยังลบวัสดุผ่านหน้าเว็บไม่ได้ (D16) · ยังมีคำขอเบิกเหลือ 1 รายการใน DB ที่อาจเป็นข้อมูลทดสอบ

- **งานล่าสุด (2026-11-03): D18 รับคืนวัสดุ merge เข้า `develop` และ push แล้ว** (branch `feat/stock-return`) · STAFF/ADMIN กด "รับคืน" ที่แถวใบเบิกในหน้าประวัติ · migration `20261103000000_stock_returns` **รันกับ DB จริงแล้ว** (สำรองที่ `backups/before-stock-returns-20261103-002612.sql`) · แผนงานและการตัดสินใจ: `docs/superpowers/plans/2026-11-02-stock-return.md`
- **D17 (2026-11-02) merge เข้า `develop` พร้อม D18 แล้ว** · การเบิกทุกครั้งเป็นคำขอที่ผู้เบิกเซ็น → STAFF/ADMIN คนอื่นอนุมัติพร้อมเซ็น → ตัดสต็อก · ใบเบิกพิมพ์/PDF จากหน้าประวัติ · migration `20261102120000_withdrawal_requests` **รันกับ DB จริงแล้ว** (สำรองที่ `backups/before-withdrawal-requests-20261102-155427.sql`) · แผนงาน: `docs/superpowers/plans/2026-11-02-withdrawal-approval.md`
- **ก่อนใช้ D17 จริง ต้องมีบัญชี STAFF อย่างน้อย 1 คน** เพราะ Admin อนุมัติคำขอของตัวเองไม่ได้ (ตอนนี้ยังมีแค่ `Admin`)
- ทุก branch merge เข้า `develop` และ push แล้ว · `main` = `develop` ณ 2026-11-29 (D23)
- **งานที่เสร็จใน session 2026-10-26 (ช่วงหลัง):**
  - **Dashboard ครบทุกข้อในข้อเสนอแล้ว** (รอบ 1–3): จัดซื้อตามปีงบ/อายุสต็อก, แนวโน้มเบิกรายเดือน, รายการเบิกล่าสุด, การเบิกแยกตามหน่วยงานที่ใช้, สต็อกแยกตามสถานที่เก็บ (กดชื่อสถานที่แล้วกางรายการวัสดุ), ปุ่ม "ส่งออก Excel" (7 ชีต) · หน้าประวัติมีตัวกรอง "หน่วยงานที่ใช้"
  - **D16: เลิกสถานะวัสดุ ใช้งาน/ปิดใช้งาน ทั้งระบบ** (ผู้ใช้สับสน) · ลบคอลัมน์ `materials.status` ด้วย migration `20261026230000_drop_material_status` (รันกับ DB จริงแล้ว) · KPI "วัสดุที่ใช้งานอยู่" เปลี่ยนเป็น "วัสดุทั้งหมด" (`totalMaterials`)
- **งานก่อนหน้า (2026-10-20 ถึง 26):** import `IT_Inventory.xlsx` ฉบับใหม่ · หน่วยงานที่เบิกเลือกได้ทั้ง MAIN/SUB · ทุกวัสดุเป็นรายชิ้นพร้อม S/N ชั่วคราว (D15) · การ์ด KPI กดได้ + ตัวกรอง "เฉพาะของหมด"
- **DB จริง** (ล้างแล้ว import `IT_Inventory.xlsx` ใหม่ 2026-11-29 · เก็บผู้ใช้ 4 คน, หน่วยงาน/อาคาร/สถานที่เดิม): วัสดุ 170 (SERIAL ทั้งหมด) · ชิ้น 4,659 (อยู่ในคลัง 3,116) · S/N ชั่วคราว 2,082 · รายการรับเข้า 8 · รายการเบิก 425 · หน่วยงาน 289 (มีอาคาร/ชั้นประจำ 74) · รูปวัสดุ/ประวัติการลบ/คำขอเบิก ถูกล้าง · สำรองก่อนล้างที่ `backups/before-reimport-20261129-113441.sql`
- **ไฟล์สำรอง** (`backend/backups/`, ไม่ขึ้น Git): `before-wipe-20261020-225729.sql` (ข้อมูลชุดเก่า) · `before-import-20261025-235618.sql` (DB ว่าง มีแค่ Admin) · `before-drop-material-status-20261026-230512.sql` (ก่อนลบคอลัมน์ status) · `before-withdrawal-requests-20261102-155427.sql` · `before-stock-returns-20261103-002612.sql` · `before-delete-test-material-20261104-184046.sql` · `before-department-location-20261104-190628.sql` · `before-deletion-logs-20261105-140238.sql` · `before-deletion-restores-20261105-145730.sql`
- **ย้ายเครื่อง (2026-11-01):** กู้ DB จาก `backups/move-20261101-223402.sql` ลงเครื่องใหม่แล้ว ได้ตัวเลขตรงกับข้างบน (วัสดุ 169 · ชิ้น 4,676 · รายการ 413 · ผู้ใช้ 1) · migration ครบ 3 ตัว (`migrate status` = up to date) · ตอนนี้ migration ครบ 6 ตัว
- **server:** Claude เปิด BE (3000) และ FE (4200) ไว้เบื้องหลังใน session นี้ · Docker Desktop เปิดอยู่
- **บัญชีในระบบ:** มีแค่ `Admin` รหัสผ่านอยู่ใน `backend/.env` (`SEED_ADMIN_PASSWORD`) **ห้ามพิมพ์ค่านี้ในแชท โค้ด หรือเอกสาร**

## 2. งานที่รออยู่ (เรียงตามความสำคัญ)

| # | งาน | รายละเอียด |
|---|---|---|
| 1 | **เคลียร์ข้อมูล** (ผู้ใช้ทำเองผ่านหน้าเว็บ) | จุดสั่งซื้อเป็นค่าเริ่มต้น 5 ทั้ง 169 วัสดุ · หน่วยนับเป็น "ชิ้น" ทั้งหมด · S/N ชั่วคราว 2,102 ตัว (แก้เมื่อรู้ S/N จริง ไม่แก้ก็เบิกได้) · ไม่มีราคา 434 แถว (มูลค่าคลังต่ำกว่าจริง) · 25 ชิ้นไม่มีสถานที่เก็บ |
| 0 | **push `develop`** | รอผู้ใช้สั่ง · `develop` นำ origin อยู่ 6 commit (รวม D19) |
| 0.1 | **merge `feat/material-images` (D20) เข้า `develop`** | ผู้ใช้กำลังลองใช้ (2026-11-10) รอสั่ง · ยังไม่ได้ลองถ่ายรูปจากมือถือจริง (ดูว่ารูปไม่ตะแคง) · ถ้าผู้ใช้ขอแก้หน้าตา ทำต่อใน branch เดิม |
| 0.15 | D20 จุดเล็กจาก review (ยังไม่แก้ รอผู้ใช้เลือก) | กล่องรายละเอียดตอนชี้เมาส์ปิดด้วย Esc ไม่ได้ + `aria-hidden` (ตารางมีข้อมูลครบ) · `<img alt>` ในการ์ดทำให้ screen reader อ่านชื่อซ้ำ (ใช้ `alt=""`) · รูปความละเอียดสูงมาก decode เต็มก่อนย่อ อาจล้มบนมือถือ RAM น้อย (ใช้ `resizeWidth/Height` ใน `createImageBitmap`) · อัปโหลดพร้อมวัสดุถูกลบ → 500 / อัปโหลดแรกพร้อมกัน 2 คน → 409 `DUPLICATE_CODE` · ลบรูปใช้ `confirm()` ไม่ใช่ MatDialog · GET รูปไม่มี `?v=` ก็ cache 1 ปี · snapshot D19 มีรูป base64 (ไฟล์ดาวน์โหลดใหญ่ขึ้น) |
| 0.12 | **หารูปจากเว็บให้วัสดุที่ยังไม่มีรูป 51 ตัว** (ผู้ใช้เลือกแบบ 1, 2026-11-29) | ใส่รูปจาก Google Sheet (ชีต 2568–2570 คอลัมน์ "รูปประกอบ-หน้า") แล้ว 119 ตัว ผ่าน script `saveImage` (ย่อ 800×800 ด้วย Chrome) · ที่เหลือ: ไม่พบในชีต 44 + จับคู่ผิดรุ่น 6 (CON-014, CON-075, HW-012, NET-001, NET-004, PER-018) + CON-023 (รูปในชีตเป็นสาย LAN) · ทำหน้าตรวจให้ผู้ใช้ดูก่อนใส่ · สำรองก่อนใส่รูป `backups/before-gsheet-images-20261129-132133.sql` · ดูรายชื่อได้จาก Dashboard "วัสดุที่ยังไม่มีรูป" |
| 0.2 | ~~เว็บทดลองแยก~~ **ทำแล้ว 2026-11-29 (ยังไม่ commit)** | `start-sandbox.bat` → http://localhost:4210 (BE 3100, `SANDBOX=true` ใช้ DB `inventory_sandbox` + cookie `ims_sandbox_session`) · กรอบส้ม "โหมดทดลอง" ทุกหน้า · `reset-sandbox.bat` คัดลอก DB จริงทับ (ครั้งแรก start ทำให้เอง) · ถ้าเพิ่ม migration ใหม่ ให้ reset sandbox หลัง migrate ตัวจริง |
| 2 | ปุ่มใช้ S/N ชั่วคราวหยิบได้ทีละ 100 | ย้ายไปอยู่หน้าอนุมัติแล้ว (ปุ่ม "ใช้ S/N ชั่วคราวอีก N ชิ้น") · ยังติดเพดาน 100 ต่อครั้งของ API ถ้าอนุมัติเกิน 100 ชิ้นต้องกดซ้ำ |
| 3 | ทดสอบในเบราว์เซอร์ | หน้ารับเข้า (`-`) ยังไม่ได้ทดสอบ · หน้าต่างรับคืนยังไม่ได้ลองบนจอมือถือ · ยังไม่ได้ลองรับคืนและพิมพ์ใบเบิกกับ DB จริง · D17 ทดสอบแล้ว 13 ข้อ, D18 8 ข้อ (บน DB ทดสอบ) |
| 4 | วันที่ ค.ศ. / พ.ศ. ปนกัน | กราฟรายเดือนใช้ พ.ศ. (ต.ค. 69) แต่วันที่ทั้งเว็บเป็น ค.ศ. (22 ต.ค. 2026) · แจ้งผู้ใช้แล้ว ยังไม่ได้สั่งให้เปลี่ยน |
| 5 | **เปลี่ยนรหัสผ่าน Admin / DB** (S3) | ผู้ใช้ให้ละไว้ก่อนเพราะยังอยู่ในขั้นทดสอบ · ต้องทำก่อนใช้งานจริง |
| 6 | **ลด token** | ผู้ใช้ยังไม่ได้ตัดสินใจ: ปิด plugin ponytail/superpowers เฉพาะโปรเจกต์นี้ และย่อ `CLAUDE.md` โดยคงภาษาไทยไว้ |
| 7 | merge `develop` → `main` ครั้งถัดไป | ทำเมื่อผู้ใช้สั่งเท่านั้น · เครื่องที่ใช้ `main` รุ่นเก่าและมี DB อยู่แล้ว ต้องรัน `npm run db:migrate` ก่อนเปิด server |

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
| `.env` | ห้าม `grep`/`cat` ทั้งไฟล์ (จะแสดงรหัสผ่าน) ให้อ่านเฉพาะ key ที่ต้องใช้ใส่ตัวแปรโดยไม่ echo · login API ด้วยรหัส Admin: อ่าน `SEED_ADMIN_PASSWORD` ใส่ตัวแปร แล้วสร้าง JSON ด้วย `node -e` เขียนลงไฟล์ชั่วคราว ส่งด้วย `curl --data @file` แล้วลบไฟล์ |
| สร้าง migration | (2026-11-09) `npx prisma migrate dev --name <ชื่อ> --create-only` แล้ว `npx prisma migrate dev` **ใช้ได้** ถ้าไม่มี drift (เพิ่มตารางล้วน) · Prisma 7 ไม่ generate ให้เอง ต้อง `npx prisma generate` ต่อ · `prisma format` เติม back-relation เป็น array ให้เอง ตรวจว่า 1:1 เป็น `Model?` · ถ้ามันถามให้ reset ห้ามตอบ ให้ใช้วิธีเดิม: เขียน `prisma/migrations/<timestamp>_<name>/migration.sql` เอง → `npx prisma migrate deploy` → ตรวจด้วย `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script` (ต้องได้ empty) → `npx prisma generate` · test DB รัน migrate deploy เองตอนเริ่ม test |
| Playwright กับหน้า zoneless | หลังคลิกให้รอ 300–500 ms หรือรอ response ก่อนอ่าน DOM ไม่งั้นได้ค่าเก่าหรือแถว "กำลังโหลด" · ดาวน์โหลดไฟล์ใช้ `page.waitForEvent('download')` |
| ไม่มี Python | เครื่องนี้ไม่มี `python` ใช้ `node` script แทน · `sed -i` ใช้ได้ใน Bash tool แต่ข้อความไทยหลายบรรทัดใช้ `.cjs` ปลอดภัยกว่า · ไฟล์ใน repo ปน LF/CRLF: script แทนที่ข้อความต้องแปลง `\r\n` ก่อนเทียบ (หรือใช้ Edit tool ซึ่งจัดการให้) |
| `pg_dump` สำรอง DB | `docker exec inventory_db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB"' > backups/<ชื่อ>-$(date +%Y%m%d-%H%M%S).sql` (ใน Bash tool) |
| snapshot ของ D19 | กู้คืนใช้ JSON ตามชื่อคอลัมน์ตอนลบ ถ้าเปลี่ยนชื่อ/ลบคอลัมน์ของ materials, material_units, stock_transactions(+items, units), withdrawal_requests(+items) ต้องแก้ `restoreDeletion` ให้แปลง log เก่าด้วย |
| `prisma migrate reset` | Prisma ไม่ยอมให้ AI รันเองถ้าไม่ได้รับอนุญาต ต้องถามผู้ใช้ แล้วตั้ง env `PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION` เป็นข้อความที่ผู้ใช้ตอบตามตัวอักษร · ล้างข้อมูลโดยเก็บโครงสร้างใช้ `TRUNCATE ... RESTART IDENTITY` ทุกตารางยกเว้น `users` และ `_prisma_migrations` (สำรองก่อน) |
| vitest "failed to find the runner" | (2026-11-29) เกิดเมื่อ cwd เป็น `c:\` ตัวเล็ก (Bash tool บางครั้ง) ให้รันจาก PowerShell: `Set-Location C:\Project\inventory-management-system\backend; npx.cmd vitest run` |
| warning ของ pg | `DeprecationWarning: Calling client.query()...` มาจากภายใน `@prisma/adapter-pg` 7.10 ไม่ใช่โค้ดเรา ไม่ต้องแก้ |
| server ทดสอบที่ Claude เปิด | `TaskStop` **ไม่ฆ่า** process ลูกของ `ng serve`/`tsx` ให้ปิดด้วย PowerShell `Get-NetTCPConnection -LocalPort 3001,4300 -State Listen \| % { Stop-Process -Id $_.OwningProcess -Force }` แล้วตรวจว่าพอร์ตว่างก่อนเปิดใหม่ |
| server ของผู้ใช้ | `cd backend && npm run dev` และ `cd frontend && npm start` (3000/4200) ทั้งคู่โหลดโค้ดใหม่เองเมื่อสลับ branch · session 2026-10-26 Claude เปิดทั้งสองตัวไว้เบื้องหลังให้ผู้ใช้ดูเว็บ |
| scratchpad | ถูกล้างระหว่าง session ไฟล์ทดสอบที่ต้องใช้ซ้ำต้องสร้างใหม่ |
| Material autocomplete + `requireSelection` | ค่าใน form control ไม่เปลี่ยนระหว่างพิมพ์ ตัวกรองต้องอ่านจาก `(input)` ของช่อง ไม่ใช่ `valueChanges` |

## 5. วิธีทดสอบที่ใช้มา

- **BE:** `cd backend && npm test` ใช้ DB `inventory_test` (ห้ามชี้ไป DB จริง) ตอนนี้ **119 ข้อ** (D23 ย้ายห้องใน `test/moves.test.ts`) (D19 อยู่ใน `test/deletion.test.ts`, D20 รูปวัสดุใน `test/images.test.ts`) · test ที่ต้องการรายการเบิกใช้ `withdraw(username, body)` ใน `test/helpers.ts` (สร้างคำขอแล้วให้คนอื่นอนุมัติ) · รับคืนอยู่ใน `test/returns.test.ts`
- **FE:** `cd frontend && npm test -- --watch=false` (17 ข้อ: mock + ช่องเซ็นชื่อ + payload รับคืน) และ `npx ng build`
- **Playwright กับปุ่มที่ชื่อซ้ำบางส่วน:** `getByRole('link', { name: 'อนุมัติ' })` จะเจอเมนู "คำขอเบิก" ที่มีป้าย "รออนุมัติ" ด้วย ให้ใส่ `exact: true`
- **ตรวจไฟล์ Excel ก่อน import (อ่านอย่างเดียว):** script ชั่วคราวใน `backend/` เรียก `previewInitialImport(admin, buffer)` แล้วพิมพ์ `summary`, `unmatched`, `issues` (DB ต้องไม่มีวัสดุ ไม่งั้นเรียกไม่ได้) · ตรวจเพิ่มเอง: หัวคอลัมน์ครบไหม (ถ้าชื่อไม่ตรง ระบบไม่ error แต่ข้อมูลคอลัมน์นั้นจะหายไปเฉยๆ เช่น "สถานะการเบิก"), S/N ซ้ำข้ามวัสดุ, แถวที่ไม่มีประเภท
- **ทดสอบในเบราว์เซอร์:** ติดตั้ง `playwright-core` ใน scratchpad ใช้ `chromium.launch({ channel: 'chrome' })` (มี Chrome ในเครื่อง ไม่ต้องดาวน์โหลด browser)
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
