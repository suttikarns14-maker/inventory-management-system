import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma.js';
import { app, createUser, depts, loginAs, PASSWORD, seedBasics, SIG } from './helpers.js';

// D32: ADMIN may delete an account that no record names.

const USERS = '/api/v1/users';
let fx: Awaited<ReturnType<typeof seedBasics>>;
let admin: Awaited<ReturnType<typeof loginAs>>;
beforeEach(async () => {
  fx = await seedBasics();
  admin = await loginAs('admin');
});
const idOf = async (username: string) => (await prisma.user.findFirstOrThrow({ where: { username } })).id;
const deletable = async (username: string) =>
  ((await admin.get(`${USERS}?limit=100`)).body.data as { username: string; deletable: boolean }[]).find(
    (u) => u.username === username,
  )!.deletable;
const refused = async (id: string) => {
  const res = await admin.delete(`${USERS}/${id}`);
  expect(res.status).toBe(409);
  expect(res.body.error.code).toBe('IN_USE');
  expect(await prisma.user.count({ where: { id } })).toBe(1);
};
const ask = async (as: string, extra: object = {}) => {
  const res = await (await loginAs(as))
    .post('/api/v1/inventory/requests')
    .send({ ...depts, signature: SIG, items: [{ materialId: fx.paper.id, quantity: 1 }], ...extra });
  expect(res.status).toBe(201);
};

describe('deleting unused accounts (D32)', () => {
  it('deletes, logs who did it, and ends the session', async () => {
    const id = await idOf('user2');
    const agent = await loginAs('user2'); // logging in is not a record
    expect(await deletable('user2')).toBe(true);
    expect((await admin.delete(`${USERS}/${id}`)).status).toBe(200);
    expect(await prisma.user.count({ where: { id } })).toBe(0);
    expect((await agent.get('/api/v1/auth/me')).status).toBe(401);
    const login = await request(app).post('/api/v1/auth/login').send({ username: 'user2', password: PASSWORD });
    expect(login.body.error.code).toBe('INVALID_CREDENTIALS');
    const log = await prisma.userDeletionLog.findFirstOrThrow();
    expect(log).toMatchObject({ userId: id, username: 'user2', role: 'USER', deletedById: await idOf('admin') });
    await expect(prisma.userDeletionLog.delete({ where: { id: log.id } })).rejects.toThrow('append-only');
    expect((await admin.delete(`${USERS}/${id}`)).status).toBe(404);
  });

  it('also works for a deactivated account, but never your own, and only for ADMIN', async () => {
    const gone = await createUser('gone', 'ADMIN', false);
    expect((await (await loginAs('staff')).delete(`${USERS}/${gone.id}`)).status).toBe(403);
    expect((await admin.delete(`${USERS}/${gone.id}`)).status).toBe(200);
    expect(await deletable('admin')).toBe(false);
    expect((await admin.delete(`${USERS}/${await idOf('admin')}`)).status).toBe(400);
  });

  it('refuses the sender of a request', async () => {
    await ask('user');
    expect(await deletable('user')).toBe(false);
    await refused(fx.user.id);
  });

  it('refuses someone who was only named as the requester', async () => {
    await ask('staff', { requesterId: fx.user.id, requesterName: undefined, signedByProxy: true });
    expect(await prisma.withdrawalRequest.count({ where: { requesterId: fx.user.id } })).toBe(1);
    expect(await deletable('user')).toBe(false);
    await refused(fx.user.id);
  });

  it('refuses an account that a deleted material would need to be restored', async () => {
    await ask('user');
    const { code } = await prisma.material.findUniqueOrThrow({ where: { id: fx.paper.id } });
    const del = await admin.delete(`/api/v1/materials/${fx.paper.id}`).send({ confirmCode: code, reason: 'ทดสอบ' });
    expect(del.status).toBe(200);
    expect(await prisma.withdrawalRequest.count()).toBe(0);
    expect(await deletable('user')).toBe(false);
    await refused(fx.user.id);
  });

  it('keeps the signup in the history and frees the username and staff number', async () => {
    const form = {
      fullName: 'สมหญิง', staffNo: '777', departmentId: fx.main.id, phone: '3456',
      email: 'a@example.com', username: 'somying', password: 'Signup-pass-1',
    };
    const signup = () => request(app).post('/api/v1/auth/signup').send(form);
    expect((await signup()).status).toBe(201);
    const { id } = await prisma.signupRequest.findFirstOrThrow();
    expect((await admin.post(`/api/v1/signup-requests/${id}/approve`).send({ role: 'USER' })).status).toBe(200);
    expect((await signup()).status).toBe(409);
    expect((await admin.delete(`${USERS}/${await idOf('somying')}`)).status).toBe(200);
    const [row] = (await admin.get('/api/v1/signup-requests?status=DECIDED')).body.data;
    expect(row).toMatchObject({ id, status: 'APPROVED' });
    expect(row.accountDeletedAt).toBeTruthy();
    expect((await signup()).status).toBe(201);
  });

  // A new link to users must also be added to UNUSED in user.service.ts, then here.
  it('knows every column that names an account', async () => {
    const links = await prisma.$queryRaw<{ link: string }[]>`
      SELECT c.conrelid::regclass || '.' || a.attname AS link FROM pg_constraint c
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
      WHERE c.contype = 'f' AND c.confrelid = 'users'::regclass`;
    expect(links.map((l) => l.link).sort()).toEqual([
      'deletion_logs.deleted_by_id',
      'deletion_restores.restored_by_id',
      'material_images.updated_by_id',
      'password_reset_requests.closed_by_id',
      'password_reset_requests.issued_by_id',
      'password_reset_requests.user_id', // not in UNUSED: deleted with the account (D34)
      'purchase_proposal_decisions.decided_by_id',
      'purchase_proposal_logs.user_id',
      'purchase_proposals.created_by_id',
      'signup_requests.decided_by_id',
      'signup_requests.user_id', // not in UNUSED: how the account was made
      'stock_transactions.created_by_id',
      'stock_transactions.requester_id',
      'unit_moves.moved_by_id',
      'user_deletion_logs.deleted_by_id',
      'user_email_logs.changed_by_id',
      'withdrawal_requests.created_by_id',
      'withdrawal_requests.decided_by_id',
      'withdrawal_requests.received_by_id',
      'withdrawal_requests.requester_id',
    ]);
  });
});
