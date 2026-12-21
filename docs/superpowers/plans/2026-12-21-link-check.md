# D33 Link Check Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ตรวจว่าลิงก์ร้านค้าเปิดได้และน่าจะเป็นหน้าสินค้า ในหน้าเสนอซื้อและรายละเอียดวัสดุ พร้อมเพิ่มลิงก์ตัวอย่างให้วัสดุ โดยจำกัดความถี่ที่เซิร์ฟเวอร์

**Architecture:** ผลและคิวอยู่ใน `link_checks` (1 แถวต่อลิงก์) ส่วนการเว้นระยะต่อเว็บอยู่ใน `link_hosts` · `link-fetch.ts` เปิดลิงก์อย่างปลอดภัย, `link-classify.ts` ตัดสินผล (pure), `link-check.service.ts` คุมคิวและระยะรอ · FE ใช้ component `link-check` ตัวเดียวทั้งสองหน้า

**Tech Stack:** Node 24 (`node:http`, `node:https`, `node:net`), Express 5, Prisma 7, Zod 4, Vitest + Supertest · Angular 22 zoneless, Material

**Spec:** `docs/superpowers/specs/2026-12-21-link-check-design.md`

## Global Constraints

- ไม่เพิ่ม dependency · TypeScript strict ห้าม `any` · ข้อความผู้ใช้เห็นเป็นไทย โค้ดและ commit เป็นอังกฤษ
- รอซ้ำ: `PRODUCT`/`UNSURE`/`BLOCKED` 24 ชม. · `BROKEN`/`UNREACHABLE` 1 ชม. · เว็บเดียวกันห่าง 60 วินาที · 429 หยุดทั้งเว็บ `max(24 ชม., Retry-After)`
- เปิดลิงก์: `GET` อย่างเดียว, 8 วินาทีรวม redirect, อ่าน ≤ 1,048,576 bytes, redirect ≤ 5, UA `Mozilla/5.0 (compatible; LinkCheck/1.0)`
- test ห้ามออกอินเทอร์เน็ต และใช้ `inventory_test` เท่านั้น · `backend/.env` ชี้ DB จริง ตรวจชื่อ DB ก่อนทุกคำสั่ง Prisma · ห้าม `migrate reset`
- DateTime ใหม่ใช้ `@db.Timestamptz(3)` · ไม่เพิ่ม relation ไป `User`
- commit ใน `feat/link-check` เท่านั้น · ห้าม deploy, merge หรือ push ถ้าผู้ใช้ไม่ได้สั่ง
- ใน Bash ให้ใส่ `export PATH="/c/Program Files/Git/cmd:$PATH"` ก่อนใช้ git

## Review Focus

1. **ชื่อเว็บสาธารณะที่ชี้มา IP ภายใน หรือ redirect เข้า IP ภายใน** → `BLOCKED` และไม่มีการเชื่อมต่อ (Task 2)
2. **ชื่อหน้าเว็บมีอักขระ NUL, ยาวมาก หรือเป็น windows-874** → บันทึกได้ อ่านไทยถูก ไม่ทำให้คิวค้าง (Task 1, 3)
3. **กดปุ่มพร้อมกันหลายคน** → เข้าคิวครั้งเดียว ไม่เปิดลิงก์ซ้ำ (Task 3)
4. **การเข้าคิวล้มเหลวหลังบันทึก** → รายการยังบันทึกสำเร็จ 201 (Task 4)
5. **ADMIN แก้ข้อมูลวัสดุผ่านฟอร์มเดิมที่ไม่มีช่องลิงก์** → ลิงก์ต้องไม่หาย (Task 5)

---

### Task 1: ตัวตัดสินผล

**Files:**
- Create: `backend/src/utils/link-classify.ts`
- Test: `backend/test/link-classify.test.ts`

**Interfaces:**
- Produces:
  - `type LinkResult = 'PRODUCT' | 'UNSURE' | 'BROKEN' | 'UNREACHABLE' | 'BLOCKED'`
  - `type FetchOutcome = { kind: 'response'; status: number; finalUrl: string; contentType: string; body: Uint8Array; retryAfter: string | null } | { kind: 'not-found' | 'unreachable' | 'forbidden' }`
  - `classify(requestedUrl: string, outcome: FetchOutcome): { status: LinkResult; title: string | null }`

