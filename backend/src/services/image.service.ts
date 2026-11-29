import type { SessionUser } from '../middlewares/auth.middleware.js';
import { prisma } from '../lib/prisma.js';
import { AppError, notFound } from '../utils/app-error.js';

// D20: one photo per material. The browser shrinks it to an 800x800 JPEG before upload.

export async function getImage(materialId: string) {
  const image = await prisma.materialImage.findUnique({
    where: { materialId },
    select: { data: true, updatedAt: true },
  });
  if (!image) throw notFound('ไม่พบรูปของวัสดุนี้');
  return image;
}

/**
 * Creates or replaces the photo.
 * shortcut: trusts the browser to have shrunk it (only checks JPEG and the 1 MB route limit); add
 * server-side resizing if photos ever arrive another way.
 */
export async function saveImage(user: SessionUser, materialId: string, data: Uint8Array<ArrayBuffer>) {
  if (data.length < 3 || data[0] !== 0xff || data[1] !== 0xd8 || data[2] !== 0xff) {
    throw new AppError(400, 'INVALID_IMAGE', 'ไฟล์ต้องเป็นรูป JPG');
  }
  if (!(await prisma.material.findUnique({ where: { id: materialId }, select: { id: true } }))) {
    throw notFound('ไม่พบวัสดุ');
  }
  const image = await prisma.materialImage.upsert({
    where: { materialId },
    create: { materialId, data, updatedById: user.id },
    update: { data, updatedById: user.id },
    select: { updatedAt: true },
  });
  return { imageUpdatedAt: image.updatedAt };
}

export async function removeImage(materialId: string): Promise<void> {
  await prisma.materialImage.deleteMany({ where: { materialId } });
}
