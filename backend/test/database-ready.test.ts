import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { assertDatabaseReady, prisma, type Tx } from '../src/lib/prisma.js';

const MIGRATION = '20261201120000_fix_stored_times';
// Names the database: in the sandbox, the Prisma CLI would migrate the real one instead.
const NOT_MIGRATED = /ฐานข้อมูล inventory_test ยังไม่ได้รัน migration/;

class Rollback extends Error {}
/** Runs in a session of `timeZone` and always rolls back: these tests edit _prisma_migrations. */
async function inRollback(timeZone: string, work: (tx: Tx) => Promise<void>) {
  await prisma
    .$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL TimeZone = '${timeZone}'`);
      await work(tx);
      throw new Rollback();
    })
    .catch((error: unknown) => {
      if (!(error instanceof Rollback)) throw error;
    });
}

describe('assertDatabaseReady (D28)', () => {
  it('accepts a migrated database in a UTC session', () =>
    inRollback('UTC', async (tx) => {
      await expect(assertDatabaseReady(tx)).resolves.toBeUndefined();
    }));

  it('rejects a session that is not UTC', () =>
    inRollback('Asia/Bangkok', async (tx) => {
      await expect(assertDatabaseReady(tx)).rejects.toThrow('TimeZone=Asia/Bangkok');
    }));

  it('rejects when the migration has no row', () =>
    inRollback('UTC', async (tx) => {
      expect(await tx.$executeRaw`DELETE FROM _prisma_migrations WHERE migration_name = ${MIGRATION}`).toBe(1);
      await expect(assertDatabaseReady(tx)).rejects.toThrow(NOT_MIGRATED);
    }));

  it('rejects an unfinished migration', () =>
    inRollback('UTC', async (tx) => {
      expect(await tx.$executeRaw`UPDATE _prisma_migrations SET finished_at = NULL WHERE migration_name = ${MIGRATION}`).toBe(1);
      await expect(assertDatabaseReady(tx)).rejects.toThrow(NOT_MIGRATED);
    }));

  it('rejects a rolled-back migration', () =>
    inRollback('UTC', async (tx) => {
      expect(await tx.$executeRaw`UPDATE _prisma_migrations SET rolled_back_at = now() WHERE migration_name = ${MIGRATION}`).toBe(1);
      await expect(assertDatabaseReady(tx)).rejects.toThrow(NOT_MIGRATED);
    }));

  it('accepts a later success after a rolled-back try', () =>
    inRollback('UTC', async (tx) => {
      await tx.$executeRaw`
        INSERT INTO _prisma_migrations (id, checksum, migration_name, rolled_back_at)
        VALUES ('d28-failed-try', 'x', ${MIGRATION}, now())`;
      await expect(assertDatabaseReady(tx)).resolves.toBeUndefined();
    }));

  it('explains a database without migrations', () =>
    inRollback('UTC', async (tx) => {
      await tx.$executeRaw`ALTER TABLE _prisma_migrations RENAME TO d28_hidden`;
      await expect(assertDatabaseReady(tx)).rejects.toThrow(NOT_MIGRATED);
    }));
});

describe('server start-up (D28)', () => {
  /** Starts the real server with a changed DATABASE_URL and waits for it to exit. */
  function start(change: (url: URL) => void, NODE_ENV = 'test') {
    const url = new URL(process.env['DATABASE_URL']!);
    change(url);
    return new Promise<{ code: unknown; stdout: string; stderr: string }>((resolve) => {
      execFile(
        process.execPath,
        ['--import', 'tsx', 'src/server.ts'],
        {
          cwd: fileURLToPath(new URL('..', import.meta.url)),
          env: { ...process.env, DATABASE_URL: url.href, PORT: '3999', SANDBOX: 'false', NODE_ENV },
          timeout: 20_000,
        },
        (error, stdout, stderr) => resolve({ code: error ? error.code : 0, stdout, stderr }),
      );
    });
  }

  it('exits before listening when DATABASE_URL overrides UTC', async () => {
    const result = await start((url) => url.searchParams.set('options', '-c TimeZone=Asia/Bangkok'));
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('TimeZone=Asia/Bangkok');
    expect(result.stdout).not.toContain('API listening');
  });

  // localhost can resolve to several addresses; Node then reports an error with an empty message.
  it('exits with a reason but no password when the database is unreachable', async () => {
    const result = await start((url) => {
      url.hostname = 'localhost';
      url.port = '1';
      url.password = 'D28-secret';
    }, 'production');
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('เปิด BE ไม่ได้');
    expect(result.stderr).toMatch(/ECONNREFUSED|Can't reach database server|PostgreSQL/);
    expect(result.stdout + result.stderr).not.toContain('D28-secret');
    expect(result.stdout + result.stderr).not.toMatch(/postgres(ql)?:\/\//);
    expect(result.stdout).not.toContain('API listening');
  });
});
