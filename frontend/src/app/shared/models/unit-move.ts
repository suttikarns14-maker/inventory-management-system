/** D23: one move of pieces into a storage room (GET/POST /units/moves). Append-only. */
export interface UnitMove {
  id: string;
  /** MOV-YYYYMMDD-NNN */
  moveNo: string;
  createdAt: string;
  note: string | null;
  /** RETURN = put in a room while being returned (D18) */
  source: 'MOVE' | 'RETURN';
  movedBy: { id: string; fullName: string };
  toStorageLocation: { id: string; name: string };
  returnTransaction: { id: string; referenceNo: string } | null;
  items: {
    fromStorageLocation: { id: string; name: string } | null;
    unit: {
      id: string;
      serialNumber: string;
      isTempSerial: boolean;
      material: { id: string; code: string; name: string };
    };
  }[];
}

export interface MoveUnitsInput {
  unitIds: string[];
  toStorageLocationId: string;
  note?: string | null;
}

export interface UnitMoveQuery {
  from?: string;
  to?: string;
  storageLocationId?: string;
  materialId?: string;
  serial?: string;
  page?: number;
  limit?: number;
}
