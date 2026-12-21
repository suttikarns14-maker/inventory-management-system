import { Role } from './user';

/** D34. CANCELLED: a newer link replaced it, or the password was changed another way. */
export type PasswordResetStatus = 'PENDING' | 'ISSUED' | 'USED' | 'REJECTED' | 'CANCELLED';

export interface PasswordReset {
  id: string;
  status: PasswordResetStatus;
  /** Later than `issuedAt` when the owner asked again after a link was issued. */
  requestedAt: string;
  user: { id: string; username: string; fullName: string; role: Role };
  /** From the account; null until an ADMIN fills them in. */
  email: string | null;
  phone: string | null;
  department: string | null;
  /** False for ADMIN and closed accounts, and without an email. */
  canIssue: boolean;
  /** The address the link was issued for. */
  sentTo: string | null;
  issuedAt: string | null;
  issuedBy: { id: string; fullName: string } | null;
  expiresAt: string | null;
  closedAt: string | null;
  closedBy: { id: string; fullName: string } | null;
}

/** POST /password-resets/:id/issue: the token is readable only in this answer. */
export interface IssuedLink {
  token: string;
  email: string;
  expiresAt: string;
}
