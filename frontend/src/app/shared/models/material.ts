import { SortOrder } from './api';
import { LinkCheck } from './link-check';


/** Spec v2.2 D9: total count only, or one unit per serial number. */
export type TrackingType = 'QUANTITY' | 'SERIAL';

export const TRACKING_LABELS: Record<TrackingType, string> = {
  QUANTITY: 'ยอดรวม',
  SERIAL: 'รายชิ้น (S/N)',
};

export interface Category {
  id: string;
  name: string;
  description: string | null;
  /** D23: SKU prefix (CON-001 → CON); new materials get its next number. null = not set yet. */
  codePrefix: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CategoryInput {
  name: string;
  description: string | null;
  codePrefix: string | null;
}

export interface Material {
  id: string;
  code: string;
  name: string;
  categoryId: string;
  category: { id: string; name: string };
  brand: string | null;
  model: string | null;
  trackingType: TrackingType;
  storageLocationId: string | null;
  storageLocation: { id: string; name: string } | null;
  unit: string;
  currentQuantity: number;
  /** Pieces in withdrawal requests still waiting for approval (D17). */
  pendingQuantity: number;
  minStock: number;
  /** D30: no longer bought; still listed but raises no stock alerts. */
  discontinued: boolean;
  /** D20: when the photo last changed; null = no photo. Also the photo URL's cache version. */
  imageUpdatedAt: string | null;
  /** D33: an example web shop, not where the price comes from (missing only in the old mock) */
  shopUrl?: string | null;
  /** D33, GET /materials/:id only */
  linkCheck?: LinkCheck | null;
  /** D23, GET /materials/:id only: pieces in stock per room; storageLocationId null = no room ("ไม่ระบุ") */
  stockByLocation?: { storageLocationId: string | null; name: string | null; count: number }[];
  createdAt: string;
  updatedAt: string;
}

/** D33: an example web shop and the latest check of its link (null = never checked). */
export interface ShopLink {
  shopUrl: string | null;
  linkCheck: LinkCheck | null;
}

/** currentQuantity is never accepted: stock changes only through transactions. */
export interface MaterialInput {
  /** SKU: sent on edit only (D6); the server numbers new materials from the category prefix (D23). */
  code?: string;
  name: string;
  categoryId: string;
  brand: string | null;
  model: string | null;
  unit: string;
  minStock: number;
  /** D30: no longer bought; still listed but raises no stock alerts. */
  discontinued?: boolean;
  storageLocationId: string | null;
}

export type MaterialSortBy = 'code' | 'name' | 'currentQuantity' | 'updatedAt';

export interface MaterialQuery {
  search?: string;
  categoryId?: string;
  storageLocationId?: string;
  trackingType?: TrackingType;
  lowStock?: boolean;
  outOfStock?: boolean;
  /** currentQuantity > 0 */
  inStock?: boolean;
  noImage?: boolean;
  /** D30: true = only materials no longer bought */
  discontinued?: boolean;
  sortBy?: MaterialSortBy;
  sortOrder?: SortOrder;
  page?: number;
  limit?: number;
}

/** D30: a discontinued material is never low: it raises no alerts. */
export const isLowStock = (m: Pick<Material, 'currentQuantity' | 'minStock' | 'discontinued'>): boolean =>
  !m.discontinued && m.currentQuantity <= m.minStock;
