# Backend: ระบบคลังวัสดุ

Node.js 24 + TypeScript + Express 5 + Prisma 7 + PostgreSQL 16 (Docker)

## ติดตั้งครั้งแรก

ต้องเปิด **Docker Desktop** ก่อน

```bash
cd backend
cp .env.example .env     # แล้วแก้รหัสผ่าน DB, JWT_SECRET และรหัสผ่าน Admin ในไฟล์ .env
npm install
npm run db:up            # เปิด PostgreSQL ใน Docker
npx prisma migrate deploy  # สร้างตาราง
npm run db:seed          # สร้าง Admin คนแรก + หมวดหมู่ตั้งต้น
```

`.env` ห้าม commit เด็ดขาด (อยู่ใน `.gitignore` แล้ว)

## ใช้งานประจำวัน

```bash
npm run db:up     # ถ้า PostgreSQL ยังไม่ได้เปิด
npm run dev       # API ที่ http://localhost:3000/api/v1 (reload อัตโนมัติเมื่อแก้โค้ด)
```

จากนั้นเปิด front-end (`cd frontend && npm start`) แล้วเข้า http://localhost:4200 โดย Angular จะส่ง `/api` มาที่ port 3000 ให้เอง

## คำสั่ง

| คำสั่ง | ใช้ทำอะไร |
|---|---|
| `npm run dev` | รัน API แบบ watch |
| `npm test` | test กับ database แยก `inventory_test` ไม่แตะข้อมูลจริง |
| `npm run typecheck` | ตรวจ TypeScript |
| `npm run build` / `npm start` | build ไป `dist/` แล้วรันแบบ production |
| `npm run db:up` | เปิด PostgreSQL (Docker) |
| `npx prisma migrate deploy` | รัน migration ที่ยังค้าง ใช้ตอนติดตั้งและอัปเดต ต้องปิด BE และสำรอง DB ก่อน · ถ้า DB มีข้อมูลจากก่อน D28 ให้ทำตามข้อ 7–8 ใน [เอกสาร D28](../docs/superpowers/specs/2026-12-01-db-time-zone-design.md) ก่อน |
| `npm run db:migrate` | สร้าง migration ใหม่ตอนพัฒนา (`migrate dev`) **ห้ามใช้อัปเดต DB ที่มีข้อมูลจริง** เพราะอาจถามให้ reset |
| `npm run db:seed` | สร้าง Admin + หมวดหมู่ (รันซ้ำได้ ไม่ทับข้อมูลเดิม) |
| `npm run db:studio` | เปิด Prisma Studio เพื่อดูหรือแก้ข้อมูลใน browser |

## นำเข้าข้อมูลจาก Excel (spec v2.2 §5)

- **ครั้งแรก:** login ด้วย ADMIN → เมนู **นำเข้าข้อมูล** → เลือกไฟล์รูปแบบ `IT_Inventory.xlsx` (ชีต "รายการ" + "Dropdowndata") → ตรวจ/จับคู่หน่วยงาน → ยืนยัน ทำได้เฉพาะตอนที่ระบบยังไม่มีวัสดุ และจะลบหมวดหมู่ตัวอย่างที่ไม่มีวัสดุอ้างถึง
- **ของซื้อใหม่:** หน้า **รับเข้า** → ปุ่ม **นำเข้าจากไฟล์** (ADMIN) มีไฟล์ตัวอย่างให้ดาวน์โหลด
- ค่าเริ่มต้นของวัสดุที่นำเข้า: หน่วย "ชิ้น", จุดสั่งซื้อ 5 · S/N ที่ไม่มีในไฟล์ของวัสดุรายชิ้นจะได้ `...-TEMP-SN-NN` ให้แก้ที่หน้า **ค้นหา S/N**

## ข้อมูลเก็บที่ไหน

PostgreSQL อยู่ใน container `inventory_db` และข้อมูลอยู่ใน Docker volume `backend_postgres_data` บนเครื่องนี้

- ข้อมูล**ไม่หาย**เมื่อปิดเครื่อง ปิด Docker หรือสั่ง `docker compose down`
- ข้อมูล**หาย**ถ้าสั่ง `docker compose down -v` หรือลบ volume

**สำรองข้อมูล / กู้คืน:**

```bash
docker exec inventory_db pg_dump -U postgres -d inventory_db > backup.sql
```

**กู้คืน (D28): ห้ามกู้ทับ DB เดิม** ไฟล์สำรองต้องเป็นทั้ง DB และมีตาราง `_prisma_migrations` เพราะ Prisma ใช้ตารางนี้กันการบวก 7 ชม. ซ้ำ · รันคำสั่งใน Git Bash ทีละคำสั่ง ถ้ามี error ให้หยุด

1. ปิด BE, Studio และ script ที่ใช้ DB
2. กู้ลง DB ใหม่ที่ว่าง:
   ```bash
   docker exec inventory_db psql -U postgres -c "CREATE DATABASE inventory_restored"
   docker exec -i inventory_db psql -U postgres -v ON_ERROR_STOP=1 -d inventory_restored < backup.sql
   ```
3. เปลี่ยนชื่อ DB เดิมเพื่อเก็บไว้ (ถ้ามีชื่อ `inventory_db_old` อยู่แล้ว ให้ใช้ชื่ออื่น) แล้วใช้ DB ที่กู้แทน:
   ```bash
   docker exec inventory_db psql -U postgres -c "ALTER DATABASE inventory_db RENAME TO inventory_db_old"
   docker exec inventory_db psql -U postgres -c "ALTER DATABASE inventory_restored RENAME TO inventory_db"
   ```
4. ถ้า PostgreSQL ไม่ได้ใช้ `Asia/Bangkok` หรือไม่แน่ใจที่มาของไฟล์สำรอง ให้ทำตามข้อ 7 ใน [เอกสาร D28](../docs/superpowers/specs/2026-12-01-db-time-zone-design.md) ก่อน
5. รัน `npx prisma migrate deploy` ใน `backend/` (ต้องเห็นชื่อ `inventory_db`) แล้วเปิด BE รุ่น D28 ขึ้นไป · ถ้า migrate error ห้ามใช้ `prisma migrate resolve` ให้ดูข้อ 5.2 ของเอกสาร D28

## โครงสร้าง

```
src/
├── app.ts / server.ts     # Express app และจุดเริ่มรัน
├── config/env.ts          # ตรวจ .env ตอนเริ่มระบบ
├── routes/index.ts        # ทุก endpoint + สิทธิ์ตาม role (สเปก §4.3, §1)
├── controllers/           # parse input ด้วย Zod แล้วส่ง response
├── services/              # business logic + DB transaction
├── dtos/                  # Zod schema ของ input ทุก endpoint
├── middlewares/           # auth (cookie JWT), role, error, rate limit
└── utils/                 # AppError, response helper, วันที่ (Asia/Bangkok)
prisma/
├── schema.prisma          # data model (สเปก §3)
├── migrations/            # รวม CHECK constraint และ unique index ของ username
└── seed.ts
test/                      # Vitest + Supertest กับ PostgreSQL จริง
```
