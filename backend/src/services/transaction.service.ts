import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import type {
  CreateTransactionInput,
  FillDepartmentsInput,
  ReturnInput,
  WithdrawalHeaderInput,
  historySchema,
  TransactionItemInput,
} from '../dtos/index.js';
import { Prisma, type TrackingType, type TransactionType } from '../generated/prisma/client.js';
import { prisma, type Tx } from '../lib/prisma.js';
import type { SessionUser } from '../middlewares/auth.middleware.js';
import { AppError, type FieldError, notFound } from '../utils/app-error.js';
import { FLOORS } from '../utils/constants.js';
import { bangkokDate, bangkokDayStart, DAY_MS } from '../utils/date.js';
import { skipTake } from '../utils/http.js';
import { recordMove } from './unit.service.js';

// ---- response shape: frontend/src/app/shared/models/transaction.ts ----

const ref = { select: { id: true, name: true } } as const;
export const transactionSelect = {
  id: true,
  type: true,
  referenceNo: true,
  note: true,
  createdAt: true,
  fiscalYear: true,
  projectName: true,
  requesterName: true,
  floor: true,
  purpose: true,
  createdBy: { select: { id: true, fullName: true } },
  requester: { select: { id: true, fullName: true } },
  requestingDepartment: ref,
  usingDepartment: ref,
  building: ref,
  reversalOf: { select: { id: true, referenceNo: true } },
  reversedBy: { select: { id: true, referenceNo: true } },
  returnOf: { select: { id: true, referenceNo: true } },
  // Live returns only (D18); a reversed return no longer counts.
  returns: {
    where: { reversedBy: { is: null } },
    orderBy: { createdAt: 'asc' },
    select: { id: true, referenceNo: true, items: { select: { materialId: true, quantity: true } } },
  },
  items: {
    select: {
      id: true,
      materialId: true,
      quantity: true,
      unitPrice: true,
      material: { select: { id: true, code: true, name: true, unit: true, trackingType: true } },
    },
  },
  units: {
    select: {
      remark: true,
      unit: { select: { id: true, materialId: true, serialNumber: true, isTempSerial: true } },
    },
  },
} satisfies Prisma.StockTransactionSelect;

type TransactionRow = Prisma.StockTransactionGetPayload<{ select: typeof transactionSelect }>;

/** Moves the serial numbers under the item of their material. */
export function toTransactionDto({ units, ...t }: TransactionRow) {
  return {
    ...t,
    items: t.items.map((item) => ({
      ...item,
      units: units
        .filter((u) => u.unit.materialId === item.materialId)
        .map((u) => ({ id: u.unit.id, serialNumber: u.unit.serialNumber, isTempSerial: u.unit.isTempSerial, remark: u.remark }))
        .sort((a, b) => a.serialNumber.localeCompare(b.serialNumber)),
    })),
  };
}

// ---- reference numbers ----

/** TXN-YYYYMMDD-NNN from a per-day counter (spec §5.2). The row lock serialises same-day numbering. */
export async function nextReferenceNo(tx: Tx, date = bangkokDate(), prefix: 'TXN' | 'REQ' | 'MOV' = 'TXN'): Promise<string> {
  const day = date.replaceAll('-', '');
  // TXN keeps its original key (YYYYMMDD); requests (D17) and moves (D23) count separately.
  const key = prefix === 'TXN' ? day : `${prefix}-${day}`;
  const [row] = await tx.$queryRaw<{ last_value: number }[]>`
    INSERT INTO reference_counters (date, last_value) VALUES (${key}, 1)
    ON CONFLICT (date) DO UPDATE SET last_value = reference_counters.last_value + 1
    RETURNING last_value`;
  return `${prefix}-${day}-${String(row!.last_value).padStart(3, '0')}`;
}

// ---- core movement ----

