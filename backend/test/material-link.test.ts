import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../src/lib/prisma.js';
import { processNext } from '../src/services/link-check.service.js';
import { loginAs, seedBasics } from './helpers.js';

// D33: an example web shop on a material, checked like the links of purchase proposals.

const API = '/api/v1/materials';
const LINK = 'https://shop.example/paper';
const JPEG_URL = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]).toString('base64');
const body = async (url: string) => ({
  kind: 'response' as const,
  status: 200,
  finalUrl: url,
  contentType: 'text/html',
  body: new Uint8Array(Buffer.from('<title>A4</title>')),
  complete: true,
  retryAfter: null,
});

let fx: Awaited<ReturnType<typeof seedBasics>>;
let url: string;
beforeEach(async () => {
  fx = await seedBasics();
  url = `${API}/${fx.paper.id}`;
});

describe('example shop link of a material (D33)', () => {
  it('staff sets, changes and removes the link', async () => {
    const staff = await loginAs('staff');
    expect((await staff.get(url)).body.data).toMatchObject({ shopUrl: null, linkCheck: null });

    const set = await staff.put(`${url}/shop-link`).send({ shopUrl: LINK });
    expect(set.status).toBe(200);
    expect(set.body.data).toEqual({ shopUrl: LINK, linkCheck: { status: 'PENDING', title: null, checkedAt: null, nextCheckAt: null } });
    expect((await staff.get(url)).body.data).toMatchObject({ shopUrl: LINK, linkCheck: { status: 'PENDING' } });

    expect((await staff.put(`${url}/shop-link`).send({ shopUrl: `${LINK}/2` })).body.data.shopUrl).toBe(`${LINK}/2`);
    expect((await staff.put(`${url}/shop-link`).send({ shopUrl: null })).body.data).toEqual({ shopUrl: null, linkCheck: null });
    expect((await staff.get(url)).body.data).toMatchObject({ shopUrl: null, linkCheck: null });
  });

  it('refuses unsafe or missing links', async () => {
    const staff = await loginAs('staff');
    for (const shopUrl of ['javascript:alert(1)', 'ftp://x.example', '', 'shop.example', undefined, LINK + 'x'.repeat(1000)]) {
      const res = await staff.put(`${url}/shop-link`).send({ shopUrl });
      expect(res.status, String(shopUrl)).toBe(400);
      expect(res.body.error.details[0].field).toBe('shopUrl');
    }
    expect((await staff.get(url)).body.data.shopUrl).toBeNull();
  });

  it('USER reads but cannot write or check', async () => {
    await (await loginAs('staff')).put(`${url}/shop-link`).send({ shopUrl: LINK });
    const user = await loginAs('user');
    expect((await user.get(url)).body.data.shopUrl).toBe(LINK);
    expect((await user.get(`${url}/link-check`)).body.data.status).toBe('PENDING');
    expect((await user.put(`${url}/shop-link`).send({ shopUrl: null })).status).toBe(403);
    expect((await user.post(`${url}/link-check`)).status).toBe(403);
  });

  it('no link, or no such material', async () => {
    const staff = await loginAs('staff');
    const none = await staff.get(`${url}/link-check`);
    expect([none.status, none.body.data]).toEqual([200, null]);
    expect((await staff.post(`${url}/link-check`)).status).toBe(404);
    expect((await staff.get(`${API}/x/link-check`)).status).toBe(404);
    expect((await staff.post(`${API}/x/link-check`)).status).toBe(404);
    expect((await staff.put(`${API}/x/shop-link`).send({ shopUrl: LINK })).status).toBe(404);
  });

  it('saving the same link again does not queue it again; the button works once its wait is over', async () => {
    const staff = await loginAs('staff');
    await staff.put(`${url}/shop-link`).send({ shopUrl: LINK });
    await processNext(body);
    const past = new Date(Date.now() - 1000);
    expect((await staff.post(`${url}/link-check`)).body.error.code).toBe('TOO_MANY_REQUESTS');
    await prisma.linkCheck.updateMany({ data: { nextCheckAt: past } });
    expect((await staff.put(`${url}/shop-link`).send({ shopUrl: LINK })).body.data.linkCheck).toMatchObject({ status: 'UNSURE', title: 'A4' });
    const res = await staff.post(`${url}/link-check`);
    expect(res.status).toBe(202);
    expect(res.body.data.status).toBe('PENDING');
  });

  it('a link whose check cannot be read is still saved', async () => {
    const staff = await loginAs('staff');
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const broken = vi.spyOn(prisma.linkCheck, 'findMany').mockRejectedValue(new Error('db down'));
    try {
      const res = await staff.put(`${url}/shop-link`).send({ shopUrl: LINK });
      expect([res.status, res.body.data]).toEqual([200, { shopUrl: LINK, linkCheck: null }]);
    } finally {
      broken.mockRestore();
      log.mockRestore();
    }
  });

  it('the edit form, which has no link field, keeps the link', async () => {
    const admin = await loginAs('admin');
    await admin.put(`${url}/shop-link`).send({ shopUrl: LINK });
    const { code, name, unit, minStock, categoryId } = fx.paper;
    const edited = await admin.put(url).send({ code, name: `${name} ใหม่`, unit, minStock, categoryId, brand: null, model: null, storageLocationId: null });
    expect(edited.status).toBe(200);
    expect((await admin.get(url)).body.data).toMatchObject({ name: `${name} ใหม่`, shopUrl: LINK });
  });

  it('deleting and restoring a material keeps the link', async () => {
    const admin = await loginAs('admin');
    await admin.put(`${url}/shop-link`).send({ shopUrl: LINK });
    const log = await admin.delete(url).send({ confirmCode: fx.paper.code, reason: 'ทดสอบ' });
    expect(log.status).toBe(200);
    expect((await admin.post(`/api/v1/deletion-logs/${log.body.data.id}/restore`).send({ reason: 'ลบผิด' })).status).toBe(200);
    expect((await admin.get(url)).body.data.shopUrl).toBe(LINK);
  });

  it('a material and a proposal with the same link share the result', async () => {
    const staff = await loginAs('staff');
    await staff.put(`${url}/shop-link`).send({ shopUrl: LINK });
    await processNext(body);
    const res = await staff
      .post('/api/v1/purchase-proposals')
      .send({ fiscalYear: 2571, proposerName: 'ก', name: 'ข', shopUrl: LINK, purpose: 'ค', image: JPEG_URL });
    expect(res.status).toBe(201);
    expect(res.body.data.linkCheck).toMatchObject({ status: 'UNSURE', title: 'A4' });
  });
});
