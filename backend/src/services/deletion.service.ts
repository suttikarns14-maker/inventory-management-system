import type { Prisma } from '../generated/prisma/client.js';
import { prisma, type Tx } from '../lib/prisma.js';
import type { SessionUser } from '../middlewares/auth.middleware.js';
import { AppError, notFound } from '../utils/app-error.js';
import { type PageQuery, skipTake } from '../utils/http.js';
import { materialKey } from './material.service.js';

// D19: an ADMIN may delete a (test) material together with the transactions and requests that hold
// only that material. Every deletion leaves an append-only DeletionLog with a full snapshot.

/** What a deletion would remove, and the shared records that block it. */
async function plan(db: Tx | typeof prisma, materialId: string) {
  const material = await db.material.findUnique({ where: { id: materialId } });
  if (!material) throw notFound('ไม่พบวัสดุ');
  const [transactions, requests, unitCount, moveRows] = await Promise.all([
    db.stockTransaction.findMany({
      where: { items: { some: { materialId } } },
      include: { items: true, units: true },
      orderBy: { createdAt: 'asc' },
    }),
    db.withdrawalRequest.findMany({
      where: { items: { some: { materialId } } },
      include: { items: true },
      orderBy: { createdAt: 'asc' },
    }),
    db.materialUnit.count({ where: { materialId } }),
    // D23: room moves of its units
    db.unitMove.findMany({
      where: { items: { some: { unit: { materialId } } } },
      include: { items: { include: { unit: { select: { materialId: true } } } } },
      orderBy: { createdAt: 'asc' },
    }),
  ]);
  const moves = moveRows.map(({ items, ...m }) => ({
    ...m,
    items: items.map(({ unit: _u, ...i }) => i),
    shared: items.some((i) => i.unit.materialId !== materialId),
  }));
  // Reversals and returns copy the items of their original, so they are already in `transactions`.
  const blockers = [
    ...transactions.filter((t) => t.items.some((i) => i.materialId !== materialId)).map((t) => t.referenceNo),
    ...requests.filter((r) => r.items.some((i) => i.materialId !== materialId)).map((r) => r.requestNo),
    ...moves.filter((m) => m.shared).map((m) => m.moveNo),
  ];
  return { material, transactions, requests, unitCount, moves: moves.map(({ shared: _s, ...m }) => m), blockers };
}

export async function deletionPreview(materialId: string) {
  const p = await plan(prisma, materialId);
  return {
    unitCount: p.unitCount,
    referenceNos: p.transactions.map((t) => t.referenceNo),
    requestNos: p.requests.map((r) => r.requestNo),
    blockers: p.blockers,
  };
}

export async function deleteMaterial(admin: SessionUser, materialId: string, input: { confirmCode: string; reason: string }) {
  return prisma.$transaction(async (tx) => {
    // Waits for (and then blocks) any stock movement or new request of this material.
    await tx.$queryRaw`SELECT id FROM materials WHERE id = ${materialId} FOR UPDATE`;
    const p = await plan(tx, materialId);
    if (input.confirmCode.trim().toLowerCase() !== p.material.code.toLowerCase()) {
      throw new AppError(400, 'VALIDATION_ERROR', 'ข้อมูลไม่ถูกต้อง', [
        { field: 'confirmCode', message: 'SKU ไม่ตรง' },
      ]);
    }
    if (p.blockers.length) {
      throw new AppError(
        409,
        'SHARED_RECORDS',
        `ลบไม่ได้ เพราะรายการต่อไปนี้มีวัสดุอื่นอยู่ด้วย: ${p.blockers.slice(0, 10).join(', ')}${p.blockers.length > 10 ? ' ...' : ''}`,
      );
    }
    const units = await tx.materialUnit.findMany({ where: { materialId } });
    // D20: base64, since JSON.stringify would write a Buffer out byte by byte. The row goes by cascade.
    const photo = await tx.materialImage.findUnique({ where: { materialId } });
    const image = photo && { data: Buffer.from(photo.data).toString('base64'), updatedAt: photo.updatedAt, updatedById: photo.updatedById };
    const txIds = p.transactions.map((t) => t.id);
    const log = await tx.deletionLog.create({
      data: {
        materialCode: p.material.code,
        materialName: p.material.name,
        reason: input.reason,
        unitCount: units.length,
        referenceNos: p.transactions.map((t) => t.referenceNo),
        requestNos: p.requests.map((r) => r.requestNo),
        // Plain JSON (dates as ISO text, Decimal as string): everything needed to restore by hand.
        snapshot: JSON.parse(
          JSON.stringify({ material: p.material, units, transactions: p.transactions, requests: p.requests, image, moves: p.moves }),
        ) as Prisma.InputJsonValue,
        deletedById: admin.id,
      },
    });
    // Children first; transactions point at each other (reversal/return), so unlink before deleting.
    const moveIds = p.moves.map((m) => m.id);
    await tx.unitMoveItem.deleteMany({ where: { moveId: { in: moveIds } } });
    await tx.unitMove.deleteMany({ where: { id: { in: moveIds } } });
    await tx.transactionUnit.deleteMany({ where: { transactionId: { in: txIds } } });
    await tx.withdrawalRequestItem.deleteMany({ where: { requestId: { in: p.requests.map((r) => r.id) } } });
    await tx.withdrawalRequest.deleteMany({ where: { id: { in: p.requests.map((r) => r.id) } } });
    await tx.stockTransactionItem.deleteMany({ where: { transactionId: { in: txIds } } });
    await tx.stockTransaction.updateMany({ where: { id: { in: txIds } }, data: { reversalOfId: null, returnOfId: null } });
    await tx.stockTransaction.deleteMany({ where: { id: { in: txIds } } });
    await tx.materialUnit.deleteMany({ where: { materialId } });
    await tx.material.delete({ where: { id: materialId } });
    return logSummary({ ...log, deletedBy: admin, restore: null });
  });
}

