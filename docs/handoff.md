# ส่งต่องานสำหรับ session ถัดไป

> **วิธีใช้:** เริ่ม session ใหม่แล้วพิมพ์ว่า "อ่าน docs/handoff.md แล้วทำต่อ" · ไฟล์นี้สรุปแค่สิ่งที่ `CLAUDE.md` และ `docs/status.md` ไม่ได้บอก ไม่ต้องย้อนอ่านประวัติแชทเก่า
> **อัปเดตล่าสุด:** 2026-11-30 (D25 เซ็นแทน + เซ็นรับของ เสร็จแล้วและ migrate DB จริงแล้ว merge เข้า `develop` และ push แล้ว **ยังไม่ปล่อยเข้า `main`** · งานถัดไปคือ D27 เรื่องสลับบัญชี)

## 1. สถานะตอนนี้

- **D25 เซ็นแทน + เซ็นรับของ (2026-11-30) merge เข้า `develop` และ push แล้ว ยังไม่ปล่อยเข้า `main`** (แผน `docs/superpowers/plans/2026-11-30-proxy-signature.md` ครบ 6 task) · migrate DB จริงแล้ว สำรองที่ `backups/before-request-receipt-20261130-220552.sql` · ก่อน/หลังตรงกัน: คำขอเบิก 2, รายการรับ-จ่าย 437, สต็อกรวม 3,116 · **ผู้ใช้ต้องทำ:** เปิด BE/FE ใหม่ รีเฟรชหน้าเว็บที่เปิดค้าง (ตะกร้าเก่าส่งคำขอให้คนอื่นจะได้ 400) และรัน `reset-sandbox.bat` ก่อนเปิด sandbox · ถ้าสลับ branch ให้รัน `npx prisma generate` ใน `backend/` · เมื่อมีใบเซ็นแทนแล้ว ห้ามใช้โค้ดเก่าพิมพ์ใบเบิกหรือลบวัสดุ (ชื่อผู้เซ็นจะผิด และ snapshot จะไม่มีข้อมูลเซ็นรับ)
- **D25 ผลทดสอบ:** BE 153, FE 41, build และ typecheck ผ่าน · browser 12 ข้อ (42 จุดตรวจ) บน DB ทดสอบ รวม PDF A4 และจอ 390px · ยังไม่ได้ลองบนมือถือจริงหรือกับ DB จริง
- **D25 ข้อควรรู้:** ถ้าผู้เบิกไม่มารับของ ให้ ADMIN ยกเลิกรายการเบิก ไม่ใช่รับคืน (รับคืนแล้วใบยังค้าง "รอเซ็นรับ") · การเซ็นบนเครื่องเจ้าหน้าที่ยืนยันตัวผู้เซ็นไม่ได้ · PDF ที่บันทึกก่อนเซ็นรับไม่อัปเดตเอง
- **D25 review (2026-11-30):** ไม่มี Critical · แก้แล้ว: เส้นเซ็นที่ลากค้างอยู่ถูกบันทึกหลังล้างช่องเซ็น (test ใน `signature-pad.spec.ts`) และเอกสาร D17 ที่ขัดกับ D25 · **ผู้ใช้ให้แก้เป็นงานแยก = D27 (มีอยู่ก่อน D25):** ถ้าเปิดแท็บค้างไว้แล้วสลับบัญชีในอีกแท็บ หน้าเก่าจะแสดงบัญชีเดิม แต่บันทึกด้วยบัญชีใหม่ ชื่อใต้ลายเซ็นจึงอาจผิดคน · แนวแก้: ให้แท็บอื่นโหลดใหม่เมื่อ login/logout และให้ server ตรวจว่าบัญชีและ role ที่หน้าเว็บใช้ตรงกับ session (กระทบทั้งระบบและ API contract) · ระหว่างนี้ปิดหรือรีเฟรชแท็บเก่าทุกครั้งที่สลับบัญชี
- **D25 จุดเล็กที่ยังไม่แก้:** ลบวัสดุพร้อมกับเซ็นรับอาจทำให้ลายเซ็นไม่อยู่ใน snapshot หรือเกิด deadlock (500) · error `signedByProxy` จาก server ไม่แสดงเมื่อไม่มีตัวเลือกบนจอ · เซ็นก่อนเลือกได้ แต่ลายเซ็นถูกล้างและไม่มีข้อความให้เซ็นใหม่ · ข้อความเตือนไม่ผูกกับตัวเลือกสำหรับ screen reader · ไม่มี test ที่พิสูจน์ว่าต้องล็อกรายการ OUT ตอนเซ็นรับ
- **D26 Google Login (ยังไม่เริ่ม):** ทำหลังขึ้น server จริง เฉพาะบัญชี `@nmu.ac.th` · เงื่อนไขและคำถามที่ต้องถามผู้ใช้อยู่ในข้อ 9 ของเอกสารออกแบบ D25
- **Git (ก่อนเริ่ม D25):** จุดเล็ก D24 (`fix/d24-review-minors`) และรูปในหน้าค้นหา S/N (`feat/unit-search-images`) แยก commit, merge เข้า `develop` และปล่อยเข้า `main` แล้ว push ทั้งคู่ (2026-11-30, `main` ต่างจาก `develop` แค่ handoff ตอนจบ session) · branch ของงานลบแล้ว (ไม่เคย push) เหลือ `develop` และ `main`
- **รูปในหน้าค้นหา S/N (2026-11-30):** `GET /units`, `GET /materials/:id/units` และ `PUT /units/:id` มี `material.imageUpdatedAt` · `UnitTable` แสดงรูปย่อ 64px เฉพาะเมื่อ `showMaterial` (ไม่มีรูปขึ้นไอคอน) · ไฟล์: `unit.service.ts` (BE), `serial.test.ts`, `unit-table.ts`, `models/unit.ts`, `spec-v2.2` · BE 139, FE 32 ข้อผ่าน, build ผ่าน · ดูใน Chrome แบบจำลอง API ที่จอ 1280/390px แล้ว ยังไม่ได้ลองกับ DB จริง · หัวตาราง S/N ไม่ตัดบรรทัดแล้ว (จอ 390px จาก 117px เหลือ 37px มีผลกับหน้ารายละเอียดวัสดุด้วย)
- **นำเข้าจาก Excel (2026-11-30):** หน้า "นำเข้าข้อมูล" มีปุ่มดาวน์โหลดไฟล์ตัวอย่าง (`GET /import/initial/template`: ชีต รายการ / Dropdowndata / คำอธิบาย) · นำเข้าไฟล์ในหน้ารับเข้า: ถ้าวัสดุที่มีอยู่แล้วเคยรับเข้าจากไฟล์ด้วยปีงบ + โครงการเดียวกัน (ยังไม่ถูกยกเลิก) จะไม่ให้นำเข้าทั้งไฟล์ (409 `DUPLICATE_RECEIPT`, advisory lock ทีละไฟล์) · หมายเหตุรายการ = `"<ชื่อไฟล์>" โดย <ชื่อผู้นำเข้า>` (FE ส่งชื่อไฟล์ใน header `X-File-Name`) · ข้อจำกัด: แยกรายการจากไฟล์ด้วยหมายเหตุที่ขึ้นต้น "นำเข้า" หรือ `"` (`shortcut:` ในโค้ด) รับเข้าด้วยมือที่หมายเหตุขึ้นต้นแบบนี้จะถูกนับด้วย ถ้าเป็นปัญหาให้เพิ่มคอลัมน์ source · ยังไม่ได้ลองผ่านหน้าเว็บจริง และยังไม่ได้เปิดไฟล์ตัวอย่างใน Excel ดู dropdown
- **ผู้ใช้ต้องทำ:** restart BE แล้วรีเฟรชหน้าเว็บที่เปิดค้าง (Prisma client ใหม่ของ D24 · หน้าเสนอซื้อเดิมไม่ส่ง `updatedAt` กดอนุมัติจะได้ 400 · BE เดิมไม่ส่ง `imageUpdatedAt` หน้า S/N จะขึ้นแต่ไอคอน) · ลองหน้าค้นหา S/N และหน้าเสนอซื้อ (แก้ไข/อนุมัติ) กับ DB จริง · รัน `reset-sandbox.bat` (sandbox ยังไม่มีตาราง D24 และรูปชุดใหม่)
- **D24 จุดเล็กจาก review แก้ครบ 5 ข้อแล้ว (2026-11-30):** สเปกเปลี่ยน `INVALID_IMAGE` เป็น `VALIDATION_ERROR` ที่ field `image` · `jpegDataUrl.max` ลดเหลือ 500,000 (ต่ำกว่า body 512 KB ข้อความจึงขึ้นได้) · ราคาเสนอซื้อทศนิยมเกิน 2 ตำแหน่งได้ 400 (`multipleOf(0.01)`) แทนการปัดเงียบ · dialog แก้ไขได้ 409 แล้วปิดเองและรีเฟรชตาราง (`stale` output ของ `ProposalForm`) · `POST /purchase-proposals/:id/decision` บังคับส่ง `updatedAt` ที่ ADMIN เห็น ถ้ามีคนแก้ไขระหว่างนั้นได้ 409 `PROPOSAL_CHANGED` · BE 139, FE 32 ข้อผ่าน, build ผ่าน · ยังไม่ได้ลองในเบราว์เซอร์
- **D24 เสนอซื้อวัสดุใหม่ (2026-11-29):** ออกแบบ `docs/superpowers/specs/2026-11-29-purchase-proposals-design.md` · แผน `docs/superpowers/plans/2026-11-29-purchase-proposals.md` · BE 135, FE 32, browser 23 ข้อ · ลบใช้ `confirm()` (เหมือนหน้าอื่น ไม่ใช่ MatDialog ตามสเปก)
- **เมนู (หลัง D24):** "เสนอซื้อวัสดุใหม่" อยู่ใต้ "ข้อมูลอ้างอิง" (STAFF เห็นต่อจาก "ประวัติการย้าย" เพราะไม่เห็นเมนู ADMIN) · "ประวัติการลบ" เปลี่ยนเป็น "ประวัติการลบวัสดุ" + ข้อความอธิบายว่าเก็บการลบวัสดุจากปุ่ม "ลบ" ในหน้ารายละเอียดวัสดุ (ไม่รวมการลบข้อมูลอ้างอิง/รายการเสนอซื้อ/รูป) · สเปก D24 ยังเขียนว่าเมนูอยู่ต่อจาก "คำขอเบิก" (บันทึกการออกแบบเดิม ไม่แก้)
- **ฟีเจอร์ล่าสุดที่อยู่ใน `main`:** D17 คำขอเบิก + อนุมัติ · D18 รับคืน · D19 ลบ/กู้คืนวัสดุทดสอบ · ที่อยู่ประจำหน่วยงาน · D20 รูปวัสดุ + หน้า catalog · D21 เบิกผ่านตะกร้า + รับเข้าด้วยการ์ดรูป · D22 ลบข้อมูลอ้างอิงที่ไม่เคยใช้ · D23 SKU อัตโนมัติ + ที่เก็บรายชิ้น + ย้ายที่เก็บ + ประวัติการย้าย · D24 เสนอซื้อวัสดุใหม่ · ไฟล์ตัวอย่างนำเข้า + กันนำเข้าซ้ำ (2026-11-30) (รายละเอียดอยู่ใน `docs/status.md`)
- **D23 ส่วน 2 (2026-11-29):** ทำตามเอกสารออกแบบ `docs/superpowers/specs/2026-11-29-sku-and-unit-locations-design.md` (ไม่ได้เขียนแผนแยก) · BE 119, FE 29, browser 13 ข้อบน DB ทดสอบ (รวมจอ 390px)
  - ห้องข้าง S/N ในหน้าอนุมัติ และการกรองประวัติการย้ายจาก URL ทดสอบในเบราว์เซอร์แล้ว (ดูข้อ 3 ในตารางงาน) · หน้าประวัติการย้ายไม่มีช่องเลือกวัสดุ กรองได้จาก URL (`?materialId=`) อย่างเดียว
  - ข้อจำกัดที่รู้: กู้คืนวัสดุ (D19) จะ error ถ้าห้องที่อยู่ในประวัติการย้ายหรือห้องของชิ้นถูกลบไปหลังลบวัสดุ · เมนู "ค้นหา S/N" ใช้ `exact` match เพื่อไม่ให้ไฮไลต์ซ้อนกับ "ประวัติการย้าย"
