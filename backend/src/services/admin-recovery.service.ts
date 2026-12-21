import { randomInt } from 'node:crypto';
import { prisma } from '../lib/prisma.js';
import { hashPassword, setPassword } from './user.service.js';

// D34: for when every ADMIN forgot their password. Only tools/reset-admin.ts on the server uses
// this: never give it a route, or anyone could take over an ADMIN account.

export const recoverableAdmins = () =>
  prisma.user.findMany({
    where: { role: 'ADMIN' },
    select: { id: true, username: true, fullName: true, isActive: true },
    orderBy: { username: 'asc' },
  });

// No characters that look alike (0/O, 1/l/I): it is typed from the screen.
const SETS = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnpqrstuvwxyz', '23456789', '!@#$%'];
const pick = (chars: string) => chars[randomInt(chars.length)]!;

function temporaryPassword(): string {
  const chars = [...SETS.map(pick), ...Array.from({ length: 10 }, () => pick(SETS.slice(0, 3).join('')))];
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j]!, chars[i]!];
  }
  return chars.join('');
}

/** Opens the account, ends its sessions and returns the new password, which is stored nowhere. */
export async function recoverAdmin(id: string): Promise<string> {
  const password = temporaryPassword();
  const passwordHash = await hashPassword(password);
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.user.updateMany({ where: { id, role: 'ADMIN' }, data: { isActive: true } });
    if (!count) throw new Error('ไม่พบบัญชี ADMIN นี้');
    await setPassword(tx, id, passwordHash);
  });
  return password;
}