- [ ] **Step 1: เตรียม branch** `git switch -c feat/link-check develop` แล้ว commit เอกสารสองไฟล์นี้ `docs: design and plan for link checks (D33)`
- [ ] **Step 2: เขียน test ที่ยังไม่ผ่าน** ใช้ helper `page(html, over?)` ที่คืน outcome `response` 200, `text/html; charset=utf-8`, `finalUrl` = `https://shop.example/p/1`

```ts
const URL1 = 'https://shop.example/p/1';
const ld = (o: unknown) => `<title>Mouse</title><script type="application/ld+json">${JSON.stringify(o)}</script>`;
const statusOf = (o: FetchOutcome) => classify(URL1, o).status;

it.each([
  ['JSON-LD Product', ld({ '@type': 'Product' })],
  ['@type array', ld({ '@type': ['Thing', 'Product'] })],
  ['@graph', ld({ '@graph': [{ '@type': 'BreadcrumbList' }, { '@type': 'ProductGroup' }] })],
  ['og:type', `<meta content="product" property="og:type">`],
  ['one microdata item', `<div itemscope itemtype="https://schema.org/Product">`],
])('PRODUCT: %s', (_n, html) => expect(statusOf(page(html))).toBe('PRODUCT'));

it.each([
  ['no data', '<title>Shop</title>'],
  ['a list of products', ld({ '@type': 'ItemList', itemListElement: [{ item: { '@type': 'Product' } }] })],
  ['two microdata items', '<i itemtype="http://schema.org/Product"></i>'.repeat(2)],
  ['broken JSON-LD', '<script type="application/ld+json">{oops</script>'],
  ['soft 404', '<title>ไม่พบสินค้า</title><meta property="og:type" content="product">'],
])('UNSURE: %s', (_n, html) => expect(statusOf(page(html))).toBe('UNSURE'));

it('home page is never a product page', () =>
  expect(statusOf(page(ld({ '@type': 'Product' }), { finalUrl: 'https://shop.example/' }))).toBe('UNSURE'));
it('a PDF is UNSURE without a title', () =>
  expect(classify(URL1, page('<title>x</title>', { contentType: 'application/pdf' }))).toEqual({ status: 'UNSURE', title: null }));

it.each([[404, 'BROKEN'], [410, 'BROKEN'], [403, 'BLOCKED'], [429, 'BLOCKED'], [400, 'BLOCKED'], [500, 'UNREACHABLE'], [503, 'UNREACHABLE']])(
  'HTTP %i is %s', (status, want) => expect(statusOf(page('', { status: status as number }))).toBe(want));
it.each([['not-found', 'BROKEN'], ['unreachable', 'UNREACHABLE'], ['forbidden', 'BLOCKED']] as const)(
  '%s is %s', (kind, want) => expect(classify(URL1, { kind })).toEqual({ status: want, title: null }));

it('cleans the title', () => {
  const t = (html: string) => classify(URL1, page(html)).title;
  expect(t('<title>\n A &amp; B&#39;s\u0000  &#xE01; </title>')).toBe("A & B's ก");
  expect([...t(`<title>${'😀'.repeat(300)}</title>`)!]).toHaveLength(200);
  expect(t('<title>&#0;&#x110000;x</title>')).toBe('x');
  expect(t('<title> </title>')).toBeNull();
});
it('reads Thai windows-874 from the header or the meta tag', () => {
  const body = Uint8Array.from([...Buffer.from('<meta charset="tis-620"><title>'), 0xa1, ...Buffer.from('</title>')]);
  for (const contentType of ['text/html; charset=windows-874', 'text/html'])
    expect(classify(URL1, page('', { body, contentType })).title).toBe('ก');
});
```

