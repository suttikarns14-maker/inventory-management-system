/** D20: every material photo is stored as a square JPEG of this size. */
export const IMAGE_SIZE = 800;

/** Where to draw a w×h picture inside a size×size square: whole picture, centred (contain). */
export function fitRect(w: number, h: number, size: number) {
  const scale = Math.min(size / w, size / h);
  const width = Math.round(w * scale);
  const height = Math.round(h * scale);
  return { x: Math.round((size - width) / 2), y: Math.round((size - height) / 2), width, height };
}

/**
 * Shrinks a photo to an IMAGE_SIZE square JPEG on a white background, never cropping, so every
 * catalog card looks the same. Phone photos are turned upright from their EXIF orientation.
 */
export async function shrinkImage(file: Blob): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('อ่านไฟล์รูปนี้ไม่ได้ ลองใช้ JPG หรือ PNG');
  }
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = IMAGE_SIZE;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, IMAGE_SIZE, IMAGE_SIZE);
  const r = fitRect(bitmap.width, bitmap.height, IMAGE_SIZE);
  ctx.drawImage(bitmap, r.x, r.y, r.width, r.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('ย่อรูปไม่สำเร็จ'))),
      'image/jpeg',
      0.85,
    ),
  );
}
