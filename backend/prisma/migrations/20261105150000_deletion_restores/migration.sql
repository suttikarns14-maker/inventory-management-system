-- D19: a deleted material put back from its log snapshot; at most one restore per log.
CREATE TABLE "deletion_restores" (
    "id" TEXT NOT NULL,
    "log_id" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "restored_by_id" TEXT NOT NULL,
    "restored_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "deletion_restores_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "deletion_restores_log_id_key" ON "deletion_restores"("log_id");

ALTER TABLE "deletion_restores" ADD CONSTRAINT "deletion_restores_log_id_fkey" FOREIGN KEY ("log_id") REFERENCES "deletion_logs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "deletion_restores" ADD CONSTRAINT "deletion_restores_restored_by_id_fkey" FOREIGN KEY ("restored_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Audit rows are append-only, like deletion_logs.
CREATE FUNCTION "deletion_restores_append_only"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'deletion_restores is append-only';
END;
$$;

CREATE TRIGGER "deletion_restores_append_only"
BEFORE UPDATE OR DELETE ON "deletion_restores"
FOR EACH ROW EXECUTE FUNCTION "deletion_restores_append_only"();
