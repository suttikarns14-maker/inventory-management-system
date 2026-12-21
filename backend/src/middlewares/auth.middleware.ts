import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env, isProduction } from '../config/env.js';
import type { Role, User } from '../generated/prisma/client.js';
import { prisma } from '../lib/prisma.js';
import { AppError } from '../utils/app-error.js';

export type SessionUser = Omit<User, 'passwordHash' | 'sessionVersion'>;

declare global {
  namespace Express {
    interface Request {
      user?: SessionUser;
    }
  }
}

// Cookies on localhost are shared across ports, so the sandbox needs its own name.
export const SESSION_COOKIE = env.SANDBOX ? 'ims_sandbox_session' : 'ims_session';

const cookieOptions = () => ({
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: isProduction,
  path: '/api',
});

/**
 * Spec §7: the JWT lives in an HttpOnly cookie; the browser never sees the token.
 * `version` is the account's sessionVersion: the session ends when the password changes (D34).
 */
export function setSessionCookie(res: Response, userId: string, version: number): void {
  const token = jwt.sign({ sub: userId, ver: version }, env.JWT_SECRET, { expiresIn: `${env.SESSION_HOURS}h` });
  res.cookie(SESSION_COOKIE, token, { ...cookieOptions(), maxAge: env.SESSION_HOURS * 3_600_000 });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE, cookieOptions());
}

const unauthorized = () => new AppError(401, 'UNAUTHORIZED', 'กรุณาเข้าสู่ระบบ');

/**
 * Loads the user on every request so a deactivated account or a role change
 * takes effect immediately, not when the token expires. So does a new password (D34).
 */
export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const token: unknown = req.cookies?.[SESSION_COOKIE];
  if (typeof token !== 'string') throw unauthorized();
  let userId: string;
  let version: number;
  try {
    const payload = jwt.verify(token, env.JWT_SECRET);
    if (typeof payload === 'string' || typeof payload.sub !== 'string') throw new Error('bad payload');
    userId = payload.sub;
    version = Number(payload['ver'] ?? 0); // tokens from before D34 have none
  } catch {
    throw unauthorized();
  }
  const found = await prisma.user.findUnique({ where: { id: userId }, omit: { sessionVersion: false } });
  if (!found?.isActive || found.sessionVersion !== version) throw unauthorized();
  const { sessionVersion: _, ...user } = found;
  req.user = user;
  next();
}

/** D27: "<userId>:<role>" as the page shows it. */
export const SESSION_HEADER = 'X-Session-User';

/**
 * D27: tabs share one cookie, so a tab opened before an account switch still shows the old user.
 * Refuses when the page's account or role is not the session's. This is only a consistency check:
 * permissions always come from req.user. Reads may omit the header (photos and download links
 * cannot send one); writes may not.
 */
export function requireSameSession(req: Request, _res: Response, next: NextFunction): void {
  const { id, role } = currentUser(req);
  const shown = req.get(SESSION_HEADER);
  const isRead = req.method === 'GET' || req.method === 'HEAD';
  if (shown === undefined ? !isRead : shown !== `${id}:${role}`) {
    throw new AppError(409, 'SESSION_CHANGED', 'บัญชีหรือสิทธิ์ที่ใช้อยู่เปลี่ยนไปแล้ว หรือหน้านี้เป็นรุ่นเก่า กรุณาโหลดหน้าใหม่');
  }
  next();
}

export const requireRole =
  (...roles: Role[]) =>
  (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user || !roles.includes(req.user.role)) {
      throw new AppError(403, 'FORBIDDEN', 'คุณไม่มีสิทธิ์ทำรายการนี้');
    }
    next();
  };

/** The authenticated user; only call behind requireAuth. */
export function currentUser(req: Request): SessionUser {
  if (!req.user) throw unauthorized();
  return req.user;
}
