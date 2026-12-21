/** Error codes: spec §4.2. The front-end mirrors this list in shared/models/api.ts. */
export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'INSUFFICIENT_STOCK'
  | 'INVALID_CREDENTIALS'
  | 'UNAUTHORIZED'
  | 'USER_INACTIVE'
  | 'SIGNUP_PENDING'
  | 'SIGNUP_REJECTED'
  | 'RESET_LINK_INVALID'
  | 'FORBIDDEN'
  | 'SESSION_CHANGED'
  | 'NOT_FOUND'
  | 'DUPLICATE_CODE'
  | 'ALREADY_REVERSED'
  | 'HAS_RETURNS'
  | 'IN_USE'
  | 'ALREADY_RESTORED'
  | 'SHARED_RECORDS'
  | 'DUPLICATE_SERIAL'
  | 'DUPLICATE_RECEIPT'
  | 'INVALID_IMAGE'
  | 'UNIT_NOT_AVAILABLE'
  | 'REQUEST_NOT_PENDING'
  | 'REQUEST_NOT_RECEIVABLE'
  | 'PROPOSAL_DECIDED'
  | 'PROPOSAL_SAME_STATUS'
  | 'PROPOSAL_CHANGED'
  | 'TOO_MANY_REQUESTS'
  | 'INTERNAL_ERROR';

export interface FieldError {
  field: string;
  message: string;
}

export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
    readonly details?: FieldError[],
  ) {
    super(message);
  }
}

export const notFound = (message: string) => new AppError(404, 'NOT_FOUND', message);

/** 409 for a unique value that is already taken, pinned to the form field that caused it. */
export const duplicate = (field: string, message: string) =>
  new AppError(409, 'DUPLICATE_CODE', message, [{ field, message }]);
