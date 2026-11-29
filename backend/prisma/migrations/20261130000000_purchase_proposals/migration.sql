-- CreateEnum
CREATE TYPE "ProposalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "purchase_proposals" (
    "id" TEXT NOT NULL,
    "fiscal_year" INTEGER NOT NULL,
    "proposer_name" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "brand" TEXT,
    "model" TEXT,
    "estimated_unit_price" DECIMAL(10,2),
    "shop_url" TEXT NOT NULL,
    "status" "ProposalStatus" NOT NULL DEFAULT 'PENDING',
    "created_by_id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "purchase_proposals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_proposal_images" (
    "proposal_id" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "purchase_proposal_images_pkey" PRIMARY KEY ("proposal_id")
);

-- CreateTable
CREATE TABLE "purchase_proposal_decisions" (
    "id" TEXT NOT NULL,
    "proposal_id" TEXT NOT NULL,
    "status" "ProposalStatus" NOT NULL,
    "reason" TEXT,
    "decided_by_id" TEXT NOT NULL,
    "decided_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_proposal_decisions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "purchase_proposals_fiscal_year_status_idx" ON "purchase_proposals"("fiscal_year", "status");

-- CreateIndex
CREATE INDEX "purchase_proposal_decisions_proposal_id_idx" ON "purchase_proposal_decisions"("proposal_id");

-- AddForeignKey
ALTER TABLE "purchase_proposals" ADD CONSTRAINT "purchase_proposals_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_proposal_images" ADD CONSTRAINT "purchase_proposal_images_proposal_id_fkey" FOREIGN KEY ("proposal_id") REFERENCES "purchase_proposals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_proposal_decisions" ADD CONSTRAINT "purchase_proposal_decisions_proposal_id_fkey" FOREIGN KEY ("proposal_id") REFERENCES "purchase_proposals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_proposal_decisions" ADD CONSTRAINT "purchase_proposal_decisions_decided_by_id_fkey" FOREIGN KEY ("decided_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