- [ ] **Step 3:** `npx vitest run test/link-classify.test.ts` → FAIL (ไม่มี module)
- [ ] **Step 4: เขียน `classify`** ลำดับ: kind → status code → content type (`text/html`, `application/xhtml+xml`) → soft 404 (`/\b404\b|not found|ไม่พบ/i` กับ title) → path เป็น `/` → หลักฐานสินค้า · charset: header → `<meta charset>` ใน 2,048 bytes แรก → `utf-8`; ชื่อที่ `TextDecoder` ไม่รู้จักใช้ `utf-8` · regex ทุกตัวต้องเป็น linear (หน้าเว็บส่งข้อความอะไรมาก็ได้) · title: ถอด entity (`amp lt gt quot apos nbsp`, เลขฐาน 10/16 ที่ถูกต้อง) แล้วตัด control characters รวมช่องว่าง และตัดที่ 200 code points
- [ ] **Step 5:** รันซ้ำ → PASS · `npm run typecheck` ผ่าน
- [ ] **Step 6: Commit** `feat(api): classify shop pages (D33)`

### Task 2: ตัวเปิดลิงก์ที่ปลอดภัย

**Files:**
- Create: `backend/src/utils/link-fetch.ts`
- Test: `backend/test/link-fetch.test.ts`

**Interfaces:**
- Consumes: `FetchOutcome` (Task 1)
- Produces:
  - `isPublicAddress(ip: string): boolean`
  - `isAllowedUrl(url: URL): boolean` (protocol, port, credentials, ชื่อเว็บ, IP literal)
  - `fetchLink(url: string, opts?: Partial<FetchOptions>): Promise<FetchOutcome>` ไม่ throw
  - `interface FetchOptions { allowUrl: (u: URL) => boolean; allowAddress: (ip: string) => boolean; lookup: typeof import('node:dns').lookup; timeoutMs: number; maxBytes: number }` ค่าเริ่มต้นคือของจริงทั้งหมด

- [ ] **Step 1: เขียน test ที่ยังไม่ผ่าน** (server จริงที่ `127.0.0.1` พอร์ตสุ่ม; test ที่ต้องต่อได้ส่ง `allowUrl`/`allowAddress` เป็น `() => true`)

```ts
it.each(['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1',
  '255.255.255.255', '::1', '::', 'fe80::1', 'fc00::1', '::ffff:10.0.0.1', '64:ff9b::a00:1', '2002:a00:1::', '2001:db8::1', 'junk'])(
  '%s is not public', (ip) => expect(isPublicAddress(ip)).toBe(false));
it.each(['8.8.8.8', '1.1.1.1', '2606:4700::1111'])('%s is public', (ip) => expect(isPublicAddress(ip)).toBe(true));

it.each(['http://localhost/', 'http://a.localhost/', 'http://printer.local/', 'https://vhwp.vajira.ac.th/', 'https://VAJIRA.ac.th./',
  'https://x.nmu.ac.th/', 'http://127.1/', 'http://2130706433/', 'http://0x7f.1/', 'http://[::1]/', 'http://shop.example:8080/',
  'https://u:p@shop.example/', 'ftp://shop.example/', 'http://intranet/'])(
  'refuses %s', (u) => expect(isAllowedUrl(new URL(u))).toBe(false));
it.each(['https://shop.example/a', 'http://shop.example:80/', 'https://notvajira.ac.th.example/'])(
  'allows %s', (u) => expect(isAllowedUrl(new URL(u))).toBe(true));
```

test ที่ใช้ server (ชื่อและสิ่งที่ต้องตรวจ):
  - `a public name that resolves to a private address never connects`: `lookup` ปลอมคืน `127.0.0.1`, ใช้ `allowAddress` จริง → `{ kind: 'forbidden' }` และ server นับ request = 0 · ทำซ้ำกับ lookup ที่คืนทั้ง public และ private → `forbidden`
  - `checks every redirect`: `/a` ส่ง 302 ไป `http://10.0.0.1/` โดย `allowUrl` อนุญาตเฉพาะ host ของ server → `forbidden`
  - `follows a relative redirect`: `/a` → `Location: b` → `finalUrl` ลงท้าย `/b`, status 200
  - `stops after 5 redirects`: วนตัวเอง → `unreachable`, นับ request = 6
  - `stops reading at the limit`: ส่ง body ไม่มีที่สิ้นสุด, `maxBytes: 1000` → `body.length === 1000`
  - `times out before headers`: ไม่ตอบ, `timeoutMs: 200` → `unreachable` ภายใน 1 วินาที
  - `keeps what was read when the body stalls`: ส่ง `<title>x</title>` แล้วค้าง → `response` 200 ที่มีข้อความนั้น
  - `reads compressed pages`: gzip และ br → body ที่คลายแล้ว · gzip ที่คลายแล้วใหญ่กว่า `maxBytes` ถูกตัดที่เพดาน
  - `unknown host`: lookup คืน error `ENOTFOUND` → `not-found` · `EAI_AGAIN` → `unreachable`
  - `sends only GET, no cookie, and the agreed User-Agent`

