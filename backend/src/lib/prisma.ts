import { PrismaPg } from '@prisma/adapter-pg';
import { env } from '../config/env.js';
import { PrismaClient } from '../generated/prisma/client.js';

export const prisma = new PrismaClient({
  // D28: the adapter sends UTC digits without an offset, so the session must be UTC.
  adapter: new PrismaPg({ connectionString: env.DATABASE_URL, options: '-c TimeZone=UTC' }),
  // Never return password hashes or session numbers unless a query asks for them explicitly.
  omit: {
    user: { passwordHash: true, sessionVersion: true },
    signupRequest: { passwordHash: true },
    passwordResetRequest: { tokenHash: true },
  },
});

export type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

const TIMES_MIGRATION = '20261201120000_fix_stored_times';

/**
 * D28: throws unless stored times were corrected and this connection is in UTC. Anything else
 * would show old times 7 hours off and save new ones the migration would then move again.
 */
export async function assertDatabaseReady(db: Pick<Tx, '$queryRaw'> = prisma): Promise<void> {
  const [session] = await db.$queryRaw<{ database: string; timeZone: string; hasMigrations: boolean }[]>`
    SELECT current_database()::text AS database, current_setting('TimeZone') AS "timeZone",
           to_regclass('_prisma_migrations') IS NOT NULL AS "hasMigrations"`;
  const done = session!.hasMigrations
    ? await db.$queryRaw<unknown[]>`
        SELECT 1 FROM _prisma_migrations
        WHERE migration_name = ${TIMES_MIGRATION} AND finished_at IS NOT NULL AND rolled_back_at IS NULL`
    : [];
  if (!done.length) {
    throw new Error(
      `ฐานข้อมูล ${session!.database} ยังไม่ได้รัน migration ${TIMES_MIGRATION} (D28) ห้ามเปิด BE รุ่นเก่าแทน ให้ทำตามข้อ 8 ใน docs/superpowers/specs/2026-12-01-db-time-zone-design.md (ถ้าเป็น sandbox ให้รัน reset-sandbox.bat หลัง migrate DB จริงแล้วเท่านั้น)`,
    );
  }
  if (session!.timeZone !== 'UTC') {
    throw new Error(
      `การเชื่อมต่อ DB ใช้ TimeZone=${session!.timeZone} แต่ต้องเป็น UTC (D28) ให้ตรวจ options ใน DATABASE_URL หรือ connection pooler`,
    );
  }
}
