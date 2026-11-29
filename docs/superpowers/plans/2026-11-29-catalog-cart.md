# เบิกผ่านตะกร้า + รับเข้าด้วยการ์ดรูป (D21) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** เลือกวัสดุจากการ์ดรูปแล้วเบิกผ่านตะกร้า (1 คำขอหลายวัสดุ) และรับเข้าด้วยการ์ดรูป แทนหน้า "รับเข้า / เบิกจ่าย" เดิม

**Architecture:** FE อย่างเดียว ไม่แก้ BE · `CartService` (signal ใน memory) + `MaterialCard` ใช้ร่วม · แยก `TransactionFormPage` เป็น `CartPage` (OUT → `POST /inventory/requests`) และ `ReceivePage` (IN → `POST /inventory/transactions`) แล้วลบของเดิม

**Tech Stack:** Angular 22 zoneless, standalone, Signals, Reactive Forms, Angular Material, Vitest

**Spec:** `docs/superpowers/specs/2026-11-29-catalog-cart-design.md`

## Global Constraints

- ไม่แก้ `backend/` และ API contract · ไม่แก้ mock (`core/mock/`) ยกเว้นให้ build ผ่าน
- ข้อความที่ผู้ใช้เห็นเป็นภาษาไทย · โค้ด/commit อังกฤษ · ทุก component `OnPush`, `@if/@for`, route ใช้ `loadComponent`
- ห้ามเพิ่ม library (ไม่มี NgRx/TanStack) · ตะกร้าอยู่ใน memory เท่านั้น (ห้าม localStorage)
- จำนวนเป็นจำนวนเต็ม ≥ 1 · หนึ่งวัสดุหนึ่งแถว
- error `VALIDATION_ERROR` → `applyServerErrors(form, err)` เหมือนเดิม
- รัน FE test: `cd frontend && npm test -- --watch=false` · build: `npx ng build` · BE test ต้องรันจาก PowerShell `Set-Location C:\Project\inventory-management-system\backend; npx.cmd vitest run` (ดู handoff)

## Review Focus

