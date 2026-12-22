import type { z } from 'zod';
import { LINK_SUMMARY_STATUSES } from '../dtos/index.js';
import type { createMaterialSchema, listMaterialsSchema, materialLinksSchema, updateMaterialSchema } from '../dtos/index.js';
import type { Prisma } from '../generated/prisma/client.js';
import { prisma, type Tx } from '../lib/prisma.js';
import { AppError, duplicate, notFound } from '../utils/app-error.js';
import { skipTake } from '../utils/http.js';
import { linkView, linkViewOrNull, linkViews, queueAfterSave, requestCheck } from './link-check.service.js';

/** Response shape: frontend/src/app/shared/models/material.ts */
export const materialInclude = {
  category: { select: { id: true, name: true } },
  storageLocation: { select: { id: true, name: true } },
  image: { select: { updatedAt: true } },
} satisfies Prisma.MaterialInclude;

/**
 * Identity of a material for matching (spec v2.2 §2.2): name + brand + model, ignoring spaces and
 * letter case. "-" counts as no value, as in the Excel data.
 */
export function materialKey(name: string, brand?: string | null, model?: string | null): string {
  const norm = (s?: string | null) => (s && s.trim() !== '-' ? s.replace(/\s+/g, '').toLowerCase() : '');
  return [norm(name), norm(brand), norm(model)].join('|');
}

/**
 * Adds pendingQuantity (pieces in requests still waiting for approval, D17) and swaps the image
 * relation for imageUpdatedAt (D20), so photo data never reaches a material response.
 */
async function withPending<T extends { id: string; image: { updatedAt: Date } | null }>(materials: T[]) {
  const sums = await prisma.withdrawalRequestItem.groupBy({
    by: ['materialId'],
    where: { materialId: { in: materials.map((m) => m.id) }, request: { status: 'PENDING' } },
    _sum: { quantity: true },
  });
  const pending = new Map(sums.map((s) => [s.materialId, s._sum.quantity ?? 0]));
  return materials.map(({ image, ...m }) => ({
    ...m,
    imageUpdatedAt: image?.updatedAt ?? null,
    pendingQuantity: pending.get(m.id) ?? 0,
  }));
}

export async function listMaterials(q: z.infer<typeof listMaterialsSchema>) {
  const where: Prisma.MaterialWhereInput = {
    ...(q.categoryId && { categoryId: q.categoryId }),
    ...(q.storageLocationId && { storageLocationId: q.storageLocationId }),
    ...(q.trackingType && { trackingType: q.trackingType }),
    // D30: discontinued materials raise no alerts, so the low/out-of-stock filters never list them.
    ...(q.lowStock || q.outOfStock
      ? { discontinued: false }
      : q.discontinued !== undefined && { discontinued: q.discontinued }),
    // Low stock = currentQuantity <= minStock: a column-to-column comparison (field reference).
    ...(q.lowStock && { currentQuantity: { lte: prisma.material.fields.minStock } }),
    ...(q.outOfStock && { currentQuantity: 0 }),
    // AND so it combines with lowStock, which also filters currentQuantity.
    ...(q.inStock && { AND: [{ currentQuantity: { gt: 0 } }] }),
    ...(q.noImage && { image: { is: null } }),
    ...(q.search && {
      OR: [
        { code: { contains: q.search, mode: 'insensitive' } },
        { name: { contains: q.search, mode: 'insensitive' } },
        { brand: { contains: q.search, mode: 'insensitive' } },
        { model: { contains: q.search, mode: 'insensitive' } },
      ],
    }),
  };
  const [items, total] = await Promise.all([
    prisma.material.findMany({
      where,
      include: materialInclude,
      // Secondary key keeps paging stable when many rows share the sort value.
      orderBy: [{ [q.sortBy]: q.sortOrder }, { code: 'asc' }],
      ...skipTake(q),
    }),
    prisma.material.count({ where }),
  ]);
  return { items: await withPending(items), total };
}

