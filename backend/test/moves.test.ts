import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma.js';
import { depts, loginAs, seedBasics, stockOf, withdraw } from './helpers.js';

// D23: each piece has a storage room; STAFF/ADMIN move picked pieces and every move is logged.

const TXN = '/api/v1/inventory/transactions';
const MOVES = '/api/v1/units/moves';

let fx: Awaited<ReturnType<typeof seedBasics>>;
let ramId: string;
let roomA: string;
let roomB: string;
let closed: string;
beforeEach(async () => {
  fx = await seedBasics();
  [roomA, roomB, closed] = (
    await Promise.all(
      [
        { name: 'ห้อง A', isActive: true },
        { name: 'ห้อง B', isActive: true },
        { name: 'ห้องปิด', isActive: false },
      ].map((data) => prisma.storageLocation.create({ data })),
    )
  ).map((l) => l.id) as [string, string, string];
  ramId = (
    await prisma.material.create({
      data: {
        code: 'HW-001',
        name: 'RAM 16GB',
        unit: 'ชิ้น',
        minStock: 0,
        categoryId: fx.category.id,
        trackingType: 'SERIAL',
        storageLocationId: roomA,
      },
    })
  ).id;
  const staff = await loginAs('staff');
  const res = await staff.post(TXN).send({ type: 'IN', items: [{ materialId: ramId, serialNumbers: ['SN-A', 'SN-B', '-'] }] });
  expect(res.status).toBe(201);
});

const unit = (serialNumber: string) => prisma.materialUnit.findFirstOrThrow({ where: { serialNumber } });
const roomOf = async (serialNumber: string) => (await unit(serialNumber)).storageLocationId;

describe('receipts', () => {
  it('puts new units in the usual room, or the room picked for the line', async () => {
    expect(await roomOf('SN-A')).toBe(roomA);
    expect(await roomOf('HW-001-TEMP-SN-01')).toBe(roomA);
    const staff = await loginAs('staff');
    const res = await staff.post(TXN).send({ type: 'IN', items: [{ materialId: ramId, serialNumbers: ['SN-C'], storageLocationId: roomB }] });
    expect(res.status).toBe(201);
    expect(await roomOf('SN-C')).toBe(roomB);
  });

  it('refuses a closed room', async () => {
    const res = await (await loginAs('staff'))
      .post(TXN)
      .send({ type: 'IN', items: [{ materialId: ramId, serialNumbers: ['SN-C'], storageLocationId: closed }] });
    expect(res.status).toBe(400);
    expect(res.body.error.details[0].field).toBe('items.0.storageLocationId');
  });
});

describe('moving units', () => {
  it('moves the picked units, logs where each came from, and leaves stock alone', async () => {
    const [a, temp] = [await unit('SN-A'), await unit('HW-001-TEMP-SN-01')];
    const staff = await loginAs('staff');
    const res = await staff.post(MOVES).send({ unitIds: [a.id, temp.id], toStorageLocationId: roomB, note: 'ห้องเต็ม' });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      moveNo: expect.stringMatching(/^MOV-\d{8}-001$/),
      source: 'MOVE',
      note: 'ห้องเต็ม',
      movedBy: { fullName: 'ผู้ใช้ staff' },
      toStorageLocation: { id: roomB, name: 'ห้อง B' },
    });
    expect(res.body.data.items).toHaveLength(2);
    expect(res.body.data.items[0]).toMatchObject({ fromStorageLocation: { id: roomA }, unit: { serialNumber: 'HW-001-TEMP-SN-01' } });
    expect(await roomOf('SN-A')).toBe(roomB);
    expect(await roomOf('SN-B')).toBe(roomA);
    expect(await stockOf(ramId)).toBe(3);

    const detail = (await staff.get(`/api/v1/materials/${ramId}`)).body.data;
    expect(detail.stockByLocation).toEqual([
      { storageLocationId: roomA, name: 'ห้อง A', count: 1 },
      { storageLocationId: roomB, name: 'ห้อง B', count: 2 },
    ]);

    const list = await staff.get(MOVES).query({ storageLocationId: roomA, serial: 'sn-a' });
    expect(list.body.meta.total).toBe(1);
    expect((await staff.get(MOVES).query({ serial: 'SN-B' })).body.meta.total).toBe(0);
    expect((await staff.get(MOVES).query({ materialId: fx.paper.id })).body.meta.total).toBe(0);
  });

  it('refuses the whole move when one unit is out of stock or already in that room', async () => {
    const [a, b] = [await unit('SN-A'), await unit('SN-B')];
    await withdraw('user', { ...depts, items: [{ materialId: ramId, units: [{ unitId: b.id }] }] });
    const staff = await loginAs('staff');
    const issued = await staff.post(MOVES).send({ unitIds: [a.id, b.id], toStorageLocationId: roomB });
    expect(issued.status).toBe(409);
    expect(issued.body.error.code).toBe('UNIT_NOT_AVAILABLE');
    const same = await staff.post(MOVES).send({ unitIds: [a.id], toStorageLocationId: roomA });
    expect(same.status).toBe(400);
    expect(same.body.error.details[0].field).toBe('toStorageLocationId');
    expect((await staff.post(MOVES).send({ unitIds: [a.id], toStorageLocationId: closed })).status).toBe(400);
    expect(await roomOf('SN-A')).toBe(roomA);
    expect(await prisma.unitMove.count()).toBe(0);
  });

  it('is for STAFF and ADMIN only', async () => {
    const user = await loginAs('user');
    const a = await unit('SN-A');
    expect((await user.post(MOVES).send({ unitIds: [a.id], toStorageLocationId: roomB })).status).toBe(403);
    expect((await user.get(MOVES)).status).toBe(403);
  });

  it('counts as use of a room, so the room cannot be deleted', async () => {
    const empty = await prisma.storageLocation.create({ data: { name: 'ห้อง C' } });
    const a = await unit('SN-A');
    const admin = await loginAs('admin');
    await admin.post(MOVES).send({ unitIds: [a.id], toStorageLocationId: empty.id });
    await admin.post(MOVES).send({ unitIds: [a.id], toStorageLocationId: roomB });
    // No unit or material is in room C any more; only the move history is.
    const res = await admin.delete(`/api/v1/lookups/storage-locations/${empty.id}`);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('IN_USE');
  });
});