const person = { select: { id: true, username: true, fullName: true } } as const;
const logInclude = { deletedBy: person, restore: { include: { restoredBy: person } } } as const;
type Person = { id: string; username: string; fullName: string };

function logSummary(log: {
  id: string; materialCode: string; materialName: string; reason: string; unitCount: number;
  referenceNos: string[]; requestNos: string[]; deletedAt: Date; deletedBy: Person;
  restore: { reason: string; restoredAt: Date; restoredBy: Person } | null;
}) {
  const pick = ({ id, username, fullName }: Person) => ({ id, username, fullName });
  const { id, materialCode, materialName, reason, unitCount, referenceNos, requestNos, deletedAt, restore } = log;
  return {
    id, materialCode, materialName, reason, unitCount, referenceNos, requestNos, deletedAt,
    deletedBy: pick(log.deletedBy),
    restore: restore && { reason: restore.reason, restoredAt: restore.restoredAt, restoredBy: pick(restore.restoredBy) },
  };
}

export async function listDeletionLogs(q: PageQuery) {
  const [rows, total] = await Promise.all([
    prisma.deletionLog.findMany({ omit: { snapshot: true }, include: logInclude, orderBy: { deletedAt: 'desc' }, ...skipTake(q) }),
    prisma.deletionLog.count(),
  ]);
  return { items: rows.map(logSummary), total };
}

export async function getDeletionLog(id: string) {
  const log = await prisma.deletionLog.findUnique({ where: { id }, include: logInclude });
  if (!log) throw notFound('ไม่พบประวัติการลบ');
  return { ...logSummary(log), snapshot: log.snapshot };
}

type Row = Record<string, unknown>;
interface Snapshot {
  material: Row & { id: string; code: string; name: string; brand: string | null; model: string | null };
  units: (Row & { serialNumber: string })[];
  transactions: (Row & { id: string; referenceNo: string; reversalOfId: string | null; returnOfId: string | null; items: Row[]; units: Row[] })[];
  requests: (Row & { requestNo: string; items: Row[] })[];
  /** D20. Missing in logs written before photos existed. */
  image?: { data: string; updatedAt: string; updatedById: string } | null;
  /** D23. Missing in logs written before room moves existed. */
  moves?: (Row & { moveNo: string; items: Row[] })[];
}

const conflict = (code: 'DUPLICATE_CODE' | 'DUPLICATE_SERIAL', message: string) => new AppError(409, code, message);
const listed = (xs: string[]) => `${xs.slice(0, 10).join(', ')}${xs.length > 10 ? ' ...' : ''}`;

/**
 * D19: puts a deleted material back with the same ids and numbers, so stock and history are as they
 * were. Refused when its code, name, serials or reference numbers were taken again since.
 */
