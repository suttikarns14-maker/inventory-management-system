import { Ref, StockTransaction, TransactionRef } from './transaction';

/** D17: every withdrawal is a signed request that STAFF/ADMIN (not the requester) approve. */
export type RequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';

export const REQUEST_STATUS_LABELS: Record<RequestStatus, string> = {
  PENDING: 'รออนุมัติ',
  APPROVED: 'อนุมัติแล้ว',
  REJECTED: 'ไม่อนุมัติ',
  CANCELLED: 'ยกเลิกแล้ว',
};

type Person = { id: string; fullName: string };

export interface WithdrawalRequestItem {
  id: string;
  materialId: string;
  material: { id: string; code: string; name: string; unit: string; trackingType: 'QUANTITY' | 'SERIAL'; currentQuantity: number };
  quantity: number;
  /** Set on approval; may be lower than quantity (0 = not given). */
  approvedQuantity: number | null;
}

/** Signatures are never listed; they come only with the document. */
export interface WithdrawalRequest {
  id: string;
  requestNo: string;
  status: RequestStatus;
  createdAt: string;
  createdBy: Person;
  requester: Person | null;
  requesterName: string;
  requestingDepartment: Ref;
  usingDepartment: Ref;
  building: Ref | null;
  floor: string | null;
  purpose: string | null;
  note: string | null;
  decidedBy: Person | null;
  decidedAt: string | null;
  rejectReason: string | null;
  /** D25: createdBy signed for the requester, who signs for the goods after approval. */
  signedByProxy: boolean;
  receivedAt: string | null;
  /** The account logged in when the requester signed: their own, or a STAFF/ADMIN device. */
  receivedBy: Person | null;
  /** reversedBy is set when the withdrawal was cancelled after approval. */
  transaction: (TransactionRef & { reversedBy: TransactionRef | null }) | null;
  items: WithdrawalRequestItem[];
}

export interface CreateRequestInput {
  requesterId?: string | null;
  requesterName?: string | null;
  requestingDepartmentId: string | null;
  usingDepartmentId: string | null;
  buildingId?: string | null;
  floor?: string | null;
  purpose?: string | null;
  note?: string;
  /** PNG data URL */
  signature: string;
  /** D25: required when withdrawing for someone else; true = the sender signed. */
  signedByProxy?: boolean;
  items: { materialId: string; quantity: number }[];
}

export interface ApproveRequestInput {
  signature: string;
  items: { materialId: string; quantity: number; units?: { unitId: string; remark: string | null }[] }[];
}

export interface RequestQuery {
  status?: RequestStatus;
  /** Only requests the viewer may decide (not created by them nor in their name). */
  decidable?: boolean;
  /** D25: only issued proxy withdrawals the requester has not signed for. */
  awaitingReceipt?: boolean;
  page?: number;
  limit?: number;
}

/** GET /inventory/transactions/:id/document; request is null for receipts, reversals and old withdrawals. */
export interface WithdrawalDocument {
  transaction: StockTransaction;
  request: {
    requestNo: string;
    createdAt: string;
    createdBy: Person;
    requester: Person | null;
    requesterName: string;
    /** Signed by createdBy when signedByProxy (D25). */
    requesterSignature: string;
    signedByProxy: boolean;
    decidedBy: Person | null;
    decidedAt: string | null;
    approverSignature: string | null;
    receiverSignature: string | null;
    receivedAt: string | null;
    receivedBy: Person | null;
  } | null;
}