1. ยอดคงเหลือเปลี่ยนระหว่างหยิบใส่ตะกร้ากับตอนส่ง → หน้าตะกร้าโหลดวัสดุใหม่ตอนเปิด และแถวที่เกินแสดง `exceedsStock` (Task 4 test เบราว์เซอร์ #3)
2. logout แล้ว login เป็นอีกคนบนเครื่องเดียวกัน → ตะกร้าว่าง (Task 1 unit test)
3. ใส่วัสดุเดิมซ้ำจากหน้ารายละเอียด → รวมจำนวน ไม่เกิดแถวซ้ำ (Task 1 unit test)
4. ลิงก์เก่า `/inventory/transactions` และ `/inventory/transactions/:id/document` → redirect ตาม role / ใบเบิกยังเปิดได้ (Task 5 เบราว์เซอร์ #6)
5. วัสดุของหมด (`currentQuantity = 0`) → ปุ่มใส่ตะกร้ากดไม่ได้ (Task 3 เบราว์เซอร์)

---

### Task 1: CartService

**Files:**
- Create: `frontend/src/app/features/inventory/cart.service.ts`
- Test: `frontend/src/app/features/inventory/cart.service.spec.ts`

**Interfaces:**
- Produces: `CartService` (`providedIn: 'root'`)
  - `readonly lines: Signal<CartLine[]>` where `export interface CartLine { material: Material; quantity: number }`
  - `readonly count: Signal<number>` (จำนวนแถว)
  - `add(material: Material, quantity: number): void` (มีแล้ว = รวมจำนวน, ใช้ material ใหม่ล่าสุด)
  - `setQuantity(materialId: string, quantity: number): void`
  - `replaceMaterials(materials: Material[]): void` (อัปเดตข้อมูลวัสดุหลังโหลดใหม่ ไม่แตะจำนวน)
  - `remove(materialId: string): void` · `clear(): void`
  - ล้างตัวเองเมื่อ `AuthService.user()?.id` เปลี่ยน (ใช้ `effect` ใน constructor เทียบ id ก่อนหน้า)

- [ ] **Step 1: เขียน test ที่ fail** — `TestBed.configureTestingModule({ providers: [provideHttpClient(), provideZonelessChangeDetection()] })`, set `AuthService.user` เป็นผู้ใช้ A
  - `adds a material and merges repeats`: add(m1,2), add(m1,3), add(m2,1) → lines = [{m1,5},{m2,1}], count = 2
  - `updates, removes and clears`: setQuantity(m1,4) → 4 · remove(m2) → 1 แถว · clear() → []
  - `empties when the user changes`: add(m1,1); `auth.user.set(userB)`; `TestBed.tick()` → lines = []
- [ ] **Step 2:** รัน `npm test -- --watch=false` → FAIL (ไม่มี cart.service)
- [ ] **Step 3:** เขียน `CartService` ตาม Interfaces
- [ ] **Step 4:** รัน test → PASS (21 เดิม + 3 ใหม่)
- [ ] **Step 5:** commit `feat(fe): in-memory withdrawal cart service (D21)`

### Task 2: MaterialCard ใช้ร่วม

**Files:**
- Create: `frontend/src/app/shared/components/material-card.ts`
- Modify: `frontend/src/app/features/materials/material-list-page.html` (บล็อก `<a class="tile">…</a>`), `material-list-page.ts` (`placeDetails`, `imageUrl`, `DETAILS_WIDTH` ย้ายไปการ์ด), `material-list-page.scss` (style `.tile*`, `.details`, `.no-image` ที่เป็นของการ์ดย้ายไป component)

**Interfaces:**
- Produces: `<app-material-card [material]="m" [link]="['/materials', m.id]" [selected]="bool" (picked)="...">` — selector `app-material-card`
  - `material = input.required<Material>()`, `link = input<unknown[] | null>(null)`, `selected = input(false)`, `picked = output<Material>()`
  - `link` มีค่า → render `<a [routerLink]>` · ไม่มี → `<button type="button">` ที่ emit `picked` · `selected` → แสดงไอคอน `check_circle` มุมการ์ด
  - กล่องรายละเอียดตอนชี้เมาส์ (`dl.details`, flip ซ้าย/ขวา) อยู่ในการ์ด
- `.catalog` (grid) ยังอยู่ที่หน้ารายการ

- [ ] **Step 1:** สร้าง `MaterialCard` โดยย้ายมาร์กอัป/สไตล์เดิมมาแบบไม่เปลี่ยนหน้าตา
- [ ] **Step 2:** หน้ารายการใช้ `<app-material-card [material]="m" [link]="['/materials', m.id]" />`
- [ ] **Step 3:** `npx ng build` ผ่าน (ไม่มี warning budget ของ component style > 6kB) · FE test ผ่าน
- [ ] **Step 4:** commit `refactor(fe): shared material card component`

### Task 3: ใส่ตะกร้าที่หน้ารายละเอียด + ปุ่มตะกร้าที่แถบบน

**Files:**
- Modify: `frontend/src/app/features/materials/material-detail-page.ts`
- Modify: `frontend/src/app/core/layout/shell.html`, `shell.ts`

**Interfaces:**
- Consumes: `CartService.add`, `CartService.lines`, `CartService.count` (Task 1)

- [ ] **Step 1:** หน้ารายละเอียด: ใต้ `.info` เพิ่มกล่อง "ใส่ตะกร้า" — `FormControl<number>` ค่าเริ่ม 1, validators `required`, จำนวนเต็ม ≥ 1, `max(currentQuantity)` · ปุ่ม `ใส่ตะกร้า` (`add_shopping_cart`) disabled เมื่อ invalid หรือ `currentQuantity === 0` (แสดง "ของหมด") · แสดง "รออนุมัติ N {{unit}}" ถ้า `pendingQuantity > 0` · ถ้าอยู่ในตะกร้าแล้ว "อยู่ในตะกร้า N {{unit}}" · กดแล้ว `cart.add(m, qty)` + `MatSnackBar` "ใส่ตะกร้าแล้ว" action "ไปตะกร้า" → `/cart` · ทุก role เห็น
- [ ] **Step 2:** shell toolbar ก่อนปุ่มผู้ใช้: `<a mat-icon-button routerLink="/cart" aria-label="ตะกร้า">` ไอคอน `shopping_cart` + `matBadge` = `cart.count()` (ซ่อนเมื่อ 0) — import `MatBadgeModule`
- [ ] **Step 3:** `npx ng build` ผ่าน
- [ ] **Step 4:** commit `feat(fe): add to cart from material detail, cart button in toolbar`

### Task 4: CartPage (`/cart`)

**Files:**
- Create: `frontend/src/app/features/inventory/cart-page.ts`, `cart-page.html`
- Create: `frontend/src/app/features/inventory/inventory-form.scss` (ย้ายจาก `transaction-form-page.scss` ทั้งไฟล์)
- Modify: `frontend/src/app/features/inventory/request-approve-page.ts:54` → `styleUrls: ['./inventory-form.scss', './request-approve-page.scss']`
- Modify: `frontend/src/app/app.routes.ts` (เพิ่ม `cart`, ทุก role ที่ login)

**Interfaces:**
- Consumes: `CartService` ทั้งหมด (Task 1), `RequestService.create`, `MaterialService.get`
- ย้ายจาก `TransactionFormPage` เฉพาะส่วน OUT: header (ผู้เบิก/หน่วยงาน 2 ช่อง/อาคาร/ชั้น/ระบบงาน, `fillPlace`, `picked`, `showWhileTyping`, `positiveInteger`, `withinStock`), ลายเซ็น, `submit` สาขา OUT, `refreshStock` · ไม่มี toggle ประเภท ไม่มีช่องค้นหา
- แถว: `FormArray` สร้างจาก `cart.lines()` ตอนเปิดหน้า · เปลี่ยนจำนวน → `cart.setQuantity` · ลบ → `cart.remove` + `removeAt`

- [ ] **Step 1:** สร้าง `CartPage` (h1 "ตะกร้าเบิกวัสดุ") ตอนเปิด `forkJoin(lines.map(materials.get))` → `cart.replaceMaterials` แล้วสร้างแถว + `updateValueAndValidity` · ตะกร้าว่าง: "ตะกร้าว่าง" + ปุ่ม "เลือกวัสดุ" → `/materials`
- [ ] **Step 2:** ส่งสำเร็จ → `cart.clear()` → notify `ส่งคำขอเบิกแล้ว (${requestNo}) รออนุมัติ` → `/inventory/requests` (ข้อความเดิม)
- [ ] **Step 3:** route `cart` + ย้าย scss + แก้ request-approve-page · `npx ng build` ผ่าน · FE test ผ่าน
- [ ] **Step 4:** commit `feat(fe): cart page submits one signed withdrawal request`

### Task 5: ReceivePage, ลบฟอร์มเดิม, เมนู/ลิงก์

**Files:**
- Create: `frontend/src/app/features/inventory/receive-page.ts`, `receive-page.html`
- Delete: `frontend/src/app/features/inventory/transaction-form-page.ts/.html/.scss`
- Modify: `app.routes.ts`, `core/layout/shell.ts` (NAV + บล็อก label USER บรรทัด ~86), `core/auth/auth.service.ts` (`homeFor`), `features/inventory/request-list-page.html:3`, `features/settings/import-page.html:7`

**Interfaces:**
- Consumes: `MaterialCard` (Task 2), `inventory-form.scss` (Task 4), `InventoryService.create`, `ReceiptImportDialog`
- `parseSerials` ย้ายมาไว้ใน `receive-page.ts` (export ไว้เหมือนเดิม)
- route: `inventory/receive` (`roles: ['ADMIN','STAFF']`) · `inventory/transactions` (pathMatch full) → `redirectTo: () => inject(AuthService).hasRole('ADMIN','STAFF') ? '/inventory/receive' : '/materials'` · `inventory/transactions/:id/document` ไม่แตะ
- NAV: ลบ `/inventory/transactions` · เพิ่ม `{ path: '/inventory/receive', label: 'รับเข้า', icon: 'add_box', roles: ['ADMIN','STAFF'] }` หลัง "รายการวัสดุ" · ลบโค้ดเปลี่ยน label สำหรับ USER
- `homeFor('USER')` → `'/materials'`
- request-list "ขอเบิก" → `/materials` · import-page "รับเข้า" → `/inventory/receive`

- [ ] **Step 1:** สร้าง `ReceivePage` (h1 "รับเข้าวัสดุ") ย้ายส่วน IN ทั้งหมด (ปีงบ/โครงการ, แถวจำนวนหรือ S/N + ราคา, `serialList`, submit IN, ปุ่มนำเข้าจากไฟล์ ADMIN, ลิงก์ดูประวัติ) · ตัวเลือก: ช่องค้นหา (debounce 300ms) + `.catalog` ของ `app-material-card` (`limit: 12`, `mat-paginator`) · `(picked)` → `add(m)` · `[selected]` = มีแถวแล้ว · หลังบันทึก/นำเข้าสำเร็จ โหลดการ์ดใหม่
- [ ] **Step 2:** ลบ `transaction-form-page.*` · แก้ route, NAV, homeFor, 2 ลิงก์ · `grep -rn "transaction-form\|TransactionFormPage" frontend/src` ต้องว่าง
- [ ] **Step 3:** `npx ng build` ผ่าน · FE test ผ่าน
- [ ] **Step 4:** commit `feat(fe): receive page with photo cards; remove combined form page`

### Task 6: ตรวจทั้งระบบในเบราว์เซอร์ + เอกสาร

**Files:**
- Modify: `CLAUDE.md` (ตาราง Roles: "ขอเบิก (ตะกร้า + เซ็น)"), `docs/status.md` (D21), `docs/handoff.md`
- ไฟล์ทดสอบชั่วคราวอยู่ใน scratchpad เท่านั้น

- [ ] **Step 1:** เปิด BE ทดสอบ 3001 (`DATABASE_URL=<TEST_DATABASE_URL>`) + FE 4300 (proxy → 3001) + fixture `seedBasics()` ตาม handoff §5
- [ ] **Step 2:** Playwright 8 ชุดตามสเปก "การตรวจว่าไม่มีอะไรพัง" — ทุกข้อต้องผ่าน ถ้าไม่ผ่านแก้แล้วรันใหม่
- [ ] **Step 3:** BE 103 ข้อ (PowerShell) ผ่าน · FE test ผ่าน · `npx ng build` ผ่าน
- [ ] **Step 4:** ปิด server ทดสอบ (`Get-NetTCPConnection -LocalPort 3001,4300 …`) · อัปเดตเอกสาร · commit `docs: D21 catalog cart`
