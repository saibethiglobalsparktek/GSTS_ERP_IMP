CREATE TABLE IF NOT EXISTS customer_activities (
  id CHAR(36) PRIMARY KEY,
  org_id CHAR(36) NOT NULL,
  customer_id CHAR(36) NOT NULL,
  activity_type VARCHAR(32) NOT NULL,
  subject VARCHAR(200) NOT NULL,
  scheduled_at DATETIME(3) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'scheduled',
  notes TEXT NULL,
  created_by CHAR(36) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  KEY ix_customer_activity_org_time (org_id, scheduled_at),
  KEY ix_customer_activity_customer_time (customer_id, scheduled_at),
  CONSTRAINT fk_customer_activity_org FOREIGN KEY (org_id) REFERENCES organizations(id),
  CONSTRAINT fk_customer_activity_customer FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE,
  CONSTRAINT fk_customer_activity_creator FOREIGN KEY (created_by) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS customer_activity_history (
  id CHAR(36) PRIMARY KEY,
  org_id CHAR(36) NOT NULL,
  activity_id CHAR(36) NOT NULL,
  actor_id CHAR(36) NOT NULL,
  event_type VARCHAR(32) NOT NULL,
  details TEXT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_customer_activity_history (activity_id, created_at),
  CONSTRAINT fk_customer_activity_history_org FOREIGN KEY (org_id) REFERENCES organizations(id),
  CONSTRAINT fk_customer_activity_history_activity FOREIGN KEY (activity_id) REFERENCES customer_activities(id) ON DELETE CASCADE,
  CONSTRAINT fk_customer_activity_history_actor FOREIGN KEY (actor_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS opportunities (
  id CHAR(36) PRIMARY KEY,
  org_id CHAR(36) NOT NULL,
  opportunity_no VARCHAR(40) NOT NULL,
  customer_id CHAR(36) NOT NULL,
  name VARCHAR(200) NOT NULL,
  estimated_value DECIMAL(14,2) NOT NULL DEFAULT 0,
  expected_close_date DATE NULL,
  stage VARCHAR(32) NOT NULL DEFAULT 'qualification',
  notes TEXT NULL,
  created_by CHAR(36) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_opportunities_org_no (org_id, opportunity_no),
  KEY ix_opportunities_org_stage (org_id, stage),
  KEY ix_opportunities_customer (customer_id),
  CONSTRAINT fk_opportunities_org FOREIGN KEY (org_id) REFERENCES organizations(id),
  CONSTRAINT fk_opportunities_customer FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE,
  CONSTRAINT fk_opportunities_creator FOREIGN KEY (created_by) REFERENCES users(id)
);