- **DB จริง:** migration ครบ 13 ตัว (ล่าสุด `20261130120000_request_receipt`, D25) · **sandbox ยังไม่ได้ reset** (ผู้ใช้ต้องรัน `reset-sandbox.bat`) · วัสดุ 170 (SERIAL ทั้งหมด) · ชิ้น 4,659 · หน่วยงาน 289 · ยังไม่มีประวัติการย้าย · import `IT_Inventory.xlsx` ใหม่เมื่อ 2026-11-29 (คำขอเบิก/ประวัติการลบถูกล้างตอนนั้น)
- **ไฟล์สำรอง** (`backend/backups/`, ไม่ขึ้น Git): ล่าสุด `before-request-receipt-20261130-220552.sql` · ก่อนหน้า `before-purchase-proposals-20261129-221534.sql`, `before-web-images-20261129-201415.sql`, `before-unit-moves-20261129-183215.sql`, `before-category-code-prefix-20261129-180738.sql`, `before-gsheet-images-20261129-132133.sql`, `before-reimport-20261129-113441.sql` และไฟล์ `before-*` ของแต่ละ migration เก่า
- **บัญชี:** `Admin`, `Admin2` และผู้ใช้อื่นรวม 4 คน · ผู้ใช้ตั้งรหัส `Admin`/`Admin2` เอง (ห้ามเขียนลงเอกสาร) · `SEED_ADMIN_PASSWORD` ใน `backend/.env` เป็นค่าเก่า ใช้แค่ตอน seed **ห้ามพิมพ์ค่านี้ในแชท โค้ด หรือเอกสาร** · login ผิด 5 ครั้งโดนล็อก 15 นาที (เก็บในหน่วยความจำ restart BE แล้วหาย) · Admin อนุมัติคำขอของตัวเองไม่ได้ ต้องมี STAFF/ADMIN อีกคน
- **server:** ผู้ใช้เปิด BE 3000 / FE 4200 เอง (รันโค้ดจาก working copy) · ถ้าหน้าใหม่ของ D23 error หลังสลับ branch ให้ restart BE เพื่อโหลด Prisma client ใหม่ · เว็บทดลอง: `start-sandbox.bat` → http://localhost:4210 (BE 3100, DB `inventory_sandbox`) · `reset-sandbox.bat` คัดลอก DB จริงทับ (ทำทุกครั้งหลัง migrate DB จริง)

