import { rateLimit } from 'express-rate-limit';
import { AppError } from '../utils/app-error.js';

/** At most 5 failed requests per 15 minutes per IP. Successful ones don't count. */
const failureLimiter = (message: string, countForbidden = true) =>
  rateLimit({
    requestWasSuccessful: (_req, res) => res.statusCode < 400 || (!countForbidden && res.statusCode === 403),
    windowMs: 15 * 60_000,
    limit: 5,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) => next(new AppError(429, 'TOO_MANY_REQUESTS', message)),
  });

/**
 * Spec US-0.1. Login answers 403 only after a correct password (closed account, signup not approved),
 * so it is no guess: people waiting for approval may check back often (D31).
 */
export const loginLimiter = () =>
  failureLimiter('เข้าสู่ระบบผิดหลายครั้งเกินไป กรุณารอ 15 นาทีแล้วลองใหม่', false);

/** D31: 20 signups per hour per IP, successful or not: anyone can call it, and it says which usernames exist. */
export const signupLimiter = () =>
  rateLimit({
    windowMs: 60 * 60_000,
    limit: 20,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) =>
      next(new AppError(429, 'TOO_MANY_REQUESTS', 'ส่งคำขอสมัครหลายครั้งเกินไป กรุณารอ 1 ชั่วโมงแล้วลองใหม่')),
  });

/** D34: 10 requests per hour per IP, whether or not the account exists. */
export const forgotPasswordLimiter = () =>
  rateLimit({
    windowMs: 60 * 60_000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) =>
      next(new AppError(429, 'TOO_MANY_REQUESTS', 'ขอตั้งรหัสผ่านหลายครั้งเกินไป กรุณารอ 1 ชั่วโมงแล้วลองใหม่')),
  });

/** Every password change re-checks the caller's own password: limit guesses the same way as logins. */
export const passwordChangeLimiter = () =>
  failureLimiter('ตั้งรหัสผ่านไม่สำเร็จหลายครั้งเกินไป กรุณารอ 15 นาทีแล้วลองใหม่');
