CREATE TABLE IF NOT EXISTS audit_log (
  id CHAR(36) PRIMARY KEY,
  org_id CHAR(36) NOT NULL,
  user_id CHAR(36) NULL,
  method VARCHAR(8) NOT NULL,
  request_path VARCHAR(255) NOT NULL,
  status_code SMALLINT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_audit_org_date (org_id, created_at),
  CONSTRAINT fk_audit_org FOREIGN KEY (org_id) REFERENCES organizations(id),
  CONSTRAINT fk_audit_user FOREIGN KEY (user_id) REFERENCES users(id)
);
