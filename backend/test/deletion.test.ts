import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma.js';
import { depts, loginAs, SIG, seedBasics, stockOf, withdraw } from './helpers.js';

// D19: an ADMIN deletes a test material with the transactions and requests that hold only it.

let fx: Awaited<ReturnType<typeof seedBasics>>;
beforeEach(async () => {
  fx = await seedBasics();
});

const TXN = '/api/v1/inventory/transactions';
const del = (code: string, reason = 'ข้อมูลทดสอบ') => ({ confirmCode: code, reason });

describe('deleting a material', () => {
  it('removes the material with its own history and logs a full snapshot', async () => {
    const admin = await loginAs('admin');
    const receipt = await admin.post(TXN).send({ type: 'IN', items: [{ materialId: fx.paper.id, quantity: 4, unitPrice: 10 }] });
    expect(receipt.status).toBe(201);
    const issue = (await withdraw('user', { ...depts, items: [{ materialId: fx.paper.id, quantity: 3 }] })).body.data;
    const back = await admin.post(`${TXN}/${issue.id}/return`).send({ note: 'คืน', items: [{ materialId: fx.paper.id, quantity: 1 }] });
    expect(back.status).toBe(201);
    const undo = await admin.post(`${TXN}/${receipt.body.data.id}/reverse`).send({ note: 'ผิด' });
    expect(undo.status).toBe(201);
    await (await loginAs('user')).post('/api/v1/inventory/requests').send({
      ...depts, signature: SIG, items: [{ materialId: fx.paper.id, quantity: 1 }],
    });

    const preview = await admin.get(`/api/v1/materials/${fx.paper.id}/deletion-preview`);
    expect(preview.body.data).toMatchObject({ unitCount: 0, blockers: [] });
    expect(preview.body.data.referenceNos).toHaveLength(4);
    expect(preview.body.data.requestNos).toHaveLength(2);

    const res = await admin.delete(`/api/v1/materials/${fx.paper.id}`).send(del('off-001 '));
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      materialCode: 'OFF-001', reason: 'ข้อมูลทดสอบ', referenceNos: preview.body.data.referenceNos, deletedBy: { username: 'admin' },
    });

    expect(await prisma.material.findUnique({ where: { id: fx.paper.id } })).toBeNull();
    expect(await prisma.stockTransaction.count()).toBe(0);
    expect(await prisma.withdrawalRequest.count()).toBe(0);
    expect(await stockOf(fx.pens.id)).toBe(3); // other materials untouched

    const list = await admin.get('/api/v1/deletion-logs');
    expect(list.body.meta.total).toBe(1);
    expect(list.body.data[0].snapshot).toBeUndefined();
    const log = (await admin.get(`/api/v1/deletion-logs/${res.body.data.id}`)).body.data;
    expect(log.snapshot.material.code).toBe('OFF-001');
    expect(log.snapshot.transactions).toHaveLength(4);
    expect(log.snapshot.requests[0].items[0].materialId).toBe(fx.paper.id);
  });

  it('deletes serial units and their movements', async () => {
    const admin = await loginAs('admin');
    const ram = await prisma.material.create({
      data: { code: 'RAM-01', name: 'RAM', unit: 'ชิ้น', categoryId: fx.category.id, trackingType: 'SERIAL' },
    });
    await admin.post(TXN).send({ type: 'IN', items: [{ materialId: ram.id, serialNumbers: ['A1', 'A2'] }] });
    const [unit] = await prisma.materialUnit.findMany({ where: { materialId: ram.id } });
    await withdraw('user', { ...depts, items: [{ materialId: ram.id, units: [{ unitId: unit!.id }] }] });

    const res = await admin.delete(`/api/v1/materials/${ram.id}`).send(del('RAM-01'));
    expect(res.status).toBe(200);
    expect(res.body.data.unitCount).toBe(2);
    expect(await prisma.materialUnit.count()).toBe(0);
    expect(await prisma.transactionUnit.count()).toBe(0);
  });

  it('refuses when a transaction also holds another material, and deletes nothing', async () => {
    const admin = await loginAs('admin');
    const mixed = await admin.post(TXN).send({
      type: 'IN', items: [{ materialId: fx.paper.id, quantity: 1 }, { materialId: fx.pens.id, quantity: 1 }],
    });
    const res = await admin.delete(`/api/v1/materials/${fx.paper.id}`).send(del('OFF-001'));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('SHARED_RECORDS');
    expect(res.body.error.message).toContain(mixed.body.data.referenceNo);
    expect((await admin.get(`/api/v1/materials/${fx.paper.id}/deletion-preview`)).body.data.blockers).toEqual([
      mixed.body.data.referenceNo,
    ]);
    expect(await prisma.material.count()).toBe(2);
    expect(await prisma.deletionLog.count()).toBe(0);
  });

  it('needs ADMIN, the matching code and a reason', async () => {
    const staff = await loginAs('staff');
    expect((await staff.delete(`/api/v1/materials/${fx.paper.id}`).send(del('OFF-001'))).status).toBe(403);
    expect((await staff.get('/api/v1/deletion-logs')).status).toBe(403);
    const admin = await loginAs('admin');
    const wrong = await admin.delete(`/api/v1/materials/${fx.paper.id}`).send(del('OFF-002'));
    expect(wrong.status).toBe(400);
    expect(wrong.body.error.details).toEqual([{ field: 'confirmCode', message: 'SKU ไม่ตรง' }]);
    const noReason = await admin.delete(`/api/v1/materials/${fx.paper.id}`).send(del('OFF-001', ' '));
    expect(noReason.body.error.details[0].field).toBe('reason');
    expect(await prisma.material.count()).toBe(2);
  });

  it('keeps the log append-only even from SQL', async () => {
    const admin = await loginAs('admin');
    await admin.delete(`/api/v1/materials/${fx.paper.id}`).send(del('OFF-001'));
    await expect(prisma.$executeRaw`UPDATE deletion_logs SET reason = 'x'`).rejects.toThrow(/append-only/);
    await expect(prisma.$executeRaw`DELETE FROM deletion_logs`).rejects.toThrow(/append-only/);
  });
});

