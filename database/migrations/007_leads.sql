CREATE TABLE IF NOT EXISTS leads (
  id CHAR(36) PRIMARY KEY,
  org_id CHAR(36) NOT NULL,
  lead_no VARCHAR(32) NOT NULL,
  name VARCHAR(200) NOT NULL,
  company VARCHAR(200) NULL,
  email VARCHAR(255) NULL,
  phone VARCHAR(40) NULL,
  source VARCHAR(100) NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'new',
  follow_up_at DATETIME(3) NULL,
  assigned_to CHAR(36) NULL,
  created_by CHAR(36) NOT NULL,
  is_deleted TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_leads_org_no (org_id, lead_no),
  KEY ix_leads_org_owner (org_id, assigned_to, status),
  CONSTRAINT fk_leads_org FOREIGN KEY (org_id) REFERENCES organizations(id),
  CONSTRAINT fk_leads_owner FOREIGN KEY (assigned_to) REFERENCES users(id),
  CONSTRAINT fk_leads_creator FOREIGN KEY (created_by) REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS lead_assignment_history (
  id CHAR(36) PRIMARY KEY,
  org_id CHAR(36) NOT NULL,
  lead_id CHAR(36) NOT NULL,
  assigned_to CHAR(36) NULL,
  assigned_by CHAR(36) NOT NULL,
  action VARCHAR(32) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_lead_history_lead (lead_id, created_at),
  CONSTRAINT fk_lead_history_org FOREIGN KEY (org_id) REFERENCES organizations(id),
  CONSTRAINT fk_lead_history_lead FOREIGN KEY (lead_id) REFERENCES leads(id),
  CONSTRAINT fk_lead_history_owner FOREIGN KEY (assigned_to) REFERENCES users(id),
  CONSTRAINT fk_lead_history_actor FOREIGN KEY (assigned_by) REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS lead_activities (
  id CHAR(36) PRIMARY KEY,
  org_id CHAR(36) NOT NULL,
  lead_id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  activity_type VARCHAR(32) NOT NULL,
  details VARCHAR(500) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_lead_activity_recent (org_id, created_at),
  CONSTRAINT fk_lead_activity_org FOREIGN KEY (org_id) REFERENCES organizations(id),
  CONSTRAINT fk_lead_activity_lead FOREIGN KEY (lead_id) REFERENCES leads(id),
  CONSTRAINT fk_lead_activity_user FOREIGN KEY (user_id) REFERENCES users(id)
);
