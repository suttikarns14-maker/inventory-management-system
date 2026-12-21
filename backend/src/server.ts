import { createApp } from './app.js';
import { env } from './config/env.js';
import { assertDatabaseReady, prisma } from './lib/prisma.js';
import { startLinkWorker } from './services/link-check.service.js';

try {
  await assertDatabaseReady();
} catch (error) {
  // Prisma's message can lack the reason (localhost refused), so always print a hint. Never print
  // the whole error object: it could include the connection settings.
  console.error('เปิด BE ไม่ได้: ตรวจฐานข้อมูลไม่สำเร็จ (ถ้าเชื่อมต่อไม่ได้ ให้ตรวจว่า PostgreSQL เปิดอยู่)');
  console.error(error instanceof Error ? error.message : 'Database check failed');
  await prisma.$disconnect();
  process.exit(1);
}

const server = createApp().listen(env.PORT, () => {
  console.log(`API listening on http://localhost:${env.PORT}/api/v1 (${env.NODE_ENV})`);
});

// D33: started here and not in app.ts, so tests never open real sites.
const stopLinkWorker = startLinkWorker();

const shutdown = () => {
  const worker = stopLinkWorker();
  server.close(() => void worker.then(() => prisma.$disconnect()).finally(() => process.exit(0)));
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
