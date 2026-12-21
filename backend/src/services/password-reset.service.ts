import { createHash, randomBytes } from 'node:crypto';
import type { z } from 'zod';
import type { listPasswordResetsSchema, useResetLinkSchema } from '../dtos/index.js';
import type { Prisma } from '../generated/prisma/client.js';
import { prisma, type Tx } from '../lib/prisma.js';
import type { SessionUser } from '../middlewares/auth.middleware.js';
import { AppError, notFound } from '../utils/app-error.js';
import { skipTake, type Paged } from '../utils/http.js';
import { findByUsername, hashPassword, setPassword } from './user.service.js';

// D34: people who forgot their password ask here; an ADMIN issues a one-time link and mails it
// to the address of the signup. Every change locks the account's row first, then its requests.

const LINK_LIFE = 48 * 3_600_000;

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const lockUser = (tx: Tx, id: string) => tx.$queryRaw`SELECT 1 FROM users WHERE id = ${id} FOR UPDATE`;

/** Public. Says nothing about whether the account exists. */
export async function requestReset(username: string): Promise<void> {
  const user = await findByUsername(username);
  if (!user?.isActive) return;
  await prisma.$transaction(async (tx) => {
    await lockUser(tx, user.id);
    // Asked again while a link is out: it keeps working (anyone can press this), but the ADMIN sees it.
    const { count } = await tx.passwordResetRequest.updateMany({
      where: { userId: user.id, status: 'ISSUED' },
      data: { requestedAt: new Date() },
    });
    const waiting = count || (await tx.passwordResetRequest.count({ where: { userId: user.id, status: 'PENDING' } }));
    // The account may have been deleted just now (D32).
    if (!waiting && (await tx.user.count({ where: { id: user.id } }))) {
      await tx.passwordResetRequest.create({ data: { userId: user.id } });
    }
  });
}

const select = {
  id: true,
  status: true,
  requestedAt: true,
  sentTo: true,
  issuedAt: true,
  expiresAt: true,
  closedAt: true,
  issuedBy: { select: { id: true, fullName: true } },
  closedBy: { select: { id: true, fullName: true } },
  user: {
    select: {
      id: true,
      username: true,
      fullName: true,
      role: true,
      isActive: true,
      signup: { select: { email: true, phone: true, department: { select: { name: true } } } },
    },
  },
} satisfies Prisma.PasswordResetRequestSelect;

type Row = Prisma.PasswordResetRequestGetPayload<{ select: typeof select }>;

const canIssue = ({ role, isActive, signup }: Row['user']) => isActive && role !== 'ADMIN' && !!signup?.email;

function view({ user: { signup, isActive, ...user }, ...row }: Row) {
  return {
    ...row,
    user,
    email: signup?.email ?? null,
    phone: signup?.phone ?? null,
    department: signup?.department.name ?? null,
    canIssue: canIssue({ ...user, isActive, signup }),
  };
}
export type PasswordResetView = ReturnType<typeof view>;

export async function listResets(q: z.infer<typeof listPasswordResetsSchema>): Promise<Paged<PasswordResetView>> {
  const waiting: Prisma.PasswordResetRequestWhereInput[] = [
    { status: 'PENDING' },
    { status: 'ISSUED', requestedAt: { gt: prisma.passwordResetRequest.fields.issuedAt } },
  ];
  const where: Prisma.PasswordResetRequestWhereInput = {
    // Needs an ADMIN now
    WAITING: { OR: waiting },
    // ... or has a link that still works
    OPEN: { OR: [...waiting, { status: 'ISSUED' as const, expiresAt: { gt: new Date() } }] },
    CLOSED: { NOT: { OR: [...waiting, { status: 'ISSUED' as const, expiresAt: { gt: new Date() } }] } },
  }[q.status];
  const [items, total] = await Promise.all([
    prisma.passwordResetRequest.findMany({
      where,
      select,
      orderBy: [{ requestedAt: q.status === 'CLOSED' ? 'desc' : 'asc' }, { id: 'asc' }],
      ...skipTake(q),
    }),
    prisma.passwordResetRequest.count({ where }),
  ]);
  return { items: items.map(view), total };
}

