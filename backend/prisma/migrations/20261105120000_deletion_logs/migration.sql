-- D19: audit trail of test materials an ADMIN deleted together with their own transactions.
CREATE TABLE "deletion_logs" (
    "id" TEXT NOT NULL,
    "material_code" TEXT NOT NULL,
    "material_name" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "unit_count" INTEGER NOT NULL,
    "reference_nos" TEXT[],
    "request_nos" TEXT[],
    "snapshot" JSONB NOT NULL,
    "deleted_by_id" TEXT NOT NULL,
    "deleted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "deletion_logs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "deletion_logs_deleted_at_idx" ON "deletion_logs"("deleted_at");

ALTER TABLE "deletion_logs" ADD CONSTRAINT "deletion_logs_deleted_by_id_fkey" FOREIGN KEY ("deleted_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- The log is append-only: refuse UPDATE and DELETE even from SQL.
CREATE FUNCTION "deletion_logs_append_only"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'deletion_logs is append-only';
END;
$$;

CREATE TRIGGER "deletion_logs_append_only"
BEFORE UPDATE OR DELETE ON "deletion_logs"
FOR EACH ROW EXECUTE FUNCTION "deletion_logs_append_only"();
