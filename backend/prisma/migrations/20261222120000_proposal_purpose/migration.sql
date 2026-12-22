-- D36: why the material is wanted. Null only on proposals made before this.
ALTER TABLE "purchase_proposals" ADD COLUMN "purpose" TEXT;
