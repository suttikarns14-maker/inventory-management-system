import type { z } from 'zod';
import type { categorySchema } from '../dtos/index.js';
import { prisma } from '../lib/prisma.js';
import { duplicate, notFound } from '../utils/app-error.js';

type CategoryInput = z.infer<typeof categorySchema>;

export const listCategories = () => prisma.category.findMany({ orderBy: { name: 'asc' } });

export async function createCategory(input: CategoryInput) {
  await assertFree(input);
  return prisma.category.create({ data: input });
}

/** Changing the SKU prefix leaves existing SKUs as they are; only new materials use it (D23). */
export async function updateCategory(id: string, input: CategoryInput) {
  if (!(await prisma.category.findUnique({ where: { id } }))) throw notFound('ไม่พบหมวดหมู่');
  await assertFree(input, id);
  return prisma.category.update({ where: { id }, data: input });
}

async function assertFree(input: CategoryInput, exceptId?: string): Promise<void> {
  const NOT = exceptId ? { id: exceptId } : undefined;
  if (await prisma.category.findFirst({ where: { name: { equals: input.name, mode: 'insensitive' }, NOT } })) {
    throw duplicate('name', 'ชื่อหมวดหมู่นี้มีอยู่แล้ว');
  }
  if (input.codePrefix && (await prisma.category.findFirst({ where: { codePrefix: input.codePrefix, NOT } }))) {
    throw duplicate('codePrefix', 'รหัสขึ้นต้นนี้มีหมวดอื่นใช้แล้ว');
  }
}