export async function restoreDeletion(admin: SessionUser, logId: string, reason: string) {
  return prisma.$transaction(async (tx) => {
    const log = await tx.deletionLog.findUnique({ where: { id: logId }, include: { restore: true } });
    if (!log) throw notFound('ไม่พบประวัติการลบ');
    if (log.restore) throw new AppError(409, 'ALREADY_RESTORED', 'รายการนี้กู้คืนไปแล้ว');
    // Claim the log first: a second restore at the same time fails on the unique log_id.
    await tx.deletionRestore.create({ data: { logId, reason, restoredById: admin.id } });

    // shortcut: the snapshot is our own rows as JSON; a later column rename would need a mapping here.
    const s = log.snapshot as unknown as Snapshot;
    const m = s.material;
    if (await tx.material.findFirst({ where: { code: { equals: m.code, mode: 'insensitive' } } })) {
      throw conflict('DUPLICATE_CODE', `กู้คืนไม่ได้ เพราะมีวัสดุรหัส ${m.code} อยู่แล้ว`);
    }
    const key = materialKey(m.name, m.brand, m.model);
    const sameName = await tx.material.findMany({
      where: { name: { contains: m.name.trim().split(/\s+/)[0] ?? '', mode: 'insensitive' } },
      select: { code: true, name: true, brand: true, model: true },
    });
    const twin = sameName.find((x) => materialKey(x.name, x.brand, x.model) === key);
    if (twin) throw conflict('DUPLICATE_CODE', `กู้คืนไม่ได้ เพราะมีวัสดุชื่อ ยี่ห้อ และรุ่นนี้แล้ว (${twin.code})`);
    if (s.units.length) {
      const taken = await tx.$queryRaw<{ serial_number: string }[]>`
        SELECT serial_number FROM material_units WHERE lower(serial_number) = ANY(${s.units.map((u) => u.serialNumber.toLowerCase())})`;
      if (taken.length) throw conflict('DUPLICATE_SERIAL', `กู้คืนไม่ได้ เพราะ S/N ถูกใช้แล้ว: ${listed(taken.map((t) => t.serial_number))}`);
    }
    const usedRefs = [
      ...(await tx.stockTransaction.findMany({ where: { referenceNo: { in: log.referenceNos } }, select: { referenceNo: true } })).map((t) => t.referenceNo),
      ...(await tx.withdrawalRequest.findMany({ where: { requestNo: { in: log.requestNos } }, select: { requestNo: true } })).map((r) => r.requestNo),
      ...(await tx.unitMove.findMany({ where: { moveNo: { in: (s.moves ?? []).map((m) => m.moveNo) } }, select: { moveNo: true } })).map((m) => m.moveNo),
    ];
    if (usedRefs.length) throw conflict('DUPLICATE_CODE', `กู้คืนไม่ได้ เพราะเลขที่ถูกใช้แล้ว: ${listed(usedRefs)}`);

    await tx.material.create({ data: m as Prisma.MaterialUncheckedCreateInput });
    if (s.image) {
      await tx.materialImage.create({
        data: {
          materialId: m.id,
          data: new Uint8Array(Buffer.from(s.image.data, 'base64')),
          updatedAt: new Date(s.image.updatedAt),
          updatedById: s.image.updatedById,
        },
      });
    }
    await tx.materialUnit.createMany({ data: s.units as Prisma.MaterialUnitCreateManyInput[] });
    // Reversals and returns point at other transactions: insert unlinked, then link.
    await tx.stockTransaction.createMany({
      data: s.transactions.map(({ items: _i, units: _u, ...t }) => ({ ...t, reversalOfId: null, returnOfId: null })) as Prisma.StockTransactionCreateManyInput[],
    });
    for (const t of s.transactions.filter((t) => t.reversalOfId || t.returnOfId)) {
      await tx.stockTransaction.update({ where: { id: t.id }, data: { reversalOfId: t.reversalOfId, returnOfId: t.returnOfId } });
    }
    await tx.stockTransactionItem.createMany({ data: s.transactions.flatMap((t) => t.items) as Prisma.StockTransactionItemCreateManyInput[] });
    await tx.transactionUnit.createMany({ data: s.transactions.flatMap((t) => t.units) as Prisma.TransactionUnitCreateManyInput[] });
    await tx.withdrawalRequest.createMany({
      data: s.requests.map(({ items: _i, ...r }) => r) as Prisma.WithdrawalRequestCreateManyInput[],
    });
    await tx.withdrawalRequestItem.createMany({ data: s.requests.flatMap((r) => r.items) as Prisma.WithdrawalRequestItemCreateManyInput[] });
    const moves = s.moves ?? [];
    await tx.unitMove.createMany({ data: moves.map(({ items: _i, ...m }) => m) as Prisma.UnitMoveCreateManyInput[] });
    await tx.unitMoveItem.createMany({ data: moves.flatMap((m) => m.items) as Prisma.UnitMoveItemCreateManyInput[] });

    return logSummary((await tx.deletionLog.findUniqueOrThrow({ where: { id: logId }, omit: { snapshot: true }, include: logInclude })));
  });
}
