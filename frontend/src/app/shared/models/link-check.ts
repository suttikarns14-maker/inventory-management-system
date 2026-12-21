/** D33: is a shop link alive, and does it look like a product page? */
export type LinkCheckStatus = 'PENDING' | 'PRODUCT' | 'UNSURE' | 'BROKEN' | 'UNREACHABLE' | 'BLOCKED';

/** null in a response = never checked. */
export interface LinkCheck {
  status: LinkCheckStatus;
  /** Title of the web page */
  title: string | null;
  checkedAt: string | null;
  /** The server refuses (429) to check again before this. */
  nextCheckAt: string | null;
}

/** The record whose link is checked; `kind` is its API path. */
export interface LinkOwner {
  kind: 'purchase-proposals' | 'materials';
  id: string;
}

export const LINK_CHECK_LABELS: Record<LinkCheckStatus, { text: string; icon: string; badge: string }> = {
  PENDING: { text: 'กำลังรอตรวจ', icon: 'hourglass_empty', badge: 'badge-neutral' },
  PRODUCT: { text: 'พบหน้าสินค้า', icon: 'check_circle', badge: 'badge-ok' },
  UNSURE: { text: 'เปิดได้ แต่ไม่แน่ใจว่าเป็นหน้าสินค้า', icon: 'help', badge: 'badge-warn' },
  BROKEN: { text: 'ลิงก์เสีย', icon: 'link_off', badge: 'badge-danger' },
  UNREACHABLE: { text: 'เว็บไม่ตอบ ลองใหม่ภายหลัง', icon: 'cloud_off', badge: 'badge-neutral' },
  BLOCKED: { text: 'ตรวจไม่ได้ กรุณาเปิดดูเอง', icon: 'visibility', badge: 'badge-neutral' },
};
