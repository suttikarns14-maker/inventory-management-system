import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';
import { createUser, loginAs, seedBasics } from './helpers.js';

// D34: email, phone, staff number and department live on the account, so an ADMIN can fill or fix them later.

const API = '/api/v1';
let fx: Awaited<ReturnType<typeof seedBasics>>;
let web: ReturnType<typeof createApp>; // fresh rate limits for every test
let admin: Awaited<ReturnType<typeof loginAs>>;
beforeEach(async () => {
  fx = await seedBasics();
  web = createApp();
  admin = await loginAs('admin');
});

const base = { fullName: 'ผู้ใช้ user', role: 'USER', isActive: true };
const put = (body: object, id = fx.user.id) => admin.put(`${API}/users/${id}`).send({ ...base, ...body });
const account = (username = 'user') => prisma.user.findUniqueOrThrow({ where: { username } });
const fieldOf = (res: { body: { error: { details?: { field: string }[] } } }) => res.body.error.details?.[0]?.field;
const forgot = (username = 'user') => request(web).post(`${API}/auth/forgot-password`).send({ username });
type Reset = { id: string; status: string; email: string | null; phone: string | null; department: string | null; canIssue: boolean };
const open = async () => (await admin.get(`${API}/password-resets`)).body.data as Reset[];
const form = (extra: object = {}) => ({
  fullName: 'สมหญิง', staffNo: '777', departmentId: fx.main.id, phone: '3456',
  email: 'a@example.com', username: 'somying', password: 'Signup-pass-1', ...extra,
});
const signup = (extra?: object) => request(web).post(`${API}/auth/signup`).send(form(extra));
const approve = async () => {
  const { id } = await prisma.signupRequest.findFirstOrThrow({ where: { status: 'PENDING' } });
  return admin.post(`${API}/signup-requests/${id}/approve`).send({ role: 'USER' });
};

describe('contact details of an account (D34)', () => {
  it('can be filled in later and cleared again', async () => {
    const all = { email: ' User@Example.com ', phone: '3456', staffNo: '0012', departmentId: fx.main.id };
    expect((await put(all)).status).toBe(200);
    expect(await account()).toMatchObject({ ...all, email: 'user@example.com' });
    const listed = (await admin.get(`${API}/users?search=user2`)).body.data[0];
    expect(listed).toMatchObject({ email: null, phone: null, staffNo: null, departmentId: null });
    expect((await put({ email: '', phone: null, staffNo: ' ', departmentId: null })).status).toBe(200);
    expect(await account()).toMatchObject({ email: null, phone: null, staffNo: null, departmentId: null });
  });

  it('stay as they are when an old page does not send them', async () => {
    await put({ email: 'a@b.co', phone: '3456' });
    expect((await put({})).status).toBe(200);
    expect(await account()).toMatchObject({ email: 'a@b.co', phone: '3456' });
  });

  it.each([
    ['email', 'not-an-email'],
    ['phone', 'ab'],
    ['staffNo', 'A-12'],
    ['departmentId', 'nothing'],
  ])('refuses a wrong %s', async (field, value) => {
    const res = await put({ [field]: value });
    expect(res.status).toBe(400);
    expect(fieldOf(res)).toBe(field);
  });

  it('keeps a department that was closed later, but does not take a closed one', async () => {
    await put({ departmentId: fx.main.id });
    await prisma.department.updateMany({ data: { isActive: false } });
    expect((await put({ departmentId: fx.main.id })).status).toBe(200);
    expect(fieldOf(await put({ departmentId: fx.sub.id }))).toBe('departmentId');
  });

  it('may be given when an ADMIN creates the account', async () => {
    const body = { username: 'newbie', fullName: 'ใหม่', role: 'USER', password: 'Newbie-pass-1' };
    expect((await admin.post(`${API}/users`).send({ ...body, email: 'n@example.com', staffNo: '55' })).status).toBe(201);
    expect(await account('newbie')).toMatchObject({ email: 'n@example.com', staffNo: '55', phone: null });
    expect(fieldOf(await admin.post(`${API}/users`).send({ ...body, username: 'other', staffNo: '55' }))).toBe('staffNo');
  });

  it('are copied from the signup on approval', async () => {
    await signup();
    expect((await approve()).status).toBe(200);
    expect(await account('somying')).toMatchObject({ email: 'a@example.com', phone: '3456', staffNo: '777', departmentId: fx.main.id });
  });

  it('a department in use by an account cannot be deleted', async () => {
    await put({ departmentId: fx.sub.id });
    expect((await admin.delete(`${API}/lookups/departments/${fx.sub.id}`)).status).toBe(409);
  });
});

