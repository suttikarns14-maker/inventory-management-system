# Member Signup Implementation Plan

**Goal:** Self-service signup from the login page that works only after an ADMIN approves.

**Architecture:** New `signup_requests` table; approval creates the `users` row in one DB transaction. Login falls back to the newest request with that username only to explain "pending"/"rejected".

**Tech Stack:** Express 5, Prisma 7, Zod 4, Angular 22, Material.

**Spec:** `docs/superpowers/specs/2026-12-21-member-signup-design.md`

## Global Constraints
- UI text Thai, code English; no new dependencies; mock API is not updated.
- New DateTime columns use `@db.Timestamptz(3)`; status changes are conditional (`updateMany` + `count`).
- Only `POST /auth/signup` and `GET /auth/signup-options` are public; decisions sit below `requireSameSession`.

## Review Focus
- Username taken by ADMIN between signup and approval: approval gets 409, request stays pending.
- Two admins deciding at once: one wins, the other gets 409 `REQUEST_NOT_PENDING`.
- Reapplying after rejection: login must reflect the newest request.
- `role`/`status` sent in the signup body: ignored.
- Deleting a department used by a request: 409 `IN_USE`, not a 500.

### Task 1: Back-end
**Files:** `schema.prisma`, migration `20261221120000_signup_requests`, `dtos/index.ts`, `services/signup.service.ts` (new), `user.service.ts`, `lookup.service.ts`, controllers, routes, rate limiter; test `test/signup.test.ts`, `test/session-guard.test.ts`.
**Produces:** `GET /auth/signup-options` → `{ departments: {id,name}[] }`; `POST /auth/signup` → 201 `null`; `GET /signup-requests?status=PENDING|DECIDED&page&limit`; `POST /signup-requests/:id/approve {role}`; `POST /signup-requests/:id/reject {reason}`.
- [ ] Write failing tests (spec rules + Review Focus), see them fail, implement, all back-end tests pass, commit.

### Task 2: Front-end
**Files:** `shared/models/signup.ts`, `shared/services/signup.service.ts`, `features/auth/signup-page.ts`, `features/settings/signup-requests.ts`, `features/settings/signup-approve-dialog.ts`, login page link, users page tabs, shell badge, routes; test `features/auth/signup-page.spec.ts`.
**Consumes:** the Task 1 endpoints.
- [ ] Write failing test (mismatched passwords block; payload; server field error; success panel), implement, tests + build pass, commit.

### Task 3: Browser check on the test DB and docs
- [ ] Sign up → login says pending → approve → login works; reject → reason shown; 390px width.
- [ ] Update CLAUDE.md, spec v2.1, status.md, handoff.md; commit.