export async function getMaterial(id: string) {
  const material = await prisma.material.findUnique({ where: { id }, include: materialInclude });
  if (!material) throw notFound('ไม่พบวัสดุ');
  // D23: where the pieces in stock are; null = no room recorded ("ไม่ระบุ")
  const rooms = await prisma.$queryRaw<{ storageLocationId: string | null; name: string | null; count: number }[]>`
    SELECT u.storage_location_id AS "storageLocationId", l.name, COUNT(*)::int AS count
    FROM material_units u LEFT JOIN storage_locations l ON l.id = u.storage_location_id
    WHERE u.material_id = ${id} AND u.status = 'IN_STOCK'
    GROUP BY u.storage_location_id, l.name ORDER BY l.name NULLS LAST`;
  return {
    ...(await withPending([material]))[0]!,
    stockByLocation: rooms,
    linkCheck: material.shopUrl ? await linkViewOrNull(material.shopUrl) : null,
  };
}

async function shopUrlOf(id: string): Promise<string | null> {
  const material = await prisma.material.findUnique({ where: { id }, select: { shopUrl: true } });
  if (!material) throw notFound('ไม่พบวัสดุ');
  return material.shopUrl;
}

/** D33: an example web shop, apart from the edit form because STAFF may set it too (like the photo). */
export async function setShopLink(id: string, shopUrl: string | null) {
  const before = await shopUrlOf(id);
  await prisma.material.update({ where: { id }, data: { shopUrl } });
  if (shopUrl && shopUrl !== before) await queueAfterSave(shopUrl);
  return { shopUrl, linkCheck: shopUrl ? await linkViewOrNull(shopUrl) : null };
}

export async function materialLinkCheck(id: string) {
  const link = await shopUrlOf(id);
  return link ? linkView(link) : null;
}

/**
 * D35: example shop links of all materials with their stored results. Never opens a shop or queues a
 * check. Results are matched by link hash, not by a relation, so counting and filtering happen here
 * (a few hundred materials at most). Counts are of materials, so two sharing a link count twice.
 */
export async function materialLinks(q: z.infer<typeof materialLinksSchema>) {
  const [withLink, withoutLink] = await Promise.all([
    prisma.material.findMany({
      where: { shopUrl: { not: null } },
      select: { id: true, code: true, name: true, shopUrl: true },
      orderBy: { code: 'asc' },
    }),
    prisma.material.count({ where: { shopUrl: null } }),
  ]);
  const views = await linkViews(withLink.map((m) => m.shopUrl!));
  const rows = withLink.map((m) => ({ ...m, linkCheck: views.get(m.shopUrl!) ?? null }));
  const counts = Object.fromEntries(LINK_SUMMARY_STATUSES.map((s) => [s, 0])) as Record<(typeof LINK_SUMMARY_STATUSES)[number], number>;
  let lastCheckedAt: Date | null = null;
  for (const { linkCheck } of rows) {
    counts[linkCheck?.status ?? 'UNCHECKED'] += 1;
    if (linkCheck?.checkedAt && (!lastCheckedAt || linkCheck.checkedAt > lastCheckedAt)) lastCheckedAt = linkCheck.checkedAt;
  }
  const picked = q.status ? rows.filter((r) => (r.linkCheck?.status ?? 'UNCHECKED') === q.status) : rows;
  const { skip, take } = skipTake(q);
  return { items: picked.slice(skip, skip + take), matched: picked.length, counts, total: rows.length, withoutLink, lastCheckedAt };
}

/**
 * D35: queues every material link whose wait is over, through requestCheck, so each link still keeps
 * its own waiting time and the worker its spacing per site. Counts are of materials.
 */
export async function checkAllMaterialLinks() {
  const materials = await prisma.material.findMany({ where: { shopUrl: { not: null } }, select: { shopUrl: true } });
  const links = materials.map((m) => m.shopUrl!);
  const before = await linkViews(links);
  const outcome = new Map<string, Date | null>(); // link -> null when queued, else when it may be checked again
  for (const link of new Set(links)) {
    if (before.get(link)?.status === 'PENDING') continue;
    try {
      await requestCheck(link);
      outcome.set(link, null);
    } catch (error) {
      if (!(error instanceof AppError) || error.status !== 429) throw error;
      outcome.set(link, (await linkView(link))?.nextCheckAt ?? null);
    }
  }
  let queued = 0;
  let alreadyQueued = 0;
  let waiting = 0;
  let nextCheckAt: Date | null = null;
  for (const link of links) {
    if (before.get(link)?.status === 'PENDING') alreadyQueued += 1;
    else if (outcome.get(link) === null) queued += 1;
    else {
      waiting += 1;
      const at = outcome.get(link);
      if (at && (!nextCheckAt || at < nextCheckAt)) nextCheckAt = at;
    }
  }
  return { queued, alreadyQueued, waiting, nextCheckAt };
}

