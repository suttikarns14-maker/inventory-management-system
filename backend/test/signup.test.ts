import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';
import { loginAs, seedBasics } from './helpers.js';

// D31: people sign up themselves; the account exists only once an ADMIN approves.

const API = '/api/v1';
const PASS = 'Signup-pass-1';
let fx: Awaited<ReturnType<typeof seedBasics>>;
let web: ReturnType<typeof createApp>; // fresh rate limits for every test
beforeEach(async () => {
  fx = await seedBasics();
  web = createApp();
});

const form = (extra: object = {}) => ({
  fullName: 'สมหญิง ใจดี',
  staffNo: '01234',
  departmentId: fx.main.id,
  phone: '3456 ต่อ 12',
  email: 'Somying@Example.com',
  username: 'somying',
  password: PASS,
  ...extra,
});
const signup = (extra?: object) => request(web).post(`${API}/auth/signup`).send(form(extra));
const login = (username = 'somying', password = PASS) =>
  request(web).post(`${API}/auth/login`).send({ username, password });
const newest = () => prisma.signupRequest.findFirstOrThrow({ orderBy: { createdAt: 'desc' } });
const fieldOf = (res: { body: { error: { details?: { field: string }[] } } }) => res.body.error.details?.[0]?.field;

describe('signing up (D31)', () => {
  it('saves a pending request, not an account, and ignores role and status', async () => {
    const res = await signup({ role: 'ADMIN', status: 'APPROVED' });
    expect(res.status).toBe(201);
    expect(res.body.data).toBeNull();
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(await newest()).toMatchObject({ status: 'PENDING', role: null, staffNo: '01234', email: 'somying@example.com' });
    expect(await prisma.user.count({ where: { username: 'somying' } })).toBe(0);
    const options = (await (await loginAs('staff')).get(`${API}/users/options`)).body.data as { username: string }[];
    expect(options.some((u) => u.username === 'somying')).toBe(false);
  });

  it('checks every field', async () => {
    const bad: [string, unknown][] = [
      ['fullName', ' '],
      ['staffNo', 'พวช. 12'],
      ['staffNo', 'A-1234'],
      ['staffNo', '๑๒๓๔'],
      ['staffNo', ''],
      ['departmentId', 'nope'],
      ['phone', 'โทร'],
      ['email', 'not-an-email'],
      ['username', 'มี เว้นวรรค'],
      ['password', 'password'],
    ];
    for (const [field, value] of bad) {
      const res = await signup({ [field]: value });
      expect(res.status, field).toBe(400);
      expect(fieldOf(res)).toBe(field);
    }
    await prisma.department.update({ where: { id: fx.sub.id }, data: { isActive: false } });
    expect(fieldOf(await signup({ departmentId: fx.sub.id }))).toBe('departmentId');
    expect(await prisma.signupRequest.count()).toBe(0);
  });

  it('refuses a username (in any letter case) or staff number already in use', async () => {
    const account = await signup({ username: 'ADMIN' });
    expect(account.status).toBe(409);
    expect(fieldOf(account)).toBe('username');
    expect((await signup()).status).toBe(201);
    expect(fieldOf(await signup({ username: 'SomYing', staffNo: '5678' }))).toBe('username');
    expect(fieldOf(await signup({ username: 'other', staffNo: ' 01234 ' }))).toBe('staffNo');
  });

  it('keeps only one of two identical requests sent together', async () => {
    const statuses = (await Promise.all([signup(), signup()])).map((r) => r.status).sort();
    expect(statuses).toEqual([201, 409]);
    expect(await prisma.signupRequest.count()).toBe(1);
  });

  it('lists only the names of active departments without a session', async () => {
    await prisma.department.update({ where: { id: fx.sub.id }, data: { isActive: false } });
    const res = await request(web).get(`${API}/auth/signup-options`);
    expect(res.body.data).toEqual({ departments: [{ id: fx.main.id, name: fx.main.name }] });
  });

  it('allows 20 tries an hour', async () => {
    for (let i = 0; i < 20; i++) expect((await signup({ email: '' })).status).toBe(400);
    expect((await signup()).status).toBe(429);
  });
});

