import type { z } from 'zod';
import type { listMovesSchema, listUnitsSchema, MoveUnitsInput } from '../dtos/index.js';
import type { Prisma } from '../generated/prisma/client.js';
import { prisma, type Tx } from '../lib/prisma.js';
import type { SessionUser } from '../middlewares/auth.middleware.js';
import { AppError, notFound } from '../utils/app-error.js';
import { bangkokDayStart, DAY_MS } from '../utils/date.js';
import { skipTake } from '../utils/http.js';
import { nextReferenceNo } from './transaction.service.js';

// Serial-number lookups (spec v2.2 §3). Response shape: frontend/src/app/shared/models/unit.ts

const unitSelect = {
  id: true,
  serialNumber: true,
  isTempSerial: true,
  status: true,
  createdAt: true,
  material: {
    select: { id: true, code: true, name: true, brand: true, model: true, image: { select: { updatedAt: true } } },
  },
  storageLocation: { select: { id: true, name: true } },
  // Latest movement tells where an issued unit went.
  movements: {
    take: 1,
    orderBy: { transaction: { createdAt: 'desc' } },
    select: {
      remark: true,
      transaction: {
        select: {
          id: true,
          type: true,
          referenceNo: true,
          createdAt: true,
          requesterName: true,
          usingDepartment: { select: { id: true, name: true } },
        },
      },
    },
  },
} satisfies Prisma.MaterialUnitSelect;

type UnitRow = Prisma.MaterialUnitGetPayload<{ select: typeof unitSelect }>;

const toDto = ({ movements, material: { image, ...material }, ...u }: UnitRow) => ({
  ...u,
  material: { ...material, imageUpdatedAt: image?.updatedAt ?? null },
  lastMovement: movements[0] ? { ...movements[0].transaction, remark: movements[0].remark } : null,
});

export async function listUnits(q: z.infer<typeof listUnitsSchema>, materialId?: string) {
  const where: Prisma.MaterialUnitWhereInput = {
    ...(materialId && { materialId }),
    ...(q.status && { status: q.status }),
    ...(q.tempOnly && { isTempSerial: true }),
    ...(q.search && { serialNumber: { contains: q.search, mode: 'insensitive' } }),
  };
  const [items, total] = await Promise.all([
    prisma.materialUnit.findMany({ where, select: unitSelect, orderBy: { serialNumber: 'asc' }, ...skipTake(q) }),
    prisma.materialUnit.count({ where }),
  ]);
  return { items: items.map(toDto), total };
}

/** ADMIN fixes a serial number (typically replacing a -TEMP-SN- placeholder). */
export async function updateSerial(id: string, serialNumber: string) {
  if (!(await prisma.materialUnit.findUnique({ where: { id } }))) throw notFound('ไม่พบ S/N');
  const taken = await prisma.materialUnit.findFirst({
    where: { serialNumber: { equals: serialNumber, mode: 'insensitive' }, NOT: { id } },
  });
  if (taken) {
    throw new AppError(409, 'DUPLICATE_SERIAL', 'S/N นี้มีอยู่แล้ว', [{ field: 'serialNumber', message: 'S/N นี้มีอยู่แล้ว' }]);
  }
  return toDto(
    await prisma.materialUnit.update({ where: { id }, data: { serialNumber, isTempSerial: false }, select: unitSelect }),
  );
}

// ---- moves between storage rooms (D23) ----

/** Response shape: frontend/src/app/shared/models/unit-move.ts */
const moveSelect = {
  id: true,
  moveNo: true,
  createdAt: true,
  note: true,
  source: true,
  movedBy: { select: { id: true, fullName: true } },
  toStorageLocation: { select: { id: true, name: true } },
  returnTransaction: { select: { id: true, referenceNo: true } },
  items: {
    orderBy: { unit: { serialNumber: 'asc' } },
    select: {
      fromStorageLocation: { select: { id: true, name: true } },
      unit: {
        select: { id: true, serialNumber: true, isTempSerial: true, material: { select: { id: true, code: true, name: true } } },
      },
    },
  },
} satisfies Prisma.UnitMoveSelect;