- [ ] **Step 2:** `npx vitest run test/link-fetch.test.ts` → FAIL
- [ ] **Step 3: เขียน `isPublicAddress`** ด้วย `net.BlockList` · IPv4 ห้าม `0/8 10/8 100.64/10 127/8 169.254/16 172.16/12 192.0.0/24 192.0.2/24 192.168/16 198.18/15 198.51.100/24 203.0.113/24 224/4 240/4` · IPv6 รับเฉพาะ `2000::/3` และห้าม `2001::/23 2001:db8::/32 2002::/16` · ห้ามทุก address ใน `os.networkInterfaces()`
- [ ] **Step 4: เขียน `isAllowedUrl`** ตัดจุดท้ายชื่อเว็บก่อนเทียบ, ชื่อที่ไม่มีจุดเลยไม่อนุญาต, IP literal ผ่าน `isPublicAddress` (ตัด `[]` ออกก่อน)
- [ ] **Step 5: เขียน `fetchLink`** ใช้ `http.request`/`https.request` พร้อม `lookup` ที่ห่อ `opts.lookup` และปฏิเสธถ้า **มี address ใดไม่ผ่าน** (รองรับ callback ทั้ง `all: true` และ `false` เพราะ Node 24 เรียกแบบ `all`) · `agent: false` · ห้ามใช้ `fetch()` เพราะกำหนด `lookup` ไม่ได้ · ใช้ `AbortSignal.timeout` ตัวเดียวทั้ง redirect · `Accept-Encoding: gzip, br` คลายผ่าน `node:zlib` และนับเพดานหลังคลาย · ทำลาย response เมื่อครบเพดาน
- [ ] **Step 6:** รันซ้ำ → PASS · typecheck ผ่าน
- [ ] **Step 7: Commit** `feat(api): fetch shop links without reaching internal hosts (D33)`

### Task 3: ตาราง คิว และระยะรอ

**Files:**
- Modify: `backend/prisma/schema.prisma` (`Material.shopUrl String? @map("shop_url")` + 1 enum + 2 model)
- Create: `backend/prisma/migrations/20261221170000_link_checks/migration.sql`
- Create: `backend/src/services/link-check.service.ts`
- Modify: `backend/src/server.ts`, `backend/test/helpers.ts:14` (เพิ่ม `link_checks, link_hosts` ใน `TRUNCATE`)
- Test: `backend/test/link-check.test.ts`

**Interfaces:**
- Consumes: `classify`, `fetchLink`, `FetchOutcome`
- Produces:
  - `interface LinkCheckView { status: LinkCheckStatus; title: string | null; checkedAt: Date | null; nextCheckAt: Date | null }`
  - `linkViews(urls: string[]): Promise<Map<string, LinkCheckView>>` key = ลิงก์ที่ส่งเข้ามา
  - `linkView(url: string): Promise<LinkCheckView | null>`
  - `requestCheck(url: string, now?: Date): Promise<LinkCheckView>` throw `AppError(429, 'TOO_MANY_REQUESTS', ...)` ถ้ายังไม่ครบเวลา
  - `queueAfterSave(url: string): Promise<void>` ไม่ throw
  - `processNext(fetcher?: (url: string) => Promise<FetchOutcome>, now?: () => Date): Promise<boolean>` คืน `true` ถ้าประมวลผลไป 1 รายการ
  - `startLinkWorker(): () => Promise<void>` คืนฟังก์ชันหยุดที่รองานปัจจุบัน

