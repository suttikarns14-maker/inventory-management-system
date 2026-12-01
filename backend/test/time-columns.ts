import { randomUUID } from 'node:crypto';
import type { Tx } from '../src/lib/prisma.js';

// D28: shared by the migration test and the rehearsal on a copy of real data, so it must not
// import src/lib/prisma.ts (that connects to DATABASE_URL with the app's own settings).

/** Every app time column that the D28 migration moves (spec D28 §5.2). */
export const TIME_COLUMNS: Record<string, readonly string[]> = {
  users: ['created_at', 'updated_at'],
  categories: ['created_at', 'updated_at'],
  materials: ['created_at', 'updated_at'],
  material_units: ['created_at', 'updated_at'],
  purchase_proposals: ['created_at', 'updated_at'],
  stock_transactions: ['created_at'],
  unit_moves: ['created_at'],
  withdrawal_requests: ['created_at', 'decided_at', 'received_at'],
  deletion_logs: ['deleted_at'],
  deletion_restores: ['restored_at'],
  material_images: ['updated_at'],
  purchase_proposal_images: ['updated_at'],
  purchase_proposal_decisions: ['decided_at'],
};

export type TableState = Record<string, { rest: string; times: Record<string, number | null> }>;

/** SQL for the primary key of row `t` in any of the 13 tables. */
export const ROW_KEY = `COALESCE(to_jsonb(t)->>'id', to_jsonb(t)->>'material_id', to_jsonb(t)->>'proposal_id')`;

/** Adds linked rows until each of the 20 columns has at least one value. */
export async function seedEveryTimeColumn(db: Tx): Promise<void> {
  const tag = `D28-${randomUUID()}`;
  const user = await db.user.create({
    data: { username: tag, fullName: tag, passwordHash: 'x', isActive: false },
  });
  const category = await db.category.create({ data: { name: tag } });
  const department = await db.department.create({ data: { name: tag, kind: 'MAIN' } });
  const room = await db.storageLocation.create({ data: { name: tag } });
  const material = await db.material.create({
    data: { code: tag, name: tag, unit: 'ชิ้น', categoryId: category.id, trackingType: 'SERIAL', currentQuantity: 1 },
  });
  const unit = await db.materialUnit.create({ data: { materialId: material.id, serialNumber: tag, storageLocationId: room.id } });
  await db.materialImage.create({ data: { materialId: material.id, data: new Uint8Array([1]), updatedById: user.id } });
  await db.stockTransaction.create({
    data: {
      type: 'IN', referenceNo: tag, createdById: user.id, requesterName: tag,
      items: { create: { materialId: material.id, quantity: 1 } },
      units: { create: { unitId: unit.id } },
    },
  });
  await db.unitMove.create({
    data: { moveNo: tag, toStorageLocationId: room.id, movedById: user.id, items: { create: { unitId: unit.id } } },
  });
  const request = {
    createdById: user.id, requesterName: tag, requesterSignature: 'x',
    requestingDepartmentId: department.id, usingDepartmentId: department.id,
  };
  await db.withdrawalRequest.create({ data: { ...request, requestNo: `${tag}-1` } });
  await db.withdrawalRequest.create({
    data: { ...request, requestNo: `${tag}-2`, status: 'APPROVED', decidedAt: new Date(), receivedAt: new Date() },
  });
  await db.purchaseProposal.create({
    data: {
      fiscalYear: 2570, proposerName: tag, name: tag, shopUrl: 'https://example.com', createdById: user.id,
      image: { create: { data: new Uint8Array([1]) } },
      decisions: { create: { status: 'APPROVED', decidedById: user.id } },
    },
  });
  await db.deletionLog.create({
    data: {
      materialCode: tag, materialName: tag, reason: tag, unitCount: 0, deletedById: user.id,
      snapshot: { createdAt: '2026-11-30T17:00:00.000Z' },
      restore: { create: { reason: tag, restoredById: user.id } },
    },
  });
}

/** Every row of the 13 tables, keyed by primary key: real instants (epoch ms) and an md5 of all other columns. */
export async function readTimes(db: Pick<Tx, '$queryRawUnsafe'>): Promise<Record<string, TableState>> {
  const state: Record<string, TableState> = {};
  for (const [table, cols] of Object.entries(TIME_COLUMNS)) {
    const times = cols.map((c) => `'${c}', (extract(epoch FROM t."${c}") * 1000)::float8`).join(', ');
    const names = cols.map((c) => `'${c}'`).join(', ');
    const rows = await db.$queryRawUnsafe<{ key: string; rest: string; times: Record<string, number | null> }[]>(`
      SELECT ${ROW_KEY} AS key, md5((to_jsonb(t) - ARRAY[${names}]::text[])::text) AS rest,
             jsonb_build_object(${times}) AS times
      FROM "${table}" t`);
    state[table] = Object.fromEntries(rows.map(({ key, ...row }) => [key, row]));
  }
  return state;
}

/** Trigger name -> tgenabled of the two append-only triggers; expected 'O' (enabled) for both. */
export async function readTriggers(db: Pick<Tx, '$queryRawUnsafe'>): Promise<Record<string, string>> {
  const rows = await db.$queryRawUnsafe<{ name: string; enabled: string }[]>(`
    SELECT tgname::text AS name, tgenabled::text AS enabled FROM pg_trigger
    WHERE NOT tgisinternal AND tgrelid IN ('deletion_logs'::regclass, 'deletion_restores'::regclass)`);
  return Object.fromEntries(rows.map((r) => [r.name, r.enabled]));
}
