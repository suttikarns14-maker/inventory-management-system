import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { LinkCheckStatus } from '../src/generated/prisma/client.js';
import { prisma } from '../src/lib/prisma.js';
import { loginAs, seedBasics } from './helpers.js';

// D35: a summary of the example shop links of materials. It only reads results already stored.

const API = '/api/v1/materials/links';
const hash = (link: string) => {
  const u = new URL(link);
  u.hash = '';
  return createHash('sha256').update(u.href).digest('hex');
};

let fx: Awaited<ReturnType<typeof seedBasics>>;
let n = 0;
async function material(shopUrl: string | null, status?: LinkCheckStatus, checkedAt?: Date) {
  n += 1;
  const m = await prisma.material.create({
    data: { code: `LNK-${String(n).padStart(3, '0')}`, name: `วัสดุ ${n}`, unit: 'ชิ้น', minStock: 0, categoryId: fx.category.id, shopUrl },
  });
  if (shopUrl && status) {
    await prisma.linkCheck.upsert({
      where: { urlHash: hash(shopUrl) },
      create: { urlHash: hash(shopUrl), url: shopUrl, host: new URL(shopUrl).hostname, status, checkedAt: checkedAt ?? null },
      update: {},
    });
  }
  return m;
}

beforeEach(async () => {
  fx = await seedBasics();
  n = 0;
});