describe('deciding (D31)', () => {
  it('is for ADMIN only', async () => {
    await signup();
    const { id } = await newest();
    const staff = await loginAs('staff');
    expect((await staff.get(`${API}/signup-requests`)).status).toBe(403);
    expect((await staff.post(`${API}/signup-requests/${id}/approve`).send({ role: 'ADMIN' })).status).toBe(403);
    expect((await staff.post(`${API}/signup-requests/${id}/reject`).send({ reason: 'x' })).status).toBe(403);
    expect((await request(web).get(`${API}/signup-requests`)).status).toBe(401);
  });

  it('login explains the wait only to someone who knows the password', async () => {
    await signup();
    const wait = await login('SOMYING');
    expect(wait.status).toBe(403);
    expect(wait.body.error.code).toBe('SIGNUP_PENDING');
    expect(wait.headers['set-cookie']).toBeUndefined();
    expect((await login('somying', 'Wrong-pass-1')).body.error.code).toBe('INVALID_CREDENTIALS');
    // Checking back often is not guessing.
    for (let i = 0; i < 6; i++) expect((await login()).status).toBe(403);
  });

  it('approval creates the account with the chosen role', async () => {
    await signup();
    const { id } = await newest();
    const admin = await loginAs('admin');
    const list = await admin.get(`${API}/signup-requests?status=PENDING`);
    expect(list.body.meta.total).toBe(1);
    expect(list.body.data[0]).toMatchObject({ id, staffNo: '01234', department: { name: fx.main.name } });
    expect(JSON.stringify(list.body)).not.toMatch(/passwordHash|\$2/);

    expect((await admin.post(`${API}/signup-requests/${id}/approve`).send({})).status).toBe(400);
    const done = await admin.post(`${API}/signup-requests/${id}/approve`).send({ role: 'STAFF' });
    expect(done.status).toBe(200);
    expect(done.body.data).toMatchObject({ status: 'APPROVED', role: 'STAFF', decidedBy: { fullName: 'ผู้ใช้ admin' } });
    expect(done.body.data.decidedAt).toBeTruthy();
    const session = await login();
    expect(session.status).toBe(200);
    expect(session.body.data).toMatchObject({ username: 'somying', fullName: 'สมหญิง ใจดี', role: 'STAFF' });
    // The hash lives on the account only.
    const saved = await prisma.signupRequest.findUniqueOrThrow({ where: { id }, omit: { passwordHash: false } });
    expect(saved.passwordHash).toBeNull();

    expect((await admin.get(`${API}/signup-requests?status=PENDING`)).body.meta.total).toBe(0);
    expect((await admin.get(`${API}/signup-requests?status=DECIDED`)).body.meta.total).toBe(1);
    expect(fieldOf(await signup({ username: 'again' }))).toBe('staffNo');
  });

  it('rejection needs a reason, shows it at login, and allows signing up again', async () => {
    await signup();
    const { id } = await newest();
    const admin = await loginAs('admin');
    expect((await admin.post(`${API}/signup-requests/${id}/reject`).send({ reason: ' ' })).status).toBe(400);
    expect((await admin.post(`${API}/signup-requests/${id}/reject`).send({ reason: 'เลขไม่ตรงกับชื่อ' })).status).toBe(200);
    const refused = await login();
    expect(refused.status).toBe(403);
    expect(refused.body.error.code).toBe('SIGNUP_REJECTED');
    expect(refused.body.error.message).toContain('เลขไม่ตรงกับชื่อ');

    expect((await signup()).status).toBe(201);
    expect((await login()).body.error.code).toBe('SIGNUP_PENDING');
  });

  it('decides once, even when two admins click together', async () => {
    await signup();
    const { id } = await newest();
    const admin = await loginAs('admin');
    const results = await Promise.all([
      admin.post(`${API}/signup-requests/${id}/approve`).send({ role: 'USER' }),
      admin.post(`${API}/signup-requests/${id}/reject`).send({ reason: 'x' }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(results.find((r) => r.status === 409)!.body.error.code).toBe('REQUEST_NOT_PENDING');
    const { status } = await newest();
    expect(await prisma.user.count({ where: { username: 'somying' } })).toBe(status === 'APPROVED' ? 1 : 0);
    expect((await admin.post(`${API}/signup-requests/nope/reject`).send({ reason: 'x' })).status).toBe(404);
  });

  it('keeps the request pending when the username was taken meanwhile', async () => {
    await signup();
    const { id } = await newest();
    const admin = await loginAs('admin');
    const body = { username: 'Somying', fullName: 'อื่น', role: 'USER', password: PASS };
    expect(fieldOf(await admin.post(`${API}/users`).send(body))).toBe('username');
    await prisma.user.create({ data: { username: 'Somying', fullName: 'อื่น', passwordHash: 'x' } });
    const res = await admin.post(`${API}/signup-requests/${id}/approve`).send({ role: 'USER' });
    expect(res.status).toBe(409);
    expect((await newest()).status).toBe('PENDING');
  });

  it('a department named in a request cannot be deleted', async () => {
    await signup();
    const res = await (await loginAs('admin')).delete(`${API}/lookups/departments/${fx.main.id}`);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('IN_USE');
  });
});
