import { readFileSync } from 'node:fs';
import { PrismaPg } from '@prisma/adapter-pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { prisma, type Tx } from '../src/lib/prisma.js';
import { resetDb } from './helpers.js';
import { readTimes, readTriggers, seedEveryTimeColumn, TIME_COLUMNS } from './time-columns.js';

const HOURS_7 = 7 * 3_600_000;
const FILE = new URL('../prisma/migrations/20261201120000_fix_stored_times/migration.sql', import.meta.url);
const ENABLED = { deletion_logs_append_only: 'O', deletion_restores_append_only: 'O' };

const connect = (timeZone: string) =>
  new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env['DATABASE_URL'], options: `-c TimeZone=${timeZone}` }),
  });
const bangkok = connect('Asia/Bangkok');
const utc = connect('UTC');

class Rollback extends Error {}
async function inRollback(work: (tx: Tx) => Promise<void>) {
  await prisma
    .$transaction(async (tx) => {
      await work(tx);
      throw new Rollback();
    }, { timeout: 20_000 })
    .catch((error: unknown) => {
      if (!(error instanceof Rollback)) throw error;
    });
}

const state = async () => ({ times: await readTimes(prisma), triggers: await readTriggers(prisma) });

let sql: string;
beforeAll(async () => {
  const [db] = await prisma.$queryRaw<{ name: string }[]>`SELECT current_database()::text AS name`;
  if (db?.name !== 'inventory_test') throw new Error('This test may only run on inventory_test');
  sql = readFileSync(FILE, 'utf8');
});
beforeEach(resetDb);
afterAll(async () => {
  await bangkok.$disconnect();
  await utc.$disconnect();
});

describe('migration that corrects stored times (D28)', () => {
  it('moves all 20 columns by exactly 7 hours and changes nothing else', async () => {
    await seedEveryTimeColumn(prisma);
    expect(Object.values(TIME_COLUMNS).flat()).toHaveLength(20);
    await inRollback(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL TimeZone = 'Asia/Bangkok'`);
      const before = await readTimes(tx);
      for (const [table, cols] of Object.entries(TIME_COLUMNS)) {
        for (const col of cols) {
          expect(Object.values(before[table]!).some((r) => r.times[col] !== null), `${table}.${col}`).toBe(true);
        }
      }
      await tx.$executeRawUnsafe(sql);
      const expected = structuredClone(before);
      for (const rows of Object.values(expected)) {
        for (const r of Object.values(rows)) {
          for (const [c, v] of Object.entries(r.times)) if (v !== null) r.times[c] = v + HOURS_7;
        }
      }
      // Nulls and the md5 of the other columns (snapshot included) must be equal too.
      expect(await readTimes(tx)).toEqual(expected);
      expect(await readTriggers(tx)).toEqual(ENABLED);
    });
  });

  it.each([
    `UPDATE deletion_logs SET reason = 'x'`,
    'DELETE FROM deletion_logs',
    `UPDATE deletion_restores SET reason = 'x'`,
    'DELETE FROM deletion_restores',
  ])('keeps both logs append-only afterwards: %s', async (statement) => {
    await seedEveryTimeColumn(prisma);
    await inRollback(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL TimeZone = 'Asia/Bangkok'`);
      await tx.$executeRawUnsafe(sql);
      await expect(tx.$executeRawUnsafe(statement)).rejects.toThrow(/append-only/);
    });
  });

  it('refuses data outside an Asia/Bangkok session', async () => {
    await seedEveryTimeColumn(prisma);
    const before = await state();
    await expect(utc.$executeRawUnsafe(sql)).rejects.toThrow(/Asia\/Bangkok/);
    expect(await state()).toEqual(before);
  });

  it('accepts an empty database in any time zone', async () => {
    await inRollback(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL TimeZone = 'UTC'`);
      await expect(tx.$executeRawUnsafe(sql)).resolves.toBeDefined();
    });
  });

  // No transaction around it: the single statement itself has to undo the updates and trigger changes.
  it('undoes everything when a step fails', async () => {
    const broken = sql.replace(/END;\s*\$\$;\s*$/, () => "RAISE EXCEPTION 'D28 test failure'; END; $$;");
    expect(broken).not.toBe(sql);
    await seedEveryTimeColumn(prisma);
    const before = await state();
    await expect(bangkok.$executeRawUnsafe(broken)).rejects.toThrow(/D28 test failure/);
    expect(await state()).toEqual(before);
  });
});
