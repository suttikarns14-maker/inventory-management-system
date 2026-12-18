-- D30: materials no longer bought stay listed but raise no stock alerts.
ALTER TABLE "materials" ADD COLUMN "discontinued" BOOLEAN NOT NULL DEFAULT false;
