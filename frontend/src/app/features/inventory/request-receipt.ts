import { WithdrawalRequest } from '../../shared/models/request';
import { User } from '../../shared/models/user';

// D25: shared by the request list, the receipt page and the printable form. The server checks again.

/** Goods went out on a proxy signature and the requester has not signed for them yet. */
export function awaitsReceipt(r: WithdrawalRequest): boolean {
  return r.status === 'APPROVED' && r.signedByProxy && !r.receivedAt && !!r.transaction && !r.transaction.reversedBy;
}

/** STAFF/ADMIN may open any receipt for signing; a USER only their own as the requester. */
export function canSignReceipt(r: WithdrawalRequest, user: Pick<User, 'id' | 'role'> | null): boolean {
  return !!user && awaitsReceipt(r) && (user.role !== 'USER' || r.requester?.id === user.id);
}

export function receiptMethod({ requester, receivedBy }: Pick<WithdrawalRequest, 'requester' | 'receivedBy'>): string {
  if (!receivedBy) return '';
  return requester?.id === receivedBy.id ? 'เซ็นผ่านบัญชีผู้เบิก' : `เซ็นบนเครื่องเจ้าหน้าที่ (${receivedBy.fullName})`;
}
