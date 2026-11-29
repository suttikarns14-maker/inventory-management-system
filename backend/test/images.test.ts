import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma.js';
import { app, loginAs, seedBasics } from './helpers.js';

// D20: one photo per material, stored in material_images.

let fx: Awaited<ReturnType<typeof seedBasics>>;
beforeEach(async () => {
  fx = await seedBasics();
});

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]);
const MAT = '/api/v1/materials';

async function addPhotoDirectly(materialId: string) {
  const admin = await prisma.user.findFirstOrThrow({ where: { username: 'admin' } });
  await prisma.materialImage.create({ data: { materialId, data: JPEG, updatedById: admin.id } });
}

describe('imageUpdatedAt and the noImage filter', () => {
  it('list and get expose imageUpdatedAt without the image relation', async () => {
    await addPhotoDirectly(fx.paper.id);
    const user = await loginAs('user');
    const list = await user.get(MAT);
    const byCode = Object.fromEntries(list.body.data.map((m: { code: string }) => [m.code, m]));
    expect(typeof byCode['OFF-001'].imageUpdatedAt).toBe('string');
    expect(byCode['OFF-002'].imageUpdatedAt).toBeNull();
    expect(byCode['OFF-001']).not.toHaveProperty('image');
    const one = await user.get(`${MAT}/${fx.paper.id}`);
    expect(typeof one.body.data.imageUpdatedAt).toBe('string');
    expect(one.body.data).not.toHaveProperty('image');
  });

  it('noImage=true lists only materials without a photo', async () => {
    await addPhotoDirectly(fx.paper.id);
    const res = await (await loginAs('user')).get(`${MAT}?noImage=true`);
    expect(res.body.data.map((m: { code: string }) => m.code)).toEqual(['OFF-002']);
  });

  it('a new material has imageUpdatedAt null', async () => {
    await prisma.category.update({ where: { id: fx.category.id }, data: { codePrefix: 'OFF' } });
    const res = await (await loginAs('staff')).post(MAT).send({
      name: 'แฟ้ม', categoryId: fx.category.id, unit: 'เล่ม', minStock: 1,
      brand: null, model: null, storageLocationId: null,
    });
    expect(res.status).toBe(201);
    expect(res.body.data.imageUpdatedAt).toBeNull();
  });
});

describe('image endpoints', () => {
  const put = (agent: Awaited<ReturnType<typeof loginAs>>, id: string, body: Buffer) =>
    agent.put(`${MAT}/${id}/image`).set('Content-Type', 'image/jpeg').send(body);

  it('staff uploads, anyone logged in downloads the same bytes', async () => {
    const up = await put(await loginAs('staff'), fx.paper.id, JPEG);
    expect(up.status).toBe(200);
    expect(typeof up.body.data.imageUpdatedAt).toBe('string');
    const res = await (await loginAs('user')).get(`${MAT}/${fx.paper.id}/image`).buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = [];
      r.on('data', (c: Buffer) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('image/jpeg');
    expect(res.headers['cache-control']).toBe('private, max-age=31536000, immutable');
    expect(Buffer.compare(res.body as Buffer, JPEG)).toBe(0);
  });

  it('admin replaces a photo and the version changes, material updatedAt does not', async () => {
    const admin = await loginAs('admin');
    const before = await prisma.material.findUniqueOrThrow({ where: { id: fx.paper.id } });
    const first = await put(admin, fx.paper.id, JPEG);
    await new Promise((r) => setTimeout(r, 5));
    const second = await put(admin, fx.paper.id, JPEG);
    expect(second.status).toBe(200);
    expect(second.body.data.imageUpdatedAt).not.toBe(first.body.data.imageUpdatedAt);
    const after = await prisma.material.findUniqueOrThrow({ where: { id: fx.paper.id } });
    expect(after.updatedAt).toEqual(before.updatedAt);
    expect(await prisma.materialImage.count()).toBe(1);
  });

  it('user cannot upload or remove', async () => {
    const user = await loginAs('user');
    expect((await put(user, fx.paper.id, JPEG)).status).toBe(403);
    expect((await user.delete(`${MAT}/${fx.paper.id}/image`)).status).toBe(403);
  });

  it('rejects a non-JPEG body', async () => {
    const res = await put(await loginAs('staff'), fx.paper.id, Buffer.from('%PDF-1.4'));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_IMAGE');
    expect(await prisma.materialImage.count()).toBe(0);
  });

  it('rejects a body over 1 MB', async () => {
    const res = await put(await loginAs('staff'), fx.paper.id, Buffer.concat([JPEG, Buffer.alloc(1024 * 1024)]));
    expect(res.status).toBe(400);
    expect(await prisma.materialImage.count()).toBe(0);
  });

  it('404 for an unknown material', async () => {
    const res = await put(await loginAs('staff'), '00000000-0000-4000-8000-000000000000', JPEG);
    expect(res.status).toBe(404);
  });

  it('delete removes the photo and is safe to repeat', async () => {
    const staff = await loginAs('staff');
    await put(staff, fx.paper.id, JPEG);
    expect((await staff.delete(`${MAT}/${fx.paper.id}/image`)).status).toBe(200);
    expect((await staff.get(`${MAT}/${fx.paper.id}/image`)).status).toBe(404);
    expect((await staff.delete(`${MAT}/${fx.paper.id}/image`)).status).toBe(200);
  });

  it('logged out cannot download', async () => {
    await addPhotoDirectly(fx.paper.id);
    expect((await request(app).get(`${MAT}/${fx.paper.id}/image`)).status).toBe(401);
  });
});