```prisma
enum LinkCheckStatus {
  PENDING
  PRODUCT
  UNSURE
  BROKEN
  UNREACHABLE
  BLOCKED
}

/// D33: latest result per shop link, shared by every record that uses it. PENDING = in the queue.
model LinkCheck {
  urlHash     String          @id @map("url_hash")
  url         String
  host        String
  status      LinkCheckStatus @default(PENDING)
  title       String?
  requestedAt DateTime        @default(now()) @map("requested_at") @db.Timestamptz(3)
  checkedAt   DateTime?       @map("checked_at") @db.Timestamptz(3)
  nextCheckAt DateTime?       @map("next_check_at") @db.Timestamptz(3)

  @@index([status, requestedAt])
  @@map("link_checks")
}

/// D33: spacing between requests to one site.
model LinkHost {
  host          String    @id
  lastRequestAt DateTime? @map("last_request_at") @db.Timestamptz(3)
  pausedUntil   DateTime? @map("paused_until") @db.Timestamptz(3)

  @@map("link_hosts")
}
```

- [ ] **Step 1: schema + migration** เขียน `migration.sql` เป็น `CREATE TYPE`, `CREATE TABLE` x2, index และ `ALTER TABLE "materials" ADD COLUMN "shop_url" TEXT` เท่านั้น · `npx prisma generate` · ให้ `test/global-setup.ts` นำ migration ลง `inventory_test` (ตรวจในไฟล์ว่าทำจริง) · **ยังไม่แตะ DB จริงและ sandbox**
- [ ] **Step 2: เขียน test ที่ยังไม่ผ่าน** ใช้ fetcher ปลอมที่นับครั้ง และส่ง `now` เอง (T0 = `2026-12-21T03:00:00Z`)

  - `checks a new link once and stores the result`: `requestCheck` → `PENDING`; `processNext` → `true`; view = `PRODUCT` + title, `nextCheckAt` = T0+24h; `processNext` อีกครั้ง → `false`, fetcher ถูกเรียก 1 ครั้ง
  - `waits by result`: `it.each([['PRODUCT',24],['UNSURE',24],['BLOCKED',24],['BROKEN',1],['UNREACHABLE',1]])` ก่อนครบ 1 ms → reject `{ status: 429, code: 'TOO_MANY_REQUESTS' }`; ครบพอดี → `PENDING`
  - `the same link shares one cooldown`: `https://a.example/x` กับ `https://A.example:443/x#top` → 1 แถว
  - `ten clicks at once queue it once`: `Promise.all` 10 ครั้งทั้งตอนไม่มีแถวและตอนครบเวลาแล้ว → สำเร็จทั้งหมด, fetcher 1 ครั้ง
  - `leaves a minute between links of one site`: `a.example/1`, `www.a.example/2`, `b.example/1` ที่ T0 → ประมวลผลได้ `a/1` และ `b/1`; T0+59s → `false`; T0+60s → `a/2`
  - `429 pauses the whole site`: ลิงก์แรกได้ 429 ไม่มี `Retry-After` → ลิงก์อื่นในคิวของเว็บเดียวกันเป็น `BLOCKED` โดยไม่เรียก fetcher และ `nextCheckAt` = T0+24h; ลิงก์ใหม่ของเว็บนั้นระหว่างพักได้ `BLOCKED` ทันที · `Retry-After: 172800` → 48 ชม. · รูปแบบวันที่ HTTP ใช้ได้ · `Retry-After: 5` หรือข้อความมั่ว → 24 ชม. · ค่าใหญ่เกินจริงตัดที่ 30 วัน
  - `a crashing fetcher does not block the queue`: fetcher throw → `UNREACHABLE`
  - `a link of 1000 Thai characters can be stored`
  - `queueAfterSave ignores a cooldown and never throws`: ยังไม่ครบเวลา → ผลเดิมคงอยู่; `vi.spyOn(prisma.linkCheck, 'createMany').mockRejectedValueOnce(...)` → resolve

