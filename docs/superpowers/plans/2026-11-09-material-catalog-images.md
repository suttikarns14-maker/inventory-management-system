# Material Catalog with Photos (D20) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One photo per material stored in PostgreSQL, a card/table toggle on `/materials` with hover details, a "no photo" filter, and photo upload/replace/remove for ADMIN and STAFF.

**Architecture:** New table `material_images` (bytea, 1:1 with materials). Three endpoints under `/materials/:id/image`; every Material response gains `imageUpdatedAt`, used as a cache-busting version in the image URL. The browser shrinks every photo to an 800×800 white-padded JPEG before upload. D19 delete/restore carries the photo inside the JSON snapshot as base64.

**Tech Stack:** Express 5, Prisma 7, Zod 4, Vitest + Supertest (BE); Angular 22 zoneless, Angular Material, Vitest (FE). No new dependencies.

**Spec:** `docs/superpowers/specs/2026-11-09-material-catalog-images-design.md`

## Global Constraints

- No new npm dependencies on either side.
- Every new DateTime column: `@db.Timestamptz(3)`. DB names snake_case via `@map`.
- User-visible text in Thai; code, names, commit messages in English.
- Upload limit 1 MB; only JPEG accepted (body starts with bytes `FF D8 FF`), else 400 `INVALID_IMAGE`.
- Resize target: 800×800, white background, contain (never crop), `image/jpeg` quality `0.85`.
- Image GET header: `Cache-Control: private, max-age=31536000, immutable`; FE URL appends `?v=<imageUpdatedAt>`.
- Upload/remove: ADMIN and STAFF. View: any logged-in user.
- Changing a photo must not change `materials.updated_at`.
- Do not touch the mock API (`core/mock/`). `prisma migrate reset` needs the user's permission: if `migrate dev` asks to reset, stop and ask.
- Card page sizes `[24, 48, 96]`, default 24 (table view shares it).
- Work on branch `feat/material-images` (already created from `develop`).

## Review Focus

1. **Photo taken sideways on a phone** → must appear upright. `createImageBitmap(file, { imageOrientation: 'from-image' })` handles it; check by hand with a phone photo (no automated test possible in jsdom).
2. **File the browser cannot decode (HEIC on Chrome/Windows, a PDF renamed .jpg)** → Thai message "อ่านไฟล์รูปนี้ไม่ได้ ลองใช้ JPG หรือ PNG", no request sent. Test in Task 4 (`shrinkImage` rejects when `createImageBitmap` throws).
3. **Body over 1 MB or not JPEG sent straight to the API** → 400, nothing stored. Tests in Task 2.
4. **Photo replaced while the old one is cached in the browser** → new URL because `imageUpdatedAt` changes. Test in Task 2 asserts `imageUpdatedAt` changes on a second PUT.
5. **Restoring a D19 log written before this feature (no `image` key)** → restore still succeeds with no photo. Test in Task 3.

---

### Task 1: `material_images` table, `imageUpdatedAt` in responses, `noImage` filter

**Files:**
- Modify: `backend/prisma/schema.prisma` (new model; `image MaterialImage?` on `Material`; `materialImages MaterialImage[]` on `User`)
- Create: `backend/prisma/migrations/<timestamp>_material_images/migration.sql` (via `npx prisma migrate dev --name material_images --create-only`, then `npm run db:migrate`)
- Modify: `backend/src/services/material.service.ts` (`materialInclude`, `withPending`, `listMaterials`, `createMaterial`)
- Modify: `backend/src/dtos/index.ts:69-70` (`noImage` next to `outOfStock`)
- Modify: `backend/test/helpers.ts:13` (add `material_images` to the TRUNCATE list)
- Test: `backend/test/images.test.ts` (new)

**Interfaces:**
- Produces: Prisma model `MaterialImage { materialId (PK, FK cascade), data Bytes, updatedAt @updatedAt Timestamptz(3), updatedById }` mapped to `material_images` (`material_id`, `data`, `updated_at`, `updated_by_id`). Material JSON gains `imageUpdatedAt: string | null`; the `image` relation never appears in JSON. `GET /materials?noImage=true`.

- [ ] **Step 1: Write failing tests** in `images.test.ts` (use `seedBasics`, `loginAs`; insert an image row directly with `prisma.materialImage.create({ data: { materialId: fx.paper.id, data: Buffer.from([0xff,0xd8,0xff,0xd9]), updatedById: <admin id> } })`):
  - `list and get expose imageUpdatedAt`: paper's `imageUpdatedAt` is an ISO string, pens' is `null`, and neither has an `image` key.
  - `noImage=true lists only materials without a photo`: codes `['OFF-002']`.
  - `POST /materials` response has `imageUpdatedAt: null`.
