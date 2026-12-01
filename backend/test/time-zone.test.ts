import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../src/lib/prisma.js';
import { monthlyWithdrawals, procurement, topWithdrawn } from '../src/services/dashboard.service.js';
import { loginAs, seedBasics } from './helpers.js';

/** An instant given as Bangkok wall-clock time. */
const instant = (bangkok: string) => new Date(`${bangkok}+07:00`);

let fx: Awaited<ReturnType<typeof seedBasics>>;
beforeEach(async () => {
  fx = await seedBasics();
});
afterEach(() => {
  vi.useRealTimers();
});

/** One withdrawal of paper on each side of midnight on 1 Dec, and one at 06:59 (stored in November before D28). */
async function withdrawAroundMidnight() {
  const rows: [string, number][] = [
    ['2026-11-30T23:59:59.999', 1],
    ['2026-12-01T00:00:00.000', 2],
    ['2026-12-01T06:59:00.000', 4],
  ];
  for (const [at, quantity] of rows) {
    await prisma.stockTransaction.create({
      data: {
        type: 'OUT', referenceNo: `D28-${at}`, createdById: fx.user.id, requesterName: 'ผู้เบิก', createdAt: instant(at),
        items: { create: { materialId: fx.paper.id, quantity } },
      },
    });
  }
}

describe('stored times are real instants (D28)', () => {
  it('sends and stores exact instants', async () => {
    const d = new Date('2026-11-30T18:00:00.123Z');
    const [sent] = await prisma.$queryRaw<{ timeZone: string; ms: number }[]>`
      SELECT current_setting('TimeZone') AS "timeZone", (extract(epoch FROM ${d}::timestamptz) * 1000)::float8 AS ms`;
    expect(sent).toEqual({ timeZone: 'UTC', ms: d.getTime() });

    const { id } = await prisma.category.create({ data: { name: 'เวลา', createdAt: d } });
    const [stored] = await prisma.$queryRaw<{ ms: number }[]>`
      SELECT (extract(epoch FROM created_at) * 1000)::float8 AS ms FROM categories WHERE id = ${id}`;
    expect(stored!.ms).toBe(d.getTime());
    expect((await prisma.category.findUniqueOrThrow({ where: { id } })).createdAt).toEqual(d);
  });

  it('stores default times on the real clock', async () => {
    const { id } = await prisma.category.create({ data: { name: 'เวลา' } });
    const [row] = await prisma.$queryRaw<{ seconds: number }[]>`
      SELECT abs(extract(epoch FROM created_at - clock_timestamp()))::float8 AS seconds FROM categories WHERE id = ${id}`;
    expect(row!.seconds).toBeLessThan(60);
  });

  it('splits months at Bangkok midnight', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-15T05:00:00Z') });
    await withdrawAroundMidnight();
    const months = new Map((await monthlyWithdrawals()).map((m) => [m.month, m.quantity]));
    expect(months.get('2026-11')).toBe(1);
    expect(months.get('2026-12')).toBe(6);
  });

  it('splits fiscal years at Bangkok midnight', async () => {
    const ram = await prisma.material.create({
      data: { code: 'HW-001', name: 'RAM', unit: 'ชิ้น', categoryId: fx.category.id, trackingType: 'SERIAL', currentQuantity: 3 },
    });
    for (const at of ['2026-09-30T23:59:59.999', '2026-10-01T00:00:00.000', '2026-10-01T06:59:00.000']) {
      const unit = await prisma.materialUnit.create({ data: { materialId: ram.id, serialNumber: at } });
      await prisma.stockTransaction.create({
        data: {
          type: 'IN', referenceNo: `D28-${at}`, createdById: fx.user.id, requesterName: 'ผู้รับ', createdAt: instant(at),
          items: { create: { materialId: ram.id, quantity: 1 } },
          units: { create: { unitId: unit.id } },
        },
      });
    }
    expect((await procurement()).map((r) => [r.fiscalYear, r.receivedQty])).toEqual([[2570, 2], [2569, 1]]);
  });

  it('filters one Bangkok day exactly', async () => {
    await withdrawAroundMidnight();
    const top = await topWithdrawn({ from: '2026-12-01', to: '2026-12-01', sortBy: 'quantity', limit: 10 });
    expect(top.map((t) => [t.id, t.totalQuantity])).toEqual([[fx.paper.id, 6]]);
  });

  it('restores a pre-D28 snapshot at its original time', async () => {
    const createdAt = '2026-11-30T17:00:00.000Z';
    await prisma.material.update({ where: { id: fx.paper.id }, data: { createdAt: new Date(createdAt) } });
    const admin = await loginAs('admin');
    const deleted = await admin
      .delete(`/api/v1/materials/${fx.paper.id}`)
      .send({ confirmCode: 'OFF-001', reason: 'ข้อมูลทดสอบ' });
    expect(deleted.status).toBe(200);
    const logUrl = `/api/v1/deletion-logs/${deleted.body.data.id}`;
    expect((await admin.get(logUrl)).body.data.snapshot.material.createdAt).toBe(createdAt);

    expect((await admin.post(`${logUrl}/restore`).send({ reason: 'กู้' })).status).toBe(200);
    const [row] = await prisma.$queryRaw<{ ms: number }[]>`
      SELECT (extract(epoch FROM created_at) * 1000)::float8 AS ms FROM materials WHERE id = ${fx.paper.id}`;
    expect(row!.ms).toBe(new Date(createdAt).getTime());
  });
});
