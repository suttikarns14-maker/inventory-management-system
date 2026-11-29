-- D23: storage room per unit, and the history of moves between rooms
-- CreateEnum
CREATE TYPE "MoveSource" AS ENUM ('MOVE', 'RETURN');

-- CreateTable
CREATE TABLE "unit_moves" (
    "id" TEXT NOT NULL,
    "move_no" TEXT NOT NULL,
    "to_storage_location_id" TEXT NOT NULL,
    "moved_by_id" TEXT NOT NULL,
    "note" TEXT,
    "source" "MoveSource" NOT NULL DEFAULT 'MOVE',
    "return_transaction_id" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "unit_moves_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "unit_move_items" (
    "move_id" TEXT NOT NULL,
    "unit_id" TEXT NOT NULL,
    "from_storage_location_id" TEXT,

    CONSTRAINT "unit_move_items_pkey" PRIMARY KEY ("move_id","unit_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "unit_moves_move_no_key" ON "unit_moves"("move_no");

-- CreateIndex
CREATE INDEX "unit_moves_created_at_idx" ON "unit_moves"("created_at");

-- CreateIndex
CREATE INDEX "unit_move_items_unit_id_idx" ON "unit_move_items"("unit_id");

-- AddForeignKey
ALTER TABLE "unit_moves" ADD CONSTRAINT "unit_moves_to_storage_location_id_fkey" FOREIGN KEY ("to_storage_location_id") REFERENCES "storage_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "unit_moves" ADD CONSTRAINT "unit_moves_moved_by_id_fkey" FOREIGN KEY ("moved_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "unit_moves" ADD CONSTRAINT "unit_moves_return_transaction_id_fkey" FOREIGN KEY ("return_transaction_id") REFERENCES "stock_transactions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "unit_move_items" ADD CONSTRAINT "unit_move_items_move_id_fkey" FOREIGN KEY ("move_id") REFERENCES "unit_moves"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "unit_move_items" ADD CONSTRAINT "unit_move_items_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "material_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "unit_move_items" ADD CONSTRAINT "unit_move_items_from_storage_location_id_fkey" FOREIGN KEY ("from_storage_location_id") REFERENCES "storage_locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

