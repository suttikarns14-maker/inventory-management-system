export type TransactionType = 'IN' | 'OUT';

export const TRANSACTION_TYPE_LABELS: Record<TransactionType, string> = {
  IN: 'รับเข้า',
  OUT: 'เบิกจ่าย',
};

export interface Ref {
  id: string;
  name: string;
}

export interface TransactionUnitInfo {
  id: string;
  serialNumber: string;
  isTempSerial: boolean;
  remark: string | null;
}

export interface TransactionItem {
  id: string;
  materialId: string;
  material: {
    id: string;
    code: string;
    name: string;
    unit: string;
    trackingType: 'QUANTITY' | 'SERIAL';
  };
  quantity: number;
  /** Prisma Decimal is serialized as a string. */
  unitPrice: string | null;
  /** Serial numbers moved by this line (SERIAL materials only). */
  units: TransactionUnitInfo[];
}

export interface TransactionRef {
  id: string;
  referenceNo: string;
}

export interface StockTransaction {
  id: string;
  type: TransactionType;
  referenceNo: string;
  createdBy: { id: string; fullName: string };
  note: string | null;
  reversalOf: TransactionRef | null;
  reversedBy: TransactionRef | null;
  /** D18: set on a return; the withdrawal it takes items back from. */
  returnOf: TransactionRef | null;
  /** D18: live (not reversed) returns of this withdrawal. */
  returns: (TransactionRef & { items: { materialId: string; quantity: number }[] })[];
  createdAt: string;
  // IN
  fiscalYear: number | null;
  projectName: string | null;
  // OUT (spec v2.2 §2.4); requesterName is always set
  requesterName: string;
  requester: { id: string; fullName: string } | null;
  requestingDepartment: Ref | null;
  usingDepartment: Ref | null;
  building: Ref | null;
  floor: string | null;
  purpose: string | null;
  items: TransactionItem[];
}

/**
 * One line per material: QUANTITY uses `quantity`; SERIAL + IN uses `serialNumbers`;
 * SERIAL + OUT uses `units`.
 */
export interface TransactionItemInput {
  materialId: string;
  quantity?: number;
  unitPrice?: number;
  serialNumbers?: string[];
  units?: { unitId: string; remark?: string | null }[];
  /** D23: room of the new units; omitted = the material's usual room */
  storageLocationId?: string | null;
}

export interface CreateTransactionInput {
  type: TransactionType;
  note?: string;
  fiscalYear?: number | null;
  projectName?: string | null;
  requesterId?: string | null;
  requesterName?: string | null;
  requestingDepartmentId?: string | null;
  usingDepartmentId?: string | null;
  buildingId?: string | null;
  floor?: string | null;
  purpose?: string | null;
  items: TransactionItemInput[];
}

export interface HistoryQuery {
  from?: string;
  to?: string;
  type?: TransactionType;
  materialId?: string;
  createdById?: string;
  requestingDepartmentId?: string;
  usingDepartmentId?: string;
  serial?: string;
  /** Part of the requester's name, any case. */
  requester?: string;
  /** Withdrawals still missing a department (imported history). */
  missingDepartment?: boolean;
  page?: number;
  limit?: number;
}

/** D18: one line of a withdrawal as seen by the return dialog. `units` = serials that can still come back. */
export interface ReturnLine {
  materialId: string;
  code: string;
  name: string;
  unit: string;
  trackingType: 'QUANTITY' | 'SERIAL';
  issued: number;
  returned: number;
  /** storageLocationId (D23) = room the unit was in before it was issued */
  units: { id: string; serialNumber: string; storageLocationId: string | null }[];
}

export interface Returnable {
  transaction: StockTransaction;
  lines: ReturnLine[];
}

export interface ReturnInput {
  note: string;
  /** storageLocationId (D23): room the units go back to; omitted = each keeps its room */
  items: { materialId: string; quantity: number; units?: { unitId: string }[]; storageLocationId?: string | null }[];
}
