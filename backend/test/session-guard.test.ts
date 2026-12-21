import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../src/lib/prisma.js';
import { requireAuth, requireSameSession } from '../src/middlewares/auth.middleware.js';
import { errorHandler } from '../src/middlewares/error.middleware.js';
import { apiRouter } from '../src/routes/index.js';
import { app, depts, loginAs, PASSWORD, seedBasics, SIG, stockOf } from './helpers.js';

// D27: a page says which account and role it shows; the server refuses when the session differs.

let fx: Awaited<ReturnType<typeof seedBasics>>;
beforeEach(async () => {
  fx = await seedBasics();
});

const API = '/api/v1';
const REQ = `${API}/inventory/requests`;
const H = 'X-Session-User';

/** Logs in without the default header, like a page from before D27. */
async function raw(username: string) {
  const agent = request.agent(app);
  expect((await agent.post(`${API}/auth/login`).send({ username, password: PASSWORD })).status).toBe(200);
  return agent;
}
const account = (username: string) => prisma.user.findUniqueOrThrow({ where: { username } });
const refused = (res: { status: number; body: { error?: { code: string } } }, what = '') => {
  expect(res.status, what).toBe(409);
  expect(res.body.error?.code, what).toBe('SESSION_CHANGED');
};

/** Too big for the socket buffers: replying before reading it all resets the connection. */
const BIG = Buffer.alloc(10_000_000, 0xff);

type Layer = { route?: { path: string; methods: Record<string, boolean> }; handle: { stack?: unknown } };

