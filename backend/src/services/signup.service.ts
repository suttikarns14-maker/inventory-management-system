import type { z } from 'zod';
import type { listSignupsSchema, signupSchema } from '../dtos/index.js';
import type { Prisma, Role } from '../generated/prisma/client.js';
import { prisma, type Tx } from '../lib/prisma.js';
import type { SessionUser } from '../middlewares/auth.middleware.js';
import { AppError, duplicate, notFound } from '../utils/app-error.js';
import { skipTake, type Paged } from '../utils/http.js';
import { findByUsername, hashPassword } from './user.service.js';

// D31: people ask for an account themselves; the account is created only when an ADMIN approves.

const sameName = (username: string) => ({ equals: username, mode: 'insensitive' as const });

export const pendingSignup = (username: string) =>
  prisma.signupRequest.findFirst({ where: { username: sameName(username), status: 'PENDING' }, select: { id: true } });

/** For login: the newest request with this name that did not become an account. */
export const latestSignup = (username: string) =>
  prisma.signupRequest.findFirst({
    where: { username: sameName(username), status: { not: 'APPROVED' } },
    orderBy: { createdAt: 'desc' },
    select: { status: true, reason: true, passwordHash: true },
  });

/** Why someone with the right password cannot log in yet. */
export const notApproved = ({ status, reason }: { status: string; reason: string | null }) =>
  status === 'PENDING'
    ? new AppError(403, 'SIGNUP_PENDING', 'คำขอสมัครของคุณกำลังรอผู้ดูแลระบบยืนยัน')
    : new AppError(403, 'SIGNUP_REJECTED', `คำขอสมัครไม่ผ่านการยืนยัน: ${reason} (สมัครใหม่ได้)`);

/** Public, so names only. */
export async function signupOptions() {
  const departments = await prisma.department.findMany({
    where: { isActive: true },
    select: { id: true, name: true },
    orderBy: { name: 'asc' },
  });
  return { departments };
}

export async function createSignup({ password, ...input }: z.infer<typeof signupSchema>): Promise<void> {
  const department = await prisma.department.findUnique({ where: { id: input.departmentId } });
  if (!department?.isActive) {
    const message = 'ไม่พบหน่วยงานที่เลือก';
    throw new AppError(400, 'VALIDATION_ERROR', message, [{ field: 'departmentId', message }]);
  }
  if ((await findByUsername(input.username)) || (await pendingSignup(input.username))) {
    throw duplicate('username', 'ชื่อผู้ใช้นี้ถูกใช้แล้ว');
  }
  const { staffNo } = input;
  if (
    (await prisma.signupRequest.count({ where: { staffNo, status: 'PENDING' } })) ||
    (await prisma.user.count({ where: { staffNo } }))
  ) {
    throw duplicate('staffNo', 'เลข พวช. นี้มีบัญชีหรือคำขออยู่แล้ว กรุณาติดต่อผู้ดูแลระบบ');
  }
  // Two identical requests at once: the partial unique indexes stop the second one.
  await prisma.signupRequest.create({ data: { ...input, passwordHash: await hashPassword(password) } });
}

const include = {
  department: { select: { id: true, name: true } },
  decidedBy: { select: { id: true, fullName: true } },
} satisfies Prisma.SignupRequestInclude;

type SignupRow = Prisma.SignupRequestGetPayload<{ include: typeof include; omit: { passwordHash: true } }>;

/** Waiting ones oldest first; decided ones newest first. */
export async function listSignups(q: z.infer<typeof listSignupsSchema>): Promise<Paged<SignupRow>> {
  const pending = q.status === 'PENDING';
  const where = { status: pending ? ('PENDING' as const) : { not: 'PENDING' as const } };
  const [items, total] = await Promise.all([
    prisma.signupRequest.findMany({
      where,
      include,
      orderBy: pending ? { createdAt: 'asc' } : { decidedAt: 'desc' },
      ...skipTake(q),
    }),
    prisma.signupRequest.count({ where }),
  ]);
  return { items, total };
}

/** Claims a pending request; of two simultaneous decisions only one gets through. */
async function decide(tx: Tx, me: SessionUser, id: string, data: { status: 'APPROVED' | 'REJECTED'; role?: Role; reason?: string }) {
  const { count } = await tx.signupRequest.updateMany({
    where: { id, status: 'PENDING' },
    data: { ...data, decidedById: me.id, decidedAt: new Date() },
  });
  if (count) return;
  if (!(await tx.signupRequest.findUnique({ where: { id }, select: { id: true } }))) throw notFound('ไม่พบคำขอสมัคร');
  throw new AppError(409, 'REQUEST_NOT_PENDING', 'คำขอสมัครนี้ถูกตัดสินไปแล้ว');
}

export const approveSignup = (me: SessionUser, id: string, role: Role): Promise<SignupRow> =>
  prisma.$transaction(async (tx) => {
    await decide(tx, me, id, { status: 'APPROVED', role });
    const r = await tx.signupRequest.findUniqueOrThrow({ where: { id }, omit: { passwordHash: false } });
    // Throwing rolls the decision back, so the request keeps waiting.
    if (await tx.user.findFirst({ where: { username: sameName(r.username) } })) {
      throw new AppError(409, 'DUPLICATE_CODE', `ชื่อผู้ใช้ ${r.username} มีบัญชีอยู่แล้ว ให้ไม่ยืนยันคำขอนี้แล้วให้ผู้สมัครใช้ชื่ออื่น`);
    }
    if (await tx.user.count({ where: { staffNo: r.staffNo } })) {
      throw new AppError(409, 'DUPLICATE_CODE', `เลข พวช. ${r.staffNo} มีบัญชีใช้อยู่แล้ว ให้ตรวจในรายชื่อผู้ใช้ก่อน`);
    }
    const { username, fullName, email, phone, staffNo, departmentId } = r;
    const { id: userId } = await tx.user.create({
      data: { username, fullName, email, phone, staffNo, departmentId, role, passwordHash: r.passwordHash! },
    });
    return tx.signupRequest.update({ where: { id }, data: { userId, passwordHash: null }, include });
  });

export const rejectSignup = (me: SessionUser, id: string, reason: string): Promise<SignupRow> =>
  prisma.$transaction(async (tx) => {
    await decide(tx, me, id, { status: 'REJECTED', reason });
    return tx.signupRequest.findUniqueOrThrow({ where: { id }, include });
  });