describe('one staff number, one person (D34)', () => {
  it('is refused on a second account and in a signup', async () => {
    await put({ staffNo: '777' });
    const other = await prisma.user.findUniqueOrThrow({ where: { username: 'user2' } });
    const res = await put({ staffNo: '777' }, other.id);
    expect(res.status).toBe(409);
    expect(fieldOf(res)).toBe('staffNo');
    expect((await put({ staffNo: '777' })).status).toBe(200); // its own
    expect(fieldOf(await signup())).toBe('staffNo');
  });

  it('a corrected number frees the wrong one', async () => {
    await signup();
    await approve();
    const { id } = await account('somying');
    expect((await put({ staffNo: '778' }, id)).status).toBe(200);
    expect((await signup({ username: 'real' })).status).toBe(201);
  });

  it('a signup whose number was given to an account meanwhile is not approved', async () => {
    await signup();
    await put({ staffNo: '777' });
    expect((await approve()).status).toBe(409);
    expect(await prisma.user.count({ where: { username: 'somying' } })).toBe(0);
    expect(await prisma.signupRequest.count({ where: { status: 'PENDING' } })).toBe(1);
  });
});

describe('email and reset links (D34)', () => {
  const issue = async () => (await admin.post(`${API}/password-resets/${(await open())[0]!.id}/issue`));

  it('filling in the email makes a waiting request issuable', async () => {
    await forgot();
    expect((await open())[0]).toMatchObject({ email: null, canIssue: false });
    await put({ email: 'user@example.com', phone: '99999', departmentId: fx.main.id });
    expect((await open())[0]).toMatchObject({ email: 'user@example.com', phone: '99999', department: fx.main.name, canIssue: true });
    expect((await issue()).body.data.email).toBe('user@example.com');
  });

  it('changing the email ends the link sent to the old one and puts the request back in line', async () => {
    await put({ email: 'wrong@example.com' });
    await forgot();
    const { token } = (await issue()).body.data as { token: string };
    await put({ email: 'wrong@example.com', phone: '12345' }); // same email: the link stays
    expect((await open()).map((r) => r.status)).toEqual(['ISSUED']);
    await put({ email: 'right@example.com' });
    const res = await request(web).post(`${API}/auth/reset-password`).send({ token, password: 'Fresh-pass-1' });
    expect(res.body.error.code).toBe('RESET_LINK_INVALID');
    expect(await open()).toMatchObject([{ status: 'PENDING', email: 'right@example.com' }]);
    expect((await issue()).status).toBe(200);
  });

  it('records who changed which email, and the record cannot be changed', async () => {
    await put({ email: 'a@example.com' });
    await put({ email: 'a@example.com', phone: '12345' });
    await put({ email: 'b@example.com' });
    const url = `${API}/users/${fx.user.id}/email-logs`;
    const logs = (await admin.get(url)).body.data;
    expect(logs).toMatchObject([
      { oldEmail: 'a@example.com', newEmail: 'b@example.com', changedBy: { fullName: 'ผู้ใช้ admin' } },
      { oldEmail: null, newEmail: 'a@example.com' },
    ]);
    await expect(prisma.userEmailLog.deleteMany()).rejects.toThrow();
    await expect(prisma.userEmailLog.updateMany({ data: { newEmail: 'x' } })).rejects.toThrow();
    expect((await (await loginAs('staff')).get(url)).status).toBe(403);
  });

  it('an ADMIN who changed an email cannot be deleted as unused', async () => {
    const boss = await createUser('boss', 'ADMIN');
    await (await loginAs('boss')).put(`${API}/users/${fx.user.id}`).send({ ...base, email: 'a@example.com' });
    expect((await admin.delete(`${API}/users/${boss.id}`)).status).toBe(409);
  });
});
