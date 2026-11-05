-- Usual place of a department, used to pre-fill building/floor on a withdrawal.
ALTER TABLE "departments" ADD COLUMN "building_id" TEXT,
ADD COLUMN "floor" TEXT;

ALTER TABLE "departments" ADD CONSTRAINT "departments_building_id_fkey" FOREIGN KEY ("building_id") REFERENCES "buildings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Start from history: the place this department's withdrawals went to most often (latest wins a tie).
UPDATE "departments" d
SET "building_id" = p."building_id", "floor" = p."floor"
FROM (
  SELECT DISTINCT ON ("using_department_id") "using_department_id", "building_id", "floor"
  FROM "stock_transactions"
  WHERE "type" = 'OUT' AND "using_department_id" IS NOT NULL
    AND ("building_id" IS NOT NULL OR "floor" IS NOT NULL)
  GROUP BY "using_department_id", "building_id", "floor"
  ORDER BY "using_department_id", count(*) DESC, max("created_at") DESC
) p
WHERE p."using_department_id" = d."id";
