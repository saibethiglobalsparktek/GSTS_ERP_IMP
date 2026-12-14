-- ForgeERP MySQL Schema
-- Modules: Inventory, Order Management, Invoicing, CRM

CREATE DATABASE IF NOT EXISTS forge_erp CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE forge_erp;

SET FOREIGN_KEY_CHECKS = 0;

DROP TABLE IF EXISTS lead_activities;
DROP TABLE IF EXISTS lead_assignment_history;
DROP TABLE IF EXISTS leads;
DROP TABLE IF EXISTS audit_log;
DROP TABLE IF EXISTS vendor_payments;
DROP TABLE IF EXISTS vendor_invoice_lines;
DROP TABLE IF EXISTS vendor_invoices;
DROP TABLE IF EXISTS purchase_order_lines;
DROP TABLE IF EXISTS purchase_orders;
DROP TABLE IF EXISTS vendors;
DROP TABLE IF EXISTS work_order_parts;
DROP TABLE IF EXISTS service_request_notes;
DROP TABLE IF EXISTS field_service_work_orders;
DROP TABLE IF EXISTS field_technicians;
DROP TABLE IF EXISTS service_requests;
DROP TABLE IF EXISTS service_contract_entitlements;
DROP TABLE IF EXISTS service_contract_assets;
DROP TABLE IF EXISTS service_contracts;
DROP TABLE IF EXISTS installed_base;
DROP TABLE IF EXISTS assets;
DROP TABLE IF EXISTS payments;
DROP TABLE IF EXISTS invoice_lines;
DROP TABLE IF EXISTS invoices;
DROP TABLE IF EXISTS sales_order_lines;
DROP TABLE IF EXISTS sales_orders;
DROP TABLE IF EXISTS inventory_transactions;
DROP TABLE IF EXISTS inventory_balances;
DROP TABLE IF EXISTS products;
DROP TABLE IF EXISTS product_categories;
DROP TABLE IF EXISTS warehouses;
DROP TABLE IF EXISTS contacts;
DROP TABLE IF EXISTS customers;
DROP TABLE IF EXISTS addresses;
DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS organizations;
DROP TABLE IF EXISTS schema_migrations;

SET FOREIGN_KEY_CHECKS = 1;

CREATE TABLE organizations (
  id            CHAR(36) PRIMARY KEY,
  code          VARCHAR(32) NOT NULL UNIQUE,
  name          VARCHAR(200) NOT NULL,
  tax_id        VARCHAR(64) NULL,
  created_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
);

CREATE TABLE users (
  id            CHAR(36) PRIMARY KEY,
  org_id        CHAR(36) NOT NULL,
  email         VARCHAR(255) NOT NULL UNIQUE,
  full_name     VARCHAR(200) NOT NULL,
  role          VARCHAR(64) NOT NULL,
  phone         VARCHAR(40) NULL,
  is_active     TINYINT(1) NOT NULL DEFAULT 1,
  created_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_users_org FOREIGN KEY (org_id) REFERENCES organizations(id)
);

CREATE TABLE addresses (
  id            CHAR(36) PRIMARY KEY,
  line1         VARCHAR(200) NOT NULL,
  line2         VARCHAR(200) NULL,
  city          VARCHAR(100) NOT NULL,
  state         VARCHAR(100) NULL,
  postal_code   VARCHAR(20) NULL,
  country       CHAR(2) NOT NULL DEFAULT 'US',
  lat           DECIMAL(10,7) NULL,
  lng           DECIMAL(10,7) NULL
);