export interface Line {
  materialId: string;
  quantity: number;
  unitPrice?: number | undefined;
  /** SERIAL + IN: new serial numbers; "-" = none, a <code>-TEMP-SN-NN placeholder is created */
  serialNumbers?: string[];
  /** Subset of serialNumbers that are import placeholders (-TEMP-SN-) */
  tempSerials?: Set<string>;
  /** D23: room of the new units; null/omitted = the material's usual room */
  storageLocationId?: string | null;
  /** SERIAL + OUT, or any reversal: existing units */
  units?: { unitId: string; remark: string | null }[];
}

export type Header = Omit<
  Prisma.StockTransactionUncheckedCreateInput,
  'id' | 'type' | 'referenceNo' | 'createdById' | 'items' | 'units' | 'reversalOfId'
>;

const fieldError = (field: string, message: string) =>
  new AppError(400, 'VALIDATION_ERROR', 'ข้อมูลไม่ถูกต้อง', [{ field, message }]);

/**
 * Spec §5.1 + v2.2 §2.3. One DB transaction: stock, units, header, items, links and the
 * reference counter commit or roll back together.
 */
export async function applyTransaction(
  user: SessionUser,
  type: TransactionType,
  header: Header,
  lines: Line[],
  reversalOfId: string | null = null,
  /** Run inside a caller's DB transaction (imports); otherwise opens its own. */
  outer?: Tx,
) {
  // Same lock order for every request, so two multi-line transactions cannot deadlock.
  const items = [...lines].sort((a, b) => a.materialId.localeCompare(b.materialId));

  const run = async (tx: Tx) => {
    const materials = await tx.material.findMany({
      where: { id: { in: items.map((i) => i.materialId) } },
      select: { id: true, code: true, name: true, unit: true, trackingType: true, storageLocationId: true },
    });
    const byId = new Map(materials.map((m) => [m.id, m]));
    for (const item of items) {
      const m = byId.get(item.materialId);
      if (!m) throw notFound('ไม่พบวัสดุบางรายการ');
    }
    // Reversing a receipt voids its units; reversing a return (D18) hands them back out (ISSUED).
    const voidUnits =
      type === 'OUT' &&
      !!reversalOfId &&
      !(await tx.stockTransaction.findUniqueOrThrow({ where: { id: reversalOfId }, select: { returnOfId: true } })).returnOfId;

    const newUnits: {
      id: string;
      materialId: string;
      serialNumber: string;
      isTempSerial: boolean;
      storageLocationId: string | null;
    }[] = [];
    const links: { unitId: string; remark: string | null }[] = [];

    for (const item of items) {
      const m = byId.get(item.materialId)!;

      // Serial units change state first; the quantity update below then keeps the totals in sync.
      if (item.serialNumbers) {
        const missing = item.serialNumbers.filter((s) => s === NO_SERIAL).length;
        const temps = missing ? await nextTempSerials(tx, m.code, missing) : [];
        const tempSerials = new Set([...(item.tempSerials ?? []), ...temps]);
        for (const serialNumber of [...item.serialNumbers.filter((s) => s !== NO_SERIAL), ...temps]) {
          const id = randomUUID();
          newUnits.push({
            id,
            materialId: m.id,
            serialNumber,
            isTempSerial: tempSerials.has(serialNumber),
            storageLocationId: item.storageLocationId || m.storageLocationId,
          });
          links.push({ unitId: id, remark: null });
        }
      } else if (item.units) {
        const ids = item.units.map((u) => u.unitId);
        // IN (reversing a withdrawal): ISSUED -> IN_STOCK. OUT: IN_STOCK -> ISSUED, or for a
        // reversed receipt IN_STOCK -> VOID. Conditional, so two people cannot take the same unit.
        const from = type === 'IN' ? 'ISSUED' : 'IN_STOCK';
        const to = type === 'IN' ? 'IN_STOCK' : voidUnits ? 'VOID' : 'ISSUED';
        const { count } = await tx.materialUnit.updateMany({
          where: { id: { in: ids }, materialId: m.id, status: from },
          data: { status: to },
        });
        if (count !== ids.length) {
          throw new AppError(
            400,
            reversalOfId ? 'INSUFFICIENT_STOCK' : 'UNIT_NOT_AVAILABLE',
            reversalOfId
              ? `วัสดุ "${m.name}" บางชิ้นของรายการนี้ถูกเบิกไปแล้ว จึงยกเลิกไม่ได้`
              : `วัสดุ "${m.name}" มีบาง S/N ที่ถูกเบิกไปแล้วหรือไม่อยู่ในคลัง กรุณาเลือกใหม่`,
          );
        }
        links.push(...item.units);
      }

      if (type === 'IN') {
        await tx.material.update({
          where: { id: m.id },
          data: { currentQuantity: { increment: item.quantity } },
        });
        continue;
      }
      // Check and deduct in one statement: safe under concurrent withdrawals (never read-then-write).
      const { count } = await tx.material.updateMany({
        where: { id: m.id, currentQuantity: { gte: item.quantity } },
        data: { currentQuantity: { decrement: item.quantity } },
      });
      if (count === 0) {
        const { currentQuantity } = await tx.material.findUniqueOrThrow({
          where: { id: m.id },
          select: { currentQuantity: true },
        });
        throw new AppError(
          400,
          'INSUFFICIENT_STOCK',
          `วัสดุ "${m.name}" คงเหลือ ${currentQuantity} ${m.unit} ไม่พอเบิก ${item.quantity} ${m.unit}`,
        );
      }
    }

    if (newUnits.length) {
      await assertSerialsFree(tx, newUnits.map((u) => u.serialNumber));
      await tx.materialUnit.createMany({ data: newUnits });
    }

    const txn = await tx.stockTransaction.create({
      data: {
        ...header,
        type,
        referenceNo: await nextReferenceNo(tx),
        createdById: user.id,
        reversalOfId,
        items: {
          create: items.map((i) => ({
            materialId: i.materialId,
            quantity: i.quantity,
            unitPrice: type === 'IN' ? i.unitPrice : undefined,
          })),
        },
      },
      select: { id: true },
    });
    if (links.length) {
      await tx.transactionUnit.createMany({ data: links.map((l) => ({ ...l, transactionId: txn.id })) });
    }
    return toTransactionDto(await tx.stockTransaction.findUniqueOrThrow({ where: { id: txn.id }, select: transactionSelect }));
  };
  return outer ? run(outer) : prisma.$transaction(run);
}

