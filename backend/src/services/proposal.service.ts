import type { DecideProposalInput, ListProposalsQuery, ProposalInput } from '../dtos/index.js';
import type { Prisma } from '../generated/prisma/client.js';
import { prisma, type Tx } from '../lib/prisma.js';
import type { SessionUser } from '../middlewares/auth.middleware.js';
import { AppError, notFound } from '../utils/app-error.js';
import { skipTake, type Paged } from '../utils/http.js';

// D24: computer materials proposed for a coming fiscal year. Editable only while PENDING;
// ADMIN decisions are appended to purchase_proposal_decisions and never changed.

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

const notFoundProposal = () => notFound('ไม่พบรายการเสนอซื้อ');
const decided = () => new AppError(409, 'PROPOSAL_DECIDED', 'รายการนี้พิจารณาแล้ว แก้ไขหรือลบไม่ได้');

export async function listProposals(q: ListProposalsQuery): Promise<Paged<ReturnType<typeof toRow>>> {
  const where: Prisma.PurchaseProposalWhereInput = {
    fiscalYear: q.fiscalYear,
    status: q.status,
    ...(q.search && {
      OR: (['name', 'brand', 'model', 'proposerName'] as const).map((f) => ({
        [f]: { contains: q.search, mode: 'insensitive' as const },
      })),
    }),
  };
  const [rows, total] = await prisma.$transaction([
    prisma.purchaseProposal.findMany({ where, select: rowSelect, orderBy: { createdAt: 'desc' }, ...skipTake(q) }),
    prisma.purchaseProposal.count({ where }),
  ]);
  return { items: rows.map(toRow), total };
}

export async function listYears(): Promise<number[]> {
  const rows = await prisma.purchaseProposal.findMany({
    distinct: ['fiscalYear'],
    select: { fiscalYear: true },
    orderBy: { fiscalYear: 'desc' },
  });
  return rows.map((r) => r.fiscalYear);
}

export async function getProposal(id: string, db: Tx | typeof prisma = prisma) {
  const p = await db.purchaseProposal.findUnique({
    where: { id },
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

export async function getProposalImage(id: string) {
  const img = await prisma.purchaseProposalImage.findUnique({ where: { proposalId: id }, select: { data: true } });
  if (!img) throw notFound('ไม่พบรูปของรายการนี้');
  return img;
}

export async function createProposal(user: SessionUser, { image, ...input }: ProposalInput & { image: Uint8Array }) {
  const p = await prisma.purchaseProposal.create({
    data: { ...input, createdById: user.id, image: { create: { data: image as Uint8Array<ArrayBuffer> } } },
    select: rowSelect,
  });
  return toRow(p);
}

export async function updateProposal(id: string, { image, ...input }: ProposalInput) {
  return prisma.$transaction(async (tx) => {
    // Conditional on PENDING so an edit can never overwrite a proposal an ADMIN just decided.
    const { count } = await tx.purchaseProposal.updateMany({ where: { id, status: 'PENDING' }, data: input });
    if (count === 0) throw (await tx.purchaseProposal.count({ where: { id } })) ? decided() : notFoundProposal();
    if (image) {
      const data = image as Uint8Array<ArrayBuffer>;
      await tx.purchaseProposalImage.upsert({ where: { proposalId: id }, create: { proposalId: id, data }, update: { data } });
    }
    return toRow(await tx.purchaseProposal.findUniqueOrThrow({ where: { id }, select: rowSelect }));
  });
}

export async function deleteProposal(id: string): Promise<void> {
  // A PENDING proposal has no decisions; the image goes with it (ON DELETE CASCADE).
  const { count } = await prisma.purchaseProposal.deleteMany({ where: { id, status: 'PENDING' } });
  if (count === 0) throw (await prisma.purchaseProposal.count({ where: { id } })) ? decided() : notFoundProposal();
}

export async function decideProposal(user: SessionUser, id: string, input: DecideProposalInput) {
  return prisma.$transaction(async (tx) => {
    const p = await tx.purchaseProposal.findUnique({
      where: { id },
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
      where: { id, status: p.status, updatedAt: new Date(input.updatedAt) },
      data: { status: input.status },
    });
    if (count === 0) throw new AppError(409, 'PROPOSAL_CHANGED', 'รายการนี้เพิ่งถูกแก้ไขหรือพิจารณา กรุณาตรวจข้อมูลอีกครั้ง');
    await tx.purchaseProposalDecision.create({
      data: { proposalId: id, status: input.status, reason: input.reason, decidedById: user.id },
    });
    return getProposal(id, tx);
  });
}