- [ ] **Step 3:** `npx vitest run test/link-check.test.ts` → FAIL
- [ ] **Step 4: เขียน service** `requestCheck`: `createMany({ skipDuplicates: true })` แล้วถ้ามีแถวเดิมให้ `updateMany where { urlHash, status: { not: 'PENDING' }, nextCheckAt: { lte: now } }`; `count = 0` และแถวเป็น `PENDING` → คืนแถวนั้น, ไม่ใช่ `PENDING` → 429 ข้อความ `เพิ่งตรวจลิงก์นี้ไป ตรวจได้อีกครั้ง <วันที่ เวลา Asia/Bangkok>` · ชื่อหน้าเดิมให้คงไว้จนมีผลใหม่ · `processNext`: บันทึก `lastRequestAt` ก่อนเรียก fetcher และนับ `nextCheckAt` จากเวลาที่ตรวจเสร็จ
- [ ] **Step 5: worker** `setTimeout` ต่อรอบ 3,000 ms หลังรอบก่อนเสร็จ (ไม่ซ้อนกัน) และ `unref()` · error ของ DB ให้ `console.error` เฉพาะข้อความแล้วทำต่อ · เริ่มใน `server.ts` หลัง `listen` และหยุดใน `shutdown` ก่อน `$disconnect` · ห้ามเรียกจาก `app.ts`
- [ ] **Step 6:** รันซ้ำ → PASS · typecheck ผ่าน
- [ ] **Step 7: Commit** `feat(api): link check queue with cooldowns (D33)`

### Task 4: API ของรายการเสนอซื้อ

**Files:**
- Modify: `backend/src/services/proposal.service.ts`, `backend/src/controllers/index.ts:367`, `backend/src/routes/index.ts`
- Test: `backend/test/proposals.test.ts`

**Interfaces:**
- Consumes: `linkViews`, `linkView`, `requestCheck`, `queueAfterSave`
- Produces: `linkCheck: LinkCheckView | null` ในแถวของ list, get, create และ update · service `proposalLinkCheck(id)`, `checkProposalLink(id)` · `GET`/`POST /purchase-proposals/:id/link-check` (staff, POST ตอบ 202)

- [ ] **Step 1: เขียน test ที่ยังไม่ผ่าน** ใน `describe('link check (D33)')`

  - `saving queues the link`: POST → 201 และ `linkCheck.status === 'PENDING'`; list และ get ได้ค่าเดียวกัน
  - `editing queues only a changed link`: ตั้งผลเป็น `PRODUCT` ที่ครบเวลาแล้ว · PUT เปลี่ยนแค่ราคา → ยัง `PRODUCT` · PUT เปลี่ยน `shopUrl` → `PENDING`
  - `a queue failure does not fail the save`: mock `prisma.linkCheck.createMany` ให้ reject → 201 และมีแถวใน DB
  - `the button`: รายการเดิมที่ไม่มีผล → GET `null`; POST → 202 `PENDING`; ตั้งผล `UNSURE` ที่ยังไม่ครบเวลา → 429 `TOO_MANY_REQUESTS`; รายการที่อนุมัติแล้วก็กดได้
  - `USER gets 403, deleted or unknown gets 404` ทั้ง GET และ POST

- [ ] **Step 2:** รัน `test/proposals.test.ts` → FAIL
- [ ] **Step 3: แก้ service** เรียก `queueAfterSave` หลัง `$transaction` commit เท่านั้น และเฉพาะเมื่อ `shopUrl` เปลี่ยน · list เรียก `linkViews` ครั้งเดียวต่อหน้า (ไม่ใช่ต่อแถว)
- [ ] **Step 4:** รัน `test/proposals.test.ts` และ `test/session-guard.test.ts` พร้อมกันคนละ DB (ดู Task 7 Step 1) → PASS
- [ ] **Step 5: Commit** `feat(api): check proposal links (D33)`

### Task 5: ลิงก์ตัวอย่างของวัสดุ (API)

**Files:**
- Modify: `backend/src/dtos/index.ts` (แยก `shopUrl` จาก `proposalFields` เป็น const ใช้ร่วม + `shopLinkSchema = z.object({ shopUrl: shopUrl.nullable() })`), `backend/src/services/material.service.ts`, `backend/src/controllers/index.ts:108`, `backend/src/routes/index.ts`
- Test: `backend/test/material-link.test.ts`

**Interfaces:**
- Produces: `setShopLink(id, shopUrl: string | null): Promise<{ shopUrl: string | null; linkCheck: LinkCheckView | null }>`, `materialLinkCheck(id)`, `checkMaterialLink(id)` · route ตามสเปก §7 · `shopUrl` ในทุก response ของวัสดุ, `linkCheck` เฉพาะ `GET /materials/:id`

