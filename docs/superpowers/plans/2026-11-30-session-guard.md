# D27 กันการบันทึกผิดบัญชี Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** เมื่อบัญชีหรือสิทธิ์ของแท็บไม่ตรงกับ session ระบบต้องไม่บันทึก และแท็บต้องถูกบังทันทีที่รู้

**Architecture:** FE ส่งบัญชีที่แท็บจำไว้ใน header จาก interceptor ตัวเดียว และ BE เทียบกับ `req.user` ใน middleware ตัวเดียวก่อนถึง route อื่น ๆ ส่วนแท็บแจ้งกันผ่าน `BroadcastChannel` แล้ว `App` แสดงหน้าจอเตือนแทน `router-outlet`

**Tech Stack:** Express 5, Vitest + Supertest · Angular 22 zoneless (Signals, HttpInterceptorFn), Material Dialog, `BroadcastChannel` · playwright-core (ใน scratchpad เท่านั้น)

**Spec:** `docs/superpowers/specs/2026-11-30-session-guard-design.md` (อนุมัติแล้ว)

## Global Constraints

- ทำบน branch `feat/session-guard` · commit ในเครื่องได้หลังผู้ใช้อนุมัติแผน · **ห้าม merge/push จนกว่าผู้ใช้จะสั่ง**
- **ก่อนเริ่ม ให้ผู้ใช้ปิด server ที่พอร์ต 3000/4200 และ 3100/4210 จนจบ Task 3** เพราะรันจากโฟลเดอร์นี้ ระหว่าง Task 1–2 หน้าเว็บจะบันทึกไม่ได้
- **ไม่มี migration** · ห้ามแตะ DB จริงและ sandbox ใช้แค่ `inventory_test` · ห้ามแสดงค่าใน `backend/.env`
- ไม่เพิ่ม dependency ในโปรเจกต์ · ไม่แก้ mock API · ไม่ทำ D26
- Header: `X-Session-User: <userId>:<role>` · ใช้เทียบเท่านั้น ห้ามใช้ให้สิทธิ์
- Error: 409 `SESSION_CHANGED` `บัญชีหรือสิทธิ์ที่ใช้อยู่เปลี่ยนไปแล้ว หรือหน้านี้เป็นรุ่นเก่า กรุณาโหลดหน้าใหม่`
- สัญญาณระหว่างแท็บมีแค่ `{ id, role }` หรือ `null` ห้ามมีชื่อ รหัสผ่าน หรือ token
- ข้อความบนหน้าจอเตือนต้องตรงตาม Task 2 Step 5
- TypeScript strict และห้ามใช้ `any` ถ้าไม่จำเป็น · คำสั่ง BE รันใน `backend/` และ FE รันใน `frontend/` · ก่อนใช้ git ใน Bash ให้ตั้ง PATH ตาม handoff §4

## Review Focus

1. **อัปโหลดไฟล์ใหญ่จากแท็บเก่า** (รูปวัสดุ/Excel) → ต้องได้ 409 ไม่ค้าง ไม่ได้ 500 และไม่บันทึกไฟล์ (Task 1)
2. **header ผิดรูปแบบ** เช่น `abc` → ต้องได้ 409 ทั้งอ่านและบันทึก (Task 1)
3. **แท็บที่อยู่หน้าเข้าสู่ระบบได้รับสัญญาณ** → ต้องไม่ถูกบัง และล็อกอินต่อได้ (Task 2, Task 3)
4. **แท็บถูกบังแล้วได้ 401 หรือสัญญาณบัญชีเดิม** → ต้องยังถูกบังจนกดโหลดใหม่ (Task 2)
5. **มีหน้าต่างรับคืนหรือยืนยันเปิดอยู่ตอนถูกบัง** → หน้าต่างต้องปิดโดยไม่บันทึก (Task 2, Task 3)

## File Structure

