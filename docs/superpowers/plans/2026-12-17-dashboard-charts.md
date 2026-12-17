# Dashboard Charts + Date Range Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the table-heavy dashboard and its fiscal-year picker with a chart-first page scoped by a Looker-style date range (default "ทุกปี"), tables opening in dialogs.

**Architecture:** BE gains `withdrawal-trend` and `data-range` and moves `by-department` to `from`/`to`. FE gets pure range/bucket helpers (unit-tested), small SVG chart components under `features/dashboard/charts/`, a date-range picker, and a rewritten dashboard page whose cards open `MatDialog` tables from `<ng-template>`s.

**Tech Stack:** Express 5 + Prisma raw SQL + Zod 4 + Vitest/Supertest · Angular 22 zoneless (signals, OnPush, standalone) + Angular Material/CDK + Vitest.

**Spec:** `docs/superpowers/specs/2026-12-17-dashboard-charts-design.md` (look reference: `.superpowers/brainstorm/1659-1797492516/content/dashboard-v3.html`)

## Global Constraints

- No chart library; SVG/HTML by hand (CLAUDE.md).
- Series colours in this fixed order: `#257de0, #f47230, #00b894, #f2a600, #ee7fac, #008a17`; "อื่น ๆ"/"ไม่ระบุ" bars `#9db3cc`; grid `#e7e7e7`, axis `#c2c2c2`, ink `#191919`, secondary ink `#666666`.
- Bars ≤ 24px thick, 4px rounded data end, square at baseline; 2px gap between stacked segments; text never in series colour.
- Every chart: tooltip on hover **and** keyboard focus; its full data reachable in a dialog table.
- Dates on the wire are `YYYY-MM-DD` Bangkok calendar days, `to` inclusive. Fiscal year (B.E.) starts 1 October.
- User-visible text Thai; code/identifiers English. TypeScript strict, no `any`.
- **No commits** unless the user asks (branch `feat/dashboard-fiscal-year` also holds other uncommitted work).
- Never `ng build` into `frontend/dist` to check a build: use `npx ng build --output-path <scratchpad>`. Deploy order: BE build → restart `vhwp-api` → FE build.

## Review Focus

1. Range with no withdrawals (e.g. a custom future-free empty week) → every chart shows its empty text, no NaN/Infinity in SVG attributes. (Task 2 `buckets([])`, Task 3 `niceTicks(0)`.)
2. "ทุกปี" while the DB has no transactions (`firstDate: null`) → range falls back to today..today, page still renders. (Task 2 `presetRange('all', null, today)`.)
3. Custom range with from > to → "ใช้ช่วงนี้" disabled; BE also rejects `from > to` with 400. (Task 1 test, Task 4 step.)
4. Range edges on Bangkok midnight (a withdrawal at 1 Oct 00:00 +07) land in the right month/quarter/fiscal year. (Task 1 test.)
5. More than 6 categories / 8 departments → folded into one "อื่น ๆ" entry whose value is the sum, colours of the shown ones unchanged. (Task 2 `foldOther`.)

---

### Task 1: Backend endpoints

**Files:**
- Modify: `backend/src/dtos/index.ts`, `backend/src/services/dashboard.service.ts`, `backend/src/controllers/index.ts`, `backend/src/routes/index.ts`
- Test: `backend/test/dashboard.test.ts`
- Docs: `docs/implementation-spec-v2.1.md` §4.3, §6.6, §6.7, §8.6

