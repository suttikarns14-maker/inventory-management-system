-- D23: SKU prefix per category (CON-001 -> CON); new materials get the next number of it.
ALTER TABLE "categories" ADD COLUMN "code_prefix" TEXT;

-- Fill from the prefix most of each category's materials already use.
UPDATE "categories" c
SET "code_prefix" = p.prefix
FROM (
  SELECT DISTINCT ON (category_id) category_id, upper(split_part(code, '-', 1)) AS prefix
  FROM "materials"
  WHERE code ~ '^[A-Za-z0-9]{2,10}-'
  GROUP BY category_id, upper(split_part(code, '-', 1))
  ORDER BY category_id, COUNT(*) DESC, upper(split_part(code, '-', 1))
) p
WHERE p.category_id = c.id
  -- Two categories sharing a prefix keep it only on the first (by name); the other stays empty.
  AND NOT EXISTS (
    SELECT 1 FROM "categories" o
    JOIN (
      SELECT DISTINCT ON (category_id) category_id, upper(split_part(code, '-', 1)) AS prefix
      FROM "materials"
      WHERE code ~ '^[A-Za-z0-9]{2,10}-'
      GROUP BY category_id, upper(split_part(code, '-', 1))
      ORDER BY category_id, COUNT(*) DESC, upper(split_part(code, '-', 1))
    ) op ON op.category_id = o.id
    WHERE op.prefix = p.prefix AND o.name < c.name
  );

CREATE UNIQUE INDEX "categories_code_prefix_key" ON "categories"("code_prefix");