export async function checkMaterialLink(id: string) {
  const link = await shopUrlOf(id);
  if (!link) throw notFound('วัสดุนี้ยังไม่มีลิงก์ตัวอย่าง');
  return requestCheck(link);
}

type CreateInput = z.infer<typeof createMaterialSchema>;
type UpdateInput = z.infer<typeof updateMaterialSchema>;

/**
 * D23: next SKU of a prefix = highest PREFIX-<digits> number + 1 (any letter case; SKUs edited into
 * another shape are skipped), at least 3 digits: CON-083, then CON-1000 after CON-999.
 */
export async function nextSku(tx: Pick<Tx, '$queryRaw'>, prefix: string): Promise<string> {
  const [{ max }] = await tx.$queryRaw<{ max: number | null }[]>`
    SELECT max(substring(code from '-([0-9]+)$')::int) AS max
    FROM materials
    WHERE upper(code) ~ ('^' || ${prefix} || '-[0-9]+$')`;
  return `${prefix}-${String((max ?? 0) + 1).padStart(3, '0')}`;
}

/** SKU the next material of this category would get (form preview); null = no prefix yet. */
export async function previewSku(categoryId: string): Promise<{ sku: string | null }> {
  const category = await prisma.category.findUnique({ where: { id: categoryId }, select: { codePrefix: true } });
  return { sku: category?.codePrefix ? await nextSku(prisma, category.codePrefix) : null };
}

export async function createMaterial(input: CreateInput) {
  await assertValid(input);
  const material = await prisma.$transaction(async (tx) => {
    // Locking the category serializes numbering, so two materials added at once never share a SKU.
    const [category] = await tx.$queryRaw<{ code_prefix: string | null }[]>`
      SELECT code_prefix FROM categories WHERE id = ${input.categoryId} FOR UPDATE`;
    if (!category?.code_prefix) {
      throw new AppError(400, 'VALIDATION_ERROR', 'ข้อมูลไม่ถูกต้อง', [
        { field: 'categoryId', message: 'หมวดหมู่นี้ยังไม่มีรหัสขึ้นต้น ตั้งที่หน้าหมวดหมู่วัสดุก่อน' },
      ]);
    }
    const code = await nextSku(tx, category.code_prefix);
    return tx.material.create({ data: { ...input, code, trackingType: 'SERIAL' }, include: materialInclude });
  });
  return (await withPending([material]))[0]!;
}

/** ADMIN only. The SKU may change (decision D6); history keeps pointing at the same id. */
export async function updateMaterial(id: string, input: UpdateInput) {
  await getMaterial(id);
  await assertValid(input, id);
  return (await withPending([await prisma.material.update({ where: { id }, data: input, include: materialInclude })]))[0]!;
}

async function assertValid(input: CreateInput & { code?: string }, exceptId?: string): Promise<void> {
  const fieldError = (field: string, message: string) =>
    new AppError(400, 'VALIDATION_ERROR', 'ข้อมูลไม่ถูกต้อง', [{ field, message }]);
  if (!(await prisma.category.findUnique({ where: { id: input.categoryId } }))) {
    throw fieldError('categoryId', 'ไม่พบหมวดหมู่ที่เลือก');
  }
  if (input.storageLocationId) {
    const loc = await prisma.storageLocation.findUnique({ where: { id: input.storageLocationId } });
    if (!loc?.isActive) throw fieldError('storageLocationId', 'ไม่พบสถานที่เก็บที่เลือก');
  }
  const notSelf = exceptId ? { id: exceptId } : undefined;
  if (input.code && (await prisma.material.findFirst({ where: { code: { equals: input.code, mode: 'insensitive' }, NOT: notSelf } }))) {
    throw duplicate('code', 'SKU นี้มีอยู่แล้ว');
  }
  // Same name + brand + model is the same material (ignoring spaces/case).
  const key = materialKey(input.name, input.brand, input.model);
  const sameName = await prisma.material.findMany({
    where: { name: { contains: input.name.trim().split(/\s+/)[0] ?? '', mode: 'insensitive' }, NOT: notSelf },
    select: { name: true, brand: true, model: true, code: true },
  });
  const clash = sameName.find((m) => materialKey(m.name, m.brand, m.model) === key);
  if (clash) throw duplicate('name', `มีวัสดุชื่อ ยี่ห้อ และรุ่นนี้แล้ว (${clash.code})`);
}