const unavailable = () =>
  new AppError(409, 'UNIT_NOT_AVAILABLE', 'มีบาง S/N ที่ไม่อยู่ในคลังแล้ว (ถูกเบิกหรือยกเลิก) กรุณาเลือกใหม่');

/** Locks the in-stock units in id order (same order everywhere, so two moves cannot deadlock). */
const lockInStock = (tx: Tx, ids: string[]) =>
  tx.$queryRaw<{ id: string; storage_location_id: string | null }[]>`
    SELECT id, storage_location_id FROM material_units
    WHERE id = ANY(${ids}::text[]) AND status = 'IN_STOCK' ORDER BY id FOR UPDATE`;

/**
 * Puts locked units in a room and writes the move with where each came from. Units already there
 * are left out; returns null when none had to move. Never touches currentQuantity.
 */
export async function recordMove(
  tx: Tx,
  user: SessionUser,
  units: { id: string; storage_location_id: string | null }[],
  to: string,
  extra: { note?: string | null; source?: 'MOVE' | 'RETURN'; returnTransactionId?: string } = {},
) {
  const moving = units.filter((u) => u.storage_location_id !== to);
  if (!moving.length) return null;
  const ids = moving.map((u) => u.id);
  const { count } = await tx.materialUnit.updateMany({
    where: { id: { in: ids }, status: 'IN_STOCK' },
    data: { storageLocationId: to },
  });
  if (count !== ids.length) throw unavailable();
  return tx.unitMove.create({
    data: {
      ...extra,
      moveNo: await nextReferenceNo(tx, undefined, 'MOV'),
      toStorageLocationId: to,
      movedById: user.id,
      items: { create: moving.map((u) => ({ unitId: u.id, fromStorageLocationId: u.storage_location_id })) },
    },
    select: moveSelect,
  });
}

/** Spec D23: all picked units move or none do. */
export async function moveUnits(user: SessionUser, input: MoveUnitsInput) {
  return prisma.$transaction(async (tx) => {
    const room = await tx.storageLocation.findUnique({ where: { id: input.toStorageLocationId } });
    if (!room?.isActive) {
      throw new AppError(400, 'VALIDATION_ERROR', 'ข้อมูลไม่ถูกต้อง', [
        { field: 'toStorageLocationId', message: 'ไม่พบสถานที่เก็บที่เลือก' },
      ]);
    }
    const units = await lockInStock(tx, input.unitIds);
    if (units.length !== input.unitIds.length) throw unavailable();
    const already = units.filter((u) => u.storage_location_id === room.id).length;
    if (already) {
      throw new AppError(400, 'VALIDATION_ERROR', 'ข้อมูลไม่ถูกต้อง', [
        { field: 'toStorageLocationId', message: `มี ${already} ชิ้นที่อยู่ที่ "${room.name}" อยู่แล้ว` },
      ]);
    }
    return recordMove(tx, user, units, room.id, { note: input.note });
  });
}

export async function listMoves(q: z.infer<typeof listMovesSchema>) {
  const unit: Prisma.MaterialUnitWhereInput = {
    ...(q.materialId && { materialId: q.materialId }),
    ...(q.serial && { serialNumber: { contains: q.serial, mode: 'insensitive' } }),
  };
  const where: Prisma.UnitMoveWhereInput = {
    ...((q.from || q.to) && {
      createdAt: {
        ...(q.from && { gte: bangkokDayStart(q.from) }),
        ...(q.to && { lt: new Date(bangkokDayStart(q.to).getTime() + DAY_MS) }),
      },
    }),
    ...(q.storageLocationId && {
      OR: [{ toStorageLocationId: q.storageLocationId }, { items: { some: { fromStorageLocationId: q.storageLocationId } } }],
    }),
    ...((q.materialId || q.serial) && { items: { some: { unit } } }),
  };
  const [items, total] = await Promise.all([
    prisma.unitMove.findMany({ where, select: moveSelect, orderBy: [{ createdAt: 'desc' }, { moveNo: 'desc' }], ...skipTake(q) }),
    prisma.unitMove.count({ where }),
  ]);
  return { items, total };
}