/** Locks the account, then returns the request if nothing has closed it. */
async function openRequest(tx: Tx, id: string): Promise<Row> {
  const found = await tx.passwordResetRequest.findUnique({ where: { id }, select: { userId: true } });
  if (!found) throw notFound('ไม่พบคำขอตั้งรหัสผ่าน');
  await lockUser(tx, found.userId);
  const row = await tx.passwordResetRequest.findUnique({ where: { id }, select });
  if (!row) throw notFound('ไม่พบคำขอตั้งรหัสผ่าน');
  if (row.status !== 'PENDING' && row.status !== 'ISSUED') {
    throw new AppError(409, 'REQUEST_NOT_PENDING', 'คำขอนี้ถูกปิดไปแล้ว');
  }
  return row;
}

/** The only time the token is readable. Issuing again ends the earlier link. */
export async function issueLink(me: SessionUser, id: string): Promise<{ token: string; email: string; expiresAt: Date }> {
  const token = randomBytes(32).toString('base64url');
  return prisma.$transaction(async (tx) => {
    const { status, requestedAt, user } = await openRequest(tx, id);
    if (!canIssue(user)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'ออกลิงก์ให้บัญชีนี้ไม่ได้ ให้ใช้ปุ่ม "ตั้งรหัสผ่านใหม่" ในแท็บผู้ใช้แทน');
    }
    const email = user.signup!.email;
    const issuedAt = new Date();
    const expiresAt = new Date(issuedAt.getTime() + LINK_LIFE);
    const data = { status: 'ISSUED' as const, tokenHash: hashToken(token), sentTo: email, issuedById: me.id, issuedAt, expiresAt };
    if (status === 'ISSUED') {
      // A row of its own, so the record of the earlier link stays.
      await tx.passwordResetRequest.update({ where: { id }, data: { status: 'CANCELLED', closedAt: issuedAt } });
      await tx.passwordResetRequest.create({ data: { userId: user.id, requestedAt, ...data } });
    } else {
      await tx.passwordResetRequest.update({ where: { id }, data });
    }
    return { token, email, expiresAt };
  });
}

/** Also ends a link that was already sent. */
export async function rejectReset(me: SessionUser, id: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await openRequest(tx, id);
    await tx.passwordResetRequest.update({ where: { id }, data: { status: 'REJECTED', closedById: me.id, closedAt: new Date() } });
  });
}

/** Public. Wrong, used, replaced and expired links all get the same answer. */
export async function resetByLink({ token, password }: z.infer<typeof useResetLinkSchema>): Promise<void> {
  const usable = () => ({
    tokenHash: hashToken(token),
    status: 'ISSUED' as const,
    expiresAt: { gt: new Date() },
    user: { isActive: true, role: { not: 'ADMIN' as const } },
  });
  const invalid = () => new AppError(400, 'RESET_LINK_INVALID', 'ลิงก์นี้ใช้ไม่ได้แล้ว อาจหมดอายุหรือถูกใช้ไปแล้ว กรุณาขอใหม่');
  // Before the slow hashing, so made-up links cost nothing.
  const found = await prisma.passwordResetRequest.findFirst({ where: usable(), select: { id: true, userId: true } });
  if (!found) throw invalid();
  const passwordHash = await hashPassword(password);
  await prisma.$transaction(async (tx) => {
    await lockUser(tx, found.userId);
    if (!(await tx.passwordResetRequest.findFirst({ where: usable(), select: { id: true } }))) throw invalid();
    await tx.passwordResetRequest.update({ where: { id: found.id }, data: { status: 'USED', closedAt: new Date() } });
    await setPassword(tx, found.userId, passwordHash);
  });
}