- [ ] **Step 1: เขียน test ที่ยังไม่ผ่าน**

  - `staff sets, changes and removes the link`: PUT → 200 `{ shopUrl, linkCheck: { status: 'PENDING' } }`; `null` → ทั้งสองค่า `null`
  - `refuses unsafe or missing links`: `javascript:alert(1)`, `ftp://x.example`, `''`, ไม่มี key, ยาว 1001 → 400 field `shopUrl`
  - `USER reads but cannot write or check`: GET วัสดุและ GET link-check → 200; PUT และ POST → 403
  - `no link`: GET link-check → `null`; POST → 404 · วัสดุที่ไม่มีจริง → 404 ทั้งสาม route
  - `saving the same link again does not queue it again`
  - `the edit form keeps the link`: ADMIN `PUT /materials/:id` ด้วย body เดิมที่ไม่มี `shopUrl` → ลิงก์ยังอยู่
  - `deleting and restoring a material keeps the link` (`DELETE /materials/:id` แล้ว `POST /deletion-logs/:id/restore`)
  - `a material and a proposal with the same link share the result`

- [ ] **Step 2:** `npx vitest run test/material-link.test.ts` → FAIL
- [ ] **Step 3: เขียนโค้ด** ตาม Interfaces · ห้ามเพิ่ม `shopUrl` ใน `materialFields`
- [ ] **Step 4:** รันไฟล์นี้ + `proposals`, `deletion`, `auth-materials` แยก DB พร้อมกัน → PASS
- [ ] **Step 5: Commit** `feat(api): example shop link on materials (D33)`

### Task 6: หน้าเว็บ

**Files:**
- Create: `frontend/src/app/shared/models/link-check.ts`, `frontend/src/app/shared/services/link-check.service.ts`, `frontend/src/app/shared/components/link-check.ts` + `link-check.spec.ts`, `frontend/src/app/features/materials/shop-link-card.ts` + `shop-link-card.spec.ts`
- Modify: `shared/models/proposal.ts`, `shared/models/material.ts`, `features/materials/material.service.ts`, `features/materials/material-detail-page.ts`, `features/proposals/proposals-page.{ts,html,scss}`, `shared/components/role-help.ts`

**Interfaces:**
- Consumes: API จาก Task 4, 5
- Produces:
  - `interface LinkCheck { status: LinkCheckStatus; title: string | null; checkedAt: string | null; nextCheckAt: string | null }` และ `LINK_CHECK_LABELS` ตามข้อความในสเปก §5 (สีจาก class `badge-*` เดิม + ไอคอน ไม่ใช้ emoji)
  - `type LinkOwner = { kind: 'purchase-proposals' | 'materials'; id: string }` · `LinkCheckService.get(owner)`, `.request(owner)`
  - `<app-link-check [owner] [check] [canCheck] />`
  - `<app-shop-link-card [material] [canEdit] (changed) />` โดย `changed` ส่ง `{ shopUrl, linkCheck }`
  - `MaterialService.setShopLink(id, shopUrl: string | null)`

- [ ] **Step 1: เขียน test ที่ยังไม่ผ่าน** (`HttpTestingController` + fake timers)

  `link-check.spec.ts`: แสดงข้อความถูกทั้ง 6 status และ "ยังไม่เคยตรวจ" เมื่อ `null` · `nextCheckAt` อยู่ในอนาคต → ปุ่ม disabled และมี "ตรวจได้อีกครั้ง"; ถึงเวลาแล้วปุ่มกดได้โดยไม่ต้องโหลดหน้าใหม่ · `canCheck=false` → ไม่มีปุ่ม · กดปุ่ม → POST 1 ครั้งและปุ่ม disabled ระหว่างรอ · 429 → แจ้งเตือนแล้ว GET ผลล่าสุด · `PENDING` → GET ทุก 5 วินาที หยุดเมื่อได้ผล, หยุดเมื่อครบ 2 นาทีพร้อม "ยังอยู่ในคิว กลับมาดูภายหลังได้", หยุดเมื่อ destroy · `<b>` ใน title แสดงเป็นข้อความ

  `shop-link-card.spec.ts`: มีลิงก์ → `<a>` มี `target="_blank"`, `rel="noopener noreferrer"` และหมายเหตุตรงกับสเปก §2 ทุกตัวอักษร · ไม่มีลิงก์ + `canEdit=false` → ไม่แสดงการ์ด · ไม่มีลิงก์ + `canEdit=true` → ช่องกรอกพร้อมหมายเหตุ · `javascript:` → ไม่ส่ง request · error จาก server ขึ้นใต้ช่อง

