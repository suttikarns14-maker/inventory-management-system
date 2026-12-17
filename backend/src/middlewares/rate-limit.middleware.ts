import { rateLimit } from 'express-rate-limit';
import { AppError } from '../utils/app-error.js';

/** At most 5 failed requests per 15 minutes per IP. Successful ones don't count. */
const failureLimiter = (message: string) =>
  rateLimit({
    windowMs: 15 * 60_000,
    limit: 5,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) => next(new AppError(429, 'TOO_MANY_REQUESTS', message)),
  });

/** Spec US-0.1. */
export const loginLimiter = () => failureLimiter('เข้าสู่ระบบผิดหลายครั้งเกินไป กรุณารอ 15 นาทีแล้วลองใหม่');

/** Every password change re-checks the caller's own password: limit guesses the same way as logins. */
export const passwordChangeLimiter = () =>
  failureLimiter('ตั้งรหัสผ่านไม่สำเร็จหลายครั้งเกินไป กรุณารอ 15 นาทีแล้วลองใหม่');
