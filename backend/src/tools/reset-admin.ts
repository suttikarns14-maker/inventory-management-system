import { appendFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { assertDatabaseReady, prisma } from '../lib/prisma.js';
import { recoverableAdmins, recoverAdmin } from '../services/admin-recovery.service.js';

// D34: run on the server itself (reset-admin-password.bat) when every ADMIN forgot their password.

const input = createInterface({ input: process.stdin });
const lines = input[Symbol.asyncIterator]();
/** An empty answer when the window or the input is closed: that cancels. */
async function ask(question: string): Promise<string> {
  process.stdout.write(question);
  const { value, done } = await lines.next();
  return done ? '' : String(value).trim();
}

try {
  await assertDatabaseReady();
  const admins = await recoverableAdmins();
  if (!admins.length) throw new Error('ไม่มีบัญชี ADMIN ในระบบ');
  console.log('\nกู้บัญชีผู้ดูแลระบบ (ADMIN)\n');
  admins.forEach((u, i) => console.log(`  ${i + 1}. ${u.username}  ${u.fullName}${u.isActive ? '' : '  [ปิดใช้งานอยู่ จะเปิดให้]'}`));
  const picked = admins[Number(await ask('\nพิมพ์หมายเลขบัญชีที่จะกู้ (Enter = ยกเลิก): ')) - 1];
  const typed = picked && (await ask(`พิมพ์ชื่อผู้ใช้ ${picked.username} เพื่อยืนยัน: `));
  if (!picked || typed !== picked.username) {
    console.log('\nยกเลิกแล้ว ไม่มีอะไรเปลี่ยน');
  } else {
    const password = await recoverAdmin(picked.id);
    console.log(`\nชื่อผู้ใช้:      ${picked.username}\nรหัสชั่วคราว:   ${password}\n`);
    console.log('รหัสนี้แสดงครั้งเดียว ล็อกอินแล้วเปลี่ยนรหัสผ่านทันทีที่เมนูชื่อผู้ใช้มุมขวาบน');
    const log = process.env['RECOVERY_LOG'];
    // Never the password.
    if (log) appendFileSync(log, `${new Date().toISOString()} reset ${picked.username} (Windows user ${process.env['USERNAME'] ?? '?'})\n`);
  }
} catch (error) {
  console.error('\nไม่สำเร็จ:', error instanceof Error ? error.message : 'unknown error');
  process.exitCode = 1;
} finally {
  input.close();
  await prisma.$disconnect();
}
