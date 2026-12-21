import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import type { Role } from '../src/generated/prisma/client.js';
import { prisma } from '../src/lib/prisma.js';
import { recoverableAdmins, recoverAdmin } from '../src/services/admin-recovery.service.js';
import { createUser, loginAs, PASSWORD, seedBasics } from './helpers.js';

// D34: someone who forgot their password asks for a link; an ADMIN issues it and mails it.

const API = '/api/v1';
const RESETS = `${API}/password-resets`;
const NEW = 'Fresh-pass-1';
const HOUR = 3_600_000;

let fx: Awaited<ReturnType<typeof seedBasics>>;
let web: ReturnType<typeof createApp>; // fresh rate limits for every test
let admin: Awaited<ReturnType<typeof loginAs>>;
beforeEach(async () => {
  fx = await seedBasics();
  web = createApp();
  admin = await loginAs('admin');
  await signedUp('somying');
});

/** An account that came from a signup, so it has an email. */
async function signedUp(username: string, role: Role = 'USER') {
  const user = await createUser(username, role);
  await prisma.signupRequest.create({
    data: {
      username, fullName: user.fullName, staffNo: username, phone: '3456', email: `${username}@example.com`,
      departmentId: fx.main.id, status: 'APPROVED', userId: user.id,
    },
  });
  return user;
}

const forgot = (username = 'somying') => request(web).post(`${API}/auth/forgot-password`).send({ username });
const reset = (token: string, password = NEW) => request(web).post(`${API}/auth/reset-password`).send({ token, password });
const login = (username: string, password: string) => request(web).post(`${API}/auth/login`).send({ username, password });
const open = async () => (await admin.get(RESETS)).body.data as { id: string; email: string | null; status: string; user: { username: string } }[];
const issue = (id: string) => admin.post(`${RESETS}/${id}/issue`);
const rows = () => prisma.passwordResetRequest.findMany({ orderBy: { requestedAt: 'asc' } });

/** Asks, and has the admin issue the link. */
async function link(username = 'somying') {
  await forgot(username);
  const { id } = (await open()).find((r) => r.user.username === username)!;
  const res = await issue(id);
  expect(res.status).toBe(200);
  return res.body.data as { token: string; email: string; expiresAt: string };
}

describe('asking for a link (D34)', () => {
  it('answers the same whether the account exists, is closed, or does not exist', async () => {
    await createUser('closed', 'USER', false);
    const answers = [await forgot(), await forgot('closed'), await forgot('nobody')];
    for (const res of answers) {
      expect(res.status).toBe(200);
      expect(res.body).toEqual(answers[0]!.body);
    }
    expect((await open()).map((r) => r.user.username)).toEqual(['somying']);
  });

  it('keeps one open request per account, also when asked twice at once', async () => {
    await Promise.all([forgot(), forgot('SOMYING'), forgot()]);
    expect(await rows()).toHaveLength(1);
  });

  it('asking again while a link is out keeps the link and shows the request again', async () => {
    const { token } = await link();
    const waiting = async () => (await admin.get(`${RESETS}?status=WAITING`)).body.meta.total as number;
    expect(await waiting()).toBe(0);
    await prisma.passwordResetRequest.updateMany({ data: { issuedAt: new Date(Date.now() - HOUR) } });
    await forgot();
    const [row] = await rows();
    expect(row!.requestedAt.getTime()).toBeGreaterThan(row!.issuedAt!.getTime());
    expect(await waiting()).toBe(1);
    expect((await reset(token)).status).toBe(200);
  });

  it('limits how often one address may ask', async () => {
    for (let i = 0; i < 10; i++) expect((await forgot('nobody')).status).toBe(200);
    expect((await forgot()).status).toBe(429);
  });
});