export const NO_SERIAL = '-';

/** The next `count` free placeholders for a material: <code>-TEMP-SN-NN, numbered after the highest one. */
async function nextTempSerials(tx: Tx, code: string, count: number): Promise<string[]> {
  const prefix = `${code}-TEMP-SN-`;
  const [row] = await tx.$queryRaw<{ n: number }[]>`
    SELECT coalesce(max(substring(serial_number from char_length(${prefix}) + 1)::int), 0)::int AS n
    FROM material_units WHERE lower(serial_number) LIKE lower(${prefix}) || '%'
      AND substring(serial_number from char_length(${prefix}) + 1) ~ '^[0-9]+$'`;
  const start = row?.n ?? 0;
  return Array.from({ length: count }, (_, i) => `${prefix}${String(start + i + 1).padStart(2, '0')}`);
}

/** Rejects serial numbers that already exist (case-insensitive), listing them in the message. */
export async function assertSerialsFree(tx: Tx, serials: string[]): Promise<void> {
  const lower = serials.map((s) => s.toLowerCase());
  const repeated = lower.filter((s, i) => lower.indexOf(s) !== i);
  const existing = await tx.$queryRaw<{ serial_number: string }[]>`
    SELECT serial_number FROM material_units WHERE lower(serial_number) = ANY(${lower}::text[])`;
  const taken = [...new Set([...repeated, ...existing.map((e) => e.serial_number)])];
  if (taken.length) {
    throw new AppError(409, 'DUPLICATE_SERIAL', `S/N ซ้ำกับที่มีอยู่แล้ว: ${taken.slice(0, 10).join(', ')}${taken.length > 10 ? ' ...' : ''}`);
  }
}