describe('restoring a deleted material', () => {
  const LOGS = '/api/v1/deletion-logs';
  /** Paper with a receipt (reversed), an approved withdrawal with a return, and a pending request. */
  async function history() {
    const admin = await loginAs('admin');
    const receipt = (await admin.post(TXN).send({ type: 'IN', items: [{ materialId: fx.paper.id, quantity: 4, unitPrice: 12.5 }] })).body.data;
    const issue = (await withdraw('user', { ...depts, items: [{ materialId: fx.paper.id, quantity: 3 }] })).body.data;
    await admin.post(`${TXN}/${issue.id}/return`).send({ note: 'คืน', items: [{ materialId: fx.paper.id, quantity: 1 }] });
    await admin.post(`${TXN}/${receipt.id}/reverse`).send({ note: 'ผิด' });
    await (await loginAs('user')).post('/api/v1/inventory/requests').send({
      ...depts, signature: SIG, items: [{ materialId: fx.paper.id, quantity: 1 }],
    });
    return { admin, receipt, issue };
  }

  it('puts everything back as it was, once', async () => {
    const { admin, receipt, issue } = await history();
    const before = (await admin.get(`${TXN}/${issue.id}`)).body.data;
    const stock = await stockOf(fx.paper.id);
    const log = (await admin.delete(`/api/v1/materials/${fx.paper.id}`).send(del('OFF-001'))).body.data;

    const res = await admin.post(`${LOGS}/${log.id}/restore`).send({ reason: 'ลบผิดตัว' });
    expect(res.status).toBe(200);
    expect(res.body.data.restore).toMatchObject({ reason: 'ลบผิดตัว', restoredBy: { username: 'admin' } });

    expect(await stockOf(fx.paper.id)).toBe(stock);
    expect(await prisma.stockTransaction.count()).toBe(4);
    expect(await prisma.withdrawalRequest.count()).toBe(2);
    expect((await admin.get(`${TXN}/${issue.id}`)).body.data).toEqual(before);
    const reversed = (await admin.get(`${TXN}/${receipt.id}`)).body.data;
    expect(reversed.reversedBy).not.toBeNull();
    expect(reversed.items[0].unitPrice).toBe('12.5');

    const again = await admin.post(`${LOGS}/${log.id}/restore`).send({ reason: 'อีกครั้ง' });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('ALREADY_RESTORED');
    expect((await admin.get(LOGS)).body.data[0].restore.reason).toBe('ลบผิดตัว');
  });

  it('brings serial units back with their status and movements', async () => {
    const admin = await loginAs('admin');
    const ram = await prisma.material.create({
      data: { code: 'RAM-01', name: 'RAM', unit: 'ชิ้น', categoryId: fx.category.id, trackingType: 'SERIAL' },
    });
    await admin.post(TXN).send({ type: 'IN', items: [{ materialId: ram.id, serialNumbers: ['A1', 'A2'] }] });
    const [unit] = await prisma.materialUnit.findMany({ where: { materialId: ram.id }, orderBy: { serialNumber: 'asc' } });
    await withdraw('user', { ...depts, items: [{ materialId: ram.id, units: [{ unitId: unit!.id, remark: 'NB01' }] }] });
    const units = await prisma.materialUnit.findMany({ orderBy: { serialNumber: 'asc' } });
    const moves = await prisma.transactionUnit.findMany({ orderBy: [{ transactionId: 'asc' }, { unitId: 'asc' }] });

    const log = (await admin.delete(`/api/v1/materials/${ram.id}`).send(del('RAM-01'))).body.data;
    expect((await admin.post(`${LOGS}/${log.id}/restore`).send({ reason: 'กู้' })).status).toBe(200);
    expect(await prisma.materialUnit.findMany({ orderBy: { serialNumber: 'asc' } })).toEqual(units);
    expect(await prisma.transactionUnit.findMany({ orderBy: [{ transactionId: 'asc' }, { unitId: 'asc' }] })).toEqual(moves);
    expect(await stockOf(ram.id)).toBe(1);
  });

  /** D25: an approved proxy withdrawal of paper that the requester has signed for. */
  async function signedProxy() {
    const REQ = '/api/v1/inventory/requests';
    const staff = await loginAs('staff');
    const items = [{ materialId: fx.paper.id, quantity: 2 }];
    const { id } = (await staff.post(REQ).send({ ...depts, signedByProxy: true, signature: SIG, items })).body.data;
    const admin = await loginAs('admin');
    expect((await admin.post(`${REQ}/${id}/approve`).send({ signature: SIG, items })).status).toBe(200);
    expect((await staff.post(`${REQ}/${id}/receive`).send({ signature: SIG })).status).toBe(200);
    return { admin, id: id as string };
  }

  it('restores the proxy signature and receipt', async () => {
    const { admin, id } = await signedProxy();
    const before = await prisma.withdrawalRequest.findUniqueOrThrow({ where: { id } });
    const log = (await admin.delete(`/api/v1/materials/${fx.paper.id}`).send(del('OFF-001'))).body.data;
    expect((await admin.post(`${LOGS}/${log.id}/restore`).send({ reason: 'กู้' })).status).toBe(200);
    expect(await prisma.withdrawalRequest.findUniqueOrThrow({ where: { id } })).toEqual(before);
  });

  it('restores a log written before proxy signatures existed', async () => {
    const { admin, id } = await signedProxy();
    const log = (await admin.delete(`/api/v1/materials/${fx.paper.id}`).send(del('OFF-001'))).body.data;
    const { id: _id, snapshot, deletedAt: _d, ...fields } = await prisma.deletionLog.findUniqueOrThrow({ where: { id: log.id } });
    const now = snapshot as { requests: Record<string, unknown>[] };
    const requests = now.requests.map(
      ({ signedByProxy: _p, receiverSignature: _s, receivedAt: _a, receivedById: _b, ...r }) => r,
    );
    const old = await prisma.deletionLog.create({ data: { ...fields, snapshot: { ...now, requests } as object } });

    expect((await admin.post(`${LOGS}/${old.id}/restore`).send({ reason: 'กู้' })).status).toBe(200);
    expect(await prisma.withdrawalRequest.findUniqueOrThrow({ where: { id } })).toMatchObject({
      signedByProxy: false,
      receiverSignature: null,
      receivedAt: null,
      receivedById: null,
    });
  });

  it('refuses when the code or a serial was taken again, and restores nothing', async () => {
    const admin = await loginAs('admin');
    const ram = await prisma.material.create({
      data: { code: 'RAM-01', name: 'RAM', unit: 'ชิ้น', categoryId: fx.category.id, trackingType: 'SERIAL' },
    });
    await admin.post(TXN).send({ type: 'IN', items: [{ materialId: ram.id, serialNumbers: ['A1'] }] });
    const log = (await admin.delete(`/api/v1/materials/${ram.id}`).send(del('RAM-01'))).body.data;

    const other = await prisma.material.create({
      data: { code: 'ram-01', name: 'RAM ใหม่', unit: 'ชิ้น', categoryId: fx.category.id, trackingType: 'SERIAL' },
    });
    const byCode = await admin.post(`${LOGS}/${log.id}/restore`).send({ reason: 'กู้' });
    expect(byCode.status).toBe(409);
    expect(byCode.body.error.message).toContain('RAM-01');

    await prisma.material.update({ where: { id: other.id }, data: { code: 'RAM-02' } });
    await admin.post(TXN).send({ type: 'IN', items: [{ materialId: other.id, serialNumbers: ['a1'] }] });
    const bySerial = await admin.post(`${LOGS}/${log.id}/restore`).send({ reason: 'กู้' });
    expect(bySerial.status).toBe(409);
    expect(bySerial.body.error.code).toBe('DUPLICATE_SERIAL');

    expect(await prisma.deletionRestore.count()).toBe(0);
    expect(await prisma.material.findUnique({ where: { id: ram.id } })).toBeNull();
    await expect(prisma.$executeRaw`DELETE FROM deletion_restores`).resolves.toBe(0); // no rows to hit the trigger
  });

  it('needs ADMIN and a reason', async () => {
    const admin = await loginAs('admin');
    const log = (await admin.delete(`/api/v1/materials/${fx.paper.id}`).send(del('OFF-001'))).body.data;
    expect((await (await loginAs('staff')).post(`${LOGS}/${log.id}/restore`).send({ reason: 'x' })).status).toBe(403);
    const noReason = await admin.post(`${LOGS}/${log.id}/restore`).send({ reason: ' ' });
    expect(noReason.body.error.details[0].field).toBe('reason');
    await admin.post(`${LOGS}/${log.id}/restore`).send({ reason: 'กู้' });
    await expect(prisma.$executeRaw`UPDATE deletion_restores SET reason = 'x'`).rejects.toThrow(/append-only/);
  });
});