- [ ] **Step 2:** `npm test -- images` → FAIL (`materialImage` undefined).
- [ ] **Step 3:** Add the model, create and apply the migration, add `material_images` to `resetDb`. In `material.service.ts`: add `image: { select: { updatedAt: true } }` to `materialInclude`; make `withPending` return `{ ...rest, imageUpdatedAt: image?.updatedAt ?? null, pendingQuantity }` (strip `image`); route `createMaterial` through `withPending`; filter `...(q.noImage && { image: { is: null } })`.
- [ ] **Step 4:** `npm test` → all pass (89 + new). `npm run typecheck` clean.
- [ ] **Step 5:** Commit `feat: material_images table and imageUpdatedAt on materials (D20)`.

### Task 2: Image endpoints (GET / PUT / DELETE)

**Files:**
- Create: `backend/src/services/image.service.ts`
- Modify: `backend/src/controllers/index.ts` (`material` object: `image`, `putImage`, `removeImage`)
- Modify: `backend/src/routes/index.ts` (next to other `/materials/:id` routes)
- Modify: `backend/src/utils/app-error.ts` (add `'INVALID_IMAGE'` to `ErrorCode`)
- Test: `backend/test/images.test.ts`

**Interfaces:**
- Consumes: `MaterialImage` model (Task 1).
- Produces:
  - `getImage(materialId: string): Promise<{ data: Uint8Array; updatedAt: Date }>` → 404 `NOT_FOUND` "ไม่พบรูปของวัสดุนี้".
  - `saveImage(user: SessionUser, materialId: string, data: Buffer): Promise<{ imageUpdatedAt: Date }>` → 404 when the material does not exist; 400 `INVALID_IMAGE` "ไฟล์ต้องเป็นรูป JPG" when empty or not starting `FF D8 FF`; upsert.
  - `removeImage(materialId: string): Promise<void>` → `deleteMany` (no error when absent).
  - Routes: `r.get('/materials/:id/image', material.image)`, `r.put('/materials/:id/image', staff, express.raw({ type: () => true, limit: '1mb' }), material.putImage)`, `r.delete('/materials/:id/image', staff, material.removeImage)`.
  - GET controller: `res.type('image/jpeg').set('Cache-Control', 'private, max-age=31536000, immutable').send(Buffer.from(img.data))`. PUT/DELETE answer with `ok(...)` (`{ imageUpdatedAt }` / `null`).

- [ ] **Step 1: Write failing tests** (`JPEG = Buffer.from([0xff,0xd8,0xff,0xe0,1,2,3,0xff,0xd9])`; send with `.set('Content-Type','image/jpeg').send(JPEG)`):
  - `staff uploads, anyone logged in downloads the same bytes`: PUT as staff → 200, `data.imageUpdatedAt` string; GET as user → 200, `content-type` contains `image/jpeg`, `cache-control` = `private, max-age=31536000, immutable`, body equals `JPEG`.
  - `admin replaces a photo and the version changes`: two PUTs as admin; second `imageUpdatedAt` differs from first; material `updatedAt` unchanged.
  - `user cannot upload or remove`: PUT and DELETE as user → 403.
  - `rejects a non-JPEG body`: PUT `Buffer.from('%PDF-1.4')` → 400 `INVALID_IMAGE`; `materialImage.count()` = 0.
  - `rejects a body over 1 MB`: PUT `Buffer.concat([JPEG, Buffer.alloc(1024*1024)])` → 400; count 0.
  - `404 for an unknown material`: PUT to random uuid → 404.
  - `delete removes the photo`: PUT, DELETE → 200, GET → 404; DELETE again → 200.
  - `logged out cannot download`: plain `request(app).get(...)` → 401.
- [ ] **Step 2:** `npm test -- images` → FAIL (404 route not found).
- [ ] **Step 3:** Implement service, controllers, routes, error code as in Interfaces.
- [ ] **Step 4:** `npm test` all pass; `npm run typecheck` clean.
- [ ] **Step 5:** Commit `feat: material image upload/download endpoints (D20)`.

### Task 3: Keep the photo through D19 delete and restore

**Files:**
- Modify: `backend/src/services/deletion.service.ts` (`deleteMaterial` snapshot; `Snapshot` type; `restoreDeletion`)
- Test: `backend/test/deletion.test.ts`

**Interfaces:**
- Consumes: `MaterialImage` model.
- Produces: snapshot key `image: { data: string /* base64 */; updatedAt: string; updatedById: string } | null`. Old logs have no `image` key; treat missing as `null`.

