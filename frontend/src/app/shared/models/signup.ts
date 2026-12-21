import { Role } from './user';

/** D31: PENDING until an ADMIN decides. Only APPROVED has an account. */
export type SignupStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

/** เลข พวช. Same rule as `staffNo` in backend/src/dtos/index.ts. */
export const STAFF_NO_PATTERN = /^\s*[0-9]{1,20}\s*$/;

export interface SignupInput {
  fullName: string;
  staffNo: string;
  departmentId: string;
  phone: string;
  email: string;
  username: string;
  password: string;
}

export interface SignupRequest {
  id: string;
  username: string;
  fullName: string;
  staffNo: string;
  phone: string;
  email: string;
  department: { id: string; name: string };
  status: SignupStatus;
  /** Role given on approval. */
  role: Role | null;
  /** Why it was rejected. */
  reason: string | null;
  decidedBy: { id: string; fullName: string } | null;
  decidedAt: string | null;
  /** D32: the account was deleted later. */
  accountDeletedAt: string | null;
  createdAt: string;
}

/** GET /auth/signup-options (public): active departments. */
export interface SignupOptions {
  departments: { id: string; name: string }[];
}
