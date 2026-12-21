import bcrypt from 'bcryptjs';
import type { z } from 'zod';
import type {
  changePasswordSchema,
  createUserSchema,
  listUsersSchema,
  loginSchema,
  resetPasswordSchema,
  updateUserSchema,
} from '../dtos/index.js';
import type { Prisma } from '../generated/prisma/client.js';
import { prisma, type Tx } from '../lib/prisma.js';
import type { SessionUser } from '../middlewares/auth.middleware.js';
import { AppError, duplicate, notFound } from '../utils/app-error.js';
import { skipTake, type Paged } from '../utils/http.js';
import { latestSignup, notApproved, pendingSignup } from './signup.service.js';

const BCRYPT_COST = 12;
// Compared against when the username does not exist, so both failures take the same time.
const DUMMY_HASH = bcrypt.hashSync('timing-equaliser', BCRYPT_COST);

export const hashPassword = (password: string) => bcrypt.hash(password, BCRYPT_COST);

/** Usernames are unique case-insensitively ("Admin" and "admin" are one account). */
export const findByUsername = (username: string) =>
  prisma.user.findFirst({
    where: { username: { equals: username, mode: 'insensitive' } },
    omit: { passwordHash: false, sessionVersion: false },
  });

export async function login({
  username,
  password,
}: z.infer<typeof loginSchema>): Promise<{ user: SessionUser; sessionVersion: number }> {
  const user = await findByUsername(username);
  // D31: without an account, the newest signup with this name can say why there is none yet.
  const signup = user ? null : await latestSignup(username);
  const valid = await bcrypt.compare(password, user?.passwordHash ?? signup?.passwordHash ?? DUMMY_HASH);
  if (signup && valid) throw notApproved(signup);
  if (!user || !valid) throw new AppError(401, 'INVALID_CREDENTIALS', 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
  if (!user.isActive) throw new AppError(403, 'USER_INACTIVE', 'บัญชีนี้ถูกปิดการใช้งาน');
  const { passwordHash: _, sessionVersion, ...sessionUser } = user;
  return { user: sessionUser, sessionVersion };
}

/**
 * D32: no record of any kind names the account. Every relation to User belongs here except
 * `signup` (how the account was made) and `passwordResets` (go with the account, D34); user-deletion.test.ts fails when a new one is added.
 */
const UNUSED = {
  stockTransactions: { none: {} },
  requests: { none: {} },
  createdRequests: { none: {} },
  requestedRequests: { none: {} },
  decidedRequests: { none: {} },
  requestsReceived: { none: {} },
  deletionLogs: { none: {} },
  deletionRestores: { none: {} },
  materialImages: { none: {} },
  unitMoves: { none: {} },
  proposalsCreated: { none: {} },
  proposalDecisions: { none: {} },
  proposalLogs: { none: {} },
  signupsDecided: { none: {} },
  usersDeleted: { none: {} },
  passwordResetsIssued: { none: {} },
  passwordResetsClosed: { none: {} },
  emailChanges: { none: {} },
} satisfies Prisma.UserWhereInput;

/** Which of these accounts nothing names, not even a deleted material that can still be restored (D19). */
async function unusedIds(db: Tx, ids: string[]): Promise<Set<string>> {
  const free = (await db.user.findMany({ where: { id: { in: ids }, ...UNUSED }, select: { id: true } })).map((u) => u.id);
  if (!free.length) return new Set();
  const inSnapshots = await db.$queryRaw<{ id: string }[]>`
    SELECT u.id FROM unnest(${free}::text[]) AS u(id)
    WHERE EXISTS (SELECT 1 FROM deletion_logs d WHERE position(u.id IN d.snapshot::text) > 0)`;
  const kept = new Set(inSnapshots.map((r) => r.id));
  return new Set(free.filter((id) => !kept.has(id)));
}

export async function listUsers(me: SessionUser, q: z.infer<typeof listUsersSchema>): Promise<Paged<SessionUser & { deletable: boolean }>> {
  const where = {
    ...(q.search && {
      OR: [
        { username: { contains: q.search, mode: 'insensitive' as const } },
        { fullName: { contains: q.search, mode: 'insensitive' as const } },
      ],
    }),
    ...(q.role && { role: q.role }),
    ...(q.isActive !== undefined && { isActive: q.isActive }),
  };
  const [items, total] = await Promise.all([
    prisma.user.findMany({ where, orderBy: { fullName: 'asc' }, ...skipTake(q) }),
    prisma.user.count({ where }),
  ]);
  const unused = await prisma.$transaction((tx) => unusedIds(tx, items.map((u) => u.id)));
  return { items: items.map((u) => ({ ...u, deletable: u.id !== me.id && unused.has(u.id) })), total };
}

/** Active users for the "requester" picker; available to STAFF too (spec v2.2 D10). */
export const userOptions = () =>
  prisma.user.findMany({
    where: { isActive: true },
    select: { id: true, username: true, fullName: true },
    orderBy: { fullName: 'asc' },
  });

/** D34: one person per staff number, and only a department still in use (or the one already set). */
async function checkContact(
  db: Tx,
  { staffNo, departmentId }: { staffNo?: string | null; departmentId?: string | null },
  before?: { id: string; departmentId: string | null },
): Promise<void> {
  if (staffNo && (await db.user.count({ where: { staffNo, ...(before && { id: { not: before.id } }) } }))) {
    throw duplicate('staffNo', 'เลข พวช. นี้มีบัญชีอื่นใช้อยู่แล้ว');
  }
  if (departmentId && departmentId !== before?.departmentId) {
    const department = await db.department.findUnique({ where: { id: departmentId } });
    if (!department?.isActive) {
      const message = 'ไม่พบหน่วยงานที่เลือก';
      throw new AppError(400, 'VALIDATION_ERROR', message, [{ field: 'departmentId', message }]);
    }
  }
}

export async function createUser(input: z.infer<typeof createUserSchema>): Promise<SessionUser> {
  if (await findByUsername(input.username)) throw duplicate('username', 'ชื่อผู้ใช้นี้ถูกใช้แล้ว');
  if (await pendingSignup(input.username)) throw duplicate('username', 'มีคำขอสมัครที่รอยืนยันใช้ชื่อผู้ใช้นี้อยู่');
  const { password, ...data } = input;
  const passwordHash = await hashPassword(password);
  return prisma.$transaction(async (tx) => {
    await checkContact(tx, input);
    return tx.user.create({ data: { ...data, passwordHash } });
  });
}

export async function updateUser(
  me: SessionUser,
  id: string,
  input: z.infer<typeof updateUserSchema>,
): Promise<SessionUser> {
  await getUser(id);
  // Keep at least one working admin: nobody can lock themselves out (spec US-0.2).
  if (id === me.id && (input.role !== 'ADMIN' || !input.isActive)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'ไม่สามารถลดสิทธิ์หรือปิดบัญชีของตัวเองได้');
  }
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM users WHERE id = ${id} FOR UPDATE`;
    const before = await tx.user.findUnique({ where: { id } });
    if (!before) throw notFound('ไม่พบผู้ใช้');
    await checkContact(tx, input, before);
    if (input.email !== undefined && input.email !== before.email) {
      await tx.userEmailLog.create({
        data: { userId: id, username: before.username, oldEmail: before.email, newEmail: input.email, changedById: me.id },
      });
      await recallLink(tx, id);
    }
    return tx.user.update({ where: { id }, data: input });
  });
}

/** The email changed: a link sent to the old one may be in the wrong hands, so the request waits for a new link. */
async function recallLink(tx: Tx, userId: string): Promise<void> {
  const sent = await tx.passwordResetRequest.findFirst({ where: { userId, status: 'ISSUED' } });
  if (!sent) return;
  await tx.passwordResetRequest.update({ where: { id: sent.id }, data: { status: 'CANCELLED', closedAt: new Date() } });
  await tx.passwordResetRequest.create({ data: { userId, requestedAt: sent.requestedAt } });
}

/** Newest first. */
export async function emailLogs(id: string) {
  await getUser(id);
  return prisma.userEmailLog.findMany({
    where: { userId: id },
    select: { id: true, oldEmail: true, newEmail: true, changedAt: true, changedBy: { select: { id: true, fullName: true } } },
    orderBy: { changedAt: 'desc' },
    take: 20,
  });
}

/** D32: removes an account that no record names; any other can only be deactivated. */
export async function deleteUser(me: SessionUser, id: string): Promise<void> {
  if (id === me.id) throw new AppError(400, 'VALIDATION_ERROR', 'ไม่สามารถลบบัญชีของตัวเองได้');
  await prisma.$transaction(async (tx) => {
    // Locked before checking: some links are ON DELETE SET NULL, so a request saved between
    // the check and the delete would lose its requester.
    await tx.$queryRaw`SELECT 1 FROM users WHERE id = ${id} FOR UPDATE`;
    const user = await tx.user.findUnique({ where: { id } });
    if (!user) throw notFound('ไม่พบผู้ใช้');
    if (!(await unusedIds(tx, [id])).has(id)) {
      throw new AppError(409, 'IN_USE', 'บัญชีนี้เคยมีรายการในระบบแล้ว จึงลบไม่ได้ ให้ปิดใช้งานแทน');
    }
    // Keeps the signup in the history but frees its staff number (D31).
    await tx.signupRequest.updateMany({ where: { userId: id }, data: { userId: null, accountDeletedAt: new Date() } });
    await tx.userDeletionLog.create({
      data: { userId: id, username: user.username, fullName: user.fullName, role: user.role, deletedById: me.id },
    });
    await tx.user.delete({ where: { id } });
  });
}

/** Re-checks the signed-in user's own password, so an unattended signed-in screen cannot change passwords. */
async function checkOwnPassword(me: SessionUser, currentPassword: string): Promise<void> {
  const self = await prisma.user.findUnique({ where: { id: me.id }, omit: { passwordHash: false } });
  if (!self || !(await bcrypt.compare(currentPassword, self.passwordHash))) {
    const message = 'รหัสผ่านของคุณไม่ถูกต้อง';
    throw new AppError(400, 'VALIDATION_ERROR', message, [{ field: 'currentPassword', message }]);
  }
}

/**
 * The only way to change a password: also ends every session of the account and any reset link
 * still open (D34). Returns the number new sessions need.
 */
export async function setPassword(tx: Tx, id: string, passwordHash: string): Promise<number> {
  const { sessionVersion } = await tx.user.update({
    where: { id },
    data: { passwordHash, sessionVersion: { increment: 1 } },
    select: { sessionVersion: true },
  });
  await tx.passwordResetRequest.updateMany({
    where: { userId: id, status: { in: ['PENDING', 'ISSUED'] } },
    data: { status: 'CANCELLED', closedAt: new Date() },
  });
  return sessionVersion;
}

/** ADMIN sets a new password for any user (US-0.2). */
export async function resetPassword(
  me: SessionUser,
  id: string,
  { currentPassword, password }: z.infer<typeof resetPasswordSchema>,
): Promise<number> {
  await checkOwnPassword(me, currentPassword);
  await getUser(id);
  const passwordHash = await hashPassword(password);
  return prisma.$transaction((tx) => setPassword(tx, id, passwordHash));
}

/** Any role changes their own password. */
export async function changeOwnPassword(
  me: SessionUser,
  { currentPassword, password }: z.infer<typeof changePasswordSchema>,
): Promise<number> {
  await checkOwnPassword(me, currentPassword);
  const passwordHash = await hashPassword(password);
  return prisma.$transaction((tx) => setPassword(tx, me.id, passwordHash));
}

async function getUser(id: string): Promise<SessionUser> {
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) throw notFound('ไม่พบผู้ใช้');
  return user;
}