| ไฟล์ | หน้าที่ |
|---|---|
| `backend/src/middlewares/auth.middleware.ts` | `requireSameSession` |
| `backend/src/routes/index.ts` | วาง middleware หลัง logout/me และก่อน route อื่น |
| `backend/src/utils/app-error.ts`, `frontend/src/app/shared/models/api.ts` | error code `SESSION_CHANGED` |
| `backend/test/helpers.ts` | `loginAs` ส่ง header เหมือนหน้าเว็บ |
| `backend/test/session-guard.test.ts` (ใหม่) | test ของ BE |
| `frontend/src/app/core/auth/auth.service.ts` | `sessionChanged`, channel และการเทียบบัญชี |
| `frontend/src/app/core/auth/auth.interceptor.ts` | ใส่ header และรับ 409 |
| `frontend/src/app/core/auth/session-changed.ts` (ใหม่) | หน้าจอเตือน |
| `frontend/src/app/app.ts` | แสดงหน้าจอเตือนแทนหน้าเดิม และปิดหน้าต่างที่ค้าง |
| `frontend/src/app/core/auth/auth.spec.ts`, `frontend/src/app/app.spec.ts` (ใหม่) | test ของ FE |

---

### Task 1: Server ไม่รับคำสั่งที่บัญชีไม่ตรง

**Files:**
- Create: `backend/test/session-guard.test.ts`
- Modify: `backend/src/middlewares/auth.middleware.ts`, `backend/src/routes/index.ts`, `backend/src/utils/app-error.ts`, `backend/test/helpers.ts` (`loginAs`)

**Interfaces:**
- Consumes: `requireAuth` ซึ่งตั้ง `req.user` จาก DB ทุก request
- Produces: `export const SESSION_HEADER = 'X-Session-User'` · `export function requireSameSession(req: Request, _res: Response, next: NextFunction): void` · 409 `SESSION_CHANGED` · agent จาก `loginAs` ที่มี header เริ่มต้น

- [ ] **Step 1: ตรวจเครื่อง** — ผู้ใช้ยืนยันว่าปิด server แล้ว, พอร์ต 3000/4200/3100/4210/3001/4300 ว่าง, Docker พร้อม และอยู่ branch `feat/session-guard` · `npm test` ต้องผ่าน 153 ข้อ

- [ ] **Step 2: เขียน test ใน `session-guard.test.ts`** — ใช้ `seedBasics()` ใน `beforeEach` และใช้ helper นี้:

```ts
const H = 'X-Session-User';
/** Logs in without the default header, like a page from before D27. */
async function raw(username: string) {
  const agent = request.agent(app);
  expect((await agent.post('/api/v1/auth/login').send({ username, password: PASSWORD })).status).toBe(200);
  return agent;
}
const account = (username: string) => prisma.user.findUniqueOrThrow({ where: { username } });
const refused = (res: { status: number; body: { error?: { code: string } } }) => {
  expect(res.status).toBe(409);
  expect(res.body.error?.code).toBe('SESSION_CHANGED');
};
```