CREATE TABLE customers (
  id            CHAR(36) PRIMARY KEY,
  org_id        CHAR(36) NOT NULL,
  customer_no   VARCHAR(32) NOT NULL,
  name          VARCHAR(200) NOT NULL,
  type          VARCHAR(32) NOT NULL DEFAULT 'business',
  industry      VARCHAR(100) NULL,
  status        VARCHAR(32) NOT NULL DEFAULT 'active',
  email         VARCHAR(255) NULL,
  phone         VARCHAR(40) NULL,
  website       VARCHAR(255) NULL,
  billing_address_id  CHAR(36) NULL,
  shipping_address_id CHAR(36) NULL,
  account_manager_id  CHAR(36) NULL,
  credit_limit  DECIMAL(14,2) DEFAULT 0,
  payment_terms VARCHAR(32) DEFAULT 'Net 30',
  city          VARCHAR(100) NULL,
  state         VARCHAR(100) NULL,
  open_orders   INT NOT NULL DEFAULT 0,
  lifetime_value DECIMAL(14,2) NOT NULL DEFAULT 0,
  notes         TEXT NULL,
  created_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_customers_org_no (org_id, customer_no),
  CONSTRAINT fk_customers_org FOREIGN KEY (org_id) REFERENCES organizations(id),
  CONSTRAINT fk_customers_billing FOREIGN KEY (billing_address_id) REFERENCES addresses(id),
  CONSTRAINT fk_customers_shipping FOREIGN KEY (shipping_address_id) REFERENCES addresses(id),
  CONSTRAINT fk_customers_manager FOREIGN KEY (account_manager_id) REFERENCES users(id)
);

CREATE TABLE contacts (
  id            CHAR(36) PRIMARY KEY,
  customer_id   CHAR(36) NOT NULL,
  full_name     VARCHAR(200) NOT NULL,
  title         VARCHAR(100) NULL,
  email         VARCHAR(255) NULL,
  phone         VARCHAR(40) NULL,
  is_primary    TINYINT(1) NOT NULL DEFAULT 0,
  created_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_contacts_customer FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE
);

CREATE TABLE warehouses (
  id            CHAR(36) PRIMARY KEY,
  org_id        CHAR(36) NOT NULL,
  code          VARCHAR(32) NOT NULL,
  name          VARCHAR(150) NOT NULL,
  address_id    CHAR(36) NULL,
  is_active     TINYINT(1) NOT NULL DEFAULT 1,
  UNIQUE KEY uq_warehouses_org_code (org_id, code),
  CONSTRAINT fk_warehouses_org FOREIGN KEY (org_id) REFERENCES organizations(id),
  CONSTRAINT fk_warehouses_address FOREIGN KEY (address_id) REFERENCES addresses(id)
);

CREATE TABLE product_categories (
  id            CHAR(36) PRIMARY KEY,
  org_id        CHAR(36) NOT NULL,
  parent_id     CHAR(36) NULL,
  name          VARCHAR(150) NOT NULL,
  code          VARCHAR(32) NOT NULL,
  UNIQUE KEY uq_categories_org_code (org_id, code),
  CONSTRAINT fk_categories_org FOREIGN KEY (org_id) REFERENCES organizations(id),
  CONSTRAINT fk_categories_parent FOREIGN KEY (parent_id) REFERENCES product_categories(id)
);

CREATE TABLE products (
  id            CHAR(36) PRIMARY KEY,
  org_id        CHAR(36) NOT NULL,
  sku           VARCHAR(64) NOT NULL,
  name          VARCHAR(200) NOT NULL,
  description   TEXT NULL,
  category_id   CHAR(36) NULL,
  category_name VARCHAR(150) NULL,
  product_type  VARCHAR(32) NOT NULL DEFAULT 'stock',
  uom           VARCHAR(16) NOT NULL DEFAULT 'EA',
  unit_cost     DECIMAL(14,4) NOT NULL DEFAULT 0,
  list_price    DECIMAL(14,4) NOT NULL DEFAULT 0,
  reorder_point INT NOT NULL DEFAULT 0,
  reorder_qty   INT NOT NULL DEFAULT 0,
  qty_on_hand   DECIMAL(14,3) NOT NULL DEFAULT 0,
  qty_reserved  DECIMAL(14,3) NOT NULL DEFAULT 0,
  warehouse_code VARCHAR(32) NULL,
  is_serialized TINYINT(1) NOT NULL DEFAULT 0,
  is_active     TINYINT(1) NOT NULL DEFAULT 1,
  created_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_products_org_sku (org_id, sku),
  CONSTRAINT fk_products_org FOREIGN KEY (org_id) REFERENCES organizations(id),
  CONSTRAINT fk_products_category FOREIGN KEY (category_id) REFERENCES product_categories(id)
);

