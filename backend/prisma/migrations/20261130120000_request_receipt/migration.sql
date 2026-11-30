-- D25: who signed a withdrawal, and the requester's signature for the goods
ALTER TABLE "withdrawal_requests"
  ADD COLUMN "signed_by_proxy" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "receiver_signature" TEXT,
  ADD COLUMN "received_at" TIMESTAMPTZ(3),
  ADD COLUMN "received_by_id" TEXT;

-- AddForeignKey
ALTER TABLE "withdrawal_requests" ADD CONSTRAINT "withdrawal_requests_received_by_id_fkey" FOREIGN KEY ("received_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