describe('material link summary (D35)', () => {
  it('ADMIN and STAFF read it; USER gets 403', async () => {
    expect((await (await loginAs('admin')).get(API)).status).toBe(200);
    expect((await (await loginAs('staff')).get(API)).status).toBe(200);
    expect((await (await loginAs('user')).get(API)).status).toBe(403);
  });

  it('is not read as a material id', async () => {
    const res = await (await loginAs('staff')).get(API);
    expect(res.status).toBe(200);
    expect(res.body.data.items).toEqual([]);
  });

  it('counts all seven states, and they add up to the materials with a link', async () => {
    const statuses: LinkCheckStatus[] = ['PENDING', 'PRODUCT', 'UNSURE', 'BROKEN', 'UNREACHABLE', 'BLOCKED'];
    for (const [i, s] of statuses.entries()) await material(`https://s${i}.example/p`, s, s === 'PENDING' ? undefined : new Date(`2026-12-0${i + 1}T03:00:00Z`));
    await material('https://never.example/p'); // never checked: no row in link_checks
    // paper and pens have no link

    const res = await (await loginAs('staff')).get(API);
    expect(res.status).toBe(200);
    const { counts, total, withoutLink, lastCheckedAt, items } = res.body.data;
    expect(counts).toEqual({ PENDING: 1, PRODUCT: 1, UNSURE: 1, BROKEN: 1, UNREACHABLE: 1, BLOCKED: 1, UNCHECKED: 1 });
    expect(total).toBe(7);
    expect(Object.values(counts as Record<string, number>).reduce((a, b) => a + b, 0)).toBe(total);
    expect(withoutLink).toBe(2);
    expect(lastCheckedAt).toBe('2026-12-06T03:00:00.000Z');
    expect(items).toHaveLength(7);
    expect(items.find((i: { shopUrl: string }) => i.shopUrl === 'https://never.example/p').linkCheck).toBeNull();
    expect(items[0]).toMatchObject({ code: 'LNK-001', name: 'วัสดุ 1', shopUrl: 'https://s0.example/p', linkCheck: { status: 'PENDING' } });
    expect(res.body.meta).toEqual({ page: 1, limit: 20, total: 7, totalPages: 1 });
  });

  it('two materials with the same link count as two', async () => {
    await material('https://same.example/p', 'BROKEN', new Date());
    await material('https://same.example/p#x', 'BROKEN', new Date());
    const res = await (await loginAs('staff')).get(API);
    expect(res.body.data.counts.BROKEN).toBe(2);
    expect(res.body.data.total).toBe(2);
  });

  it('the broken filter lists BROKEN only, not UNREACHABLE; counts stay whole', async () => {
    await material('https://a.example/p', 'BROKEN', new Date());
    await material('https://b.example/p', 'UNREACHABLE', new Date());
    await material('https://c.example/p');
    const staff = await loginAs('staff');
    const res = await staff.get(`${API}?status=BROKEN`);
    expect(res.body.data.items.map((i: { shopUrl: string }) => i.shopUrl)).toEqual(['https://a.example/p']);
    expect(res.body.meta.total).toBe(1);
    expect(res.body.data.total).toBe(3);
    expect(res.body.data.counts).toMatchObject({ BROKEN: 1, UNREACHABLE: 1, UNCHECKED: 1 });

    const never = await staff.get(`${API}?status=UNCHECKED`);
    expect(never.body.data.items.map((i: { shopUrl: string }) => i.shopUrl)).toEqual(['https://c.example/p']);
    expect((await staff.get(`${API}?status=NOPE`)).status).toBe(400);
  });

  it('pages the list', async () => {
    for (let i = 0; i < 3; i++) await material(`https://p${i}.example/x`);
    const res = await (await loginAs('staff')).get(`${API}?page=2&limit=2`);
    expect(res.body.data.items.map((i: { code: string }) => i.code)).toEqual(['LNK-003']);
    expect(res.body.meta).toEqual({ page: 2, limit: 2, total: 3, totalPages: 2 });
  });

  it('reading it neither queues nor changes any link check', async () => {
    await material('https://a.example/p', 'PRODUCT', new Date('2026-01-01T00:00:00Z'));
    await material('https://never.example/p');
    const before = await prisma.linkCheck.findMany({ orderBy: { urlHash: 'asc' } });
    await (await loginAs('staff')).get(API);
    expect(await prisma.linkCheck.findMany({ orderBy: { urlHash: 'asc' } })).toEqual(before);
    expect(before).toHaveLength(1);
  });

  it('check all: USER gets 403', async () => {
    expect((await (await loginAs('user')).post(`${API}/check`)).status).toBe(403);
  });

  it('check all queues links that are due, skips those still waiting, and counts materials', async () => {
    const past = new Date(Date.now() - 60_000);
    const future = new Date(Date.now() + 3_600_000);
    await material('https://never.example/p'); // no row yet
    await material('https://due.example/p', 'PRODUCT', new Date('2026-01-01T00:00:00Z'));
    await prisma.linkCheck.updateMany({ where: { host: 'due.example' }, data: { nextCheckAt: past } });
    await material('https://wait.example/p', 'UNSURE', new Date());
    await prisma.linkCheck.updateMany({ where: { host: 'wait.example' }, data: { nextCheckAt: future } });
    await material('https://queued.example/p', 'PENDING');
    await material('https://never.example/p#again'); // same link as the first material
    const before = await prisma.linkCheck.findUniqueOrThrow({ where: { urlHash: hash('https://wait.example/p') } });

    const res = await (await loginAs('staff')).post(`${API}/check`);
    expect(res.status).toBe(202);
    expect(res.body.data).toEqual({ queued: 3, alreadyQueued: 1, waiting: 1, nextCheckAt: future.toISOString() });

    const rows = await prisma.linkCheck.findMany();
    expect(rows).toHaveLength(4); // the shared link has one row
    expect(rows.filter((r) => r.status === 'PENDING').map((r) => r.host).sort()).toEqual(['due.example', 'never.example', 'queued.example']);
    expect(await prisma.linkCheck.findUniqueOrThrow({ where: { urlHash: hash('https://wait.example/p') } })).toEqual(before);
    expect((await (await loginAs('staff')).get(API)).body.data.counts).toMatchObject({ PENDING: 4, UNSURE: 1, UNCHECKED: 0 });
  });

  it('check all with nothing to check', async () => {
    const res = await (await loginAs('admin')).post(`${API}/check`);
    expect([res.status, res.body.data]).toEqual([202, { queued: 0, alreadyQueued: 0, waiting: 0, nextCheckAt: null }]);
  });
});