CREATE TABLE inventory_balances (
  id            CHAR(36) PRIMARY KEY,
  product_id    CHAR(36) NOT NULL,
  warehouse_id  CHAR(36) NOT NULL,
  qty_on_hand   DECIMAL(14,3) NOT NULL DEFAULT 0,
  qty_reserved  DECIMAL(14,3) NOT NULL DEFAULT 0,
  last_counted_at DATETIME(3) NULL,
  UNIQUE KEY uq_balance_product_wh (product_id, warehouse_id),
  CONSTRAINT fk_balance_product FOREIGN KEY (product_id) REFERENCES products(id),
  CONSTRAINT fk_balance_warehouse FOREIGN KEY (warehouse_id) REFERENCES warehouses(id)
);

CREATE TABLE inventory_transactions (
  id            CHAR(36) PRIMARY KEY,
  org_id        CHAR(36) NOT NULL,
  product_id    CHAR(36) NOT NULL,
  warehouse_id  CHAR(36) NOT NULL,
  txn_type      VARCHAR(32) NOT NULL,
  quantity      DECIMAL(14,3) NOT NULL,
  reference_type VARCHAR(32) NULL,
  reference_id  CHAR(36) NULL,
  notes         TEXT NULL,
  created_by    CHAR(36) NULL,
  created_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_inv_txn_org FOREIGN KEY (org_id) REFERENCES organizations(id),
  CONSTRAINT fk_inv_txn_product FOREIGN KEY (product_id) REFERENCES products(id),
  CONSTRAINT fk_inv_txn_warehouse FOREIGN KEY (warehouse_id) REFERENCES warehouses(id)
);

CREATE TABLE sales_orders (
  id            CHAR(36) PRIMARY KEY,
  org_id        CHAR(36) NOT NULL,
  order_no      VARCHAR(32) NOT NULL,
  customer_id   CHAR(36) NOT NULL,
  status        VARCHAR(32) NOT NULL DEFAULT 'draft',
  order_date    DATE NOT NULL,
  requested_date DATE NULL,
  warehouse_code VARCHAR(32) NULL,
  currency      CHAR(3) NOT NULL DEFAULT 'USD',
  subtotal      DECIMAL(14,2) NOT NULL DEFAULT 0,
  tax_amount    DECIMAL(14,2) NOT NULL DEFAULT 0,
  shipping_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
  total_amount  DECIMAL(14,2) NOT NULL DEFAULT 0,
  sales_rep     VARCHAR(200) NULL,
  line_count    INT NOT NULL DEFAULT 0,
  notes         TEXT NULL,
  created_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_orders_org_no (org_id, order_no),
  CONSTRAINT fk_orders_org FOREIGN KEY (org_id) REFERENCES organizations(id),
  CONSTRAINT fk_orders_customer FOREIGN KEY (customer_id) REFERENCES customers(id)
);

CREATE TABLE sales_order_lines (
  id            CHAR(36) PRIMARY KEY,
  order_id      CHAR(36) NOT NULL,
  line_no       INT NOT NULL,
  product_id    CHAR(36) NULL,
  sku           VARCHAR(64) NULL,
  product_name  VARCHAR(200) NULL,
  description   VARCHAR(255) NULL,
  quantity      DECIMAL(14,3) NOT NULL,
  qty_shipped   DECIMAL(14,3) NOT NULL DEFAULT 0,
  unit_price    DECIMAL(14,4) NOT NULL,
  discount_pct  DECIMAL(5,2) NOT NULL DEFAULT 0,
  line_total    DECIMAL(14,2) NOT NULL,
  UNIQUE KEY uq_order_line (order_id, line_no),
  CONSTRAINT fk_order_lines_order FOREIGN KEY (order_id) REFERENCES sales_orders(id) ON DELETE CASCADE,
  CONSTRAINT fk_order_lines_product FOREIGN KEY (product_id) REFERENCES products(id)
);