## 2. งานที่รออยู่ (เรียงตามความสำคัญ)

| # | งาน | รายละเอียด |
|---|---|---|
| 1 | **เคลียร์ข้อมูล** (ผู้ใช้ทำเองผ่านหน้าเว็บ) | จุดสั่งซื้อเป็นค่าเริ่มต้น 5 ทั้ง 169 วัสดุ · หน่วยนับเป็น "ชิ้น" ทั้งหมด · S/N ชั่วคราว 2,102 ตัว (แก้เมื่อรู้ S/N จริง ไม่แก้ก็เบิกได้) · ไม่มีราคา 434 แถว (มูลค่าคลังต่ำกว่าจริง) · 25 ชิ้นไม่มีสถานที่เก็บ |
| 0.15 | D20 จุดเล็กจาก review (ยังไม่ได้ลองถ่ายรูปจากมือถือจริงด้วย) (ยังไม่แก้ รอผู้ใช้เลือก) | กล่องรายละเอียดตอนชี้เมาส์ปิดด้วย Esc ไม่ได้ + `aria-hidden` (ตารางมีข้อมูลครบ) · `<img alt>` ในการ์ดทำให้ screen reader อ่านชื่อซ้ำ (ใช้ `alt=""`) · รูปความละเอียดสูงมาก decode เต็มก่อนย่อ อาจล้มบนมือถือ RAM น้อย (ใช้ `resizeWidth/Height` ใน `createImageBitmap`) · อัปโหลดพร้อมวัสดุถูกลบ → 500 / อัปโหลดแรกพร้อมกัน 2 คน → 409 `DUPLICATE_CODE` · ลบรูปใช้ `confirm()` ไม่ใช่ MatDialog · GET รูปไม่มี `?v=` ก็ cache 1 ปี · snapshot D19 มีรูป base64 (ไฟล์ดาวน์โหลดใหญ่ขึ้น) |
| 0.12 | **วัสดุที่ยังไม่มีรูป 23 ตัว** | 2026-11-29 ใส่รูปจากเว็บแล้ว 28 ตัว (ค้น Bing Images ด้วย Playwright → หน้าให้ผู้ใช้เลือก → ย่อ 800×800 ด้วย Chrome → `saveImage` ในนาม Admin) · ที่เหลือ: ผู้ใช้ไม่เลือก 22 (RAM/SSD/HDD HW-001/004/005/008/009/010/013, CON-046, สายใยแก้ว NET-034–047) + CON-082 (เว็บต้นทางบล็อก 403) · ผู้ใช้ใส่เองผ่านหน้ารายละเอียดวัสดุได้ · สำรองก่อนใส่ `backups/before-web-images-20261129-201415.sql` · **sandbox ยังไม่ได้ reset หลังใส่รูป** (ระบบไม่ให้ Claude รัน `reset-sandbox.bat`) |
| 2 | ปุ่มใช้ S/N ชั่วคราวหยิบได้ทีละ 100 | ย้ายไปอยู่หน้าอนุมัติแล้ว (ปุ่ม "ใช้ S/N ชั่วคราวอีก N ชิ้น") · ยังติดเพดาน 100 ต่อครั้งของ API ถ้าอนุมัติเกิน 100 ชิ้นต้องกดซ้ำ |
| 3 | ทดสอบในเบราว์เซอร์ | 2026-11-29 ทดสอบบน DB ทดสอบแล้ว 15 ข้อ ผ่านทั้งหมด: รับเข้า SERIAL (S/N + TEMP, ห้องประจำ, S/N ซ้ำถูกปฏิเสธ) · หน้าอนุมัติแสดงห้องในรายการ S/N และข้าง S/N ที่เลือก แล้วอนุมัติด้วยลายเซ็นที่วาด · หน้าต่างรับคืนบนจอ 390px (ไม่ล้นจอ) + รับคืนสำเร็จ · ใบเบิกแสดง S/N + รับคืน + พิมพ์ PDF ได้ · ประวัติการย้ายกรองจาก `?materialId=` · เหลือ: ลองกับ DB จริง (ผู้ใช้ทำเอง) · 2026-11-30: จุดเล็ก D24 5 ข้อยังไม่ได้ลองในเบราว์เซอร์เลย, หน้าค้นหา S/N ลองแค่แบบจำลอง API, หน้ารายละเอียดวัสดุ (ใช้ `UnitTable` ร่วมกัน) ยังไม่ได้เปิดดูหลังแก้หัวตาราง · ข้อสังเกต: S/N ซ้ำตอนรับเข้า (409) แสดงเป็นแถบแดงด้านล่าง ไม่ได้แสดงใต้ช่อง S/N · ลายเซ็นใน fixture ของ test (`SIG`) เป็น PNG ไม่สมบูรณ์ ใบเบิกจึงแสดงรูปเสีย ไม่ใช่บั๊ก |
| 4 | วันที่ ค.ศ. / พ.ศ. ปนกัน | กราฟรายเดือนใช้ พ.ศ. (ต.ค. 69) แต่วันที่ทั้งเว็บเป็น ค.ศ. (22 ต.ค. 2026) · แจ้งผู้ใช้แล้ว ยังไม่ได้สั่งให้เปลี่ยน |
| 5 | **เปลี่ยนรหัสผ่าน Admin / DB** (S3) | ผู้ใช้ให้ละไว้ก่อนเพราะยังอยู่ในขั้นทดสอบ · ต้องทำก่อนใช้งานจริง |
| 6 | **ลด token** | ผู้ใช้ยังไม่ได้ตัดสินใจ: ปิด plugin ponytail/superpowers เฉพาะโปรเจกต์นี้ และย่อ `CLAUDE.md` โดยคงภาษาไทยไว้ |
| 7 | merge `develop` → `main` ครั้งถัดไป | ทำเมื่อผู้ใช้สั่งเท่านั้น (ครั้งล่าสุด 2026-11-30) · เครื่องที่ใช้ `main` รุ่นเก่าและมี DB อยู่แล้ว ต้องรัน `npm run db:migrate` ก่อนเปิด server |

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
| server ทดสอบที่ Claude เปิด | `TaskStop` **ไม่ฆ่า** process ลูกของ `ng serve`/`tsx` ให้ปิดด้วย PowerShell `Get-NetTCPConnection -LocalPort 3001,4300 -State Listen \| % { Stop-Process -Id $_.OwningProcess -Force }` แล้วตรวจว่าพอร์ตว่างก่อนเปิดใหม่ · หลังปิดแบบนี้ งานเบื้องหลังแจ้ง `failed ... exit code 127` ทั้ง 3 ครั้งที่ลอง (2026-11-30, หน้าเว็บโหลดได้ปกติก่อนปิด) |
| server ของผู้ใช้ | `cd backend && npm run dev` และ `cd frontend && npm start` (3000/4200) ทั้งคู่โหลดโค้ดใหม่เองเมื่อสลับ branch · session 2026-10-26 Claude เปิดทั้งสองตัวไว้เบื้องหลังให้ผู้ใช้ดูเว็บ |
| scratchpad | ถูกล้างระหว่าง session ไฟล์ทดสอบที่ต้องใช้ซ้ำต้องสร้างใหม่ |
| Material autocomplete + `requireSelection` | ค่าใน form control ไม่เปลี่ยนระหว่างพิมพ์ ตัวกรองต้องอ่านจาก `(input)` ของช่อง ไม่ใช่ `valueChanges` |

## 5. วิธีทดสอบที่ใช้มา

- **BE:** `cd backend && npm test` ใช้ DB `inventory_test` (ห้ามชี้ไป DB จริง) ตอนนี้ **153 ข้อ** (D25 ใน `test/requests.test.ts` และ `test/deletion.test.ts`) (import รวมไฟล์ตัวอย่าง/กันนำเข้าซ้ำใน `test/import.test.ts`) (D24 ใน `test/proposals.test.ts`, D23 ย้ายห้องใน `test/moves.test.ts`) (D19 อยู่ใน `test/deletion.test.ts`, D20 รูปวัสดุใน `test/images.test.ts`) · test ที่ต้องการรายการเบิกใช้ `withdraw(username, body)` ใน `test/helpers.ts` (สร้างคำขอแล้วให้คนอื่นอนุมัติ) · รับคืนอยู่ใน `test/returns.test.ts`
- **FE:** `cd frontend && npm test -- --watch=false` (41 ข้อ เช่น mock + ช่องเซ็นชื่อ + payload รับคืน + D25 ตะกร้า/เซ็นรับ) และ `npx ng build`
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
