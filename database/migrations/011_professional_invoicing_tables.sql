-- Complete professional invoicing: columns (idempotent) + tables + seed data

ALTER TABLE organizations
  ADD COLUMN gstin VARCHAR(20) NULL,
  ADD COLUMN pan VARCHAR(20) NULL,
  ADD COLUMN state_code VARCHAR(8) NULL,
  ADD COLUMN state_name VARCHAR(100) NULL,
  ADD COLUMN email VARCHAR(255) NULL,
  ADD COLUMN phone VARCHAR(40) NULL,
  ADD COLUMN website VARCHAR(255) NULL,
  ADD COLUMN address_line1 VARCHAR(200) NULL,
  ADD COLUMN address_line2 VARCHAR(200) NULL,
  ADD COLUMN city VARCHAR(100) NULL,
  ADD COLUMN postal_code VARCHAR(20) NULL,
  ADD COLUMN country CHAR(2) NOT NULL DEFAULT 'IN',
  ADD COLUMN logo_url VARCHAR(500) NULL,
  ADD COLUMN bank_name VARCHAR(150) NULL,
  ADD COLUMN bank_account_name VARCHAR(150) NULL,
  ADD COLUMN bank_account_no VARCHAR(64) NULL,
  ADD COLUMN bank_ifsc VARCHAR(32) NULL,
  ADD COLUMN bank_branch VARCHAR(150) NULL,
  ADD COLUMN bank_swift VARCHAR(32) NULL,
  ADD COLUMN payment_upi VARCHAR(100) NULL,
  ADD COLUMN tax_regime VARCHAR(32) NOT NULL DEFAULT 'simple',
  ADD COLUMN invoice_prefix VARCHAR(20) NOT NULL DEFAULT 'INV',
  ADD COLUMN draft_prefix VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
  ADD COLUMN branch_code VARCHAR(20) NOT NULL DEFAULT 'HQ',
  ADD COLUMN fy_start_month INT NOT NULL DEFAULT 4,
  ADD COLUMN invoice_number_padding INT NOT NULL DEFAULT 4,
  ADD COLUMN payment_link_base VARCHAR(500) NULL;

ALTER TABLE customers
  ADD COLUMN gstin VARCHAR(20) NULL,
  ADD COLUMN pan VARCHAR(20) NULL,
  ADD COLUMN state_code VARCHAR(8) NULL,
  ADD COLUMN place_of_supply VARCHAR(8) NULL,
  ADD COLUMN gst_treatment VARCHAR(32) NOT NULL DEFAULT 'regular',
  ADD COLUMN billing_line1 VARCHAR(200) NULL,
  ADD COLUMN billing_line2 VARCHAR(200) NULL,
  ADD COLUMN billing_postal_code VARCHAR(20) NULL,
  ADD COLUMN billing_country CHAR(2) NULL,
  ADD COLUMN shipping_line1 VARCHAR(200) NULL,
  ADD COLUMN shipping_line2 VARCHAR(200) NULL,
  ADD COLUMN shipping_city VARCHAR(100) NULL,
  ADD COLUMN shipping_state VARCHAR(100) NULL,
  ADD COLUMN shipping_postal_code VARCHAR(20) NULL,
  ADD COLUMN shipping_country CHAR(2) NULL;

