-- CreateEnum
CREATE TYPE "LinkCheckStatus" AS ENUM ('PENDING', 'PRODUCT', 'UNSURE', 'BROKEN', 'UNREACHABLE', 'BLOCKED');

-- AlterTable
ALTER TABLE "materials" ADD COLUMN     "shop_url" TEXT;

-- CreateTable
CREATE TABLE "link_checks" (
    "url_hash" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "host" TEXT NOT NULL,
    "status" "LinkCheckStatus" NOT NULL DEFAULT 'PENDING',
    "title" TEXT,
    "requested_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "checked_at" TIMESTAMPTZ(3),
    "next_check_at" TIMESTAMPTZ(3),

    CONSTRAINT "link_checks_pkey" PRIMARY KEY ("url_hash")
);

-- CreateTable
CREATE TABLE "link_hosts" (
    "host" TEXT NOT NULL,
    "last_request_at" TIMESTAMPTZ(3),
    "paused_until" TIMESTAMPTZ(3),

    CONSTRAINT "link_hosts_pkey" PRIMARY KEY ("host")
);

-- CreateIndex
CREATE INDEX "link_checks_status_requested_at_idx" ON "link_checks"("status", "requested_at");