// ---- create ----

export async function createTransaction(user: SessionUser, input: CreateTransactionInput) {
  // D17: withdrawals go through a signed request and an approval (request.service.ts).
  if (input.type === 'OUT') throw fieldError('type', 'การเบิกต้องส่งเป็นคำขอเบิกและรออนุมัติ');
  if (user.role === 'USER') {
    throw new AppError(403, 'FORBIDDEN', 'ไม่มีสิทธิ์บันทึกรับเข้า');
  }
  const trackingTypes = new Map(
    (
      await prisma.material.findMany({
        where: { id: { in: input.items.map((i) => i.materialId) } },
        select: { id: true, trackingType: true },
      })
    ).map((m) => [m.id, m.trackingType]),
  );
  const lines = input.items.map((item, i) => toLine(input.type, item, trackingTypes.get(item.materialId), i));
  await assertRooms(input.items.map((item, i) => [`items.${i}.storageLocationId`, item.storageLocationId]));
  return applyTransaction(user, input.type, receiptHeader(user, input), lines);
}

/** Checks the item has the fields its material's tracking type needs (spec v2.2 §3). */
export function toLine(
  type: TransactionType,
  item: Omit<TransactionItemInput, 'storageLocationId'> & { storageLocationId?: string | null },
  tracking: TrackingType | undefined,
  i: number,
): Line {
  const field = (name: string) => `items.${i}.${name}`;
  if (!tracking) throw notFound('ไม่พบวัสดุบางรายการ');
  if (tracking === 'QUANTITY') {
    if (!item.quantity) throw fieldError(field('quantity'), 'กรุณากรอกจำนวน');
    return { materialId: item.materialId, quantity: item.quantity, unitPrice: item.unitPrice };
  }
  if (type === 'IN') {
    if (!item.serialNumbers?.length) throw fieldError(field('serialNumbers'), 'วัสดุนี้ติดตามรายชิ้น กรุณากรอก S/N');
    return {
      materialId: item.materialId,
      quantity: item.serialNumbers.length,
      unitPrice: item.unitPrice,
      serialNumbers: item.serialNumbers,
      storageLocationId: item.storageLocationId,
    };
  }
  if (!item.units?.length) throw fieldError(field('units'), 'วัสดุนี้ติดตามรายชิ้น กรุณาเลือก S/N ที่เบิก');
  if (new Set(item.units.map((u) => u.unitId)).size !== item.units.length) {
    throw fieldError(field('units'), 'เลือก S/N ซ้ำ');
  }
  return {
    materialId: item.materialId,
    quantity: item.units.length,
    units: item.units.map((u) => ({ unitId: u.unitId, remark: u.remark })),
  };
}

/** D23: rooms picked for receipts and returns must exist and be in use. */
async function assertRooms(fields: [field: string, id: string | null | undefined][], db: Tx | typeof prisma = prisma) {
  const ids = [...new Set(fields.map(([, id]) => id).filter((id): id is string => !!id))];
  if (!ids.length) return;
  const active = new Set(
    (await db.storageLocation.findMany({ where: { id: { in: ids }, isActive: true }, select: { id: true } })).map((l) => l.id),
  );
  const errors = fields
    .filter(([, id]) => id && !active.has(id))
    .map(([field]) => ({ field, message: 'ไม่พบสถานที่เก็บที่เลือก' }));
  if (errors.length) throw new AppError(400, 'VALIDATION_ERROR', 'ข้อมูลไม่ถูกต้อง', errors);
}

function receiptHeader(user: SessionUser, input: CreateTransactionInput): Header {
  return {
    note: input.note,
    fiscalYear: input.fiscalYear ?? null,
    projectName: input.projectName,
    requesterName: user.fullName,
  };
}