- [ ] **Step 1: Write failing tests:**
  - `deleting and restoring a material keeps its photo`: PUT a JPEG as admin, delete paper, `deletionLog.snapshot.image.data` = `JPEG.toString('base64')`, `materialImage.count()` = 0; restore → GET image returns `JPEG`.
  - `restores a log written before photos existed`: delete paper (no photo); insert a second `deletionLog` (inserts are allowed, only update/delete are blocked) copying the first log's fields with `snapshot` minus the `image` key; restore that copy → 200, material back, `materialImage.count()` = 0.
- [ ] **Step 2:** `npm test -- deletion` → FAIL.
- [ ] **Step 3:** In `deleteMaterial` read `tx.materialImage.findUnique` and add `image` (base64) to the snapshot object before `JSON.stringify` (a raw Buffer would serialise as a byte array). Cascade deletes the row. In `restoreDeletion`, after `material.create`, `if (s.image) tx.materialImage.create({ data: { materialId: m.id, data: Buffer.from(s.image.data, 'base64'), updatedAt: new Date(s.image.updatedAt), updatedById: s.image.updatedById } })`.
- [ ] **Step 4:** `npm test` all pass.
- [ ] **Step 5:** Commit `feat: keep material photo in deletion snapshot and restore (D20)`.

### Task 4: FE model, service and photo shrinking

**Files:**
- Modify: `frontend/src/app/shared/models/material.ts` (`Material.imageUpdatedAt: string | null`; `MaterialQuery.noImage?: boolean`)
- Modify: `frontend/src/app/shared/models/api.ts` (`'INVALID_IMAGE'` in `ErrorCode`)
- Modify: `frontend/src/app/features/materials/material.service.ts`
- Create: `frontend/src/app/shared/utils/image.ts`
- Test: `frontend/src/app/shared/utils/image.spec.ts`

**Interfaces:**
- Produces:
  - `materialImageUrl(m: Pick<Material, 'id' | 'imageUpdatedAt'>): string | null` in `material.service.ts` → `${API}/materials/${id}/image?v=${encodeURIComponent(imageUpdatedAt)}` or `null`.
  - `MaterialService.uploadImage(id: string, blob: Blob): Observable<{ imageUpdatedAt: string }>` (PUT with `Content-Type: image/jpeg`), `MaterialService.removeImage(id: string): Observable<null>`.
  - `IMAGE_SIZE = 800`; `fitRect(w: number, h: number, size: number): { x: number; y: number; width: number; height: number }` (contain + centre); `shrinkImage(file: Blob): Promise<Blob>` → rejects `new Error('อ่านไฟล์รูปนี้ไม่ได้ ลองใช้ JPG หรือ PNG')` when decoding fails.

- [ ] **Step 1: Write failing tests** in `image.spec.ts`:
  - `fitRect(1600, 400, 800)` → `{ x: 0, y: 300, width: 800, height: 200 }`.
  - `fitRect(300, 600, 800)` → `{ x: 200, y: 0, width: 400, height: 800 }`.
  - `fitRect(800, 800, 800)` → `{ x: 0, y: 0, width: 800, height: 800 }`.
  - `shrinkImage rejects with the Thai message when decoding fails`: `vi.stubGlobal('createImageBitmap', () => Promise.reject(new Error('x')))`.
- [ ] **Step 2:** `npm test -- --watch=false` → FAIL (module not found).
- [ ] **Step 3:** Implement. `shrinkImage`: `createImageBitmap(file, { imageOrientation: 'from-image' })` (catch → Thai error), canvas `IMAGE_SIZE`², `fillStyle = '#fff'` full rect, `drawImage(bitmap, ...fitRect(...))`, `bitmap.close()`, `toBlob(resolve, 'image/jpeg', 0.85)`.
- [ ] **Step 4:** `npm test -- --watch=false` pass; `npm run build` pass.
- [ ] **Step 5:** Commit `feat(fe): material image model, service and resize helper (D20)`.

### Task 5: Photo on the material detail page

**Files:**
- Modify: `frontend/src/app/features/materials/material-detail-page.ts`

**Interfaces:**
- Consumes: `materialImageUrl`, `MaterialService.uploadImage/removeImage`, `shrinkImage` (Task 4).