CREATE TABLE invoices (
  id            CHAR(36) PRIMARY KEY,
  org_id        CHAR(36) NOT NULL,
  invoice_no    VARCHAR(32) NOT NULL,
  customer_id   CHAR(36) NOT NULL,
  order_id      CHAR(36) NULL,
  order_no      VARCHAR(32) NULL,
  service_request_id CHAR(36) NULL,
  status        VARCHAR(32) NOT NULL DEFAULT 'draft',
  invoice_date  DATE NOT NULL,
  due_date      DATE NOT NULL,
  currency      CHAR(3) NOT NULL DEFAULT 'USD',
  subtotal      DECIMAL(14,2) NOT NULL DEFAULT 0,
  tax_amount    DECIMAL(14,2) NOT NULL DEFAULT 0,
  total_amount  DECIMAL(14,2) NOT NULL DEFAULT 0,
  amount_paid   DECIMAL(14,2) NOT NULL DEFAULT 0,
  notes         TEXT NULL,
  created_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_invoices_org_no (org_id, invoice_no),
  CONSTRAINT fk_invoices_org FOREIGN KEY (org_id) REFERENCES organizations(id),
  CONSTRAINT fk_invoices_customer FOREIGN KEY (customer_id) REFERENCES customers(id),
  CONSTRAINT fk_invoices_order FOREIGN KEY (order_id) REFERENCES sales_orders(id)
);

CREATE TABLE invoice_lines (
  id            CHAR(36) PRIMARY KEY,
  invoice_id    CHAR(36) NOT NULL,
  line_no       INT NOT NULL,
  product_id    CHAR(36) NULL,
  description   VARCHAR(255) NOT NULL,
  quantity      DECIMAL(14,3) NOT NULL,
  unit_price    DECIMAL(14,4) NOT NULL,
  tax_rate      DECIMAL(5,2) NOT NULL DEFAULT 0,
  line_total    DECIMAL(14,2) NOT NULL,
  UNIQUE KEY uq_invoice_line (invoice_id, line_no),
  CONSTRAINT fk_invoice_lines_invoice FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE
);

CREATE TABLE payments (
  id            CHAR(36) PRIMARY KEY,
  org_id        CHAR(36) NOT NULL,
  invoice_id    CHAR(36) NOT NULL,
  payment_no    VARCHAR(32) NOT NULL,
  payment_date  DATE NOT NULL,
  amount        DECIMAL(14,2) NOT NULL,
  method        VARCHAR(32) NOT NULL,
  reference     VARCHAR(100) NULL,
  created_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_payments_org_no (org_id, payment_no),
  CONSTRAINT fk_payments_org FOREIGN KEY (org_id) REFERENCES organizations(id),
  CONSTRAINT fk_payments_invoice FOREIGN KEY (invoice_id) REFERENCES invoices(id)
);

CREATE TABLE assets (
  id            CHAR(36) PRIMARY KEY,
  org_id        CHAR(36) NOT NULL,
  asset_tag     VARCHAR(64) NOT NULL,
  serial_number VARCHAR(100) NULL,
  product_id    CHAR(36) NULL,
  product_name  VARCHAR(200) NULL,
  customer_id   CHAR(36) NOT NULL,
  name          VARCHAR(200) NOT NULL,
  status        VARCHAR(32) NOT NULL DEFAULT 'installed',
  install_date  DATE NULL,
  warranty_end  DATE NULL,
  location_name VARCHAR(200) NULL,
  health_status VARCHAR(32) NOT NULL DEFAULT 'healthy',
  contract_no   VARCHAR(32) NULL,
  parent_asset_id CHAR(36) NULL,
  notes         TEXT NULL,
  created_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_assets_org_tag (org_id, asset_tag),
  CONSTRAINT fk_assets_org FOREIGN KEY (org_id) REFERENCES organizations(id),
  CONSTRAINT fk_assets_customer FOREIGN KEY (customer_id) REFERENCES customers(id),
  CONSTRAINT fk_assets_product FOREIGN KEY (product_id) REFERENCES products(id),
  CONSTRAINT fk_assets_parent FOREIGN KEY (parent_asset_id) REFERENCES assets(id)
);

