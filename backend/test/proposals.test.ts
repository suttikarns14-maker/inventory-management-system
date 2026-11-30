import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma.js';
import { loginAs, seedBasics } from './helpers.js';

// D24: purchase proposals for a coming fiscal year.

const URL = '/api/v1/purchase-proposals';
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]);
const JPEG_URL = 'data:image/jpeg;base64,' + JPEG.toString('base64');
const PNG_URL = 'data:image/png;base64,' + Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString('base64');
const body = {
  fiscalYear: 2571,
  proposerName: 'สมชาย ใจดี',
  name: 'เมาส์ไร้สาย',
  brand: 'Logitech',
  model: 'M190',
  estimatedUnitPrice: 350,
  shopUrl: 'https://shop.example/ของ?id=1',
  image: JPEG_URL,
};
const fields = (res: { body: { error?: { details?: { field: string }[] } } }) =>
  (res.body.error?.details ?? []).map((d) => d.field);

beforeEach(async () => {
  await seedBasics();
});

describe('create', () => {
  it('staff creates a pending proposal; the response has no image bytes', async () => {
    const staff = await loginAs('staff');
    const res = await staff.post(URL).send(body);
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ status: 'PENDING', name: 'เมาส์ไร้สาย', estimatedUnitPrice: '350', lastReason: null });
    expect(typeof res.body.data.imageUpdatedAt).toBe('string');
    expect(res.body.data).not.toHaveProperty('image');
    expect(res.body.data.createdBy.fullName).toBe('ผู้ใช้ staff');
  });

  it('USER gets 403 on list and create', async () => {
    const user = await loginAs('user');
    expect((await user.get(URL)).status).toBe(403);
    expect((await user.post(URL).send(body)).status).toBe(403);
  });

  it('requires image, shop link and proposer name', async () => {
    const staff = await loginAs('staff');
    for (const key of ['image', 'shopUrl', 'proposerName'] as const) {
      const { [key]: _, ...rest } = body;
      const res = await staff.post(URL).send(rest);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(fields(res)).toContain(key);
    }
  });

  it('rejects a whitespace-only name', async () => {
    const res = await (await loginAs('staff')).post(URL).send({ ...body, name: '   ' });
    expect(res.status).toBe(400);
    expect(fields(res)).toContain('name');
  });

  it('price allows 2 decimals, refuses 3 instead of rounding silently', async () => {
    const staff = await loginAs('staff');
    expect((await staff.post(URL).send({ ...body, estimatedUnitPrice: 1250.55 })).body.data.estimatedUnitPrice).toBe('1250.55');
    const res = await staff.post(URL).send({ ...body, estimatedUnitPrice: 1250.555 });
    expect(res.status).toBe(400);
    expect(fields(res)).toContain('estimatedUnitPrice');
  });

  it('rejects a PNG or garbage image', async () => {
    const staff = await loginAs('staff');
    for (const image of [PNG_URL, 'data:image/jpeg;base64,iVBORw0KGgo=', 'data:image/jpeg;base64,!!!']) {
      const res = await staff.post(URL).send({ ...body, image });
      expect(res.status).toBe(400);
      expect(fields(res)).toContain('image');
    }
  });

  it('rejects javascript: and ftp: links', async () => {
    const staff = await loginAs('staff');
    for (const shopUrl of ['javascript:alert(1)', 'ftp://x.example/a', 'ไม่ใช่ลิงก์']) {
      const res = await staff.post(URL).send({ ...body, shopUrl });
      expect(res.status).toBe(400);
      expect(fields(res)).toContain('shopUrl');
    }
  });

  it('turns a body over 512 KB into a Thai validation error', async () => {
    const big = 'data:image/jpeg;base64,/9j/' + 'A'.repeat(600_000);
    const res = await (await loginAs('staff')).post(URL).send({ ...body, image: big });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('list, years and image', () => {
  it('filters by fiscal year and status, searches proposer name, lists years', async () => {
    const staff = await loginAs('staff');
    const a = (await staff.post(URL).send(body)).body.data;
    await staff.post(URL).send({ ...body, fiscalYear: 2570, proposerName: 'สมหญิง', name: 'คีย์บอร์ด' });
    await prisma.purchaseProposal.update({ where: { id: a.id }, data: { status: 'APPROVED' } });

    const y = await staff.get(`${URL}?fiscalYear=2571`);
    expect(y.body.data.map((p: { id: string }) => p.id)).toEqual([a.id]);
    expect(y.body.meta.total).toBe(1);
    expect((await staff.get(`${URL}?status=PENDING`)).body.data.map((p: { name: string }) => p.name)).toEqual(['คีย์บอร์ด']);
    expect((await staff.get(`${URL}?search=สมหญ`)).body.data).toHaveLength(1);
    expect((await staff.get(`${URL}?search=logitech`)).body.data).toHaveLength(2);
    expect((await staff.get(`${URL}/years`)).body.data).toEqual([2571, 2570]);
  });

  it('GET image returns the same JPEG bytes', async () => {
    const staff = await loginAs('staff');
    const { id } = (await staff.post(URL).send(body)).body.data;
    const res = await staff.get(`${URL}/${id}/image`).buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = [];
      r.on('data', (c: Buffer) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('image/jpeg');
    expect(Buffer.compare(res.body as Buffer, JPEG)).toBe(0);
  });
});

describe('update and delete', () => {
  it('PUT without image keeps the old one; DELETE removes row and image', async () => {
    const staff = await loginAs('staff');
    const { id } = (await staff.post(URL).send(body)).body.data;
    const { image: _, ...noImage } = body;
    const put = await staff.put(`${URL}/${id}`).send({ ...noImage, name: 'เมาส์ไร้สายรุ่นใหม่', brand: null });
    expect(put.status).toBe(200);
    expect(put.body.data).toMatchObject({ name: 'เมาส์ไร้สายรุ่นใหม่', brand: null });
    expect(await prisma.purchaseProposalImage.count({ where: { proposalId: id } })).toBe(1);

    expect((await staff.delete(`${URL}/${id}`)).status).toBe(200);
    expect(await prisma.purchaseProposal.count()).toBe(0);
    expect(await prisma.purchaseProposalImage.count()).toBe(0);
  });

  it('PUT and DELETE after a decision → 409 PROPOSAL_DECIDED; unknown id → 404', async () => {
    const staff = await loginAs('staff');
    const { id } = (await staff.post(URL).send(body)).body.data;
    await prisma.purchaseProposal.update({ where: { id }, data: { status: 'APPROVED' } });
    const put = await staff.put(`${URL}/${id}`).send(body);
    expect(put.status).toBe(409);
    expect(put.body.error.code).toBe('PROPOSAL_DECIDED');
    const del = await staff.delete(`${URL}/${id}`);
    expect(del.status).toBe(409);
    expect(del.body.error.code).toBe('PROPOSAL_DECIDED');
    expect((await staff.delete(`${URL}/00000000-0000-0000-0000-000000000000`)).status).toBe(404);
  });
});

describe('decision (ADMIN)', () => {
  /** Sends the row's current updatedAt unless the payload gives one (as the page does). */
  const decide = async (who: string, id: string, payload: object) => {
    const agent = await loginAs(who);
    const current = (await agent.get(`${URL}/${id}`)).body.data?.updatedAt ?? new Date().toISOString();
    return agent.post(`${URL}/${id}/decision`).send({ updatedAt: current, ...payload });
  };
  const create = async () => (await (await loginAs('staff')).post(URL).send(body)).body.data.id as string;

  it('STAFF cannot decide', async () => {
    expect((await decide('staff', await create(), { status: 'APPROVED' })).status).toBe(403);
  });

  it('first approval needs no reason', async () => {
    const res = await decide('admin', await create(), { status: 'APPROVED' });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('APPROVED');
    expect(res.body.data.decisions).toHaveLength(1);
    expect(res.body.data.decisions[0]).toMatchObject({ status: 'APPROVED', reason: null, decidedBy: { fullName: 'ผู้ใช้ admin' } });
  });

  it('rejecting needs a reason; whitespace is no reason', async () => {
    const id = await create();
    for (const payload of [{ status: 'REJECTED' }, { status: 'REJECTED', reason: '   ' }]) {
      const res = await decide('admin', id, payload);
      expect(res.status).toBe(400);
      expect(fields(res)).toContain('reason');
    }
  });

  it('changing a decision needs a reason and keeps the history, newest first', async () => {
    const id = await create();
    await decide('admin', id, { status: 'APPROVED' });
    const noReason = await decide('admin', id, { status: 'REJECTED' });
    expect(noReason.status).toBe(400);
    expect(fields(noReason)).toContain('reason');

    const res = await decide('admin', id, { status: 'REJECTED', reason: 'งบไม่พอ' });
    expect(res.status).toBe(200);
    expect(res.body.data.decisions.map((d: { status: string }) => d.status)).toEqual(['REJECTED', 'APPROVED']);
    const list = await (await loginAs('staff')).get(URL);
    expect(list.body.data[0]).toMatchObject({ status: 'REJECTED', lastReason: 'งบไม่พอ' });

    expect((await decide('admin', id, { status: 'APPROVED' })).status).toBe(400);
    expect((await decide('admin', id, { status: 'APPROVED', reason: 'ได้งบเพิ่ม' })).status).toBe(200);
  });

  it('same status again → 409 PROPOSAL_SAME_STATUS; unknown id → 404', async () => {
    const id = await create();
    await decide('admin', id, { status: 'APPROVED' });
    const again = await decide('admin', id, { status: 'APPROVED', reason: 'ซ้ำ' });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('PROPOSAL_SAME_STATUS');
    expect((await decide('admin', '00000000-0000-0000-0000-000000000000', { status: 'APPROVED' })).status).toBe(404);
  });

  it('an edit made after the ADMIN loaded the row → 409 PROPOSAL_CHANGED, nothing decided', async () => {
    const id = await create();
    const admin = await loginAs('admin');
    const seen = (await admin.get(`${URL}/${id}`)).body.data.updatedAt as string;
    await (await loginAs('staff')).put(`${URL}/${id}`).send({ ...body, estimatedUnitPrice: 3000 }).expect(200);

    const res = await decide('admin', id, { status: 'APPROVED', updatedAt: seen });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PROPOSAL_CHANGED');
    expect((await admin.get(`${URL}/${id}`)).body.data).toMatchObject({ status: 'PENDING', decisions: [] });
    expect((await decide('admin', id, { status: 'APPROVED' })).status).toBe(200);
  });

  it('updatedAt is required', async () => {
    const id = await create();
    const res = await (await loginAs('admin')).post(`${URL}/${id}/decision`).send({ status: 'APPROVED' });
    expect(res.status).toBe(400);
    expect(fields(res)).toContain('updatedAt');
  });
});
