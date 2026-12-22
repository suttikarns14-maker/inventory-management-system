import { LinkCheck } from './link-check';

/** D24: computer materials proposed for a coming fiscal year (not in the catalog yet). */
export type ProposalStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export const PROPOSAL_STATUS_LABELS: Record<ProposalStatus, string> = {
  PENDING: 'รอพิจารณา',
  APPROVED: 'อนุมัติ',
  REJECTED: 'ไม่อนุมัติ',
};

type Person = { id: string; fullName: string };

/** List row: no image bytes, only `imageUpdatedAt` for the image URL. */
export interface Proposal {
  id: string;
  fiscalYear: number;
  proposerName: string;
  name: string;
  brand: string | null;
  model: string | null;
  /** Decimal as a string, e.g. "350" or "1250.5" */
  estimatedUnitPrice: string | null;
  shopUrl: string;
  /** D36: why it is wanted; null only on proposals made before D36 */
  purpose: string | null;
  /** D33: latest check of shopUrl; null = never checked */
  linkCheck: LinkCheck | null;
  status: ProposalStatus;
  createdAt: string;
  updatedAt: string;
  createdBy: Person;
  imageUpdatedAt: string | null;
  /** Reason of the newest decision */
  lastReason: string | null;
}

export interface ProposalDecision {
  id: string;
  status: ProposalStatus;
  reason: string | null;
  decidedAt: string;
  decidedBy: Person;
}

export interface ProposalDetail extends Proposal {
  decisions: ProposalDecision[];
}

export interface ProposalInput {
  fiscalYear: number;
  proposerName: string;
  name: string;
  brand: string | null;
  model: string | null;
  estimatedUnitPrice: number | null;
  shopUrl: string;
  purpose: string;
  /** JPEG data URL; left out when editing keeps the current photo */
  image?: string;
  /** Required when editing: the row's updatedAt as shown, so nobody's edit is overwritten (409 PROPOSAL_CHANGED). */
  updatedAt?: string;
}

/** D29: edits, deletions and restores. */
export type ProposalAction = 'UPDATED' | 'DELETED' | 'RESTORED';

export const PROPOSAL_ACTION_LABELS: Record<ProposalAction, string> = {
  UPDATED: 'แก้ไข',
  DELETED: 'ลบ',
  RESTORED: 'กู้คืน',
};

export const PROPOSAL_FIELD_LABELS = {
  fiscalYear: 'ปีงบประมาณ',
  proposerName: 'ผู้เสนอ',
  name: 'ชื่อวัสดุ',
  brand: 'ยี่ห้อ',
  model: 'รุ่น',
  estimatedUnitPrice: 'ราคาประมาณต่อหน่วย',
  shopUrl: 'ลิงก์เว็บที่ขาย',
  purpose: 'เหตุผลที่ขอซื้อ',
  image: 'รูป',
};

export interface ProposalLog {
  id: string;
  action: ProposalAction;
  /** UPDATED only. Field "image" has no from/to: the old photo is at /logs/:id/image. */
  changes: { field: keyof typeof PROPOSAL_FIELD_LABELS; from: string | null; to: string | null }[] | null;
  createdAt: string;
  user: Person;
  /** The proposal as it is now, deleted or not */
  proposal: Pick<Proposal, 'id' | 'name' | 'brand' | 'model' | 'fiscalYear' | 'proposerName' | 'imageUpdatedAt'>;
  /** True only on the deletion that is in effect now */
  canRestore: boolean;
}

export interface ProposalLogQuery {
  page?: number;
  limit?: number;
  proposalId?: string;
  action?: ProposalAction;
}

export interface ProposalQuery {
  page?: number;
  limit?: number;
  fiscalYear?: number;
  status?: ProposalStatus;
  search?: string;
}

export interface DecideProposalInput {
  status: 'APPROVED' | 'REJECTED';
  reason?: string | null;
  /** The row's updatedAt as shown, so an edit made meanwhile is not approved unseen (409 PROPOSAL_CHANGED). */
  updatedAt: string;
}
