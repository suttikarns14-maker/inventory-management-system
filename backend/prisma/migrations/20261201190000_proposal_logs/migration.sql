-- D29: deleted proposals are hidden (deleted_at) so they can be restored, and every edit,
-- deletion and restore is logged.
CREATE TYPE "ProposalAction" AS ENUM ('UPDATED', 'DELETED', 'RESTORED');

ALTER TABLE "purchase_proposals" ADD COLUMN "deleted_at" TIMESTAMPTZ(3);

CREATE TABLE "purchase_proposal_logs" (
    "id" TEXT NOT NULL,
    "proposal_id" TEXT NOT NULL,
    "action" "ProposalAction" NOT NULL,
    "changes" JSONB,
    "previous_image" BYTEA,
    "user_id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_proposal_logs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "purchase_proposal_logs_proposal_id_idx" ON "purchase_proposal_logs"("proposal_id");

CREATE INDEX "purchase_proposal_logs_created_at_idx" ON "purchase_proposal_logs"("created_at");

ALTER TABLE "purchase_proposal_logs" ADD CONSTRAINT "purchase_proposal_logs_proposal_id_fkey" FOREIGN KEY ("proposal_id") REFERENCES "purchase_proposals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "purchase_proposal_logs" ADD CONSTRAINT "purchase_proposal_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Audit rows are append-only, like deletion_logs.
CREATE FUNCTION "purchase_proposal_logs_append_only"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'purchase_proposal_logs is append-only';
END;
$$;

CREATE TRIGGER "purchase_proposal_logs_append_only"
BEFORE UPDATE OR DELETE ON "purchase_proposal_logs"
FOR EACH ROW EXECUTE FUNCTION "purchase_proposal_logs_append_only"();
