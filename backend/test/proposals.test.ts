import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../src/lib/prisma.js';
import { createUser, loginAs, seedBasics } from './helpers.js';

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
  purpose: 'ใช้กับเครื่องคอมพิวเตอร์ห้องประชุม',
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

  it('requires image, shop link, proposer name and purpose', async () => {
    const staff = await loginAs('staff');
    for (const key of ['image', 'shopUrl', 'proposerName', 'purpose'] as const) {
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
  it('PUT without image keeps the old one; DELETE hides the row everywhere but keeps its data', async () => {
    const staff = await loginAs('staff');
    const { id, updatedAt } = (await staff.post(URL).send(body)).body.data;
    const { image: _, ...noImage } = body;
    const put = await staff.put(`${URL}/${id}`).send({ ...noImage, updatedAt, name: 'เมาส์ไร้สายรุ่นใหม่', brand: null });
    expect(put.status).toBe(200);
    expect(put.body.data).toMatchObject({ name: 'เมาส์ไร้สายรุ่นใหม่', brand: null });
    expect(await prisma.purchaseProposalImage.count({ where: { proposalId: id } })).toBe(1);

    expect((await staff.delete(`${URL}/${id}`)).status).toBe(200);
    expect((await staff.get(URL)).body).toMatchObject({ data: [], meta: { total: 0 } });
    expect((await staff.get(`${URL}/years`)).body.data).toEqual([]);
    expect((await staff.get(`${URL}/${id}`)).status).toBe(404);
    expect((await staff.delete(`${URL}/${id}`)).status).toBe(404);
    const { updatedAt: latest } = put.body.data;
    expect((await staff.put(`${URL}/${id}`).send({ ...body, updatedAt: latest })).status).toBe(404);
    const decision = { status: 'APPROVED', updatedAt: latest };
    expect((await (await loginAs('admin')).post(`${URL}/${id}/decision`).send(decision)).status).toBe(404);
    expect(await prisma.purchaseProposal.count()).toBe(1);
    expect(await prisma.purchaseProposalImage.count()).toBe(1);
  });

  it('a save based on an old copy → 409 PROPOSAL_CHANGED and changes nothing; updatedAt is required', async () => {
    const staff = await loginAs('staff');
    const { id, updatedAt } = (await staff.post(URL).send(body)).body.data;
    await staff.put(`${URL}/${id}`).send({ ...body, updatedAt, name: 'คนแรก' }).expect(200);
    const late = await staff.put(`${URL}/${id}`).send({ ...body, updatedAt, name: 'คนที่สอง' });
    expect(late.status).toBe(409);
    expect(late.body.error.code).toBe('PROPOSAL_CHANGED');
    expect((await staff.get(`${URL}/${id}`)).body.data.name).toBe('คนแรก');
    expect(await prisma.purchaseProposalLog.count()).toBe(1);
    expect(fields(await staff.put(`${URL}/${id}`).send(body))).toContain('updatedAt');
  });

  it('two saves at once from the same copy: exactly one wins', async () => {
    const staff = await loginAs('staff');
    const { id, updatedAt } = (await staff.post(URL).send(body)).body.data;
    const res = await Promise.all(
      ['ก', 'ข'].map((name) => staff.put(`${URL}/${id}`).send({ ...body, updatedAt, name })),
    );
    expect(res.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await prisma.purchaseProposalLog.count()).toBe(1);
  });

  it('PUT and DELETE after a decision → 409 PROPOSAL_DECIDED; unknown id → 404', async () => {
    const staff = await loginAs('staff');
    const { id, updatedAt } = (await staff.post(URL).send(body)).body.data;
    await prisma.purchaseProposal.update({ where: { id }, data: { status: 'APPROVED' } });
    const put = await staff.put(`${URL}/${id}`).send({ ...body, updatedAt });
    expect(put.status).toBe(409);
    expect(put.body.error.code).toBe('PROPOSAL_DECIDED');
    const del = await staff.delete(`${URL}/${id}`);
    expect(del.status).toBe(409);
    expect(del.body.error.code).toBe('PROPOSAL_DECIDED');
    expect((await staff.delete(`${URL}/00000000-0000-0000-0000-000000000000`)).status).toBe(404);
  });
});

describe('log and restore (D29)', () => {
  const LOGS = `${URL}/logs`;
  const NEW_JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 9, 9, 0xff, 0xd9]);
  const { image: _, ...noImage } = body;

  it('an edit logs who changed which field, from what to what; saving no change logs nothing', async () => {
    const staff = await loginAs('staff');
    const { id, updatedAt } = (await staff.post(URL).send(body)).body.data;
    const same = await staff.put(`${URL}/${id}`).send({ ...noImage, updatedAt });
    expect(same.status).toBe(200);
    expect(same.body.data.updatedAt).toBe(updatedAt);
    expect((await staff.get(LOGS)).body.data).toEqual([]);

    const admin = await loginAs('admin');
    const edit = { ...noImage, updatedAt, proposerName: 'สมหญิง', brand: null, estimatedUnitPrice: 350.5, purpose: 'ใช้ที่ห้องพยาบาล' };
    await admin.put(`${URL}/${id}`).send(edit).expect(200);
    const res = await staff.get(LOGS);
    expect(res.body.meta.total).toBe(1);
    expect(res.body.data[0]).toMatchObject({
      action: 'UPDATED',
      canRestore: false,
      user: { fullName: 'ผู้ใช้ admin' },
      proposal: { id, name: 'เมาส์ไร้สาย' },
    });
    expect(res.body.data[0].changes).toEqual([
      { field: 'proposerName', from: 'สมชาย ใจดี', to: 'สมหญิง' },
      { field: 'brand', from: 'Logitech', to: null },
      { field: 'estimatedUnitPrice', from: '350', to: '350.5' },
      { field: 'purpose', from: 'ใช้กับเครื่องคอมพิวเตอร์ห้องประชุม', to: 'ใช้ที่ห้องพยาบาล' },
    ]);
  });

  it('replacing the photo keeps the old one in the log, never in the list', async () => {
    const staff = await loginAs('staff');
    const { id, updatedAt } = (await staff.post(URL).send(body)).body.data;
    const image = 'data:image/jpeg;base64,' + NEW_JPEG.toString('base64');
    await staff.put(`${URL}/${id}`).send({ ...body, updatedAt, image }).expect(200);
    const [log] = (await staff.get(LOGS)).body.data;
    expect(log.changes).toEqual([{ field: 'image', from: null, to: null }]);
    expect(log).not.toHaveProperty('previousImage');
    const old = await staff.get(`${LOGS}/${log.id}/image`);
    expect(old.headers['content-type']).toContain('image/jpeg');
    expect(Buffer.compare(old.body as Buffer, JPEG)).toBe(0);
    expect(Buffer.compare((await staff.get(`${URL}/${id}/image`)).body as Buffer, NEW_JPEG)).toBe(0);
  });

  it('another STAFF restores a deleted proposal as it was, once, and each deletion can be undone', async () => {
    await createUser('staff2', 'STAFF');
    const [staff, staff2] = [await loginAs('staff'), await loginAs('staff2')];
    const created = (await staff.post(URL).send(body)).body.data;
    const { id } = created;
    await staff.delete(`${URL}/${id}`).expect(200);
    expect((await staff2.get(LOGS)).body.data[0]).toMatchObject({
      action: 'DELETED',
      canRestore: true,
      user: { fullName: 'ผู้ใช้ staff' },
    });

    const restored = await staff2.post(`${URL}/${id}/restore`);
    expect(restored.status).toBe(200);
    const { updatedAt: _u, ...unchanged } = created;
    expect(restored.body.data).toMatchObject(unchanged);
    expect((await staff.get(URL)).body.data).toHaveLength(1);
    expect(Buffer.compare((await staff.get(`${URL}/${id}/image`)).body as Buffer, JPEG)).toBe(0);
    const again = await staff.post(`${URL}/${id}/restore`);
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('ALREADY_RESTORED');

    await staff2.delete(`${URL}/${id}`).expect(200);
    const logs = (await staff.get(`${LOGS}?proposalId=${id}`)).body.data as { action: string; canRestore: boolean }[];
    expect(logs.map((l) => [l.action, l.canRestore])).toEqual([['DELETED', true], ['RESTORED', false], ['DELETED', false]]);
    await staff.post(`${URL}/${id}/restore`).expect(200);
  });

  it('two deletes or two restores at once: one works and one is logged', async () => {
    const staff = await loginAs('staff');
    const { id } = (await staff.post(URL).send(body)).body.data;
    const del = await Promise.all([1, 2].map(() => staff.delete(`${URL}/${id}`)));
    expect(del.map((r) => r.status).sort()).toEqual([200, 404]);
    const back = await Promise.all([1, 2].map(() => staff.post(`${URL}/${id}/restore`)));
    expect(back.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await prisma.purchaseProposalLog.count()).toBe(2);
  });

  it('filters by proposal and action', async () => {
    const staff = await loginAs('staff');
    const a = (await staff.post(URL).send(body)).body.data;
    const b = (await staff.post(URL).send(body)).body.data;
    await staff.put(`${URL}/${a.id}`).send({ ...noImage, updatedAt: a.updatedAt, name: 'ใหม่' }).expect(200);
    await staff.delete(`${URL}/${b.id}`).expect(200);
    expect((await staff.get(`${LOGS}?proposalId=${a.id}`)).body.meta.total).toBe(1);
    const deleted = (await staff.get(`${LOGS}?action=DELETED`)).body.data;
    expect(deleted.map((l: { proposal: { id: string } }) => l.proposal.id)).toEqual([b.id]);
    expect((await staff.get(`${LOGS}?action=X`)).status).toBe(400);
  });

  it('USER gets 403; unknown ids → 404', async () => {
    const user = await loginAs('user');
    const missing = '00000000-0000-0000-0000-000000000000';
    expect((await user.get(LOGS)).status).toBe(403);
    expect((await user.get(`${LOGS}/${missing}/image`)).status).toBe(403);
    expect((await user.post(`${URL}/${missing}/restore`)).status).toBe(403);
    const staff = await loginAs('staff');
    expect((await staff.get(`${LOGS}/${missing}/image`)).status).toBe(404);
    expect((await staff.post(`${URL}/${missing}/restore`)).status).toBe(404);
  });

  it('the database refuses to change or delete a log row, or to really delete a logged proposal', async () => {
    const staff = await loginAs('staff');
    const { id } = (await staff.post(URL).send(body)).body.data;
    await staff.delete(`${URL}/${id}`).expect(200);
    await expect(prisma.purchaseProposalLog.updateMany({ data: { action: 'UPDATED' } })).rejects.toThrow('append-only');
    await expect(prisma.purchaseProposalLog.deleteMany()).rejects.toThrow('append-only');
    await expect(prisma.purchaseProposal.delete({ where: { id } })).rejects.toThrow();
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
    const edit = { ...body, updatedAt: seen, estimatedUnitPrice: 3000 };
    await (await loginAs('staff')).put(`${URL}/${id}`).send(edit).expect(200);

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

describe('link check (D33)', () => {
  const DAY = 86_400_000;
  /** As if the link had been checked, and may be checked again at `next`. */
  const checked = (next: Date) =>
    prisma.linkCheck.updateMany({ data: { status: 'PRODUCT', title: 'M190', checkedAt: new Date(next.getTime() - DAY), nextCheckAt: next } });

  it('saving queues the link', async () => {
    const staff = await loginAs('staff');
    const created = await staff.post(URL).send(body);
    expect(created.status).toBe(201);
    const pending = { status: 'PENDING', title: null, checkedAt: null, nextCheckAt: null };
    expect(created.body.data.linkCheck).toEqual(pending);
    expect((await staff.get(URL)).body.data[0].linkCheck).toEqual(pending);
    expect((await staff.get(`${URL}/${created.body.data.id}`)).body.data.linkCheck).toEqual(pending);
    expect((await staff.get(`${URL}/${created.body.data.id}/link-check`)).body.data).toEqual(pending);
  });

  it('editing queues only a changed link', async () => {
    const staff = await loginAs('staff');
    const { id, updatedAt } = (await staff.post(URL).send(body)).body.data;
    await checked(new Date(Date.now() - 1000));
    const price = await staff.put(`${URL}/${id}`).send({ ...body, estimatedUnitPrice: 400, updatedAt });
    expect(price.body.data.linkCheck).toMatchObject({ status: 'PRODUCT', title: 'M190' });
    const link = await staff.put(`${URL}/${id}`).send({ ...body, shopUrl: 'https://shop.example/2', updatedAt: price.body.data.updatedAt });
    expect(link.body.data.linkCheck.status).toBe('PENDING');
    expect(await prisma.linkCheck.count({ where: { status: 'PENDING' } })).toBe(1);
  });

  it('a queue failure does not fail the save', async () => {
    const staff = await loginAs('staff');
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const broken = vi.spyOn(prisma.linkCheck, 'createMany').mockRejectedValueOnce(new Error('db down'));
    try {
      const res = await staff.post(URL).send(body);
      expect(res.status).toBe(201);
      expect(res.body.data.linkCheck).toBeNull();
      expect(await prisma.purchaseProposal.count()).toBe(1);
      expect(log).toHaveBeenCalledOnce();
    } finally {
      broken.mockRestore();
      log.mockRestore();
    }
  });

  it('saving and deciding succeed when the check cannot be read', async () => {
    const admin = await loginAs('admin');
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const broken = vi.spyOn(prisma.linkCheck, 'findMany').mockRejectedValue(new Error('db down'));
    try {
      const created = await admin.post(URL).send(body);
      expect([created.status, created.body.data?.linkCheck]).toEqual([201, null]);
      const { id, updatedAt } = created.body.data;
      const decided = await admin.post(`${URL}/${id}/decision`).send({ status: 'APPROVED', updatedAt });
      expect([decided.status, decided.body.data?.linkCheck]).toEqual([200, null]);
    } finally {
      broken.mockRestore();
      log.mockRestore();
    }
  });

  it('the button queues old proposals and decided ones, and refuses within the wait', async () => {
    const admin = await loginAs('admin');
    const { id, updatedAt } = (await admin.post(URL).send(body)).body.data;
    await prisma.linkCheck.deleteMany(); // saved before D33
    const button = `${URL}/${id}/link-check`;
    expect((await admin.get(button)).body.data).toBeNull();
    const first = await admin.post(button);
    expect([first.status, first.body.data.status]).toEqual([202, 'PENDING']);
    expect((await admin.post(button)).status).toBe(202);

    await checked(new Date(Date.now() + DAY));
    const early = await admin.post(button);
    expect([early.status, early.body.error.code]).toEqual([429, 'TOO_MANY_REQUESTS']);

    const decided = await admin.post(`${URL}/${id}/decision`).send({ status: 'APPROVED', updatedAt });
    expect(decided.body.data.linkCheck.status).toBe('PRODUCT');
    await checked(new Date(Date.now() - 1000));
    expect((await admin.post(button)).status).toBe(202);
  });

  it('USER gets 403, deleted or unknown gets 404', async () => {
    const staff = await loginAs('staff');
    const { id } = (await staff.post(URL).send(body)).body.data;
    const user = await loginAs('user');
    expect((await user.get(`${URL}/${id}/link-check`)).status).toBe(403);
    expect((await user.post(`${URL}/${id}/link-check`)).status).toBe(403);
    await staff.delete(`${URL}/${id}`);
    for (const x of [id, 'x']) {
      expect((await staff.get(`${URL}/${x}/link-check`)).status).toBe(404);
      expect((await staff.post(`${URL}/${x}/link-check`)).status).toBe(404);
    }
  });
});