describe('the photo through delete and restore (D20)', () => {
  const LOGS = '/api/v1/deletion-logs';
  const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]);
  const photo = async (agent: Awaited<ReturnType<typeof loginAs>>) =>
    (await agent.get(`/api/v1/materials/${fx.paper.id}/image`).buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = [];
      r.on('data', (c: Buffer) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    }));

  it('keeps the photo in the snapshot and puts it back on restore', async () => {
    const admin = await loginAs('admin');
    await admin.put(`/api/v1/materials/${fx.paper.id}/image`).set('Content-Type', 'image/jpeg').send(JPEG);
    const log = (await admin.delete(`/api/v1/materials/${fx.paper.id}`).send(del('OFF-001'))).body.data;
    const saved = await prisma.deletionLog.findUniqueOrThrow({ where: { id: log.id } });
    expect((saved.snapshot as { image: { data: string } }).image.data).toBe(JPEG.toString('base64'));
    expect(await prisma.materialImage.count()).toBe(0);

    expect((await admin.post(`${LOGS}/${log.id}/restore`).send({ reason: 'กู้' })).status).toBe(200);
    const res = await photo(admin);
    expect(res.status).toBe(200);
    expect(Buffer.compare(res.body as Buffer, JPEG)).toBe(0);
  });

  it('restores a log written before photos existed', async () => {
    const admin = await loginAs('admin');
    const log = (await admin.delete(`/api/v1/materials/${fx.paper.id}`).send(del('OFF-001'))).body.data;
    const first = await prisma.deletionLog.findUniqueOrThrow({ where: { id: log.id } });
    const { image: _image, ...oldSnapshot } = first.snapshot as Record<string, unknown>;
    const { id: _id, snapshot: _s, deletedAt: _d, ...fields } = first;
    const old = await prisma.deletionLog.create({ data: { ...fields, snapshot: oldSnapshot as object } });

    expect((await admin.post(`${LOGS}/${old.id}/restore`).send({ reason: 'กู้' })).status).toBe(200);
    expect(await stockOf(fx.paper.id)).toBe(20);
    expect(await prisma.materialImage.count()).toBe(0);
  });
});