| ชื่อ test | ต้องตรวจ |
|---|---|
| `refuses reads and writes for another account or role` | agent จาก `raw('staff')` ส่ง header `<adminId>:STAFF`, `<staffId>:ADMIN` และ `abc` · `GET /materials` และ `POST /inventory/requests` ต้อง `refused` ทุกค่า · header ที่ถูกต้อง `<staffId>:STAFF` กับ `GET /materials` ต้องได้ 200 |
| `reads still work without the header` | `raw('staff')`: `GET` และ `HEAD /materials` ได้ 200 |
| `every write route refuses a missing header` | ไล่ route ตามโค้ดใต้ตาราง ด้วย `raw('admin')` ทุก route ต้อง `refused` |
| `saves nothing when the account differs` | เตรียมคำขอที่รออนุมัติ 1 ใบ และใบเซ็นแทนที่อนุมัติแล้ว 1 ใบ ด้วย agent ปกติ · จำสต็อก, จำนวน `withdrawalRequest` และ `stockTransaction` และแถวของทั้งสองใบ · agent จาก `loginAs('admin')` ตั้ง header `<staffId>:STAFF` แล้วส่งคำขอใหม่, อนุมัติ, เซ็นรับ และรับเข้า โดยใช้ body ที่ถูกต้อง ต้อง `refused` ทั้ง 4 ครั้ง และข้อมูลทั้งหมดเหมือนเดิม |
| `a role change is reported before the missing permission` | `loginAs('staff')` แล้วเปลี่ยน role เป็น USER ด้วย Prisma · `POST /units/moves` ต้อง `refused` · ตั้ง header เป็น `<staffId>:USER` แล้วได้ 403 `FORBIDDEN` |
| `the header never grants permission` | `loginAs('user')` `POST /categories` ด้วย `{ name: 'ใหม่' }` · header `<adminId>:ADMIN` และ `<userId>:ADMIN` ต้อง `refused` · header เริ่มต้นได้ 403 · ไม่มีหมวด `ใหม่` ใน DB |
| `me and logout ignore the header` | ใช้ header ผิด: `GET /auth/me` ได้ 200 · `POST /auth/logout` ได้ 200 · `GET /auth/me` ครั้งต่อไปได้ 401 |
| `no session or a deactivated account is still a 401` | `request(app)` ที่ไม่ได้ล็อกอินส่ง `POST /categories` ทั้งแบบมีและไม่มี header ได้ 401 · `loginAs('user')` แล้วปิดบัญชีด้วย Prisma จากนั้น `POST /inventory/requests` ได้ 401 |
| `refuses a large upload and stores nothing` | `loginAs('staff')` ส่ง `PUT /materials/:id/image` เป็น Buffer 900 KB พร้อม `Content-Type: image/jpeg` และ header ผิดบัญชี ต้อง `refused` และ `materialImage.count()` เป็น 0 |

วิธีไล่ route (ถ้าเพิ่ม route ใหม่ก่อน middleware นี้ test ต้องไม่ผ่าน):

```ts
type Layer = { route?: { path: string; methods: Record<string, boolean> } };
const open = ['/auth/login', '/auth/logout'];
const writes = (apiRouter() as unknown as { stack: Layer[] }).stack
  .flatMap(({ route }) => (route ? Object.keys(route.methods).map((method) => ({ method, path: route.path })) : []))
  .filter(({ method, path }) => !['get', 'head'].includes(method) && !open.includes(path));
expect(writes.length).toBeGreaterThan(30); // the walk really found the routes
```

ใช้ `path.replace(/:\w+/g, 'x')` และเรียก agent ตามชื่อ method · ถ้าเจอ method `_all` ให้ test ไม่ผ่าน (route แบบ `r.all` ต้องออกแบบการทดสอบเพิ่ม) · error ต้องบอก method และ path

- [ ] **Step 3: ดูให้ test ไม่ผ่าน** — `npx vitest run test/session-guard.test.ts` ต้องไม่ผ่าน 6 test · 3 test ที่ต้องผ่านตั้งแต่แรกคือ `reads still work…`, `me and logout…` และ `no session…` ซึ่งใช้ยืนยันว่าพฤติกรรมเดิมไม่เปลี่ยน

- [ ] **Step 4: เขียน middleware**
  - เพิ่ม `'SESSION_CHANGED'` ใน `ErrorCode`
  - `requireSameSession` ใช้ `currentUser(req)` เทียบ `req.get(SESSION_HEADER)` กับ `` `${user.id}:${user.role}` `` ตามตารางในสเปก §4 โดย `GET`/`HEAD` ที่ไม่มี header เท่านั้นที่ไม่ต้องเทียบ
  - `routes/index.ts`: ใส่ `r.use(requireSameSession)` หลัง `r.get('/auth/me', …)` และก่อน `r.get('/users/options', …)` พร้อม comment ว่า route ที่บันทึกข้อมูลต้องอยู่ใต้บรรทัดนี้

- [ ] **Step 5: แก้ `loginAs`** — หลังล็อกอินสำเร็จ ให้ตั้ง `agent.set(SESSION_HEADER, …)` จาก `id` และ `role` ใน response ห้ามอ่านจาก DB ใหม่ เพื่อให้จำค่าตอนล็อกอินเหมือนแท็บจริง