- [ ] **Step 1:** Add a photo block at the start of `section.card.info` (square box ~240px, white background, `object-fit: contain`; "No Image" with `mat-icon` `image_not_supported` when null). `canManageImage = auth.hasRole('ADMIN','STAFF')` shows: hidden `<input type="file" accept="image/*">` triggered by button "อัปโหลดรูป" (no photo) / "เปลี่ยนรูป"; "ลบรูป" guarded by `confirm('ลบรูปของวัสดุนี้ใช่ไหม')`. A `busy` signal disables buttons and shows `mat-progress-bar` while shrinking/uploading. On success `notify.success('บันทึกรูปแล้ว' | 'ลบรูปแล้ว')` and patch `material` with the new `imageUpdatedAt`. Errors go to `notify.error(err)`. Reset the file input value so the same file can be picked again.
- [ ] **Step 2:** `npm run build` pass. Manual check in the browser (step in Task 7).
- [ ] **Step 3:** Commit `feat(fe): upload, replace and remove material photo (D20)`.

### Task 6: Catalog page: cards, view toggle, hover details, filter, sort

**Files:**
- Modify: `frontend/src/app/features/materials/material-list-page.ts`, `material-list-page.html`
- Create: `frontend/src/app/features/materials/material-list-page.scss` (card and popup styles, wired with `styleUrl`; existing global styles stay where they are)

**Interfaces:**
- Consumes: `materialImageUrl`, `MaterialQuery.noImage`.
- Produces: query params `view=table` (absent = cards) and `noImage=true`; `parseQuery` default `limit` 24.

- [ ] **Step 1:** `parseQuery`/`update`: add `noImage`, `view: 'cards' | 'table'` (kept out of `MaterialQuery`; a separate `view` signal from the param map, so it is not sent to the API), default `limit` 24 (and `update` drops `limit` when 24). Checkbox "ยังไม่มีรูป" after "เฉพาะของหมด". `mat-button-toggle-group` in the page header: "การ์ด" (`grid_view`) / "ตาราง" (`table_rows`).
- [ ] **Step 2:** Card view: grid `repeat(auto-fill, minmax(180px, 1fr))`; each card is an `<a [routerLink]>` with square photo (`loading="lazy"`, `object-fit: contain`, white) or "No Image" placeholder, then code, name (2-line clamp), `currentQuantity unit`, `app-stock-badge`. Details panel (category, brand/model, คงเหลือ/จุดสั่งซื้อ, รออนุมัติ when `pendingQuantity > 0`, ที่จัดเก็บ, "รายชิ้น (S/N)" when SERIAL) shows on `:hover` and `:focus-visible`/`:focus-within` only under `@media (hover: hover)`; positioned right of the card, flipped left for cards in the right part of the row (implementer's choice how). Sort row for cards: `mat-select` "เรียงตาม" (รหัส, ชื่อวัสดุ, คงเหลือ, แก้ไขล่าสุด) + icon button toggling asc/desc, both calling `update({ sortBy, sortOrder })`. Empty/loading text same as the table's.
- [ ] **Step 3:** Table view: unchanged columns plus a first `image` column with a 40×40 thumbnail or grey `image` icon.
- [ ] **Step 4:** Paginator `[pageSizeOptions]="[24, 48, 96]"`, `[pageSize]="query().limit ?? 24"`.
- [ ] **Step 5:** `npm run build` and `npm test -- --watch=false` pass.
- [ ] **Step 6:** Commit `feat(fe): material catalog cards with view toggle and photo filter (D20)`.

### Task 7: Browser check and docs

**Files:**
- Modify: `docs/spec-v2.2-it-inventory.md` (D20: table, three endpoints, `INVALID_IMAGE`, `noImage`, `imageUpdatedAt`)
- Modify: `docs/status.md`, `docs/handoff.md`, `CLAUDE.md` (Domain model: `MaterialImage`; Roles table row "ใส่/เปลี่ยน/ลบรูปวัสดุ": ADMIN ✅ STAFF ✅ USER ❌)

- [ ] **Step 1:** Browser check against a test server (handoff §4: BE on 3001 with `TEST_DATABASE_URL`, FE `ng serve --port 4300`, Playwright with `channel: 'chrome'` from the scratchpad): as staff upload a wide PNG and a tall JPG on the detail page → both show uncropped with white bars; cards align in equal rows; hover shows details; "ยังไม่มีรูป" filter hides them; toggle to table and back keeps filters; user sees photos but no upload buttons. Stop the test servers afterwards (handoff row on killing `ng serve`/`tsx` children).
- [ ] **Step 2:** Update the four docs.
- [ ] **Step 3:** Final `backend: npm test && npm run typecheck`, `frontend: npm test -- --watch=false && npm run build` all pass.
- [ ] **Step 4:** Commit `docs: D20 material photos`.