describe('issuing (D34)', () => {
  it('shows who asks with the email from the signup', async () => {
    await forgot();
    expect((await open())[0]).toMatchObject({
      status: 'PENDING', email: 'somying@example.com', phone: '3456', department: fx.main.name, canIssue: true,
      user: { username: 'somying' },
    });
  });

  it('gives the token once and stores only its hash, address, issuer and a 48 hour limit', async () => {
    const { token, email, expiresAt } = await link();
    expect(token.length).toBeGreaterThanOrEqual(43);
    expect(email).toBe('somying@example.com');
    const [row] = await rows();
    const adminId = (await prisma.user.findUniqueOrThrow({ where: { username: 'admin' } })).id;
    expect(row).toMatchObject({ status: 'ISSUED', sentTo: email, issuedById: adminId });
    expect(row!.expiresAt!.getTime() - row!.issuedAt!.getTime()).toBe(48 * HOUR);
    expect(row!.expiresAt!.toISOString()).toBe(expiresAt);
    expect(JSON.stringify([row, (await admin.get(RESETS)).body])).not.toContain(token);
    expect(JSON.stringify((await admin.get(RESETS)).body)).not.toMatch(/tokenHash/);
  });

  it('a new link ends the old one and both stay on record', async () => {
    const first = await link();
    const second = (await issue((await open())[0]!.id)).body.data as { token: string };
    expect((await reset(first.token)).status).toBe(400);
    expect((await reset(second.token)).status).toBe(200);
    expect((await rows()).map((r) => r.status).sort()).toEqual(['CANCELLED', 'USED']);
    const history = (await admin.get(`${RESETS}?status=CLOSED`)).body.data as { status: string }[];
    expect(history).toHaveLength(2);
    expect(await open()).toEqual([]);
  });

  it('is refused for an ADMIN account, an account without an email and a closed account', async () => {
    await signedUp('boss', 'ADMIN');
    for (const name of ['boss', 'user', 'somying']) await forgot(name);
    await prisma.user.update({ where: { username: 'somying' }, data: { isActive: false } });
    const list = (await admin.get(RESETS)).body.data as { id: string; canIssue: boolean }[];
    expect(list).toHaveLength(3);
    for (const { id, canIssue } of list) {
      expect(canIssue).toBe(false);
      expect((await issue(id)).status).toBe(400);
    }
  });

  it('only ADMIN may list, issue or reject', async () => {
    await forgot();
    const { id } = (await rows())[0]!;
    for (const name of ['staff', 'user']) {
      const agent = await loginAs(name);
      expect((await agent.get(RESETS)).status).toBe(403);
      expect((await agent.post(`${RESETS}/${id}/issue`)).status).toBe(403);
      expect((await agent.post(`${RESETS}/${id}/reject`)).status).toBe(403);
    }
  });

  it('rejecting ends the request and any link already sent', async () => {
    const { token } = await link();
    const { id } = (await open())[0]!;
    expect((await admin.post(`${RESETS}/${id}/reject`)).status).toBe(200);
    expect((await reset(token)).status).toBe(400);
    expect((await issue(id)).status).toBe(409);
    expect((await admin.post(`${RESETS}/${id}/reject`)).status).toBe(409);
    expect((await issue('nothing')).status).toBe(404);
    expect((await rows())[0]!.closedById).toBeTruthy();
  });
});

describe('using the link (D34)', () => {
  it('sets the password once', async () => {
    const { token } = await link();
    const res = await reset(token);
    expect(res.status).toBe(200);
    expect(res.headers['set-cookie']).toBeUndefined();
    expect((await login('somying', PASSWORD)).status).toBe(401);
    expect((await login('somying', NEW)).status).toBe(200);
    const again = await reset(token, 'Another-pass-1');
    expect(again.status).toBe(400);
    expect(again.body.error.code).toBe('RESET_LINK_INVALID');
  });

  it('two at once: only one gets through', async () => {
    const { token } = await link();
    const statuses = (await Promise.all([reset(token, 'First-pass-1'), reset(token, 'Second-pass-1')])).map((r) => r.status);
    expect(statuses.sort()).toEqual([200, 400]);
  });

  it('a weak password is refused and does not use up the link', async () => {
    const { token } = await link();
    const res = await reset(token, 'weak');
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect((await reset(token)).status).toBe(200);
  });

  it.each([
    ['expired', () => prisma.passwordResetRequest.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } })],
    ['for a closed account', () => prisma.user.update({ where: { username: 'somying' }, data: { isActive: false } })],
    ['for someone who became ADMIN', () => prisma.user.update({ where: { username: 'somying' }, data: { role: 'ADMIN' } })],
  ])('is refused when %s, with one and the same answer', async (_what, change) => {
    const { token } = await link();
    await change();
    const res = await reset(token);
    expect(res.status).toBe(400);
    expect(res.body).toEqual((await reset('x'.repeat(43))).body);
  });

  it('stops guessing after 5 wrong links', async () => {
    for (let i = 0; i < 5; i++) expect((await reset(`wrong-${i}`)).status).toBe(400);
    expect((await reset('wrong')).status).toBe(429);
  });
});

