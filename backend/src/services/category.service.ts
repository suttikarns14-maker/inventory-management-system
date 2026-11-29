import type { z } from 'zod';
import type { categorySchema } from '../dtos/index.js';
import { prisma } from '../lib/prisma.js';
import { duplicate, notFound } from '../utils/app-error.js';

type CategoryInput = z.infer<typeof categorySchema>;

/** Each category with the code prefix most of its materials use (CON-001 → CON), null if none. */
export async function listCategories() {
  const [categories, prefixes] = await Promise.all([
    prisma.category.findMany({ orderBy: { name: 'asc' } }),
    prisma.$queryRaw<{ categoryId: string; prefix: string }[]>`
      SELECT DISTINCT ON (category_id) category_id AS "categoryId", split_part(code, '-', 1) AS prefix
      FROM materials
      GROUP BY category_id, prefix
      ORDER BY category_id, COUNT(*) DESC, prefix`,
  ]);
  const byId = new Map(prefixes.map((p) => [p.categoryId, p.prefix]));
  return categories.map((c) => ({ ...c, codePrefix: byId.get(c.id) ?? null }));
}

export async function createCategory(input: CategoryInput) {
  await assertNameFree(input.name);
  return prisma.category.create({ data: input });
}

export async function updateCategory(id: string, input: CategoryInput) {
  if (!(await prisma.category.findUnique({ where: { id } }))) throw notFound('ไม่พบหมวดหมู่');
  await assertNameFree(input.name, id);
  return prisma.category.update({ where: { id }, data: input });
}

async function assertNameFree(name: string, exceptId?: string): Promise<void> {
  const taken = await prisma.category.findFirst({
    where: { name: { equals: name, mode: 'insensitive' }, NOT: exceptId ? { id: exceptId } : undefined },
  });
  if (taken) throw duplicate('name', 'ชื่อหมวดหมู่นี้มีอยู่แล้ว');
}
