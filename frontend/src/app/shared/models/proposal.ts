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
  /** JPEG data URL; left out when editing keeps the current photo */
  image?: string;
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