**Interfaces:**
- Produces (HTTP, all ADMIN/STAFF, USER → 403):
  - `GET /dashboard/withdrawal-trend?from&to` → `{ month: 'YYYY-MM'; quantity: number; count: number }[]`, every month from `from` (default: first transaction's month) to `to` (default today), oldest first, zero-filled. `count` = distinct real withdrawals.
  - `GET /dashboard/data-range` → `{ firstDate: string | null }` (Bangkok date of the oldest `stock_transactions.created_at`).
  - `GET /dashboard/by-department?from&to&days` → as before; `from`/`to` win over `days`.
  - `GET /dashboard/monthly-withdrawals` → no query (fiscalYear removed). `GET /dashboard/fiscal-years` removed.
- Zod: `dateRangeSchema = z.object({ from: dateOnly.optional(), to: dateOnly.optional() }).refine(from <= to, { path: ['to'], message: 'วันที่สิ้นสุดต้องไม่ก่อนวันที่เริ่ม' })`; `byDepartmentSchema = dateRangeSchema` + `days`. Remove `dashboardFiscalYear`, `fiscalYearSchema`.
- Service: `withdrawalTrend(q: { from?: string; to?: string })`, `dataRange()`, `byDepartment(q: { days?: number; from?: string; to?: string })`; delete `fiscalYears`, `fiscalYearRange`, `currentFiscalYear`, `TXN_FISCAL_YEAR` and the `fiscalYear` arg of `monthlyWithdrawals`. Range bounds: `bangkokDayStart(from)` .. `bangkokDayStart(to) + DAY_MS` (exclusive), like `topWithdrawn`.

- [ ] **Step 1: Replace the fiscal-year test** `'shows one fiscal year: …'` with `'trends withdrawals per month within a date range'`: withdrawals at `2024-09-30T16:59:00Z` (qty 1, = 30 Sep 23:59 BKK), `2024-09-30T17:00:00Z` (qty 2, = 1 Oct 00:00 BKK), `2024-11-15T05:00:00Z` (qty 4) and one reversed withdrawal in Oct 2024. Assert:
  - `?from=2024-10-01&to=2024-12-31` → `[{month:'2024-10',quantity:2,count:1},{month:'2024-11',quantity:4,count:1},{month:'2024-12',quantity:0,count:0}]`
  - no query → first row `month: '2024-09'`, last row = current Bangkok month
  - `by-department?from=2024-10-01&to=2024-12-31` → one row `{ id: fx.sub.id, withdrawalCount: 2, quantity: 6 }`
  - `data-range` → `{ firstDate: '2024-09-30' }` … (earliest row; note seedBasics may create receipts "now" — set their `createdAt` too or assert `firstDate <= '2024-09-30'`)
  - `?from=2024-12-01&to=2024-11-01` → 400 `VALIDATION_ERROR`; USER → 403 on `withdrawal-trend` and `data-range`.
- [ ] **Step 2: Run** `cd backend && npx vitest run test/dashboard.test.ts` → the new test FAILS (404 on `withdrawal-trend`).
- [ ] **Step 3: Implement** the schemas, services, controllers (`dashboards.withdrawalTrend`, `dashboards.dataRange`), routes; remove the fiscal-year pieces listed above. Trend SQL groups by `to_char(t.created_at AT TIME ZONE 'Asia/Bangkok','YYYY-MM')` with `SUM(${NET_QTY})` and `COUNT(DISTINCT t.id)`; zero-fill in TS.
- [ ] **Step 4: Run** `npx vitest run test/dashboard.test.ts` → PASS; `npm run typecheck` → no errors; `npm test` → all pass.
- [ ] **Step 5: Update the spec** rows/sections listed above (remove the `fiscal-years` row and `fiscalYear` text added earlier today).

### Task 2: Range and bucket helpers (pure, FE)

**Files:**
- Create: `frontend/src/app/features/dashboard/date-range.ts`, `frontend/src/app/features/dashboard/date-range.spec.ts`
- Create: `frontend/src/app/features/dashboard/chart-data.ts`, `frontend/src/app/features/dashboard/chart-data.spec.ts`

**Interfaces:**
- `type RangePreset = 'all' | 'fy' | 'fy-1' | '12m' | '90d' | '30d' | 'custom'`
- `interface DateRange { from: string; to: string; preset: RangePreset }`
- `const RANGE_PRESETS: { id: Exclude<RangePreset,'custom'>; label: string }[]` labels: `ทุกปี, ปีงบนี้, ปีงบที่แล้ว, 12 เดือนล่าสุด, 90 วันล่าสุด, 30 วันล่าสุด`
- `presetRange(id, firstDate: string | null, today: string): DateRange`
- `thaiDate(date: string): string` → `'1 ต.ค. 2566'`; `rangeLabel(r: DateRange, today: string): string` → preset label, with `' · ปีงบ 2570'` for fy/fy-1
- `interface TrendBucket { key: string; label: string; tick: string; full: string; quantity: number; count: number }`
- `buckets(months: WithdrawalTrend[]): { unit: 'เดือน' | 'ไตรมาส' | 'ปีงบ'; rows: TrendBucket[] }` — ≤ 18 months monthly, ≤ 60 fiscal quarters, else fiscal years
- `niceTicks(max: number, target = 4): number[]` — starts at 0, steps from {1,2,5}×10ⁿ, last ≥ max; `niceTicks(0)` → `[0, 1]`
- `foldOther<T>(rows: T[], keep: number, value: (r: T) => number, other: (sum: number, n: number) => T): T[]`

- [ ] **Step 1: Write failing tests** (vitest, style of `shared/utils/fiscal-year.spec.ts`), `today = '2026-12-17'`:
  - `presetRange('all','2023-10-01',today)` → `{from:'2023-10-01',to:'2026-12-17',preset:'all'}`; `('all',null,today)` → from `'2026-12-17'`
  - `'fy'` → from `'2026-10-01'`; `'fy-1'` → `'2025-10-01'..'2026-09-30'`; `'12m'` → from `'2025-12-18'`; `'90d'` → from `'2026-09-19'`; `'30d'` → from `'2026-11-18'`
  - `thaiDate('2023-10-01')` → `'1 ต.ค. 2566'`
  - `buckets` of 12 months → unit `'เดือน'`, 12 rows; 39 months Oct 2023..Dec 2026 → `'ไตรมาส'`, 13 rows, first `{label:'ไตรมาส 1', tick:'ปีงบ 2567'}`, quantities summed; 61 months → `'ปีงบ'`; `buckets([])` → `rows: []`
  - `niceTicks(231)` → `[0,100,200,300]`; `niceTicks(807)` → `[0,200,400,600,800,1000]`; `niceTicks(0)` → `[0,1]`
  - `foldOther` of 10 rows keep 7 → 8 rows, last value = sum of rows 8–10; 5 rows keep 7 → unchanged
- [ ] **Step 2: Run** `cd frontend && npm test -- --watch=false` → new specs FAIL (missing modules).
- [ ] **Step 3: Implement** both files. Date math on `YYYY-MM-DD` strings via `Date.UTC` (no local time zone). `WithdrawalTrend` type lives in `shared/models/dashboard.ts` (`{ month: string; quantity: number; count: number }`).
- [ ] **Step 4: Run** `npm test -- --watch=false` → all PASS.

### Task 3: SVG chart components

**Files:**
- Create in `frontend/src/app/features/dashboard/charts/`: `chart-tooltip.ts`, `column-chart.ts`, `bar-list.ts`, `donut-chart.ts`, `sparkline.ts`, `charts.scss` (shared tokens), `charts.spec.ts`

**Interfaces:**
- `ChartTooltip` (directive `[appChartTip]="html string"`): shows one fixed-position tooltip on `mouseenter`/`focus`, hides on `mouseleave`/`blur`; host gets `tabindex="0"`.
- `ColumnChart` `<app-column-chart [rows]="TrendBucket[]" unit="ชิ้น" />`: width from `ResizeObserver`, height 250, y ticks from `niceTicks`, value labels only on max bar and last bar, x labels thinned to ≤ 18, `tick` on second line; tooltip `full` + `เบิก n ชิ้น`; empty → `<p class="empty">ไม่มีการเบิกในช่วงนี้</p>`.
- `BarList` `<app-bar-list [rows]="BarRow[]" />` with `interface BarRow { id: string; name: string; total: number; segments: { value: number; color: string }[]; tip: string }` — grid `name | track | value`, bar widths relative to the max `total`, last segment rounded.
- `DonutChart` `<app-donut-chart [slices]="{ name: string; value: number }[]" centerLabel="รวม (บาท)" />` — colours by index from the fixed order, ≤ 6 slices (caller folds), legend rows `name · value · %`.
- `Sparkline` `<app-sparkline [values]="number[]" />` 120×28, line `#9db3cc` 2px, last point dot `#257de0` r=4 with 2px white ring.
- All: `ChangeDetectionStrategy.OnPush`, signal `input.required()`, `role="img"` + `aria-label` on SVGs.

- [ ] **Step 1: Write failing component tests** in `charts.spec.ts` (TestBed, jsdom): `ColumnChart` with 3 rows renders 3 `path.bar` and 2 value labels; with `[]` renders the empty text; `BarList` widest bar has `width: 100%`; `DonutChart` with 2 slices 30/70 renders 2 `path.slice` and legend `30%`/`70%`; no SVG attribute contains `NaN`.
- [ ] **Step 2: Run** `npm test -- --watch=false` → FAIL.
- [ ] **Step 3: Implement** the five components (geometry as in the mockup's `drawTrend`/`drawDonut`/`sparkline` functions).
- [ ] **Step 4: Run** `npm test -- --watch=false` → PASS.

### Task 4: Date range picker

**Files:**
- Create: `frontend/src/app/features/dashboard/date-range-picker.ts` (+ inline template/styles)

**Interfaces:**
- Consumes: Task 2 `RANGE_PRESETS`, `presetRange`, `thaiDate`, `rangeLabel`, `DateRange`.
- `<app-date-range-picker [value]="DateRange" [firstDate]="string | null" (valueChange)="DateRange" />`
- Button: `date_range` icon, line 1 `thaiDate(from) – thaiDate(to)`, line 2 `rangeLabel`, `arrow_drop_down`. Panel via `cdkConnectedOverlay` (backdrop closes, Esc closes): preset rows with `✓` on the selected, then hairline + "กำหนดเอง" two `type="date"` inputs (`min=firstDate`, `max=today`) and "ใช้ช่วงนี้" (disabled when empty or from > to).

- [ ] **Step 1: Implement** the component.
- [ ] **Step 2: Verify** `npx ng build --output-path C:/Users/Suttikarn/AppData/Local/Temp/claude/s/742554978988/scratchpad/fe-check` → "Application bundle generation complete" (checked again in Task 5's browser pass).

### Task 5: Dashboard page rewrite

**Files:**
- Modify: `frontend/src/app/features/dashboard/dashboard-page.ts`, `.html`, `.scss`, `dashboard.service.ts`, `frontend/src/app/shared/models/dashboard.ts`

**Interfaces:**
- Consumes: Tasks 1–4.
- Service: add `withdrawalTrend(r: { from: string; to: string })`, `dataRange()`; `byDepartment(q: { from: string; to: string })`; remove `fiscalYears`, `monthlyWithdrawals`.
- Page state: `range = signal<DateRange>`, initialised to `'all'` once `dataRange()` returns; every range-scoped stream (`trend`, `top`, `departments`, `recent`) `switchMap`s on `range` and keeps its previous value while loading (card gets class `loading` → opacity .45). Remove all fiscal-year code.
- Layout and dialog contents exactly as spec "หน้าตา" items 1–7. Dialogs: `MatDialog.open(templateRef, { width: '860px', maxHeight: '86vh' })`; dialog title + sub-line (`thaiDate(from) – thaiDate(to)` or `ยอด ณ วันนี้`).
- Links to history carry `type=OUT&from&to` (+ `usingDepartmentId`).

- [ ] **Step 1: Implement** service/model changes and the page.
- [ ] **Step 2: Run** `npm test -- --watch=false` → PASS; scratchpad `ng build` → complete with no errors.
- [ ] **Step 3: Browser check** against a non-production BE: start `backend` with `npm run dev` pointed at `inventory_test` (env `DATABASE_URL` for that command only, `PORT` 3200) and FE `ng serve` with a proxy to 3200, or — if that is not possible — say so and check after deploy. Look at: ทุกปี, ปีงบที่แล้ว, 30 วัน, custom; tooltip; every dialog; width 390px.

### Task 6: Deploy and record

- [ ] **Step 1:** `cd backend && npm run build`; restart `vhwp-api` (elevated, user approves UAC); confirm new process start time > build time.
- [ ] **Step 2:** `cd frontend && npm run build`; `curl -sk https://vhwp.vajira.ac.th/` → 200.
- [ ] **Step 3:** Update `docs/handoff.md` (replace the fiscal-year entry of 2026-12-17) and `docs/status.md`.