/** Spec v2.2 D10/D11/Q2. */
export async function withdrawalHeader(user: SessionUser, input: WithdrawalHeaderInput): Promise<Header> {
  const errors: FieldError[] = [];

  // Requester: USER is always themselves; ADMIN/STAFF pick a user or type a name.
  let requesterId: string | null = user.id;
  let requesterName = user.fullName;
  if (user.role !== 'USER') {
    if (input.requesterId) {
      const requester = await prisma.user.findUnique({ where: { id: input.requesterId } });
      if (!requester?.isActive) errors.push({ field: 'requesterId', message: 'ไม่พบผู้เบิกที่เลือก' });
      else ({ id: requesterId, fullName: requesterName } = requester);
    } else if (input.requesterName) {
      requesterId = null;
      requesterName = input.requesterName;
    } else {
      errors.push({ field: 'requesterName', message: 'กรุณาระบุผู้เบิก' });
    }
  }

  const [requesting, using, building] = await Promise.all([
    input.requestingDepartmentId ? prisma.department.findUnique({ where: { id: input.requestingDepartmentId } }) : null,
    input.usingDepartmentId ? prisma.department.findUnique({ where: { id: input.usingDepartmentId } }) : null,
    input.buildingId ? prisma.building.findUnique({ where: { id: input.buildingId } }) : null,
  ]);
  if (!input.requestingDepartmentId) errors.push({ field: 'requestingDepartmentId', message: 'กรุณาเลือกหน่วยงานที่เบิก' });
  else if (!requesting?.isActive) errors.push({ field: 'requestingDepartmentId', message: 'ไม่พบหน่วยงานที่เลือก' });
  if (!input.usingDepartmentId) errors.push({ field: 'usingDepartmentId', message: 'กรุณาเลือกหน่วยงานที่ใช้' });
  else if (!using?.isActive) errors.push({ field: 'usingDepartmentId', message: 'ไม่พบหน่วยงานที่เลือก' });
  if (input.buildingId && !building?.isActive) errors.push({ field: 'buildingId', message: 'ไม่พบอาคารที่เลือก' });
  if (input.floor && !(FLOORS as readonly string[]).includes(input.floor)) {
    errors.push({ field: 'floor', message: 'ชั้นไม่ถูกต้อง' });
  }
  if (errors.length) throw new AppError(400, 'VALIDATION_ERROR', 'ข้อมูลไม่ถูกต้อง', errors);

  return {
    note: input.note,
    requesterId,
    requesterName,
    requestingDepartmentId: input.requestingDepartmentId,
    usingDepartmentId: input.usingDepartmentId,
    buildingId: input.buildingId,
    floor: input.floor,
    purpose: input.purpose,
  };
}

// ---- reversal ----

/** Row lock on a transaction: serialises returns, reversals and receipts of the same withdrawal (D18, D25). */
export const lockTransaction = (tx: Tx, id: string) => tx.$queryRaw`SELECT id FROM stock_transactions WHERE id = ${id} FOR UPDATE`;

