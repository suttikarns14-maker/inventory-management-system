import type { z } from 'zod';
import type { departmentSchema, lookupSchema } from '../dtos/index.js';
import { prisma, type Tx } from '../lib/prisma.js';
import { AppError, duplicate, notFound } from '../utils/app-error.js';
import { FLOORS } from '../utils/constants.js';

// Reference lists for dropdowns (spec v2.2 §2.1). Rows that history points at are deactivated,
// not deleted; only unused rows can be deleted (D22).

export type LookupKind = 'departments' | 'buildings' | 'storageLocations';

const byName = { orderBy: { name: 'asc' as const } };

export async function getLookups() {
  const [departments, buildings, storageLocations] = await Promise.all([
    prisma.department.findMany(byName),
    prisma.building.findMany(byName),
    prisma.storageLocation.findMany(byName),
  ]);
  return { departments, buildings, storageLocations, floors: FLOORS };
}

type LookupInput = z.infer<typeof lookupSchema>;
type DepartmentInput = z.infer<typeof departmentSchema>;

async function assertNameFree(kind: LookupKind, name: string, exceptId?: string): Promise<void> {
  const where = { name: { equals: name, mode: 'insensitive' as const }, NOT: exceptId ? { id: exceptId } : undefined };
  const taken =
    kind === 'departments'
      ? await prisma.department.findFirst({ where })
      : kind === 'buildings'
        ? await prisma.building.findFirst({ where })
        : await prisma.storageLocation.findFirst({ where });
  if (taken) throw duplicate('name', 'ชื่อนี้มีอยู่แล้ว');
}

async function assertBuilding(input: DepartmentInput): Promise<void> {
  if (input.buildingId && !(await prisma.building.findUnique({ where: { id: input.buildingId } }))) {
    throw new AppError(400, 'VALIDATION_ERROR', 'ข้อมูลไม่ถูกต้อง', [{ field: 'buildingId', message: 'ไม่พบอาคารที่เลือก' }]);
  }
}

export async function createDepartment(input: DepartmentInput) {
  await assertNameFree('departments', input.name);
  await assertBuilding(input);
  return prisma.department.create({ data: input });
}

export async function updateDepartment(id: string, input: DepartmentInput) {
  if (!(await prisma.department.findUnique({ where: { id } }))) throw notFound('ไม่พบหน่วยงาน');
  await assertNameFree('departments', input.name, id);
  await assertBuilding(input);
  return prisma.department.update({ where: { id }, data: input });
}

export async function createBuilding(input: LookupInput) {
  await assertNameFree('buildings', input.name);
  return prisma.building.create({ data: input });
}

export async function updateBuilding(id: string, input: LookupInput) {
  if (!(await prisma.building.findUnique({ where: { id } }))) throw notFound('ไม่พบอาคาร');
  await assertNameFree('buildings', input.name, id);
  return prisma.building.update({ where: { id }, data: input });
}

export async function createStorageLocation(input: LookupInput) {
  await assertNameFree('storageLocations', input.name);
  return prisma.storageLocation.create({ data: input });
}

/**
 * Deletes a reference row only when nothing points at it (typos, merged or closed units); used rows
 * are deactivated instead so history keeps its names. The row is locked first: the foreign keys are
 * ON DELETE SET NULL, so a withdrawal saved between the count and the delete would lose its link.
 */
async function deleteUnused(
  table: 'departments' | 'buildings' | 'storage_locations',
  id: string,
  missing: string,
  usage: (tx: Tx) => Promise<number>,
  remove: (tx: Tx) => Promise<unknown>,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRawUnsafe<unknown[]>(`SELECT 1 FROM "${table}" WHERE id = $1 FOR UPDATE`, id);
    if (!locked.length) throw notFound(missing);
    const used = await usage(tx);
    if (used) throw new AppError(409, 'IN_USE', `ใช้อยู่ใน ${used} รายการ จึงลบไม่ได้ ให้ปิดใช้งานแทน`);
    await remove(tx);
  });
}

export const deleteDepartment = (id: string) =>
  deleteUnused(
    'departments',
    id,
    'ไม่พบหน่วยงาน',
    async (tx) =>
      (await tx.stockTransaction.count({ where: { OR: [{ requestingDepartmentId: id }, { usingDepartmentId: id }] } })) +
      (await tx.withdrawalRequest.count({ where: { OR: [{ requestingDepartmentId: id }, { usingDepartmentId: id }] } })) +
      (await tx.signupRequest.count({ where: { departmentId: id } })) +
      (await tx.user.count({ where: { departmentId: id } })),
    (tx) => tx.department.delete({ where: { id } }),
  );

export const deleteBuilding = (id: string) =>
  deleteUnused(
    'buildings',
    id,
    'ไม่พบอาคาร',
    async (tx) =>
      (await tx.stockTransaction.count({ where: { buildingId: id } })) +
      (await tx.withdrawalRequest.count({ where: { buildingId: id } })) +
      // Also some department's usual place: deleting would quietly clear it.
      (await tx.department.count({ where: { buildingId: id } })),
    (tx) => tx.building.delete({ where: { id } }),
  );

export const deleteStorageLocation = (id: string) =>
  deleteUnused(
    'storage_locations',
    id,
    'ไม่พบสถานที่เก็บ',
    async (tx) =>
      (await tx.material.count({ where: { storageLocationId: id } })) +
      (await tx.materialUnit.count({ where: { storageLocationId: id } })) +
      (await tx.unitMove.count({ where: { toStorageLocationId: id } })) +
      (await tx.unitMoveItem.count({ where: { fromStorageLocationId: id } })),
    (tx) => tx.storageLocation.delete({ where: { id } }),
  );

export async function updateStorageLocation(id: string, input: LookupInput) {
  if (!(await prisma.storageLocation.findUnique({ where: { id } }))) throw notFound('ไม่พบสถานที่เก็บ');
  await assertNameFree('storageLocations', input.name, id);
  return prisma.storageLocation.update({ where: { id }, data: input });
}