describe('returns', () => {
  it('puts returned units in the picked room and logs it as a return move', async () => {
    const a = await unit('SN-A');
    const issue = (await withdraw('user', { ...depts, items: [{ materialId: ramId, units: [{ unitId: a.id }] }] })).body.data;
    const staff = await loginAs('staff');
    // The dialog offers the room the unit was in.
    const returnable = (await staff.get(`${TXN}/${issue.id}/return`)).body.data;
    expect(returnable.lines[0].units).toEqual([{ id: a.id, serialNumber: 'SN-A', storageLocationId: roomA }]);
    const res = await staff
      .post(`${TXN}/${issue.id}/return`)
      .send({ note: 'คืน', items: [{ materialId: ramId, quantity: 1, units: [{ unitId: a.id }], storageLocationId: roomB }] });
    expect(res.status).toBe(201);
    expect(await roomOf('SN-A')).toBe(roomB);
    const [move] = (await staff.get(MOVES)).body.data;
    expect(move).toMatchObject({ source: 'RETURN', returnTransaction: { id: res.body.data.id }, items: [{ fromStorageLocation: { id: roomA } }] });
  });

  it('keeps the room when none is picked', async () => {
    const a = await unit('SN-A');
    const issue = (await withdraw('user', { ...depts, items: [{ materialId: ramId, units: [{ unitId: a.id }] }] })).body.data;
    const res = await (await loginAs('staff'))
      .post(`${TXN}/${issue.id}/return`)
      .send({ note: 'คืน', items: [{ materialId: ramId, quantity: 1, units: [{ unitId: a.id }] }] });
    expect(res.status).toBe(201);
    expect(await roomOf('SN-A')).toBe(roomA);
    expect(await prisma.unitMove.count()).toBe(0);
  });
});

describe('deleting and restoring a material', () => {
  it('takes its moves along and puts them back', async () => {
    const a = await unit('SN-A');
    const admin = await loginAs('admin');
    await admin.post(MOVES).send({ unitIds: [a.id], toStorageLocationId: roomB });
    const log = (await admin.delete(`/api/v1/materials/${ramId}`).send({ confirmCode: 'HW-001', reason: 'ทดสอบ' })).body.data;
    expect(await prisma.unitMove.count()).toBe(0);
    expect((await admin.post(`/api/v1/deletion-logs/${log.id}/restore`).send({ reason: 'กู้' })).status).toBe(200);
    expect(await prisma.unitMoveItem.count()).toBe(1);
    expect(await roomOf('SN-A')).toBe(roomB);
  });

  it('is blocked by a move that holds units of another material', async () => {
    const other = await prisma.material.create({
      data: { code: 'HW-002', name: 'SSD', unit: 'ชิ้น', minStock: 0, categoryId: fx.category.id, trackingType: 'SERIAL' },
    });
    const admin = await loginAs('admin');
    await admin.post(TXN).send({ type: 'IN', items: [{ materialId: other.id, serialNumbers: ['SSD-1'] }] });
    const move = (await admin.post(MOVES).send({ unitIds: [(await unit('SN-A')).id, (await unit('SSD-1')).id], toStorageLocationId: roomB }))
      .body.data;
    const res = await admin.delete(`/api/v1/materials/${ramId}`).send({ confirmCode: 'HW-001', reason: 'ทดสอบ' });
    expect(res.status).toBe(409);
    expect(res.body.error.message).toContain(move.moveNo);
  });
});