CREATE TABLE installed_base (
  id            CHAR(36) PRIMARY KEY,
  org_id        CHAR(36) NOT NULL,
  customer_id   CHAR(36) NOT NULL,
  asset_id      CHAR(36) NOT NULL UNIQUE,
  site_name     VARCHAR(200) NULL,
  installed_qty DECIMAL(14,3) NOT NULL DEFAULT 1,
  last_service_date DATE NULL,
  next_service_date DATE NULL,
  health_status VARCHAR(32) NOT NULL DEFAULT 'healthy',
  CONSTRAINT fk_ib_org FOREIGN KEY (org_id) REFERENCES organizations(id),
  CONSTRAINT fk_ib_customer FOREIGN KEY (customer_id) REFERENCES customers(id),
  CONSTRAINT fk_ib_asset FOREIGN KEY (asset_id) REFERENCES assets(id)
);

CREATE TABLE service_contracts (
  id            CHAR(36) PRIMARY KEY,
  org_id        CHAR(36) NOT NULL,
  contract_no   VARCHAR(32) NOT NULL,
  customer_id   CHAR(36) NOT NULL,
  name          VARCHAR(200) NOT NULL,
  contract_type VARCHAR(32) NOT NULL,
  status        VARCHAR(32) NOT NULL DEFAULT 'draft',
  start_date    DATE NOT NULL,
  end_date      DATE NOT NULL,
  sla_response_hours INT NULL,
  sla_resolve_hours  INT NULL,
  coverage      VARCHAR(64) NULL,
  annual_value  DECIMAL(14,2) NOT NULL DEFAULT 0,
  billing_frequency VARCHAR(32) DEFAULT 'annual',
  asset_count   INT NOT NULL DEFAULT 0,
  notes         TEXT NULL,
  created_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_contracts_org_no (org_id, contract_no),
  CONSTRAINT fk_contracts_org FOREIGN KEY (org_id) REFERENCES organizations(id),
  CONSTRAINT fk_contracts_customer FOREIGN KEY (customer_id) REFERENCES customers(id)
);

CREATE TABLE service_contract_assets (
  contract_id   CHAR(36) NOT NULL,
  asset_id      CHAR(36) NOT NULL,
  PRIMARY KEY (contract_id, asset_id),
  CONSTRAINT fk_sca_contract FOREIGN KEY (contract_id) REFERENCES service_contracts(id) ON DELETE CASCADE,
  CONSTRAINT fk_sca_asset FOREIGN KEY (asset_id) REFERENCES assets(id)
);

CREATE TABLE service_contract_entitlements (
  id            CHAR(36) PRIMARY KEY,
  contract_id   CHAR(36) NOT NULL,
  entitlement   VARCHAR(100) NOT NULL,
  included_qty  INT NULL,
  used_qty      INT NOT NULL DEFAULT 0,
  notes         TEXT NULL,
  CONSTRAINT fk_sce_contract FOREIGN KEY (contract_id) REFERENCES service_contracts(id) ON DELETE CASCADE
);

CREATE TABLE service_requests (
  id            CHAR(36) PRIMARY KEY,
  org_id        CHAR(36) NOT NULL,
  request_no    VARCHAR(32) NOT NULL,
  customer_id   CHAR(36) NOT NULL,
  asset_id      CHAR(36) NULL,
  asset_tag     VARCHAR(64) NULL,
  contract_id   CHAR(36) NULL,
  contract_no   VARCHAR(32) NULL,
  contact_id    CHAR(36) NULL,
  priority      VARCHAR(16) NOT NULL DEFAULT 'medium',
  status        VARCHAR(32) NOT NULL DEFAULT 'open',
  request_type  VARCHAR(32) NOT NULL,
  subject       VARCHAR(255) NOT NULL,
  description   TEXT NULL,
  reported_at   DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  due_at        DATETIME(3) NULL,
  resolved_at   DATETIME(3) NULL,
  assignee      VARCHAR(200) NULL,
  created_by    CHAR(36) NULL,
  created_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_sr_org_no (org_id, request_no),
  CONSTRAINT fk_sr_org FOREIGN KEY (org_id) REFERENCES organizations(id),
  CONSTRAINT fk_sr_customer FOREIGN KEY (customer_id) REFERENCES customers(id),
  CONSTRAINT fk_sr_asset FOREIGN KEY (asset_id) REFERENCES assets(id),
  CONSTRAINT fk_sr_contract FOREIGN KEY (contract_id) REFERENCES service_contracts(id)
);

