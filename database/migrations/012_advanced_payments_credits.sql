-- Advanced AR: customer payments, allocations, advances, bank recon, refunds, CN approval, credit ledger

ALTER TABLE customers
  ADD COLUMN credit_balance DECIMAL(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN billing_contact_name VARCHAR(200) NULL,
  ADD COLUMN billing_contact_email VARCHAR(255) NULL,
  ADD COLUMN billing_contact_phone VARCHAR(40) NULL;

ALTER TABLE invoices
  ADD COLUMN approval_status VARCHAR(32) NULL,
  ADD COLUMN credit_reason VARCHAR(255) NULL,
  ADD COLUMN credit_reason_code VARCHAR(64) NULL,
  ADD COLUMN is_sales_return TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN approved_by CHAR(36) NULL,
  ADD COLUMN approved_at DATETIME(3) NULL,
  ADD COLUMN rejected_reason VARCHAR(500) NULL,
  ADD COLUMN billing_contact_json JSON NULL,
  ADD COLUMN po_date DATE NULL,
  ADD COLUMN locked_at DATETIME(3) NULL;

ALTER TABLE invoice_lines
  ADD COLUMN cancelled_qty DECIMAL(14,3) NOT NULL DEFAULT 0,
  ADD COLUMN returned_qty DECIMAL(14,3) NOT NULL DEFAULT 0,
  ADD COLUMN original_line_id CHAR(36) NULL;

ALTER TABLE payments
  ADD COLUMN customer_payment_id CHAR(36) NULL,
  ADD COLUMN customer_id CHAR(36) NULL,
  ADD COLUMN status VARCHAR(32) NOT NULL DEFAULT 'posted',
  ADD COLUMN is_advance TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN reversed_at DATETIME(3) NULL,
  ADD COLUMN reversal_of CHAR(36) NULL;

CREATE TABLE IF NOT EXISTS customer_payments (
  id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci PRIMARY KEY,
  org_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  customer_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  payment_no VARCHAR(64) NOT NULL,
  receipt_no VARCHAR(64) NULL,
  payment_date DATE NOT NULL,
  amount DECIMAL(14,2) NOT NULL,
  unallocated_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
  method VARCHAR(32) NOT NULL,
  reference VARCHAR(120) NULL,
  bank_reference VARCHAR(120) NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'posted',
  is_advance TINYINT(1) NOT NULL DEFAULT 0,
  notes TEXT NULL,
  duplicate_warning TINYINT(1) NOT NULL DEFAULT 0,
  bank_statement_line_id CHAR(36) NULL,
  created_by CHAR(36) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  reversed_at DATETIME(3) NULL,
  reversal_of CHAR(36) NULL,
  UNIQUE KEY uq_cust_pay_no (org_id, payment_no),
  UNIQUE KEY uq_cust_receipt_no (org_id, receipt_no),
  KEY idx_cust_pay_customer (customer_id, payment_date)
);

CREATE TABLE IF NOT EXISTS customer_payment_allocations (
  id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci PRIMARY KEY,
  org_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  customer_payment_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  invoice_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  amount DECIMAL(14,2) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_alloc_payment (customer_payment_id),
  KEY idx_alloc_invoice (invoice_id)
);

CREATE TABLE IF NOT EXISTS customer_credit_ledger (
  id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci PRIMARY KEY,
  org_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  customer_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  entry_type VARCHAR(32) NOT NULL,
  amount DECIMAL(14,2) NOT NULL,
  balance_after DECIMAL(14,2) NOT NULL,
  invoice_id CHAR(36) NULL,
  credit_note_id CHAR(36) NULL,
  payment_id CHAR(36) NULL,
  refund_id CHAR(36) NULL,
  notes VARCHAR(500) NULL,
  created_by CHAR(36) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_credit_ledger_customer (customer_id, created_at)
);

CREATE TABLE IF NOT EXISTS credit_applications (
  id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci PRIMARY KEY,
  org_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  customer_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  credit_note_id CHAR(36) NULL,
  invoice_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  amount DECIMAL(14,2) NOT NULL,
  created_by CHAR(36) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_credit_app_invoice (invoice_id)
);

CREATE TABLE IF NOT EXISTS payment_refunds (
  id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci PRIMARY KEY,
  org_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  customer_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  refund_no VARCHAR(64) NOT NULL,
  amount DECIMAL(14,2) NOT NULL,
  method VARCHAR(32) NOT NULL,
  reference VARCHAR(120) NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'pending_authorization',
  reason VARCHAR(500) NULL,
  customer_payment_id CHAR(36) NULL,
  credit_note_id CHAR(36) NULL,
  invoice_id CHAR(36) NULL,
  requested_by CHAR(36) NULL,
  authorized_by CHAR(36) NULL,
  authorized_at DATETIME(3) NULL,
  rejected_reason VARCHAR(500) NULL,
  paid_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_refund_no (org_id, refund_no)
);

CREATE TABLE IF NOT EXISTS bank_accounts (
  id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci PRIMARY KEY,
  org_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  name VARCHAR(150) NOT NULL,
  bank_name VARCHAR(150) NULL,
  account_no VARCHAR(64) NULL,
  ifsc VARCHAR(32) NULL,
  currency CHAR(3) NOT NULL DEFAULT 'INR',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
);

CREATE TABLE IF NOT EXISTS bank_statements (
  id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci PRIMARY KEY,
  org_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  bank_account_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  statement_date DATE NOT NULL,
  source_name VARCHAR(255) NULL,
  imported_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  imported_by CHAR(36) NULL,
  line_count INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS bank_statement_lines (
  id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci PRIMARY KEY,
  org_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  statement_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  line_date DATE NOT NULL,
  description VARCHAR(255) NULL,
  reference VARCHAR(120) NULL,
  amount DECIMAL(14,2) NOT NULL,
  direction VARCHAR(16) NOT NULL DEFAULT 'credit',
  status VARCHAR(32) NOT NULL DEFAULT 'unmatched',
  matched_payment_id CHAR(36) NULL,
  matched_at DATETIME(3) NULL,
  matched_by CHAR(36) NULL
);

CREATE TABLE IF NOT EXISTS invoice_supporting_documents (
  id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci PRIMARY KEY,
  org_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  invoice_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  doc_type VARCHAR(64) NOT NULL DEFAULT 'supporting',
  file_name VARCHAR(255) NOT NULL,
  file_url VARCHAR(500) NULL,
  notes VARCHAR(500) NULL,
  uploaded_by CHAR(36) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_inv_docs (invoice_id)
);

CREATE TABLE IF NOT EXISTS payment_transactions (
  id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci PRIMARY KEY,
  org_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  customer_id CHAR(36) NULL,
  transaction_type VARCHAR(32) NOT NULL,
  reference_id CHAR(36) NULL,
  amount DECIMAL(14,2) NOT NULL,
  status VARCHAR(32) NOT NULL,
  details_json JSON NULL,
  created_by CHAR(36) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_pay_txn_customer (customer_id, created_at)
);

INSERT IGNORE INTO bank_accounts (id, org_id, name, bank_name, account_no, ifsc, currency, is_active)
VALUES ('ba-hdfc-hq', '11111111-1111-1111-1111-111111111111', 'HDFC Operating', 'HDFC Bank', '50200012345678', 'HDFC0001234', 'INR', 1);

UPDATE invoices
SET locked_at = CASE
  WHEN status IN ('sent','partial','paid','overdue','void') AND document_type <> 'credit_note' THEN COALESCE(locked_at, updated_at, created_at)
  WHEN document_type = 'credit_note' AND status IN ('sent','partial','paid') THEN COALESCE(locked_at, updated_at, created_at)
  ELSE locked_at
END,
approval_status = CASE
  WHEN document_type = 'credit_note' AND status = 'draft' THEN COALESCE(approval_status, 'pending_approval')
  WHEN document_type = 'credit_note' AND status <> 'draft' THEN COALESCE(approval_status, 'approved')
  ELSE approval_status
END
WHERE org_id = '11111111-1111-1111-1111-111111111111';