ALTER TABLE products
  ADD COLUMN hsn_sac VARCHAR(16) NULL,
  ADD COLUMN gst_rate DECIMAL(5,2) NULL,
  ADD COLUMN cess_rate DECIMAL(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN is_tax_exempt TINYINT(1) NOT NULL DEFAULT 0;

ALTER TABLE invoices
  ADD COLUMN document_type VARCHAR(32) NOT NULL DEFAULT 'tax_invoice',
  ADD COLUMN draft_no VARCHAR(64) NULL,
  ADD COLUMN branch_code VARCHAR(20) NULL,
  ADD COLUMN financial_year VARCHAR(16) NULL,
  ADD COLUMN is_final_number TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN company_gstin VARCHAR(20) NULL,
  ADD COLUMN customer_gstin VARCHAR(20) NULL,
  ADD COLUMN place_of_supply VARCHAR(8) NULL,
  ADD COLUMN supply_type VARCHAR(16) NULL,
  ADD COLUMN reverse_charge TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN is_export TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN po_number VARCHAR(64) NULL,
  ADD COLUMN billing_address_json JSON NULL,
  ADD COLUMN shipping_address_json JSON NULL,
  ADD COLUMN cgst_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN sgst_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN igst_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN cess_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN taxable_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN payment_terms_text VARCHAR(120) NULL,
  ADD COLUMN payment_link_token CHAR(36) NULL,
  ADD COLUMN payment_link_url VARCHAR(500) NULL,
  ADD COLUMN related_invoice_id CHAR(36) NULL,
  ADD COLUMN email_last_sent_at DATETIME(3) NULL,
  ADD COLUMN email_open_count INT NOT NULL DEFAULT 0,
  ADD COLUMN email_click_count INT NOT NULL DEFAULT 0;

ALTER TABLE invoice_lines
  ADD COLUMN hsn_sac VARCHAR(16) NULL,
  ADD COLUMN discount_pct DECIMAL(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN taxable_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN cgst_rate DECIMAL(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN sgst_rate DECIMAL(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN igst_rate DECIMAL(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN cess_rate DECIMAL(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN cgst_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN sgst_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN igst_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN cess_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN is_tax_exempt TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN tax_rule_id CHAR(36) NULL;

CREATE TABLE IF NOT EXISTS tax_rules (
  id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci PRIMARY KEY,
  org_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  name VARCHAR(120) NOT NULL,
  code VARCHAR(64) NOT NULL,
  regime VARCHAR(32) NOT NULL DEFAULT 'simple',
  hsn_sac VARCHAR(16) NULL,
  product_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL,
  gst_rate DECIMAL(5,2) NOT NULL DEFAULT 0,
  cgst_rate DECIMAL(5,2) NOT NULL DEFAULT 0,
  sgst_rate DECIMAL(5,2) NOT NULL DEFAULT 0,
  igst_rate DECIMAL(5,2) NOT NULL DEFAULT 0,
  cess_rate DECIMAL(5,2) NOT NULL DEFAULT 0,
  simple_rate DECIMAL(5,2) NOT NULL DEFAULT 0,
  is_exempt TINYINT(1) NOT NULL DEFAULT 0,
  reverse_charge TINYINT(1) NOT NULL DEFAULT 0,
  priority INT NOT NULL DEFAULT 100,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  effective_from DATE NULL,
  effective_to DATE NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_tax_rules_org_code (org_id, code),
  KEY idx_tax_rules_org (org_id)
);

CREATE TABLE IF NOT EXISTS invoice_number_sequences (
  id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci PRIMARY KEY,
  org_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  sequence_type VARCHAR(32) NOT NULL,
  branch_code VARCHAR(20) NOT NULL DEFAULT 'HQ',
  financial_year VARCHAR(16) NOT NULL,
  prefix VARCHAR(20) NOT NULL,
  next_value INT NOT NULL DEFAULT 1,
  padding INT NOT NULL DEFAULT 4,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_inv_seq (org_id, sequence_type, branch_code, financial_year)
);

CREATE TABLE IF NOT EXISTS invoice_email_events (
  id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci PRIMARY KEY,
  org_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  invoice_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  event_type VARCHAR(32) NOT NULL,
  to_email VARCHAR(255) NULL,
  subject VARCHAR(255) NULL,
  message TEXT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'queued',
  provider_message_id VARCHAR(120) NULL,
  error_message TEXT NULL,
  opened_at DATETIME(3) NULL,
  clicked_at DATETIME(3) NULL,
  meta_json JSON NULL,
  created_by CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_inv_email_invoice (invoice_id)
);

CREATE TABLE IF NOT EXISTS invoice_reminders (
  id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci PRIMARY KEY,
  org_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  invoice_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  reminder_type VARCHAR(32) NOT NULL DEFAULT 'payment_due',
  scheduled_for DATE NULL,
  sent_at DATETIME(3) NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'pending',
  notes VARCHAR(500) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_inv_reminder_invoice (invoice_id)
);

UPDATE organizations
SET tax_regime = 'gst_in',
    gstin = COALESCE(NULLIF(gstin, ''), '29AAAAA0000A1Z5'),
    pan = COALESCE(NULLIF(pan, ''), 'AAAAA0000A'),
    state_code = COALESCE(NULLIF(state_code, ''), '29'),
    state_name = COALESCE(NULLIF(state_name, ''), 'Karnataka'),
    email = COALESCE(NULLIF(email, ''), 'billing@forge.example'),
    phone = COALESCE(NULLIF(phone, ''), '+91-80-4000-1000'),
    address_line1 = COALESCE(NULLIF(address_line1, ''), '100 Industrial Park Road'),
    city = COALESCE(NULLIF(city, ''), 'Bengaluru'),
    postal_code = COALESCE(NULLIF(postal_code, ''), '560001'),
    country = 'IN',
    bank_name = COALESCE(NULLIF(bank_name, ''), 'HDFC Bank'),
    bank_account_name = COALESCE(NULLIF(bank_account_name, ''), 'Forge Industrial Systems'),
    bank_account_no = COALESCE(NULLIF(bank_account_no, ''), '50200012345678'),
    bank_ifsc = COALESCE(NULLIF(bank_ifsc, ''), 'HDFC0001234'),
    bank_branch = COALESCE(NULLIF(bank_branch, ''), 'MG Road'),
    payment_upi = COALESCE(NULLIF(payment_upi, ''), 'forge@hdfcbank'),
    invoice_prefix = COALESCE(NULLIF(invoice_prefix, ''), 'INV'),
    draft_prefix = COALESCE(NULLIF(draft_prefix, ''), 'DRAFT'),
    branch_code = COALESCE(NULLIF(branch_code, ''), 'HQ'),
    fy_start_month = COALESCE(fy_start_month, 4)
WHERE id = '11111111-1111-1111-1111-111111111111';

INSERT IGNORE INTO tax_rules (id, org_id, name, code, regime, gst_rate, cgst_rate, sgst_rate, igst_rate, cess_rate, simple_rate, priority, is_active)
VALUES
('tr-simple-default', '11111111-1111-1111-1111-111111111111', 'Default sales tax', 'DEFAULT_SIMPLE', 'simple', 0, 0, 0, 0, 0, 8, 1000, 1),
('tr-gst-5', '11111111-1111-1111-1111-111111111111', 'GST 5%', 'GST_5', 'gst_in', 5, 2.5, 2.5, 5, 0, 0, 100, 1),
('tr-gst-12', '11111111-1111-1111-1111-111111111111', 'GST 12%', 'GST_12', 'gst_in', 12, 6, 6, 12, 0, 0, 110, 1),
('tr-gst-18', '11111111-1111-1111-1111-111111111111', 'GST 18%', 'GST_18', 'gst_in', 18, 9, 9, 18, 0, 0, 120, 1),
('tr-gst-28', '11111111-1111-1111-1111-111111111111', 'GST 28%', 'GST_28', 'gst_in', 28, 14, 14, 28, 0, 0, 130, 1),
('tr-gst-exempt', '11111111-1111-1111-1111-111111111111', 'GST Exempt', 'GST_EXEMPT', 'gst_in', 0, 0, 0, 0, 0, 0, 50, 1);

UPDATE tax_rules SET is_exempt = 1 WHERE id = 'tr-gst-exempt';

UPDATE customers
SET state_code = COALESCE(NULLIF(state_code, ''), '29'),
    place_of_supply = COALESCE(NULLIF(place_of_supply, ''), COALESCE(NULLIF(state_code, ''), '29')),
    gst_treatment = COALESCE(NULLIF(gst_treatment, ''), 'regular'),
    billing_line1 = COALESCE(NULLIF(billing_line1, ''), CONCAT(COALESCE(city, 'City'), ' Office')),
    billing_country = COALESCE(NULLIF(billing_country, ''), 'IN')
WHERE org_id = '11111111-1111-1111-1111-111111111111';

UPDATE products
SET hsn_sac = COALESCE(NULLIF(hsn_sac, ''), CASE WHEN product_type = 'service' THEN '998314' ELSE '847130' END),
    gst_rate = COALESCE(gst_rate, 18)
WHERE org_id = '11111111-1111-1111-1111-111111111111';

UPDATE invoices
SET is_final_number = CASE WHEN status = 'draft' THEN 0 ELSE 1 END,
    document_type = COALESCE(NULLIF(document_type, ''), 'tax_invoice'),
    taxable_amount = COALESCE(NULLIF(taxable_amount, 0), subtotal),
    branch_code = COALESCE(NULLIF(branch_code, ''), 'HQ'),
    financial_year = COALESCE(NULLIF(financial_year, ''),
      CASE
        WHEN MONTH(invoice_date) >= 4 THEN CONCAT(DATE_FORMAT(invoice_date, '%y'), '-', DATE_FORMAT(DATE_ADD(invoice_date, INTERVAL 1 YEAR), '%y'))
        ELSE CONCAT(DATE_FORMAT(DATE_SUB(invoice_date, INTERVAL 1 YEAR), '%y'), '-', DATE_FORMAT(invoice_date, '%y'))
      END
    )
WHERE org_id = '11111111-1111-1111-1111-111111111111';

UPDATE invoice_lines il
JOIN invoices i ON i.id = il.invoice_id
SET il.taxable_amount = COALESCE(NULLIF(il.taxable_amount, 0), il.line_total),
    il.hsn_sac = COALESCE(NULLIF(il.hsn_sac, ''), '847130')
WHERE i.org_id = '11111111-1111-1111-1111-111111111111';