CREATE TABLE field_technicians (
  id            CHAR(36) PRIMARY KEY,
  user_id       CHAR(36) NOT NULL UNIQUE,
  employee_no   VARCHAR(32) NULL,
  skills_json   JSON NULL,
  home_region   VARCHAR(100) NULL,
  is_available  TINYINT(1) NOT NULL DEFAULT 1,
  full_name     VARCHAR(200) NOT NULL,
  CONSTRAINT fk_tech_user FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE field_service_work_orders (
  id            CHAR(36) PRIMARY KEY,
  org_id        CHAR(36) NOT NULL,
  work_order_no VARCHAR(32) NOT NULL,
  service_request_id CHAR(36) NOT NULL,
  request_no    VARCHAR(32) NULL,
  technician_id CHAR(36) NULL,
  technician_name VARCHAR(200) NULL,
  customer_name VARCHAR(200) NULL,
  status        VARCHAR(32) NOT NULL DEFAULT 'scheduled',
  priority      VARCHAR(16) NOT NULL DEFAULT 'medium',
  scheduled_start DATETIME(3) NULL,
  scheduled_end   DATETIME(3) NULL,
  actual_start    DATETIME(3) NULL,
  actual_end      DATETIME(3) NULL,
  site_name     VARCHAR(200) NULL,
  travel_notes  TEXT NULL,
  work_summary  TEXT NULL,
  parts_used_notes TEXT NULL,
  customer_signoff TINYINT(1) DEFAULT 0,
  created_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_wo_org_no (org_id, work_order_no),
  CONSTRAINT fk_wo_org FOREIGN KEY (org_id) REFERENCES organizations(id),
  CONSTRAINT fk_wo_request FOREIGN KEY (service_request_id) REFERENCES service_requests(id),
  CONSTRAINT fk_wo_tech FOREIGN KEY (technician_id) REFERENCES field_technicians(id)
);

CREATE TABLE work_order_parts (
  id            CHAR(36) PRIMARY KEY,
  work_order_id CHAR(36) NOT NULL,
  product_id    CHAR(36) NOT NULL,
  quantity      DECIMAL(14,3) NOT NULL,
  warehouse_id  CHAR(36) NULL,
  CONSTRAINT fk_wop_wo FOREIGN KEY (work_order_id) REFERENCES field_service_work_orders(id) ON DELETE CASCADE,
  CONSTRAINT fk_wop_product FOREIGN KEY (product_id) REFERENCES products(id)
);

CREATE TABLE service_request_notes (
  id            CHAR(36) PRIMARY KEY,
  service_request_id CHAR(36) NOT NULL,
  author_id     CHAR(36) NULL,
  note          TEXT NOT NULL,
  is_internal   TINYINT(1) NOT NULL DEFAULT 1,
  created_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_srn_request FOREIGN KEY (service_request_id) REFERENCES service_requests(id) ON DELETE CASCADE
);

CREATE INDEX idx_customers_status ON customers(org_id, status);
CREATE INDEX idx_products_sku ON products(org_id, sku);
CREATE INDEX idx_orders_customer ON sales_orders(customer_id, order_date);
CREATE INDEX idx_invoices_customer ON invoices(customer_id, invoice_date);
CREATE INDEX idx_invoices_status ON invoices(org_id, status);
CREATE INDEX idx_assets_customer ON assets(customer_id);
CREATE INDEX idx_sr_status ON service_requests(org_id, status, priority);
CREATE INDEX idx_wo_schedule ON field_service_work_orders(technician_id, scheduled_start);
CREATE INDEX idx_contracts_customer ON service_contracts(customer_id, status);
