import type {
  CreateProposalInput,
  DecideProposalInput,
  ListProposalLogsQuery,
  ListProposalsQuery,
  UpdateProposalInput,
} from '../dtos/index.js';
import type { Prisma } from '../generated/prisma/client.js';
import { prisma, type Tx } from '../lib/prisma.js';
import type { SessionUser } from '../middlewares/auth.middleware.js';
import { AppError, notFound } from '../utils/app-error.js';
import { skipTake, type Paged } from '../utils/http.js';
import { linkViews, linkView, linkViewOrNull, queueAfterSave, requestCheck, type LinkCheckView } from './link-check.service.js';

// D24: computer materials proposed for a coming fiscal year. Editable only while PENDING;
// ADMIN decisions are appended to purchase_proposal_decisions and never changed.
// D29: deleting only sets deletedAt, so every read and write here must skip deleted rows
// (photos excepted: the log shows them). Edits, deletions and restores are logged in the same DB transaction.

const person = { select: { id: true, fullName: true } } as const;

const rowSelect = {
  id: true,
  fiscalYear: true,
  proposerName: true,
  name: true,
  brand: true,
  model: true,
  estimatedUnitPrice: true,
  shopUrl: true,
  purpose: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  createdBy: person,
  image: { select: { updatedAt: true } },
  decisions: { select: { reason: true }, orderBy: { decidedAt: 'desc' }, take: 1 },
} satisfies Prisma.PurchaseProposalSelect;

type RowRecord = Prisma.PurchaseProposalGetPayload<{ select: typeof rowSelect }>;

/** API shape: no image bytes, only when it changed (for ?v= cache busting), and the latest reason. */
function toRow({ image, decisions, ...p }: RowRecord) {
  return { ...p, imageUpdatedAt: image?.updatedAt ?? null, lastReason: decisions[0]?.reason ?? null };
}

/** D33: adds the latest check of the shop link; null = never checked. */
const withLinkCheck = async <T extends { shopUrl: string }>(row: T) => ({ ...row, linkCheck: await linkViewOrNull(row.shopUrl) });

const notFoundProposal = () => notFound('ไม่พบรายการเสนอซื้อ');
const decided = () => new AppError(409, 'PROPOSAL_DECIDED', 'รายการนี้พิจารณาแล้ว แก้ไขหรือลบไม่ได้');
const changed = () => new AppError(409, 'PROPOSAL_CHANGED', 'รายการนี้เพิ่งถูกแก้ไขหรือพิจารณา กรุณาตรวจข้อมูลอีกครั้ง');