/** Spec §5.3: never edit history; post the opposite movement instead. ADMIN only (route guard). */
export async function reverseTransaction(
  admin: SessionUser,
  id: string,
  note: string,
  /** D23: room for the serial units coming back from a withdrawal; null/omitted = each keeps its room. */
  storageLocationId?: string | null,
) {
  const alreadyReversed = () =>
    new AppError(409, 'ALREADY_REVERSED', 'รายการนี้ถูกยกเลิกไปแล้ว หรือเป็นรายการยกเลิก');
  try {
    return await prisma.$transaction(async (tx) => {
      await lockTransaction(tx, id);
      const original = await tx.stockTransaction.findUnique({
        where: { id },
        include: {
          items: true,
          units: { include: { unit: { select: { materialId: true } } } },
          reversedBy: { select: { id: true } },
          _count: { select: { returns: { where: { reversedBy: { is: null } } } } },
        },
      });
      if (!original) throw notFound('ไม่พบรายการ');
      if (original.reversedBy || original.reversalOfId) throw alreadyReversed();
      if (original._count.returns) {
        throw new AppError(409, 'HAS_RETURNS', 'รายการนี้มีการรับคืนแล้ว ต้องยกเลิกรายการรับคืนก่อน');
      }

      const lines: Line[] = original.items.map(({ materialId, quantity }) => {
        const units = original.units.filter((u) => u.unit.materialId === materialId);
        return {
          materialId,
          quantity,
          ...(units.length && { units: units.map((u) => ({ unitId: u.unitId, remark: u.remark })) }),
        };
      });
      if (storageLocationId) {
        // Only a reversed withdrawal brings units back into stock; a reversed receipt voids them.
        if (original.type !== 'OUT') throw fieldError('storageLocationId', 'เลือกสถานที่เก็บได้เฉพาะตอนยกเลิกรายการเบิก');
        await assertRooms([['storageLocationId', storageLocationId]], tx);
      }
      const fullNote = `ยกเลิก ${original.referenceNo}: ${note}`;
      const result = await applyTransaction(
        admin,
        original.type === 'IN' ? 'OUT' : 'IN',
        { note: fullNote, requesterName: admin.fullName },
        lines,
        original.id,
        tx,
      );
      // D23: units put in another room are recorded as a move, so no unit changes room silently.
      const unitIds = original.units.map((u) => u.unitId);
      if (storageLocationId && unitIds.length) {
        const units = await tx.$queryRaw<{ id: string; storage_location_id: string | null }[]>`
          SELECT id, storage_location_id FROM material_units WHERE id = ANY(${unitIds}::text[]) ORDER BY id FOR UPDATE`;
        await recordMove(tx, admin, units, storageLocationId, {
          note: fullNote,
          source: 'RETURN',
          returnTransactionId: result.id,
        });
      }
      return result;
    });
  } catch (e) {
    // Backstop: the unique reversal_of_id lets only one reversal win.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw alreadyReversed();
    throw e;
  }
}

// ---- returns (D18) ----

const notReturnable = () => new AppError(400, 'VALIDATION_ERROR', 'รับคืนได้เฉพาะรายการเบิกที่ยังไม่ถูกยกเลิก');

/** A withdrawal with, per line, how much is already back and which serial units can still come back. */
export async function returnable(id: string, db: Tx | typeof prisma = prisma) {
  const row = await db.stockTransaction.findUnique({ where: { id }, select: transactionSelect });
  if (!row) throw notFound('ไม่พบรายการ');
  if (row.type !== 'OUT' || row.reversalOf || row.reversedBy) throw notReturnable();
  const back = await db.transactionUnit.findMany({
    where: { transaction: { returnOfId: id, reversedBy: { is: null } } },
    select: { unitId: true },
  });
  const returnedUnits = new Set(back.map((u) => u.unitId));
  // D23: the room each unit was in, so the return dialog can offer it back.
  const rooms = new Map(
    (
      await db.materialUnit.findMany({
        where: { id: { in: row.units.map((u) => u.unit.id) } },
        select: { id: true, storageLocationId: true },
      })
    ).map((u) => [u.id, u.storageLocationId]),
  );
  const transaction = toTransactionDto(row);
  const lines = transaction.items.map(({ materialId, quantity, material, units }) => ({
    materialId,
    code: material.code,
    name: material.name,
    unit: material.unit,
    trackingType: material.trackingType,
    issued: quantity,
    returned: row.returns.flatMap((r) => r.items).filter((i) => i.materialId === materialId).reduce((n, i) => n + i.quantity, 0),
    units: units
      .filter((u) => !returnedUnits.has(u.id))
      .map(({ id, serialNumber }) => ({ id, serialNumber, storageLocationId: rooms.get(id) ?? null })),
  }));
  return { transaction, lines };
}

