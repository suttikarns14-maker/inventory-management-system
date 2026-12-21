export type Role = 'ADMIN' | 'STAFF' | 'USER';

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: 'ผู้ดูแลระบบ',
  STAFF: 'เจ้าหน้าที่คลัง',
  USER: 'ผู้เบิก',
};

/** 3-50 chars: letters, digits, dot, underscore, hyphen. Unique, case-insensitive. */
export const USERNAME_PATTERN = /^[A-Za-z0-9._-]{3,50}$/;

/** D34: all optional; an ADMIN fills them in, or a signup did. */
export interface UserContact {
  /** Where reset links go. */
  email: string | null;
  phone: string | null;
  /** เลข พวช. */
  staffNo: string | null;
  departmentId: string | null;
}

export interface User extends Partial<UserContact> {
  id: string;
  username: string;
  fullName: string;
  role: Role;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

/** GET /users. D32: `deletable` = nothing ever used the account, and it is not your own. */
export interface ListedUser extends User {
  deletable: boolean;
}

/** For the requester picker (GET /users/options, ADMIN and STAFF). */
export interface UserOption {
  id: string;
  username: string;
  fullName: string;
}

/** GET /users/:id/email-logs, newest first */
export interface EmailLog {
  id: string;
  oldEmail: string | null;
  newEmail: string | null;
  changedAt: string;
  changedBy: { id: string; fullName: string };
}

export interface CreateUserInput extends UserContact {
  username: string;
  fullName: string;
  role: Role;
  password: string;
}

/**
 * PUT /auth/password (own password, any role) and PUT /users/:id/password (ADMIN, anyone's).
 * `currentPassword` is always the signed-in user's own password.
 */
export interface PasswordChangeInput {
  currentPassword: string;
  password: string;
}

export interface UpdateUserInput extends UserContact {
  fullName: string;
  role: Role;
  isActive: boolean;
}