describe('session guard (D27)', () => {
  it('refuses reads and writes for another account or role', async () => {
    const [admin, staff] = [await account('admin'), await account('staff')];
    const agent = await raw('staff');
    for (const header of [`${admin.id}:STAFF`, `${staff.id}:ADMIN`, 'abc']) {
      refused(await agent.get(`${API}/materials`).set(H, header), header);
      refused(await agent.post(REQ).set(H, header).send({}), header);
    }
    expect((await agent.get(`${API}/materials`).set(H, `${staff.id}:STAFF`)).status).toBe(200);
  });

  // Photos and the Excel download link cannot send a header.
  it('reads still work without the header', async () => {
    const agent = await raw('staff');
    expect((await agent.get(`${API}/materials`)).status).toBe(200);
    expect((await agent.head(`${API}/materials`)).status).toBe(200);
  });

  it('every write route refuses a missing header', async () => {
    const open = ['/auth/login', '/auth/logout', '/auth/signup', '/auth/forgot-password', '/auth/reset-password'];
    const writes = (apiRouter() as unknown as { stack: Layer[] }).stack
      .flatMap(({ route }) => (route ? Object.keys(route.methods).map((method) => ({ method, path: route.path })) : []))
      .filter(({ method, path }) => !['get', 'head'].includes(method) && !open.includes(path));
    expect(writes.length).toBeGreaterThan(30); // the walk really found the routes
    const agent = await raw('admin');
    for (const { method, path } of writes) {
      const what = `${method} ${path}`;
      // r.all() would also answer writes, but this walk cannot call it.
      expect(['post', 'put', 'patch', 'delete'], what).toContain(method);
      const url = API + path.replace(/:\w+/g, 'x');
      refused(await agent[method as 'post' | 'put' | 'patch' | 'delete'](url), what);
    }
  });

  // The walk above cannot see inside these, so a new one must be added here on purpose.
  it('has no sub-router or extra handler that could skip the guard', () => {
    const api = (apiRouter() as unknown as { stack: Layer[] }).stack;
    expect(api.filter((l) => !l.route).map((l) => l.handle)).toEqual([requireAuth, requireSameSession]);
    const top = (app as unknown as { router: { stack: Layer[] } }).router.stack;
    expect(top.filter((l) => l.handle.stack && !l.route)).toHaveLength(1); // only /api/v1
    expect(top.flatMap((l) => (l.route ? Object.keys(l.route.methods) : []))).toEqual(['get']); // only /api/health
  });

  it('saves nothing when the account differs', async () => {
    const staff = await loginAs('staff');
    const items = [{ materialId: fx.paper.id, quantity: 2 }];
    const proxy = { ...depts, signedByProxy: true, signature: SIG, items };
    const toReceive = (await staff.post(REQ).send(proxy)).body.data.id as string;
    const admin = await loginAs('admin');
    expect((await admin.post(`${REQ}/${toReceive}/approve`).send({ signature: SIG, items })).status).toBe(200);
    const pending = (await staff.post(REQ).send(proxy)).body.data.id as string;

    const state = async () => ({
      stock: await stockOf(fx.paper.id),
      transactions: await prisma.stockTransaction.count(),
      requests: await prisma.withdrawalRequest.findMany({ include: { items: true }, orderBy: { requestNo: 'asc' } }),
    });
    const before = await state();
    expect(before.requests).toHaveLength(2);

    const header = `${(await account('staff')).id}:STAFF`; // an old STAFF tab, but the cookie is now admin's
    refused(await admin.post(REQ).set(H, header).send(proxy), 'create');
    refused(await admin.post(`${REQ}/${pending}/approve`).set(H, header).send({ signature: SIG, items }), 'approve');
    refused(await admin.post(`${REQ}/${toReceive}/receive`).set(H, header).send({ signature: SIG }), 'receive');
    refused(await admin.post(`${API}/inventory/transactions`).set(H, header).send({ type: 'IN', items }), 'IN');
    expect(await state()).toEqual(before);
  });

  it('a role change is reported before the missing permission', async () => {
    const staff = await loginAs('staff');
    const { id } = await prisma.user.update({ where: { username: 'staff' }, data: { role: 'USER' } });
    refused(await staff.post(`${API}/units/moves`).send({}));
    const res = await staff.post(`${API}/units/moves`).set(H, `${id}:USER`).send({});
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('the header never grants permission', async () => {
    const admin = await account('admin');
    const user = await loginAs('user');
    const create = () => user.post(`${API}/categories`);
    refused(await create().set(H, `${admin.id}:ADMIN`).send({ name: 'ใหม่' }));
    refused(await create().set(H, `${fx.user.id}:ADMIN`).send({ name: 'ใหม่' }));
    expect((await create().send({ name: 'ใหม่' })).status).toBe(403);
    expect(await prisma.category.count({ where: { name: 'ใหม่' } })).toBe(0);
  });

  it('me and logout ignore the header', async () => {
    const agent = await loginAs('staff');
    expect((await agent.get(`${API}/auth/me`).set(H, 'abc')).status).toBe(200);
    expect((await agent.post(`${API}/auth/logout`).set(H, 'abc')).status).toBe(200);
    expect((await agent.get(`${API}/auth/me`)).status).toBe(401);
  });

  it('no session or a deactivated account is still a 401', async () => {
    const anonymous = () => request(app).post(`${API}/categories`);
    expect((await anonymous().send({ name: 'x' })).status).toBe(401);
    expect((await anonymous().set(H, `${fx.user.id}:USER`).send({ name: 'x' })).status).toBe(401);
    const user = await loginAs('user');
    await prisma.user.update({ where: { id: fx.user.id }, data: { isActive: false } });
    expect((await user.post(REQ).send({})).status).toBe(401);
  });

  it('refuses a large upload and stores nothing', async () => {
    const staff = await loginAs('staff');
    const res = await staff
      .put(`${API}/materials/${fx.paper.id}/image`)
      .set(H, `${(await account('admin')).id}:ADMIN`)
      .set('Content-Type', 'image/jpeg')
      .send(BIG);
    refused(res);
    expect(await prisma.materialImage.count()).toBe(0);
  });

  it('a large upload without a session still gets its 401', async () => {
    const res = await request(app)
      .put(`${API}/materials/${fx.paper.id}/image`)
      .set('Content-Type', 'image/jpeg')
      .send(BIG);
    expect(res.status).toBe(401);
  });
});

describe('error replies', () => {
  it('an error after the reply has started closes the connection instead of crashing the API', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const late = express();
    late.get('/', (_req, res) => {
      res.write('half');
      throw new Error('late');
    });
    late.use(errorHandler);
    await expect(request(late).get('/').timeout(2000)).rejects.toMatchObject({ code: 'ECONNRESET' });
    log.mockRestore();
  });
});