/** Locks the row until the transaction ends, then reads it, deleted or not. */
async function lockProposal(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT id FROM purchase_proposals WHERE id = ${id} FOR UPDATE`;
  const p = await tx.purchaseProposal.findUnique({ where: { id } });
  if (!p) throw notFoundProposal();
  return p;
}

/** A locked row that may be edited or deleted: still there and still PENDING. */
async function lockPending(tx: Tx, id: string) {
  const p = await lockProposal(tx, id);
  if (p.deletedAt) throw notFoundProposal();
  if (p.status !== 'PENDING') throw decided();
  return p;
}

export async function listProposals(q: ListProposalsQuery): Promise<Paged<ReturnType<typeof toRow> & { linkCheck: LinkCheckView | null }>> {
  const where: Prisma.PurchaseProposalWhereInput = {
    deletedAt: null,
    fiscalYear: q.fiscalYear,
    status: q.status,
    ...(q.search && {
      OR: (['name', 'brand', 'model', 'proposerName', 'purpose'] as const).map((f) => ({
        [f]: { contains: q.search, mode: 'insensitive' as const },
      })),
    }),
  };
  const [rows, total] = await prisma.$transaction([
    prisma.purchaseProposal.findMany({ where, select: rowSelect, orderBy: { createdAt: 'desc' }, ...skipTake(q) }),
    prisma.purchaseProposal.count({ where }),
  ]);
  const links = await linkViews(rows.map((r) => r.shopUrl));
  return { items: rows.map((r) => ({ ...toRow(r), linkCheck: links.get(r.shopUrl) ?? null })), total };
}

export async function listYears(): Promise<number[]> {
  const rows = await prisma.purchaseProposal.findMany({
    where: { deletedAt: null },
    distinct: ['fiscalYear'],
    select: { fiscalYear: true },
    orderBy: { fiscalYear: 'desc' },
  });
  return rows.map((r) => r.fiscalYear);
}

export const getProposal = async (id: string) => withLinkCheck(await readProposal(id, prisma));

async function readProposal(id: string, db: Tx | typeof prisma) {
  const p = await db.purchaseProposal.findUnique({
    where: { id, deletedAt: null },
    select: {
      ...rowSelect,
      decisions: {
        select: { id: true, status: true, reason: true, decidedAt: true, decidedBy: person },
        orderBy: { decidedAt: 'desc' },
      },
    },
  });
  if (!p) throw notFoundProposal();
  const { image, decisions, ...rest } = p;
  return { ...rest, imageUpdatedAt: image?.updatedAt ?? null, lastReason: decisions[0]?.reason ?? null, decisions };
}

async function shopUrlOf(id: string): Promise<string> {
  const p = await prisma.purchaseProposal.findUnique({ where: { id, deletedAt: null }, select: { shopUrl: true } });
  if (!p) throw notFoundProposal();
  return p.shopUrl;
}

/** D33 */
export const proposalLinkCheck = async (id: string) => linkView(await shopUrlOf(id));
export const checkProposalLink = async (id: string) => requestCheck(await shopUrlOf(id));

export async function getProposalImage(id: string) {
  const img = await prisma.purchaseProposalImage.findUnique({ where: { proposalId: id }, select: { data: true } });
  if (!img) throw notFound('ไม่พบรูปของรายการนี้');
  return img;
}

export async function createProposal(user: SessionUser, { image, ...input }: CreateProposalInput) {
  const p = await prisma.purchaseProposal.create({
    data: { ...input, createdById: user.id, image: { create: { data: image as Uint8Array<ArrayBuffer> } } },
    select: rowSelect,
  });
  await queueAfterSave(p.shopUrl);
  return withLinkCheck(toRow(p));
}

const LOGGED_FIELDS = ['fiscalYear', 'proposerName', 'name', 'brand', 'model', 'estimatedUnitPrice', 'shopUrl', 'purpose'] as const;
/** Numbers and Decimals compare as text: 350 equals the stored 350.00. */
const asText = (v: unknown) => (v === null ? null : String(v));

export async function updateProposal(user: SessionUser, id: string, { image, updatedAt, ...input }: UpdateProposalInput) {
  let linkChanged = false;
  const row = await prisma.$transaction(async (tx) => {
    const before = await lockPending(tx, id);
    linkChanged = before.shopUrl !== input.shopUrl;
    if (before.updatedAt.getTime() !== new Date(updatedAt).getTime()) throw changed();
    const changes: Prisma.InputJsonObject[] = LOGGED_FIELDS.map((field) => ({
      field,
      from: asText(before[field]),
      to: asText(input[field]),
    })).filter((c) => c.from !== c.to);
    let previousImage: Uint8Array<ArrayBuffer> | undefined;
    if (image) {
      changes.push({ field: 'image', from: null, to: null });
      previousImage = (await tx.purchaseProposalImage.findUnique({ where: { proposalId: id } }))?.data;
      const data = image as Uint8Array<ArrayBuffer>;
      await tx.purchaseProposalImage.upsert({ where: { proposalId: id }, create: { proposalId: id, data }, update: { data } });
    }
    if (changes.length) {
      await tx.purchaseProposal.update({ where: { id }, data: input });
      await tx.purchaseProposalLog.create({
        data: { proposalId: id, action: 'UPDATED', changes, previousImage, userId: user.id },
      });
    }
    return toRow(await tx.purchaseProposal.findUniqueOrThrow({ where: { id }, select: rowSelect }));
  });
  if (linkChanged) await queueAfterSave(row.shopUrl);
  return withLinkCheck(row);
}

export async function deleteProposal(user: SessionUser, id: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await lockPending(tx, id);
    // The same time on both rows is how listLogs finds the deletion that can be undone.
    const now = new Date();
    await tx.purchaseProposal.update({ where: { id }, data: { deletedAt: now } });
    await tx.purchaseProposalLog.create({
      data: { proposalId: id, action: 'DELETED', userId: user.id, createdAt: now },
    });
  });
}

export async function restoreProposal(user: SessionUser, id: string) {
  const row = await prisma.$transaction(async (tx) => {
    const p = await lockProposal(tx, id);
    if (!p.deletedAt) throw new AppError(409, 'ALREADY_RESTORED', 'รายการนี้ถูกกู้คืนแล้ว');
    await tx.purchaseProposal.update({ where: { id }, data: { deletedAt: null } });
    await tx.purchaseProposalLog.create({ data: { proposalId: id, action: 'RESTORED', userId: user.id } });
    return toRow(await tx.purchaseProposal.findUniqueOrThrow({ where: { id }, select: rowSelect }));
  });
  return withLinkCheck(row);
}

export async function listLogs(q: ListProposalLogsQuery) {
  const where: Prisma.PurchaseProposalLogWhereInput = { proposalId: q.proposalId, action: q.action };
  const [rows, total] = await prisma.$transaction([
    prisma.purchaseProposalLog.findMany({
      where,
      select: {
        id: true,
        action: true,
        changes: true,
        createdAt: true,
        user: person,
        proposal: {
          select: {
            id: true,
            name: true,
            brand: true,
            model: true,
            fiscalYear: true,
            proposerName: true,
            deletedAt: true,
            image: { select: { updatedAt: true } },
          },
        },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      ...skipTake(q),
    }),
    prisma.purchaseProposalLog.count({ where }),
  ]);
  const items = rows.map(({ proposal: { image, deletedAt, ...proposal }, ...log }) => ({
    ...log,
    proposal: { ...proposal, imageUpdatedAt: image?.updatedAt ?? null },
    /** Only the deletion that is in effect now, not earlier ones already undone. */
    canRestore: log.action === 'DELETED' && deletedAt?.getTime() === log.createdAt.getTime(),
  }));
  return { items, total };
}

/** The photo that an edit replaced. */
export async function getLogImage(id: string) {
  const log = await prisma.purchaseProposalLog.findUnique({ where: { id }, select: { previousImage: true } });
  if (!log?.previousImage) throw notFound('ไม่พบรูปเดิมของรายการนี้');
  return log.previousImage;
}

export async function decideProposal(user: SessionUser, id: string, input: DecideProposalInput) {
  const decided = await prisma.$transaction(async (tx) => {
    const p = await tx.purchaseProposal.findUnique({
      where: { id, deletedAt: null },
      select: { status: true, _count: { select: { decisions: true } } },
    });
    if (!p) throw notFoundProposal();
    if (p.status === input.status) {
      throw new AppError(409, 'PROPOSAL_SAME_STATUS', 'รายการนี้มีผลการพิจารณานี้อยู่แล้ว');
    }
    // A reason is needed to reject, and to change any earlier decision.
    if (!input.reason && (input.status === 'REJECTED' || p._count.decisions > 0)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'ข้อมูลไม่ถูกต้อง', [{ field: 'reason', message: 'กรุณากรอกเหตุผล' }]);
    }
    const { count } = await tx.purchaseProposal.updateMany({
      where: { id, deletedAt: null, status: p.status, updatedAt: new Date(input.updatedAt) },
      data: { status: input.status },
    });
    if (count === 0) throw changed();
    await tx.purchaseProposalDecision.create({
      data: { proposalId: id, status: input.status, reason: input.reason, decidedById: user.id },
    });
    return readProposal(id, tx);
  });
  return withLinkCheck(decided);
}