/** STAFF/ADMIN take back good items from a withdrawal: an IN linked to it, never more than was issued. */
export async function returnTransaction(user: SessionUser, id: string, input: ReturnInput) {
  return prisma.$transaction(async (tx) => {
    await lockTransaction(tx, id);
    const { transaction: t, lines } = await returnable(id, tx);

    const errors: FieldError[] = [];
    const moves: Line[] = [];
    for (const [i, item] of input.items.entries()) {
      const line = lines.find((l) => l.materialId === item.materialId);
      if (!line) {
        errors.push({ field: `items.${i}.materialId`, message: 'วัสดุนี้ไม่อยู่ในใบเบิก' });
        continue;
      }
      const left = line.issued - line.returned;
      if (item.quantity > left) {
        errors.push({ field: `items.${i}.quantity`, message: `คืนได้ไม่เกิน ${left} ${line.unit}` });
        continue;
      }
      if (line.trackingType === 'QUANTITY') {
        moves.push({ materialId: item.materialId, quantity: item.quantity });
        continue;
      }
      if (item.units?.length !== item.quantity) {
        errors.push({ field: `items.${i}.units`, message: 'กรุณาเลือก S/N ให้ครบตามจำนวน' });
        continue;
      }
      if (!item.units.every((u) => line.units.some((l) => l.id === u.unitId))) {
        throw new AppError(400, 'UNIT_NOT_AVAILABLE', `วัสดุ "${line.name}" มีบาง S/N ที่ไม่อยู่ในใบเบิกนี้หรือคืนไปแล้ว`);
      }
      moves.push({ materialId: item.materialId, quantity: item.quantity, units: item.units.map((u) => ({ unitId: u.unitId, remark: null })) });
    }
    if (errors.length) throw new AppError(400, 'VALIDATION_ERROR', 'ข้อมูลไม่ถูกต้อง', errors);
    await assertRooms(input.items.map((item, i) => [`items.${i}.storageLocationId`, item.storageLocationId]), tx);

    const result = await applyTransaction(
      user,
      'IN',
      {
        note: `คืนจาก ${t.referenceNo}: ${input.note}`,
        returnOfId: id,
        requesterId: t.requester?.id ?? null,
        requesterName: t.requesterName,
        requestingDepartmentId: t.requestingDepartment?.id ?? null,
        usingDepartmentId: t.usingDepartment?.id ?? null,
      },
      moves,
      null,
      tx,
    );
    // D23: returned units put in another room are recorded as a move, so no unit changes room silently.
    for (const item of input.items) {
      if (!item.storageLocationId || !item.units?.length) continue;
      const units = await tx.$queryRaw<{ id: string; storage_location_id: string | null }[]>`
        SELECT id, storage_location_id FROM material_units WHERE id = ANY(${item.units.map((u) => u.unitId)}::text[]) ORDER BY id FOR UPDATE`;
      await recordMove(tx, user, units, item.storageLocationId, {
        note: input.note,
        source: 'RETURN',
        returnTransactionId: result.id,
      });
    }
    return result;
  });
}

// ---- fill in missing departments ----

/**
 * The one allowed change to an existing transaction (decision D14): ADMIN fills in a department
 * that the import could not match. Only empty fields can be set, so nothing already recorded
 * is overwritten, and stock is not touched.
 */