- [ ] **Step 6: ตรวจทั้งหมด** — `npm test` ต้องผ่าน 162 ข้อ (153 + 9) และ `npm run typecheck` ต้องไม่มี error · ถ้า test เดิมไม่ผ่านเพราะไม่ได้ใช้ `loginAs` ให้แก้วิธีล็อกอินใน test ห้ามลดเงื่อนไขของ middleware

- [ ] **Step 7: Commit** — stage ไฟล์ใน Task นี้และเอกสาร D27 (`docs/status.md`, spec, plan): `git commit -m "feat: refuse API writes when the page's account is not the session's"` พร้อม attribution ตามที่ session กำหนด (ทุก commit ในแผนนี้ทำเหมือนกัน)

---

### Task 2: แท็บรู้ตัวและถูกบัง

**Files:**
- Create: `frontend/src/app/core/auth/session-changed.ts`, `frontend/src/app/core/auth/auth.spec.ts`, `frontend/src/app/app.spec.ts`
- Modify: `frontend/src/app/shared/models/api.ts`, `frontend/src/app/core/auth/auth.service.ts`, `frontend/src/app/core/auth/auth.interceptor.ts`, `frontend/src/app/app.ts`

**Interfaces:**
- Consumes: `X-Session-User` และ 409 `SESSION_CHANGED` จาก Task 1
- Produces:
  - `AuthService.sessionChanged: WritableSignal<boolean>` เริ่มเป็น `false` และเป็น `true` ได้อย่างเดียวจนโหลดหน้าใหม่
  - channel ชื่อ `ims-session` ที่รับข้อมูลผ่าน `onmessage` · ข้อมูลเป็น `Pick<User, 'id' | 'role'> | null`
  - component `SessionChanged` ที่มี selector `app-session-changed`

- [ ] **Step 1: เขียน test ใน `auth.spec.ts`** — ใช้ `provideHttpClient(withInterceptors([authInterceptor]))`, `provideHttpClientTesting()` และ `provideRouter([])` · แทน `BroadcastChannel` ด้วยตัวจำลองนี้ก่อน inject `AuthService` ทุก test แล้วคืนค่าเดิมหลังจบ:

```ts
class FakeChannel {
  static all: FakeChannel[] = [];
  posted: unknown[] = [];
  onmessage: ((e: { data: unknown }) => void) | null = null;
  constructor(readonly name: string) {
    FakeChannel.all.push(this);
  }
  postMessage(data: unknown) {
    this.posted.push(data);
  }
  close() {}
}
beforeEach(() => {
  FakeChannel.all = [];
  vi.stubGlobal('BroadcastChannel', FakeChannel);
});
afterEach(() => vi.unstubAllGlobals());
```

บัญชีของแท็บใน test คือ `{ id: 'u1', role: 'STAFF' }` · `setup()` คืน `auth`, `http` (`HttpClient`), `ctrl` (`HttpTestingController`) และ `channel` (`FakeChannel.all[0]`)

| ชื่อ test | ต้องตรวจ |
|---|---|
| `sends the account this tab holds, only to the API` | เมื่อมี user: `GET` และ `POST /api/v1/x` มี header `u1:STAFF` · `/assets/x` และ `/api/v10/x` ไม่มี · เมื่อ user เป็น null: `GET /api/v1/x` ไม่มี |
| `SESSION_CHANGED stops the tab for good; other conflicts do not` | 409 `IN_USE`: `sessionChanged()` เป็น false · 409 `SESSION_CHANGED`: เป็น true และผู้เรียกยังได้รับ error · ได้ 401 ต่อจากนั้น: ยังเป็น true |
| `tells other tabs about login and logout, with no personal data` | channel ชื่อ `ims-session` · ล็อกอินไม่สำเร็จ: `posted` เป็น `[]` · ล็อกอินสำเร็จด้วย user เต็มรูปแบบ แล้วล็อกเอาต์: `posted` ต้อง `toEqual([{ id: 'u1', role: 'STAFF' }, null])` |
| `stops when another tab changes account or role, or logs out` | ทดสอบแยกด้วย `it.each`: `{ id: 'u2', role: 'STAFF' }`, `{ id: 'u1', role: 'USER' }` และ `null` → `sessionChanged()` เป็น true |
| `ignores its own account and messages on the login page` | user เป็น null: ส่ง `{ id: 'u2', role: 'STAFF' }` และ `null` → false · user เป็น u1: ส่ง `{ id: 'u1', role: 'STAFF' }` → false · ส่ง `null` → true แล้วส่งบัญชีเดิมอีกครั้ง → ยังเป็น true |

