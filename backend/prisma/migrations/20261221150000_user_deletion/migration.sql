-- AlterTable
ALTER TABLE "signup_requests" ADD COLUMN     "account_deleted_at" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "user_deletion_logs" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "full_name" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "deleted_by_id" TEXT NOT NULL,
    "deleted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_deletion_logs_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "user_deletion_logs" ADD CONSTRAINT "user_deletion_logs_deleted_by_id_fkey" FOREIGN KEY ("deleted_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- D32: deleting an unused account frees its staff number for a new signup.
DROP INDEX "signup_requests_staff_no_key";
CREATE UNIQUE INDEX "signup_requests_staff_no_key" ON "signup_requests"("staff_no")
WHERE "status" <> 'REJECTED' AND "account_deleted_at" IS NULL;

-- Audit rows are append-only, like deletion_logs.
CREATE FUNCTION "user_deletion_logs_append_only"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'user_deletion_logs is append-only';
END;
$$;

CREATE TRIGGER "user_deletion_logs_append_only"
BEFORE UPDATE OR DELETE ON "user_deletion_logs"
FOR EACH ROW EXECUTE FUNCTION "user_deletion_logs_append_only"();
