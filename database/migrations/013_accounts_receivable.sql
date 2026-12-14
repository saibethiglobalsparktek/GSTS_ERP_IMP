ALTER TABLE customers
  ADD COLUMN collection_owner_id CHAR(36) NULL;

ALTER TABLE service_requests
  ADD COLUMN billing_amount DECIMAL(14,2) NULL,
  ADD COLUMN billing_approved_by CHAR(36) NULL,
  ADD COLUMN billing_approved_at DATETIME(3) NULL,
  ADD COLUMN billing_invoice_id CHAR(36) NULL;

ALTER TABLE invoice_lines
  ADD COLUMN sales_order_line_id CHAR(36) NULL;

ALTER TABLE invoices
  ADD COLUMN billing_source_type VARCHAR(32) NULL,
  ADD COLUMN billing_source_id CHAR(36) NULL;

CREATE TABLE IF NOT EXISTS ar_settings (
  org_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci PRIMARY KEY,
  reminders_enabled TINYINT(1) NOT NULL DEFAULT 0,
  reminder_schedule_json LONGTEXT NULL,
  credit_block_enabled TINYINT(1) NOT NULL DEFAULT 1,
  updated_by CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
);

CREATE TABLE IF NOT EXISTS ar_collection_notes (
  id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci PRIMARY KEY,
  org_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  customer_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  invoice_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL,
  note TEXT NOT NULL,
  promised_to_pay_date DATE NULL,
  next_follow_up_at DATETIME(3) NULL,
  owner_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL,
  created_by CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_ar_notes_customer (org_id, customer_id, created_at),
  KEY idx_ar_notes_invoice (invoice_id)
);

CREATE TABLE IF NOT EXISTS ar_collection_tasks (
  id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci PRIMARY KEY,
  org_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  customer_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  invoice_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL,
  title VARCHAR(255) NOT NULL,
  due_at DATETIME(3) NOT NULL,
  owner_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'open',
  created_by CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL,
  completed_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_ar_tasks_due (org_id, status, due_at),
  KEY idx_ar_tasks_customer (customer_id, created_at)
);

CREATE TABLE IF NOT EXISTS ar_reminder_history (
  id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci PRIMARY KEY,
  org_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  invoice_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  reminder_key VARCHAR(64) NOT NULL,
  scheduled_for DATE NOT NULL,
  recipient VARCHAR(255) NULL,
  status VARCHAR(32) NOT NULL,
  error_message TEXT NULL,
  email_event_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_ar_reminder_schedule (invoice_id, reminder_key, scheduled_for),
  KEY idx_ar_reminder_org (org_id, created_at)
);

CREATE TABLE IF NOT EXISTS credit_override_requests (
  id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci PRIMARY KEY,
  org_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  customer_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  order_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  requested_by CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  requested_exposure DECIMAL(14,2) NOT NULL,
  credit_limit DECIMAL(14,2) NOT NULL,
  reason VARCHAR(1000) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'pending',
  decided_by CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL,
  decided_at DATETIME(3) NULL,
  decision_note VARCHAR(1000) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_credit_override_order (org_id, order_id, status),
  KEY idx_credit_override_pending (org_id, status, created_at)
);

CREATE TABLE IF NOT EXISTS sales_order_shipments (
  id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci PRIMARY KEY,
  org_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  order_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  shipment_no VARCHAR(64) NOT NULL,
  shipped_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  created_by CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL,
  notes VARCHAR(1000) NULL,
  UNIQUE KEY uq_shipment_no (org_id, shipment_no),
  KEY idx_shipment_order (org_id, order_id, shipped_at)
);

CREATE TABLE IF NOT EXISTS sales_order_shipment_lines (
  id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci PRIMARY KEY,
  shipment_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  order_line_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  quantity DECIMAL(14,3) NOT NULL,
  KEY idx_shipment_line_order (order_line_id),
  KEY idx_shipment_line_shipment (shipment_id)
);

CREATE TABLE IF NOT EXISTS invoice_billing_milestones (
  id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci PRIMARY KEY,
  org_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  customer_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  order_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL,
  contract_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL,
  milestone_name VARCHAR(200) NOT NULL,
  amount DECIMAL(14,2) NOT NULL,
  due_date DATE NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'pending',
  invoice_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL,
  created_by CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_billing_milestone_source (org_id, order_id, contract_id, status)
);
