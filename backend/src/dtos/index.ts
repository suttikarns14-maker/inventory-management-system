import { z } from 'zod';
import { FLOORS } from '../utils/constants.js';
import { pageQuery } from '../utils/http.js';

// Input schemas for every endpoint (spec §4.3–4.4). Field names and error paths must match the
// Angular models in frontend/src/app/shared/models/, which map `details[].field` onto form controls.

z.config(z.locales.th());

const text = (label: string, max: number) =>
  z.string({ error: `กรุณากรอก${label}` }).trim().min(1, `กรุณากรอก${label}`).max(max, `${label}ยาวเกิน ${max} ตัวอักษร`);
const optionalText = (label: string, max: number) =>
  z
    .string()
    .trim()
    .max(max, `${label}ยาวเกิน ${max} ตัวอักษร`)
    .nullish()
    .transform((v) => v || null);
const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'วันที่ต้องอยู่ในรูปแบบ YYYY-MM-DD');
const role = z.enum(['ADMIN', 'STAFF', 'USER'], { error: 'สิทธิ์ไม่ถูกต้อง' });

// ---- auth / users ----

/** Same rule as USERNAME_PATTERN in the front-end. */
export const USERNAME_PATTERN = /^[A-Za-z0-9._-]{3,50}$/;
/** New passwords only (same rule as PASSWORD_RULES in the front-end). Logins still accept older, weaker ones. */
const password = z
  .string({ error: 'กรุณากรอกรหัสผ่าน' })
  .min(8, 'รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร')
  .max(100)
  .regex(/[a-z]/, 'รหัสผ่านต้องมีตัวพิมพ์เล็ก (a-z)')
  .regex(/[A-Z]/, 'รหัสผ่านต้องมีตัวพิมพ์ใหญ่ (A-Z)')
  .regex(/[0-9]/, 'รหัสผ่านต้องมีตัวเลข (0-9)')
  .regex(/[!-\/:-@\[-`{-~]/, 'รหัสผ่านต้องมีอักขระพิเศษ เช่น ! @ # $ %');

export const loginSchema = z.object({
  username: z.string({ error: 'กรุณากรอกชื่อผู้ใช้' }).trim().min(1, 'กรุณากรอกชื่อผู้ใช้'),
  password: z.string({ error: 'กรุณากรอกรหัสผ่าน' }).min(1, 'กรุณากรอกรหัสผ่าน'),
});

export const listUsersSchema = pageQuery.extend({
  search: z.string().trim().optional(),
  role: role.optional(),
  isActive: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
});

const newUsername = z
  .string({ error: 'กรุณากรอกชื่อผู้ใช้' })
  .trim()
  .regex(USERNAME_PATTERN, 'ใช้ได้เฉพาะ A-Z, 0-9 และ . _ - ความยาว 3-50 ตัวอักษร');

const staffNo = text('เลข พวช.', 20)
  // Same rule as STAFF_NO_PATTERN in the front-end.
  .regex(/^[0-9]+$/, 'เลข พวช. กรอกได้เฉพาะตัวเลข 0-9');
const phone = text('เบอร์โทร', 50).regex(/\d{3}/, 'เบอร์โทรไม่ถูกต้อง');
const email = text('อีเมล', 200)
  .toLowerCase()
  .pipe(z.email('อีเมลไม่ถูกต้อง'));

/** Blank or null clears it; a missing one (an older page) leaves it as it is. */
const clearable = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (typeof v === 'string' && !v.trim() ? null : v), schema.nullable().optional());
/** D34: an ADMIN may fill these in at any time. */
const contact = {
  email: clearable(email),
  phone: clearable(phone),
  staffNo: clearable(staffNo),
  departmentId: clearable(text('หน่วยงาน', 100)),
};

export const createUserSchema = z.object({
  ...contact,
  username: newUsername,
  fullName: text('ชื่อ-นามสกุล', 200),
  role,
  password,
});

export const updateUserSchema = z.object({
  ...contact,
  fullName: text('ชื่อ-นามสกุล', 200),
  role,
  isActive: z.boolean({ error: 'สถานะไม่ถูกต้อง' }),
});

/** `currentPassword`: the signed-in user's own password, re-checked before any password change. */
export const resetPasswordSchema = z.object({
  currentPassword: z.string({ error: 'กรุณากรอกรหัสผ่านของคุณ' }).min(1, 'กรุณากรอกรหัสผ่านของคุณ'),
  password,
});

/** PUT /auth/password: any role changes their own password. */
export const changePasswordSchema = resetPasswordSchema.refine((v) => v.password !== v.currentPassword, {
  path: ['password'],
  message: 'รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสผ่านปัจจุบัน',
});

// ---- signup (D31) ----

/** Public form: anything else in the body (role, status) is dropped. */
export const signupSchema = z.object({
  fullName: text('ชื่อ-นามสกุล', 200),
  staffNo,
  departmentId: text('หน่วยงาน', 100),
  phone,
  email,
  username: newUsername,
  password,
});

export const listSignupsSchema = pageQuery.extend({ status: z.enum(['PENDING', 'DECIDED']).default('PENDING') });

export const approveSignupSchema = z.object({ role });

export const rejectSignupSchema = z.object({ reason: text('เหตุผลที่ไม่ยืนยัน', 400) });

// ---- forgotten passwords (D34) ----

export const forgotPasswordSchema = loginSchema.pick({ username: true });

export const useResetLinkSchema = z.object({ token: z.string().min(1).max(200), password });

export const listPasswordResetsSchema = pageQuery.extend({ status: z.enum(['WAITING', 'OPEN', 'CLOSED']).default('OPEN') });

// ---- categories ----

export const categorySchema = z.object({
  name: text('ชื่อหมวดหมู่', 100),
  description: optionalText('คำอธิบาย', 500),
  /** D23: SKU prefix; missing or blank = none yet. */
  codePrefix: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{2,10}$/, 'รหัสขึ้นต้นต้องเป็นตัวอักษรอังกฤษหรือตัวเลข 2–10 ตัว')
    .nullish()
    .or(z.literal('').transform(() => null))
    .transform((v) => v || null),
});

// ---- materials ----

export const listMaterialsSchema = pageQuery.extend({
  search: z.string().trim().optional(),
  categoryId: z.string().optional(),
  lowStock: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  outOfStock: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  inStock: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  noImage: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  /** D30: true = only materials no longer bought, false = only those still bought */
  discontinued: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  storageLocationId: z.string().optional(),
  trackingType: z.enum(['QUANTITY', 'SERIAL']).optional(),
  sortBy: z.enum(['code', 'name', 'currentQuantity', 'updatedAt']).default('code'),
  sortOrder: z.enum(['asc', 'desc']).default('asc'),
});

const optionalId = z
  .string()
  .nullish()
  .transform((v) => v || null);

/** No currentQuantity: stock only changes through transactions (business rule). */
const materialFields = {
  name: text('ชื่อวัสดุ', 200),
  brand: optionalText('ยี่ห้อ', 100),
  model: optionalText('รุ่น', 100),
  categoryId: z.string({ error: 'กรุณาเลือกหมวดหมู่' }).min(1, 'กรุณาเลือกหมวดหมู่'),
  unit: text('หน่วยนับ', 30),
  minStock: z
    .number({ error: 'จุดสั่งซื้อต้องเป็นตัวเลข' })
    .int('จุดสั่งซื้อต้องเป็นจำนวนเต็ม')
    .min(0, 'จุดสั่งซื้อต้องไม่ติดลบ'),
  storageLocationId: optionalId,
  /** D30: no longer bought (no stock alerts). Omitted = unchanged on edit, false on create. */
  discontinued: z.boolean({ error: 'สถานะเลิกสั่งซื้อไม่ถูกต้อง' }).optional(),
};
/** D23: the SKU comes from the category prefix; every new material is tracked per piece. */
export const createMaterialSchema = z.object(materialFields);
// http(s) only, so a stored link can never run script when clicked.
const shopUrl = z
  .url({ protocol: /^https?$/, error: 'ลิงก์ต้องขึ้นต้นด้วย http:// หรือ https://' })
  .max(1000, 'ลิงก์ยาวเกิน 1000 ตัวอักษร');
/** D33: null removes the link. Not part of materialFields, so the edit form cannot clear it by accident. */
export const shopLinkSchema = z.object({ shopUrl: shopUrl.nullable() });
/** ADMIN may change the SKU (D6); tracking type is not editable. */
export const updateMaterialSchema = z.object({ code: text('SKU', 50), ...materialFields });
export const nextSkuSchema = z.object({ categoryId: z.string().min(1) });
/** D35: UNCHECKED = a link with no result yet (no row in link_checks). */
export const LINK_SUMMARY_STATUSES = ['PENDING', 'PRODUCT', 'UNSURE', 'BROKEN', 'UNREACHABLE', 'BLOCKED', 'UNCHECKED'] as const;
export const materialLinksSchema = pageQuery.extend({ status: z.enum(LINK_SUMMARY_STATUSES).optional() });

// ---- inventory ----

/** Thai fiscal year 2500–2700 (B.E.). */
const fiscalYear = z.number().int().min(2500, 'ปีงบประมาณต้องเป็นปี พ.ศ.').max(2700, 'ปีงบประมาณต้องเป็นปี พ.ศ.');
export const SERIAL_PATTERN = /^\S{1,100}$/;
const serialNumber = z
  .string()
  .trim()
  .regex(SERIAL_PATTERN, 'S/N ต้องไม่มีช่องว่าง และยาวไม่เกิน 100 ตัวอักษร');

/**
 * One line per material. Which fields apply depends on the material's tracking type, checked in
 * the service: QUANTITY uses `quantity`; SERIAL + IN uses `serialNumbers`; SERIAL + OUT uses `units`.
 */
const transactionItem = z.object({
  materialId: z.string({ error: 'กรุณาเลือกวัสดุ' }).min(1, 'กรุณาเลือกวัสดุ'),
  quantity: z.number({ error: 'จำนวนต้องเป็นตัวเลข' }).int('จำนวนต้องเป็นจำนวนเต็ม').positive('จำนวนต้องมากกว่า 0').optional(),
  unitPrice: z.number().nonnegative('ราคาต่อหน่วยต้องไม่ติดลบ').max(99_999_999.99).optional(),
  serialNumbers: z.array(serialNumber).min(1, 'กรุณากรอก S/N อย่างน้อย 1 ตัว').max(1000).optional(),
  units: z
    .array(z.object({ unitId: z.string().min(1), remark: optionalText('หมายเหตุ', 200) }))
    .min(1, 'กรุณาเลือก S/N อย่างน้อย 1 ชิ้น')
    .max(1000)
    .optional(),
  /** D23: room of the new units (IN); omitted = the material's usual room */
  storageLocationId: optionalId,
});
export type TransactionItemInput = z.infer<typeof transactionItem>;

export const createTransactionSchema = z.object({
  type: z.enum(['IN', 'OUT'], { error: 'ประเภทรายการไม่ถูกต้อง' }),
  note: optionalText('หมายเหตุ', 500),
  // IN
  fiscalYear: fiscalYear.nullish(),
  projectName: optionalText('ชื่อโครงการ', 200),
  // OUT (spec v2.2 §2.4); USER is forced to be the requester in the service
  requesterId: optionalId,
  requesterName: optionalText('ชื่อผู้เบิก', 200),
  requestingDepartmentId: optionalId,
  usingDepartmentId: optionalId,
  buildingId: optionalId,
  floor: optionalText('ชั้น', 10),
  purpose: optionalText('ระบบงานที่ใช้', 200),
  items: z
    .array(transactionItem)
    .min(1, 'ต้องมีรายการวัสดุอย่างน้อย 1 รายการ')
    .max(100, 'รายการวัสดุต้องไม่เกิน 100 รายการ')
    .refine((items) => new Set(items.map((i) => i.materialId)).size === items.length, 'มีวัสดุซ้ำในรายการ'),
});
export type CreateTransactionInput = z.infer<typeof createTransactionSchema>;

// ---- withdrawal requests (D17) ----

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const signature = z
  .string({ error: 'กรุณาเซ็นชื่อ' })
  .max(200_000, 'ลายเซ็นมีขนาดใหญ่เกินไป')
  .regex(/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/, 'กรุณาเซ็นชื่อ')
  // The PNG file signature, so text or another image type cannot pass as a signature.
  .refine((s) => Buffer.from(s.slice(22, 34), 'base64').subarray(0, 8).equals(PNG_MAGIC), 'กรุณาเซ็นชื่อ');
const uniqueMaterials = (items: { materialId: string }[]) => new Set(items.map((i) => i.materialId)).size === items.length;

/** Header fields a withdrawal needs, shared by requests and the transaction they become. */
const withdrawalHeaderSchema = createTransactionSchema.pick({
  note: true,
  requesterId: true,
  requesterName: true,
  requestingDepartmentId: true,
  usingDepartmentId: true,
  buildingId: true,
  floor: true,
  purpose: true,
});
export type WithdrawalHeaderInput = z.infer<typeof withdrawalHeaderSchema>;

export const createRequestSchema = withdrawalHeaderSchema.extend({
  signature,
  /** D25: required when withdrawing for someone else (checked in the service). */
  signedByProxy: z.boolean({ error: 'กรุณาเลือกว่าใครเป็นผู้เซ็น' }).optional(),
  items: z
    .array(
      z.object({
        materialId: z.string({ error: 'กรุณาเลือกวัสดุ' }).min(1, 'กรุณาเลือกวัสดุ'),
        quantity: z.number({ error: 'จำนวนต้องเป็นตัวเลข' }).int('จำนวนต้องเป็นจำนวนเต็ม').positive('จำนวนต้องมากกว่า 0'),
      }),
    )
    .min(1, 'ต้องมีรายการวัสดุอย่างน้อย 1 รายการ')
    .max(100, 'รายการวัสดุต้องไม่เกิน 100 รายการ')
    .refine(uniqueMaterials, 'มีวัสดุซ้ำในรายการ'),
});
export type CreateRequestInput = z.infer<typeof createRequestSchema>;

/** One line per requested material; quantity may be lowered (0 = not given). SERIAL lines list the units. */
export const approveRequestSchema = z.object({
  signature,
  items: z
    .array(
      transactionItem.pick({ materialId: true }).extend({
        quantity: z.number({ error: 'จำนวนต้องเป็นตัวเลข' }).int('จำนวนต้องเป็นจำนวนเต็ม').min(0, 'จำนวนต้องไม่ติดลบ'),
        // May be empty when the line is lowered to 0; the service checks it matches quantity.
        units: z.array(z.object({ unitId: z.string().min(1), remark: optionalText('หมายเหตุ', 200) })).max(1000).optional(),
      }),
    )
    .min(1, 'ต้องมีรายการวัสดุอย่างน้อย 1 รายการ')
    .refine(uniqueMaterials, 'มีวัสดุซ้ำในรายการ'),
});
export type ApproveRequestInput = z.infer<typeof approveRequestSchema>;

/** D25: the requester signs for the issued goods. */
export const receiveRequestSchema = z.object({ signature });

export const rejectRequestSchema = z.object({ reason: text('เหตุผลที่ไม่อนุมัติ', 400) });

export const listRequestsSchema = pageQuery.extend({
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED']).optional(),
  /** Only requests this user may decide: not created by them nor in their name (menu badge). */
  decidable: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  /** D25: only issued proxy withdrawals the requester has not signed for yet. */
  awaitingReceipt: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
});

/** D19: the admin types the material code to confirm and gives a reason for the audit log. */
export const deleteMaterialSchema = z.object({
  confirmCode: text('SKU เพื่อยืนยัน', 50),
  reason: text('เหตุผลการลบ', 400),
});

export const restoreDeletionSchema = z.object({ reason: text('เหตุผลการกู้คืน', 400) });

export const reverseTransactionSchema = z.object({
  note: text('เหตุผลการยกเลิก', 400),
  /** D23: reversing a withdrawal can put its serial units in another room; omitted = each keeps its room. */
  storageLocationId: optionalId,
});

/** D18: items handed back against a withdrawal. SERIAL lines list the units; the service checks the count. */
export const returnSchema = z.object({
  note: text('เหตุผลการคืน', 400),
  items: z
    .array(
      createRequestSchema.shape.items.element.extend({
        units: transactionItem.shape.units,
        /** D23: room the returned units go to; omitted = each unit keeps its room */
        storageLocationId: optionalId,
      }),
    )
    .min(1, 'ต้องมีรายการวัสดุอย่างน้อย 1 รายการ')
    .max(100, 'รายการวัสดุต้องไม่เกิน 100 รายการ')
    .refine(uniqueMaterials, 'มีวัสดุซ้ำในรายการ'),
});
export type ReturnInput = z.infer<typeof returnSchema>;

export const historySchema = pageQuery.extend({
  from: dateOnly.optional(),
  to: dateOnly.optional(),
  type: z.enum(['IN', 'OUT']).optional(),
  materialId: z.string().optional(),
  createdById: z.string().optional(),
  requestingDepartmentId: z.string().optional(),
  usingDepartmentId: z.string().optional(),
  serial: z.string().trim().optional(),
  /** Part of the requester's name, any case (finds a withdrawal when someone brings items back). */
  requester: z.string().trim().optional(),
  /** Withdrawals still missing a department (imported history that was not matched). */
  missingDepartment: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
});

/** ADMIN fills in a department that is still empty (decision D14); either field may be sent. */
export const fillDepartmentsSchema = z
  .object({ requestingDepartmentId: optionalId, usingDepartmentId: optionalId })
  .refine((v) => v.requestingDepartmentId || v.usingDepartmentId, 'กรุณาเลือกหน่วยงานอย่างน้อย 1 ช่อง');
export type FillDepartmentsInput = z.infer<typeof fillDepartmentsSchema>;

// ---- units (serial numbers) ----

export const listUnitsSchema = pageQuery.extend({
  search: z.string().trim().optional(),
  status: z.enum(['IN_STOCK', 'ISSUED', 'VOID']).optional(),
  tempOnly: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
});

export const updateUnitSchema = z.object({ serialNumber });

/** D23: STAFF/ADMIN pick the units themselves; the system never chooses them. */
export const moveUnitsSchema = z.object({
  unitIds: z
    .array(z.string().min(1))
    .min(1, 'กรุณาเลือก S/N อย่างน้อย 1 ชิ้น')
    .max(500, 'ย้ายได้ครั้งละไม่เกิน 500 ชิ้น')
    .refine((ids) => new Set(ids).size === ids.length, 'เลือก S/N ซ้ำ'),
  toStorageLocationId: z.string({ error: 'กรุณาเลือกสถานที่เก็บปลายทาง' }).min(1, 'กรุณาเลือกสถานที่เก็บปลายทาง'),
  note: optionalText('หมายเหตุ', 400),
});
export type MoveUnitsInput = z.infer<typeof moveUnitsSchema>;

export const listMovesSchema = pageQuery.extend({
  from: dateOnly.optional(),
  to: dateOnly.optional(),
  /** Moves from or to this room */
  storageLocationId: z.string().optional(),
  materialId: z.string().optional(),
  serial: z.string().trim().optional(),
});

// ---- lookups ----

export const lookupSchema = z.object({
  name: text('ชื่อ', 200),
  isActive: z.boolean().default(true),
});
export const departmentSchema = lookupSchema.extend({
  kind: z.enum(['MAIN', 'SUB'], { error: 'ประเภทหน่วยงานไม่ถูกต้อง' }),
  // Usual place; a PUT always replaces both (missing = cleared).
  buildingId: optionalId,
  floor: z.enum(FLOORS, { error: 'ชั้นไม่ถูกต้อง' }).nullish().transform((v) => v ?? null),
});

// ---- import (spec v2.2 §5) ----

// D23: kept for old clients; every new material is tracked per piece whatever is sent.
const trackingDecisions = z.record(z.string(), z.enum(['SERIAL']));
const mapping = z.record(z.string(), z.string().nullable());

export const commitInitialImportSchema = z.object({
  importId: z.string().min(1),
  tracking: trackingDecisions.default({}),
  mapping: z
    .object({
      requestingDepartments: mapping.default({}),
      usingDepartments: mapping.default({}),
      buildings: mapping.default({}),
    })
    .default({ requestingDepartments: {}, usingDepartments: {}, buildings: {} }),
});

export const commitReceiptImportSchema = z.object({
  importId: z.string().min(1),
  tracking: trackingDecisions.default({}),
});

// ---- dashboard ----

export const topWithdrawnSchema = z.object({
  from: dateOnly.optional(),
  to: dateOnly.optional(),
  sortBy: z.enum(['quantity', 'count']).default('quantity'),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

/** `days` omitted = no time limit (unused, by-department). */
export const daysSchema = z.object({
  days: z.coerce.number().int().positive().optional(),
});

/** Bangkok calendar days, both inclusive and optional (from omitted = since the first transaction, to = today). */
const dateRange = { from: dateOnly.optional(), to: dateOnly.optional() };
const fromNotAfterTo = (v: { from?: string | undefined; to?: string | undefined }) => !v.from || !v.to || v.from <= v.to;
const rangeOrder = { path: ['to'], message: 'วันที่สิ้นสุดต้องไม่ก่อนวันที่เริ่ม' };

export const dateRangeSchema = z.object(dateRange).refine(fromNotAfterTo, rangeOrder);

/** by-department: `from`/`to` if either is given, else the last `days` (none = all time). */
export const byDepartmentSchema = daysSchema.extend(dateRange).refine(fromNotAfterTo, rangeOrder);

// ---- purchase proposals (D24) ----

/** The browser shrinks the photo to an 800x800 JPEG and sends it as a data URL with the form. */
const jpegDataUrl = z
  .string({ error: 'กรุณาเลือกรูป' })
  .max(500_000, 'รูปมีขนาดใหญ่เกินไป') // under the 512 KB body limit in app.ts, so this message can show
  .regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/, 'ไฟล์ต้องเป็นรูป JPG')
  .transform((s) => new Uint8Array(Buffer.from(s.slice(23), 'base64')))
  .refine((b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff, 'ไฟล์ต้องเป็นรูป JPG');

const proposalFields = {
  fiscalYear,
  proposerName: text('ชื่อ-สกุลผู้เสนอ', 200),
  name: text('ชื่อวัสดุ', 200),
  brand: optionalText('ยี่ห้อ', 100),
  model: optionalText('รุ่น', 100),
  estimatedUnitPrice: z.number().nonnegative('ราคาต้องไม่ติดลบ').max(99_999_999.99).multipleOf(0.01, 'ราคาใส่ทศนิยมได้ไม่เกิน 2 ตำแหน่ง').nullish().transform((v) => v ?? null),
  shopUrl,
  purpose: text('เหตุผลที่ขอซื้อ', 1000),
};
export const proposalSchema = z.object({ ...proposalFields, image: jpegDataUrl });
/** The row's updatedAt as the user saw it, so a change made meanwhile is never overwritten or approved unseen. */
const seenUpdatedAt = z.iso.datetime({ offset: true, error: 'ข้อมูลไม่ถูกต้อง' });
/** Editing: no image = keep the current one. */
export const updateProposalSchema = z.object({
  ...proposalFields,
  image: jpegDataUrl.optional(),
  updatedAt: seenUpdatedAt,
});
export type CreateProposalInput = z.infer<typeof proposalSchema>;
export type UpdateProposalInput = z.infer<typeof updateProposalSchema>;

export const listProposalsSchema = pageQuery.extend({
  fiscalYear: z.coerce.number().int().optional(),
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED']).optional(),
  search: z.string().trim().optional(),
});
export type ListProposalsQuery = z.infer<typeof listProposalsSchema>;

export const listProposalLogsSchema = pageQuery.extend({
  proposalId: z.string().optional(),
  action: z.enum(['UPDATED', 'DELETED', 'RESTORED']).optional(),
});
export type ListProposalLogsQuery = z.infer<typeof listProposalLogsSchema>;

export const decideProposalSchema = z.object({
  status: z.enum(['APPROVED', 'REJECTED'], { error: 'ผลการพิจารณาไม่ถูกต้อง' }),
  reason: optionalText('เหตุผล', 400),
  updatedAt: seenUpdatedAt,
});
export type DecideProposalInput = z.infer<typeof decideProposalSchema>;