describe('sessions end when the password changes (D34)', () => {
  const me = (agent: Awaited<ReturnType<typeof loginAs>>) => agent.get(`${API}/auth/me`);
  const idOf = async (username: string) => (await prisma.user.findUniqueOrThrow({ where: { username } })).id;

  it('by the link', async () => {
    const elsewhere = await loginAs('somying');
    const { token } = await link();
    expect((await me(elsewhere)).status).toBe(200);
    await reset(token);
    expect((await me(elsewhere)).status).toBe(401);
  });

  it('by an ADMIN, which also closes an open link', async () => {
    const elsewhere = await loginAs('somying');
    const { token } = await link();
    const body = { currentPassword: PASSWORD, password: NEW };
    expect((await admin.put(`${API}/users/${await idOf('somying')}/password`).send(body)).status).toBe(200);
    expect((await me(elsewhere)).status).toBe(401);
    expect((await reset(token)).status).toBe(400);
    expect(await open()).toEqual([]);
  });

  it('by its owner, who stays signed in here only', async () => {
    const [here, elsewhere] = [await loginAs('somying'), await loginAs('somying')];
    const body = { currentPassword: PASSWORD, password: NEW };
    expect((await here.put(`${API}/auth/password`).send(body)).status).toBe(200);
    expect((await me(here)).status).toBe(200);
    expect((await me(elsewhere)).status).toBe(401);
  });

  it('an ADMIN who sets their own password in the user list stays signed in', async () => {
    const body = { currentPassword: PASSWORD, password: NEW };
    expect((await admin.put(`${API}/users/${await idOf('admin')}/password`).send(body)).status).toBe(200);
    expect((await me(admin)).status).toBe(200);
  });

  it('a session from before this version still works until the password changes', async () => {
    const id = await idOf('somying');
    const cookie = `ims_session=${jwt.sign({ sub: id }, env.JWT_SECRET, { expiresIn: '1h' })}`;
    const old = () => request(web).get(`${API}/auth/me`).set('Cookie', cookie);
    const res = await old();
    expect(res.status).toBe(200);
    expect(res.body.data).not.toHaveProperty('sessionVersion');
    await reset((await link()).token);
    expect((await old()).status).toBe(401);
  });

  it('never shows the session number', async () => {
    const res = await login('somying', PASSWORD);
    expect(res.body.data).not.toHaveProperty('sessionVersion');
    expect(res.body.data).not.toHaveProperty('passwordHash');
    expect(JSON.stringify((await admin.get(`${API}/users`)).body)).not.toContain('sessionVersion');
  });
});

describe('unused accounts (D32)', () => {
  it('can be deleted with their requests', async () => {
    await forgot();
    const { id } = await prisma.user.findUniqueOrThrow({ where: { username: 'somying' } });
    expect((await admin.delete(`${API}/users/${id}`)).status).toBe(200);
    expect(await rows()).toEqual([]);
  });

  it('an ADMIN who issued a link cannot', async () => {
    await createUser('boss', 'ADMIN');
    const boss = await loginAs('boss');
    await forgot();
    await boss.post(`${RESETS}/${(await rows())[0]!.id}/issue`);
    const { id } = await prisma.user.findUniqueOrThrow({ where: { username: 'boss' } });
    expect((await admin.delete(`${API}/users/${id}`)).status).toBe(409);
  });
});

describe('recovery on the server when every ADMIN forgot (D34)', () => {
  it('lists only ADMIN accounts, closed ones too', async () => {
    await createUser('old-admin', 'ADMIN', false);
    expect((await recoverableAdmins()).map((u) => u.username).sort()).toEqual(['admin', 'old-admin']);
  });

  it('gives a working temporary password, opens the account and ends its sessions', async () => {
    const { id } = await createUser('old-admin', 'ADMIN', false);
    const temporary = await recoverAdmin(id);
    const { passwordHash } = await prisma.user.findUniqueOrThrow({ where: { id }, omit: { passwordHash: false } });
    expect(await bcrypt.compare(temporary, passwordHash)).toBe(true);
    expect((await login('old-admin', temporary)).status).toBe(200);

    const adminId = (await prisma.user.findUniqueOrThrow({ where: { username: 'admin' } })).id;
    await recoverAdmin(adminId);
    expect((await admin.get(`${API}/auth/me`)).status).toBe(401);
  });

  it('refuses any other account', async () => {
    await expect(recoverAdmin(fx.user.id)).rejects.toThrow();
    expect((await login('user', PASSWORD)).status).toBe(200);
  });
});
