import { createApp } from './app.js';
import { env } from './config/env.js';
import { assertDatabaseReady, prisma } from './lib/prisma.js';

try {
  await assertDatabaseReady();
} catch (error) {
  // The message only: the whole error object could include the connection settings.
  console.error(error instanceof Error ? error.message : 'Database check failed');
  await prisma.$disconnect();
  process.exit(1);
}

const server = createApp().listen(env.PORT, () => {
  console.log(`API listening on http://localhost:${env.PORT}/api/v1 (${env.NODE_ENV})`);
});

const shutdown = () => {
  server.close(() => void prisma.$disconnect().finally(() => process.exit(0)));
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
