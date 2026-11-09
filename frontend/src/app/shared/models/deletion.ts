/** D19: GET /materials/:id/deletion-preview */
export interface DeletionPreview {
  unitCount: number;
  referenceNos: string[];
  requestNos: string[];
  /** Transactions/requests that also hold another material: the material cannot be deleted. */
  blockers: string[];
}

/** D19: DELETE /materials/:id answer and GET /deletion-logs rows. */
export interface DeletionLog {
  id: string;
  materialCode: string;
  materialName: string;
  reason: string;
  unitCount: number;
  referenceNos: string[];
  requestNos: string[];
  deletedAt: string;
  deletedBy: { id: string; username: string; fullName: string };
  /** Set once the material was put back (POST /deletion-logs/:id/restore). */
  restore: { reason: string; restoredAt: string; restoredBy: { id: string; username: string; fullName: string } } | null;
}

/** GET /deletion-logs/:id: the rows as they were before deletion. */
export interface DeletionLogDetail extends DeletionLog {
  snapshot: unknown;
}
