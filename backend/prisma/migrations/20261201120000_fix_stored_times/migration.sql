-- D28: Prisma stored every time 7 hours early (UTC digits read in an Asia/Bangkok session).
-- Data from before this migration only; the code that goes with it connects in UTC.
-- One DO statement, so any error undoes everything, including the trigger changes.
-- Before running on any database with data: docs/superpowers/specs/2026-12-01-db-time-zone-design.md
DO $$
BEGIN
  LOCK TABLE users, categories, materials, material_units, purchase_proposals, stock_transactions,
    unit_moves, withdrawal_requests, deletion_logs, deletion_restores, material_images,
    purchase_proposal_images, purchase_proposal_decisions IN ACCESS EXCLUSIVE MODE;

  IF EXISTS (SELECT 1 FROM users) AND current_setting('TimeZone') <> 'Asia/Bangkok' THEN
    RAISE EXCEPTION 'D28: expected TimeZone Asia/Bangkok but found %. Nothing was changed. See docs/superpowers/specs/2026-12-01-db-time-zone-design.md',
      current_setting('TimeZone');
  END IF;

  ALTER TABLE deletion_logs DISABLE TRIGGER deletion_logs_append_only;
  ALTER TABLE deletion_restores DISABLE TRIGGER deletion_restores_append_only;

  UPDATE users SET created_at = created_at + interval '7 hours', updated_at = updated_at + interval '7 hours';
  UPDATE categories SET created_at = created_at + interval '7 hours', updated_at = updated_at + interval '7 hours';
  UPDATE materials SET created_at = created_at + interval '7 hours', updated_at = updated_at + interval '7 hours';
  UPDATE material_units SET created_at = created_at + interval '7 hours', updated_at = updated_at + interval '7 hours';
  UPDATE purchase_proposals SET created_at = created_at + interval '7 hours', updated_at = updated_at + interval '7 hours';
  UPDATE stock_transactions SET created_at = created_at + interval '7 hours';
  UPDATE unit_moves SET created_at = created_at + interval '7 hours';
  UPDATE withdrawal_requests SET created_at = created_at + interval '7 hours',
    decided_at = decided_at + interval '7 hours', received_at = received_at + interval '7 hours';
  UPDATE deletion_logs SET deleted_at = deleted_at + interval '7 hours';
  UPDATE deletion_restores SET restored_at = restored_at + interval '7 hours';
  UPDATE material_images SET updated_at = updated_at + interval '7 hours';
  UPDATE purchase_proposal_images SET updated_at = updated_at + interval '7 hours';
  UPDATE purchase_proposal_decisions SET decided_at = decided_at + interval '7 hours';

  ALTER TABLE deletion_logs ENABLE TRIGGER deletion_logs_append_only;
  ALTER TABLE deletion_restores ENABLE TRIGGER deletion_restores_append_only;
END;
$$;