- [ ] **Step 2:** `npm test -- --watch=false` → test ใหม่ FAIL
- [ ] **Step 3: เขียน component และการ์ด** · polling ใช้ RxJS `timer` + `takeUntilDestroyed` · วันที่ใช้ `DatePipe` รูปแบบเดียวกับหน้าอื่น · ลบลิงก์ถามยืนยันแบบเดียวกับลบรูป
- [ ] **Step 4: ต่อเข้าหน้า** เสนอซื้อ: ใต้ปุ่มเปิดร้านในคอลัมน์ "ร้านค้า" · รายละเอียดวัสดุ: การ์ดถัดจาก `section.overview` โดยใช้ `canManageImage` · `role-help.ts`: "เพิ่มวัสดุ / ใส่รูป" → "เพิ่มวัสดุ / ใส่รูป / ลิงก์ร้าน" และข้อความ STAFF "ใส่รูป" → "ใส่รูปและลิงก์ร้าน"
- [ ] **Step 5:** `npm test -- --watch=false` และ `npx ng build` (รันพร้อมกันได้) → ผ่านทั้งคู่
- [ ] **Step 6: Commit** `feat(web): link status and example shop link (D33)`

### Task 7: ตรวจทั้งระบบและเอกสาร

**Files:**
- Modify: `CLAUDE.md` (domain, roles, business rule), `docs/status.md` (D33), `docs/implementation-spec-v2.1.md` §4.3, `docs/handoff.md`

- [ ] **Step 1: test BE ทั้งหมด** แบ่ง 4 ชุดพร้อมกัน แต่ละชุดใช้ DB ทดสอบชั่วคราวของตัวเองผ่าน `TEST_DATABASE_URL` (`time-migration` ต้องอยู่กับ `inventory_test`) → ผ่านทุกข้อ (เดิม 225 + ข้อใหม่) แล้วลบเฉพาะ DB ชั่วคราวที่สร้างเอง
- [ ] **Step 2: ลองในเบราว์เซอร์** กับ DB ทดสอบ (BE 3001, FE 4300 ตาม handoff §5) ที่จอ 1280px และ 390px: เพิ่มรายการเสนอซื้อ, เห็นผลหลังตรวจ, ปุ่มเป็นสีเทา, ใส่/ลบลิงก์วัสดุ, ล็อกอินเป็น USER · ไม่มี scroll แนวนอนของหน้า
- [ ] **Step 3: ลองกับร้านจริง** script ชั่วคราวเรียก `fetchLink` + `classify` กับหน้าสินค้า 1 หน้าต่อร้าน (Advice, JIB, BaNANA, OfficeMate, Shopee, Lazada) และลิงก์ 404 อีก 1 ลิงก์ รวม 7 ครั้ง ต่างเว็บกันจึงรันพร้อมกันได้ · บันทึกผลในสเปก §10 · ถ้าร้านไหนได้ 🟡/⚪ ให้รายงานตามจริง ห้ามปรับเพื่อหลบการบล็อก
- [ ] **Step 4: เอกสาร** ใส่กติกาใน `CLAUDE.md`: ห้ามเปิดลิงก์จากผู้ใช้โดยไม่ผ่าน `fetchLink`, ระยะรอทั้งหมด, worker เริ่มจาก `server.ts` เท่านั้น, BE 1 process ต่อ DB
- [ ] **Step 5: Commit** `docs: record link checks (D33)` แล้วรายงานผลให้ผู้ใช้และรอคำสั่ง merge/deploy

**ตอน deploy (เมื่อผู้ใช้สั่งเท่านั้น):** สำรอง `inventory_db` และ `inventory_sandbox` → `migrate deploy` ทั้งสอง DB → build BE/FE/sandbox → restart `vhwp-api` และ `vhwp-sandbox-api` → ตรวจว่าเพิ่มลิงก์ใน sandbox แล้วได้ผล · BE รุ่นเก่าใช้กับ DB ที่ migrate แล้วได้ จึงย้อนกลับได้โดยไม่ต้องแก้ DB