เพราะ `it.each` มี 3 กรณี ไฟล์นี้จึงนับเป็น 7 ข้อ

- [ ] **Step 2: เขียน test ใน `app.spec.ts`** — ใช้ `FakeChannel` แบบเดียวกัน, `provideHttpClient()` และ router ที่มี component ทดสอบซึ่งแสดงข้อความ `หน้าเดิม` ที่ path `''`

| ชื่อ test | ต้องตรวจ |
|---|---|
| `shows the page while the account is unchanged` | มี `หน้าเดิม` และไม่มี `app-session-changed` |
| `replaces the page and closes open dialogs when it changes` | เปิดหน้าต่างทดสอบด้วย `MatDialog` จริง และเก็บค่าจาก `afterClosed()` · ตั้ง `sessionChanged` เป็น true แล้วรอ `whenStable()` · ไม่มี `หน้าเดิม` และ `router-outlet` · หน้าต่างปิดและคืนค่า `undefined` · มี `[role=alertdialog]` ที่ `aria-labelledby` และ `aria-describedby` ชี้ไปยัง element ที่มีข้อความตาม Step 5 · `document.activeElement` เป็นปุ่ม `โหลดหน้าใหม่` |

- [ ] **Step 3: ดูให้ test ไม่ผ่าน** — `npm test -- --watch=false` ต้องไม่ผ่านเพราะยังไม่มี `sessionChanged` (TypeScript error ใช้ได้)

- [ ] **Step 4: แก้ส่วนตรวจบัญชี**
  - เพิ่ม `'SESSION_CHANGED'` ใน `ErrorCode` ของ `shared/models/api.ts`
  - `AuthService`: เปิด channel 1 ตัว และปิดผ่าน `DestroyRef` · ส่งสัญญาณหลังตั้งค่า `user` เมื่อ login/logout สำเร็จเท่านั้น โดยสร้าง `{ id, role }` ใหม่ ห้ามส่ง user ทั้ง object · `loadMe()` และ 401 ไม่ส่งสัญญาณ · เมื่อรับสัญญาณให้ใช้กติกาในสเปก §5
  - `authInterceptor`: ถ้ามี `auth.user()` และ URL ขึ้นต้นด้วย `` `${API}/` `` ให้ clone request พร้อม header จากบัญชีนั้น · ได้ 409 ที่ `apiError(err)?.code === 'SESSION_CHANGED'` ให้ตั้ง `sessionChanged` เป็น true แล้วส่ง error ต่อ · คงวิธีจัดการ 401 เดิม

- [ ] **Step 5: ทำหน้าจอเตือน**
  - `SessionChanged` ใช้รูปแบบเดียวกับ `forbidden-page.ts` (เต็มจอ อยู่กลางจอ มีไอคอน และ `OnPush`) พร้อม `role="alertdialog"`, `aria-modal="true"`, `aria-labelledby` และ `aria-describedby`
  - หัวข้อ: `บัญชีหรือสิทธิ์ที่ใช้อยู่เปลี่ยนไปแล้ว`
  - ข้อความ: `หน้านี้หยุดทำงานเพื่อไม่ให้บันทึกผิดบัญชี ตะกร้า ลายเซ็น และข้อมูลที่ยังไม่ได้ส่งถูกล้างแล้ว`
  - ปุ่ม `โหลดหน้าใหม่` เรียก `location.reload()` และได้ focus หลังแสดงผล โดยใช้ `afterNextRender`
  - `App`: ถ้า `sessionChanged()` เป็น true ให้แสดง `<app-session-changed />` นอกนั้นแสดง `<router-outlet />` ด้วย `@if`/`@else` และคงกรอบ sandbox เดิม · ใช้ `effect` เรียก `MatDialog.closeAll()` เมื่อเป็น true · focus ต้องอยู่ที่ปุ่มหลังหน้าต่างปิด เพราะ Material อาจคืน focus ให้ element เดิม

