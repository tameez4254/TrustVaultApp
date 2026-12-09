-- =============================================================================
-- Migration 002: Audit Log Immutability Triggers & Performance Indexes
-- =============================================================================

-- Prevent any UPDATE or DELETE on audit_logs at the database trigger layer.
-- Note: A database superuser/owner can still drop triggers; see THREATS.md for
-- trust assumptions and least-privilege DB role recommendations.
CREATE OR REPLACE FUNCTION prevent_audit_log_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only: % operations are forbidden', TG_OP;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_logs_prevent_update ON audit_logs;
CREATE TRIGGER trg_audit_logs_prevent_update
  BEFORE UPDATE ON audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION prevent_audit_log_mutation();

DROP TRIGGER IF EXISTS trg_audit_logs_prevent_delete ON audit_logs;
CREATE TRIGGER trg_audit_logs_prevent_delete
  BEFORE DELETE ON audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION prevent_audit_log_mutation();

-- Restrict privileges on audit_logs for non-superuser roles
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE audit_logs FROM PUBLIC;

-- -----------------------------------------------------------------------------
-- Indexes for authorization, listing, and audit queries
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_documents_owner_active
  ON documents (owner_id, created_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_document_shares_recipient_active
  ON document_shares (shared_with_user_id, document_id)
  WHERE revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_document_shares_doc_active
  ON document_shares (document_id, created_at DESC)
  WHERE revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_audit_logs_document_time
  ON audit_logs (document_id, id ASC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_time
  ON audit_logs (actor_id, id DESC);

CREATE INDEX IF NOT EXISTS idx_session_expire
  ON "session" ("expire");