export async function fillDepartments(admin: SessionUser, id: string, input: FillDepartmentsInput) {
  const txn = await prisma.stockTransaction.findUnique({ where: { id } });
  if (!txn) throw notFound('ไม่พบรายการ');
  if (txn.type !== 'OUT' || txn.reversalOfId) {
    throw new AppError(400, 'VALIDATION_ERROR', 'เติมหน่วยงานได้เฉพาะรายการเบิกจ่าย');
  }

  const [requesting, using] = await Promise.all([
    input.requestingDepartmentId ? prisma.department.findUnique({ where: { id: input.requestingDepartmentId } }) : null,
    input.usingDepartmentId ? prisma.department.findUnique({ where: { id: input.usingDepartmentId } }) : null,
  ]);
  const errors: FieldError[] = [];
  const filled = 'รายการนี้มีหน่วยงานอยู่แล้ว แก้ไขไม่ได้';
  if (input.requestingDepartmentId) {
    if (txn.requestingDepartmentId) errors.push({ field: 'requestingDepartmentId', message: filled });
    else if (!requesting?.isActive) errors.push({ field: 'requestingDepartmentId', message: 'ไม่พบหน่วยงานที่เลือก' });
  }
  if (input.usingDepartmentId) {
    if (txn.usingDepartmentId) errors.push({ field: 'usingDepartmentId', message: filled });
    else if (!using?.isActive) errors.push({ field: 'usingDepartmentId', message: 'ไม่พบหน่วยงานที่เลือก' });
  }
  if (errors.length) throw new AppError(400, 'VALIDATION_ERROR', 'ข้อมูลไม่ถูกต้อง', errors);

  // Conditional on the fields still being empty, so two admins cannot overwrite each other.
  const { count } = await prisma.stockTransaction.updateMany({
    where: {
      id,
      ...(input.requestingDepartmentId && { requestingDepartmentId: null }),
      ...(input.usingDepartmentId && { usingDepartmentId: null }),
    },
    data: {
      ...(input.requestingDepartmentId && { requestingDepartmentId: input.requestingDepartmentId }),
      ...(input.usingDepartmentId && { usingDepartmentId: input.usingDepartmentId }),
    },
  });
  if (count === 0) throw new AppError(400, 'VALIDATION_ERROR', filled);
  return getTransaction(admin, id);
}

// ---- read ----

/** USER may only see their own transactions (spec §1); others get 404, not 403, to avoid leaking ids. */
export async function getTransaction(user: SessionUser, id: string) {
  const txn = await prisma.stockTransaction.findFirst({
    where: { id, ...(user.role === 'USER' && { OR: [{ createdById: user.id }, { requesterId: user.id }] }) },
    select: transactionSelect,
  });
  if (!txn) throw notFound('ไม่พบรายการ');
  return toTransactionDto(txn);
}

export async function history(user: SessionUser, q: z.infer<typeof historySchema>) {
  const where: Prisma.StockTransactionWhereInput = {
    ...((q.from || q.to) && {
      createdAt: {
        ...(q.from && { gte: bangkokDayStart(q.from) }),
        ...(q.to && { lt: new Date(bangkokDayStart(q.to).getTime() + DAY_MS) }),
      },
    }),
    ...(q.type && { type: q.type }),
    ...(q.materialId && { items: { some: { materialId: q.materialId } } }),
    ...(q.requestingDepartmentId && { requestingDepartmentId: q.requestingDepartmentId }),
    ...(q.usingDepartmentId && { usingDepartmentId: q.usingDepartmentId }),
    ...(q.missingDepartment && {
      type: 'OUT' as const,
      reversalOfId: null,
      // AND, not OR at the top level: the USER filter below uses OR too.
      AND: [{ OR: [{ requestingDepartmentId: null }, { usingDepartmentId: null }] }],
    }),
    // requesterName is always stored, also for users picked from the list.
    ...(q.requester && { requesterName: { contains: q.requester, mode: 'insensitive' } }),
    ...(q.serial && { units: { some: { unit: { serialNumber: { contains: q.serial, mode: 'insensitive' } } } } }),
    // USER sees what they recorded or what was withdrawn in their name.
    ...(user.role === 'USER'
      ? { OR: [{ createdById: user.id }, { requesterId: user.id }] }
      : q.createdById && { createdById: q.createdById }),
  };
  const [items, total] = await Promise.all([
    prisma.stockTransaction.findMany({
      where,
      select: transactionSelect,
      orderBy: [{ createdAt: 'desc' }, { referenceNo: 'desc' }],
      ...skipTake(q),
    }),
    prisma.stockTransaction.count({ where }),
  ]);
  return { items: items.map(toTransactionDto), total };
}
