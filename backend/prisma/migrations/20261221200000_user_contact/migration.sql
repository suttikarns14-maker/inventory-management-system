-- AlterTable
ALTER TABLE "users" ADD COLUMN     "department_id" TEXT,
ADD COLUMN     "email" TEXT,
ADD COLUMN     "phone" TEXT,
ADD COLUMN     "staff_no" TEXT;

-- CreateTable
CREATE TABLE "user_email_logs" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "old_email" TEXT,
    "new_email" TEXT,
    "changed_by_id" TEXT NOT NULL,
    "changed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_email_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "user_email_logs_user_id_changed_at_idx" ON "user_email_logs"("user_id", "changed_at");

-- CreateIndex
CREATE UNIQUE INDEX "users_staff_no_key" ON "users"("staff_no");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_email_logs" ADD CONSTRAINT "user_email_logs_changed_by_id_fkey" FOREIGN KEY ("changed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- People who signed up already gave these.
UPDATE "users" u
SET "email" = s."email", "phone" = s."phone", "staff_no" = s."staff_no", "department_id" = s."department_id"
FROM "signup_requests" s
WHERE s."user_id" = u."id" AND s."status" = 'APPROVED';

-- Accounts now guard their own staff numbers, so a corrected one frees the number of the old signup.
DROP INDEX "signup_requests_staff_no_key";
CREATE UNIQUE INDEX "signup_requests_staff_no_key" ON "signup_requests"("staff_no") WHERE "status" = 'PENDING';

-- Audit rows are append-only, like user_deletion_logs.
CREATE FUNCTION "user_email_logs_append_only"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'user_email_logs is append-only';
END;
$$;

CREATE TRIGGER "user_email_logs_append_only"
BEFORE UPDATE OR DELETE ON "user_email_logs"
FOR EACH ROW EXECUTE FUNCTION "user_email_logs_append_only"();