- [ ] **Step 6: ตรวจทั้งหมด** — `npm test -- --watch=false` ต้องผ่าน 50 ข้อ (41 + 9) · `npx ng build` ต้องสำเร็จและไม่มี warning ใหม่เรื่องขนาดไฟล์

- [ ] **Step 7: ตรวจ handler หลังหน้าต่างปิด** — อ่านทุกจุดที่ใช้ `afterClosed()` (`grep -rn "afterClosed()" src/app`) และตรวจว่าเมื่อได้ `undefined` จะไม่เรียก API ที่บันทึกข้อมูล ถ้ามีจุดที่เรียก ให้เพิ่ม test ที่จับปัญหาได้ก่อนแก้

- [ ] **Step 8: Commit** — stage เฉพาะไฟล์ใน Task นี้: `git commit -m "feat: stop stale tabs when the account or role changes"`

---

### Task 3: ทดสอบหลายแท็บจริงและอัปเดตเอกสาร

**Files:**
- Modify: `CLAUDE.md`, `docs/implementation-spec-v2.1.md`, `docs/status.md`, `docs/handoff.md`

**Interfaces:**
- Consumes: Task 1–2 ทั้งหมด
- Produces: ผลทดสอบด้วย `BroadcastChannel` จริง และเอกสารที่ตรงกับระบบ

- [ ] **Step 1: เปิดระบบทดสอบ** ตาม handoff §5 (BE 3001, FE 4300, เฉพาะ `inventory_test`) · script fixture ต้องตรวจทั้ง URL และ `SELECT current_database()` ก่อนเขียนข้อมูล · เก็บ script/ภาพใน scratchpad ยกเว้น fixture ใน `backend/` ซึ่งต้องลบเมื่อจบ · **แท็บที่ทดสอบร่วมกันต้องอยู่ใน browser context เดียวกัน** เพื่อใช้ cookie ร่วมกัน ส่วนผู้อนุมัติที่ไม่เกี่ยวข้องให้แยก context
  - จำลองแท็บที่ไม่ได้รับสัญญาณด้วย `page.addInitScript` ที่แทน `BroadcastChannel` ด้วย class ที่มี `postMessage`/`close` แต่ไม่ส่งข้อมูล
  - นับแถวและสต็อกจาก API ด้วย context แยกก่อนและหลังทุกข้อที่พยายามบันทึก

- [ ] **Step 2: ทดสอบ 10 ข้อ** เก็บภาพข้อ 1, 8 และ 9
  1. แท็บ 1 เป็น STAFF เปิดตะกร้าที่กรอกและเซ็นแล้ว · แท็บ 2 ล็อกเอาต์: แท็บ 1 ถูกบังภายใน 1 วินาที ไม่มีชื่อหรือฟอร์มเดิม · แท็บ 2 ล็อกอินเป็น ADMIN แล้วกดโหลดใหม่ในแท็บ 1: แสดงบัญชี ADMIN และตะกร้าว่าง
  2. เปิดหน้าอนุมัติ หน้าเซ็นรับ และใบเบิกไว้คนละแท็บ แล้วล็อกเอาต์ในอีกแท็บ: ทุกแท็บถูกบัง
  3. เปิดหน้าต่างรับคืนที่กรอกแล้ว แล้วล็อกเอาต์ในอีกแท็บ: หน้าต่างปิด จอถูกบัง และไม่มีคำสั่งรับคืน (`POST …/return`) ส่งออกไป
  4. แท็บที่ไม่ได้รับสัญญาณส่งคำขอเบิก อนุมัติ และเซ็นรับ หลังอีกแท็บสลับบัญชี: ทุกครั้งได้ 409, จอถูกบัง และข้อมูลกับสต็อกไม่เปลี่ยน
  5. แท็บที่ไม่ได้รับสัญญาณเปลี่ยนไปหน้าอื่นหลังอีกแท็บสลับบัญชี: การอ่านข้อมูลครั้งแรกได้ 409 และจอถูกบัง
  6. แท็บที่ไม่ได้รับสัญญาณกดบันทึกหลังอีกแท็บล็อกเอาต์: ได้ 401 ไปหน้าเข้าสู่ระบบ และไม่มีการบันทึก
  7. สองแท็บอยู่หน้าเข้าสู่ระบบ: แท็บ 2 ล็อกอินเป็น STAFF แล้วแท็บ 1 ไม่ถูกบัง · แท็บ 1 ล็อกอินเป็น ADMIN แล้วแท็บ 2 ถูกบัง
  8. ADMIN เปลี่ยน STAFF ที่ล็อกอินอยู่เป็น USER จาก context แยก: เมื่อ STAFF เปิดหน้าอื่น จอถูกบัง กดโหลดใหม่แล้วใช้สิทธิ์ USER
  9. จอ 390px และคีย์บอร์ด: หน้าเตือนไม่ล้น focus อยู่ที่ปุ่ม กด Esc และ Tab แล้วกลับไปหน้าเดิมไม่ได้ กด Enter แล้วโหลดใหม่
  10. ใช้งานปกติด้วยบัญชีเดียวสองแท็บ: รับเข้า อัปโหลดรูปวัสดุ ดาวน์โหลดไฟล์ Excel จาก Dashboard และส่งคำขอเบิกได้ รูปแสดงปกติ และไม่มีแท็บใดถูกบัง

ถ้าเจอบั๊กใน logic ให้เพิ่ม test ที่จับบั๊กได้ก่อนแก้ ถ้าเป็นแค่หน้าตา ให้แก้แล้วทดสอบข้อนั้นใหม่

- [ ] **Step 3: ปิดระบบทดสอบ** — ปิดพอร์ต 3001/4300 ตรวจว่าว่าง ลบ script fixture และตรวจ `git status --short`

- [ ] **Step 4: อัปเดตเอกสาร**
  - `CLAUDE.md` ส่วน Auth: header นี้ใช้เทียบ ไม่ได้ให้สิทธิ์ · route ใหม่ที่บันทึกข้อมูลต้องอยู่ใต้ `requireSameSession` · FE ต้องเรียก API ที่บันทึกข้อมูลผ่าน `HttpClient` · วิธีล็อกอินใหม่ต้องแจ้งแท็บอื่นด้วย
  - `implementation-spec-v2.1.md` §4.2: header, กรณีที่ต้องส่ง และ `SESSION_CHANGED`
  - `status.md`: ย้าย D27 ไปส่วนที่ยืนยันแล้ว และเพิ่มงานใน roadmap พร้อมผลทดสอบจริง
  - `handoff.md`: แทนคำเตือนเรื่องสลับบัญชีด้วยพฤติกรรมใหม่ · จำนวน test จริง · ต้องอัปเดต BE/FE พร้อมกันและรีเฟรชทุกแท็บ · การบันทึกด้วย `curl` ต้องส่ง header ที่สร้างจาก `id` และ `role` ใน response ของ login · ใช้ 2 บัญชีต้องแยกเบราว์เซอร์หรือใช้หน้าต่างไม่ระบุตัวตน · D26 ต้องแจ้งแท็บอื่นหลังล็อกอิน

- [ ] **Step 5: ตรวจก่อน commit** — BE `npm test` + `npm run typecheck`, FE `npm test -- --watch=false` + `npx ng build` และ `git diff --check` ต้องผ่านทั้งหมด ถ้าเพิ่ม test ระหว่างทำ ให้บันทึกจำนวนจริง

- [ ] **Step 6: Commit** — stage เฉพาะเอกสารและไฟล์ที่แก้จากการทดสอบ: `git commit -m "docs: record D27 session guard"`

หลัง Task 3 ให้ review ทั้ง branch และแก้ตามวิธีทำที่ผู้ใช้เลือก แล้วสรุปให้ผู้ใช้ว่าต้องเปิด BE/FE ใหม่พร้อมกันและรีเฟรชทุกแท็บ จากนั้นถามเรื่อง merge/push
