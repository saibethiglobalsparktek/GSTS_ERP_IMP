-- ForgeERP PostgreSQL Schema
-- Modules: Inventory, Order Management, Invoicing, CRM (Customers, Field Service,
--          Service Requests, Asset / Installed Base, Service Contracts)

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- =============================================================================
-- SHARED / MASTER DATA
-- =============================================================================

CREATE TABLE organizations (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code          VARCHAR(32) NOT NULL UNIQUE,
  name          VARCHAR(200) NOT NULL,
  tax_id        VARCHAR(64),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id        UUID NOT NULL REFERENCES organizations(id),
  email         VARCHAR(255) NOT NULL UNIQUE,
  full_name     VARCHAR(200) NOT NULL,
  role          VARCHAR(64) NOT NULL, -- admin | sales | inventory | field_tech | finance | csr
  phone         VARCHAR(40),
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE addresses (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  line1         VARCHAR(200) NOT NULL,
  line2         VARCHAR(200),
  city          VARCHAR(100) NOT NULL,
  state         VARCHAR(100),
  postal_code   VARCHAR(20),
  country       VARCHAR(2) NOT NULL DEFAULT 'US',
  lat           NUMERIC(10,7),
  lng           NUMERIC(10,7)
);

-- =============================================================================
-- CRM: CUSTOMERS
-- =============================================================================

CREATE TABLE customers (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id        UUID NOT NULL REFERENCES organizations(id),
  customer_no   VARCHAR(32) NOT NULL,
  name          VARCHAR(200) NOT NULL,
  type          VARCHAR(32) NOT NULL DEFAULT 'business', -- business | individual
  industry      VARCHAR(100),
  status        VARCHAR(32) NOT NULL DEFAULT 'active', -- active | inactive | prospect
  email         VARCHAR(255),
  phone         VARCHAR(40),
  website       VARCHAR(255),
  billing_address_id  UUID REFERENCES addresses(id),
  shipping_address_id UUID REFERENCES addresses(id),
  account_manager_id  UUID REFERENCES users(id),
  credit_limit  NUMERIC(14,2) DEFAULT 0,
  payment_terms VARCHAR(32) DEFAULT 'Net 30',
  notes         TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (org_id, customer_no)
);

CREATE TABLE contacts (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id   UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  full_name     VARCHAR(200) NOT NULL,
  title         VARCHAR(100),
  email         VARCHAR(255),
  phone         VARCHAR(40),
  is_primary    BOOLEAN NOT NULL DEFAULT FALSE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- INVENTORY
-- =============================================================================

CREATE TABLE warehouses (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id        UUID NOT NULL REFERENCES organizations(id),
  code          VARCHAR(32) NOT NULL,
  name          VARCHAR(150) NOT NULL,
  address_id    UUID REFERENCES addresses(id),
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (org_id, code)
);

CREATE TABLE product_categories (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id        UUID NOT NULL REFERENCES organizations(id),
  parent_id     UUID REFERENCES product_categories(id),
  name          VARCHAR(150) NOT NULL,
  code          VARCHAR(32) NOT NULL,
  UNIQUE (org_id, code)
);

CREATE TABLE products (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id        UUID NOT NULL REFERENCES organizations(id),
  sku           VARCHAR(64) NOT NULL,
  name          VARCHAR(200) NOT NULL,
  description   TEXT,
  category_id   UUID REFERENCES product_categories(id),
  product_type  VARCHAR(32) NOT NULL DEFAULT 'stock', -- stock | service | kit | asset
  uom           VARCHAR(16) NOT NULL DEFAULT 'EA',
  unit_cost     NUMERIC(14,4) NOT NULL DEFAULT 0,
  list_price    NUMERIC(14,4) NOT NULL DEFAULT 0,
  reorder_point INTEGER NOT NULL DEFAULT 0,
  reorder_qty   INTEGER NOT NULL DEFAULT 0,
  is_serialized BOOLEAN NOT NULL DEFAULT FALSE,
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (org_id, sku)
);

CREATE TABLE inventory_balances (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id    UUID NOT NULL REFERENCES products(id),
  warehouse_id  UUID NOT NULL REFERENCES warehouses(id),
  qty_on_hand   NUMERIC(14,3) NOT NULL DEFAULT 0,
  qty_reserved  NUMERIC(14,3) NOT NULL DEFAULT 0,
  qty_available NUMERIC(14,3) GENERATED ALWAYS AS (qty_on_hand - qty_reserved) STORED,
  last_counted_at TIMESTAMPTZ,
  UNIQUE (product_id, warehouse_id)
);

CREATE TABLE inventory_transactions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id        UUID NOT NULL REFERENCES organizations(id),
  product_id    UUID NOT NULL REFERENCES products(id),
  warehouse_id  UUID NOT NULL REFERENCES warehouses(id),
  txn_type      VARCHAR(32) NOT NULL, -- receipt | issue | transfer | adjustment | reserve | release
  quantity      NUMERIC(14,3) NOT NULL,
  reference_type VARCHAR(32), -- order | invoice | service_request | manual
  reference_id  UUID,
  notes         TEXT,
  created_by    UUID REFERENCES users(id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_inv_txn_product ON inventory_transactions(product_id, created_at DESC);

-- =============================================================================
-- ORDER MANAGEMENT
-- =============================================================================

CREATE TABLE sales_orders (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id        UUID NOT NULL REFERENCES organizations(id),
  order_no      VARCHAR(32) NOT NULL,
  customer_id   UUID NOT NULL REFERENCES customers(id),
  status        VARCHAR(32) NOT NULL DEFAULT 'draft',
  -- draft | confirmed | picking | shipped | delivered | cancelled | closed
  order_date    DATE NOT NULL DEFAULT CURRENT_DATE,
  requested_date DATE,
  warehouse_id  UUID REFERENCES warehouses(id),
  shipping_address_id UUID REFERENCES addresses(id),
  currency      CHAR(3) NOT NULL DEFAULT 'USD',
  subtotal      NUMERIC(14,2) NOT NULL DEFAULT 0,
  tax_amount    NUMERIC(14,2) NOT NULL DEFAULT 0,
  shipping_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  total_amount  NUMERIC(14,2) NOT NULL DEFAULT 0,
  sales_rep_id  UUID REFERENCES users(id),
  notes         TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (org_id, order_no)
);

CREATE TABLE sales_order_lines (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id      UUID NOT NULL REFERENCES sales_orders(id) ON DELETE CASCADE,
  line_no       INTEGER NOT NULL,
  product_id    UUID NOT NULL REFERENCES products(id),
  description   VARCHAR(255),
  quantity      NUMERIC(14,3) NOT NULL,
  qty_shipped   NUMERIC(14,3) NOT NULL DEFAULT 0,
  unit_price    NUMERIC(14,4) NOT NULL,
  discount_pct  NUMERIC(5,2) NOT NULL DEFAULT 0,
  line_total    NUMERIC(14,2) NOT NULL,
  UNIQUE (order_id, line_no)
);

-- =============================================================================
-- INVOICING
-- =============================================================================

CREATE TABLE invoices (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id        UUID NOT NULL REFERENCES organizations(id),
  invoice_no    VARCHAR(32) NOT NULL,
  customer_id   UUID NOT NULL REFERENCES customers(id),
  order_id      UUID REFERENCES sales_orders(id),
  service_request_id UUID, -- FK added after service_requests
  status        VARCHAR(32) NOT NULL DEFAULT 'draft',
  -- draft | sent | partial | paid | void | overdue
  invoice_date  DATE NOT NULL DEFAULT CURRENT_DATE,
  due_date      DATE NOT NULL,
  currency      CHAR(3) NOT NULL DEFAULT 'USD',
  subtotal      NUMERIC(14,2) NOT NULL DEFAULT 0,
  tax_amount    NUMERIC(14,2) NOT NULL DEFAULT 0,
  total_amount  NUMERIC(14,2) NOT NULL DEFAULT 0,
  amount_paid   NUMERIC(14,2) NOT NULL DEFAULT 0,
  balance_due   NUMERIC(14,2) GENERATED ALWAYS AS (total_amount - amount_paid) STORED,
  notes         TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (org_id, invoice_no)
);

CREATE TABLE invoice_lines (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id    UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  line_no       INTEGER NOT NULL,
  product_id    UUID REFERENCES products(id),
  description   VARCHAR(255) NOT NULL,
  quantity      NUMERIC(14,3) NOT NULL,
  unit_price    NUMERIC(14,4) NOT NULL,
  tax_rate      NUMERIC(5,2) NOT NULL DEFAULT 0,
  line_total    NUMERIC(14,2) NOT NULL,
  UNIQUE (invoice_id, line_no)
);

CREATE TABLE payments (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id        UUID NOT NULL REFERENCES organizations(id),
  invoice_id    UUID NOT NULL REFERENCES invoices(id),
  payment_no    VARCHAR(32) NOT NULL,
  payment_date  DATE NOT NULL DEFAULT CURRENT_DATE,
  amount        NUMERIC(14,2) NOT NULL,
  method        VARCHAR(32) NOT NULL, -- ach | card | check | wire | cash
  reference     VARCHAR(100),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (org_id, payment_no)
);

-- =============================================================================
-- CRM: ASSETS & INSTALLED BASE
-- =============================================================================

CREATE TABLE assets (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id        UUID NOT NULL REFERENCES organizations(id),
  asset_tag     VARCHAR(64) NOT NULL,
  serial_number VARCHAR(100),
  product_id    UUID REFERENCES products(id),
  customer_id   UUID NOT NULL REFERENCES customers(id),
  name          VARCHAR(200) NOT NULL,
  status        VARCHAR(32) NOT NULL DEFAULT 'installed',
  -- installed | in_service | under_repair | decommissioned | spare
  install_date  DATE,
  warranty_end  DATE,
  location_name VARCHAR(200),
  address_id    UUID REFERENCES addresses(id),
  parent_asset_id UUID REFERENCES assets(id),
  notes         TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (org_id, asset_tag)
);

CREATE TABLE installed_base (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id        UUID NOT NULL REFERENCES organizations(id),
  customer_id   UUID NOT NULL REFERENCES customers(id),
  asset_id      UUID NOT NULL REFERENCES assets(id),
  site_name     VARCHAR(200),
  installed_qty NUMERIC(14,3) NOT NULL DEFAULT 1,
  last_service_date DATE,
  next_service_date DATE,
  health_status VARCHAR(32) NOT NULL DEFAULT 'healthy', -- healthy | warning | critical
  UNIQUE (asset_id)
);

-- =============================================================================
-- CRM: SERVICE CONTRACTS
-- =============================================================================

CREATE TABLE service_contracts (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id        UUID NOT NULL REFERENCES organizations(id),
  contract_no   VARCHAR(32) NOT NULL,
  customer_id   UUID NOT NULL REFERENCES customers(id),
  name          VARCHAR(200) NOT NULL,
  contract_type VARCHAR(32) NOT NULL, -- warranty | maintenance | support | sla
  status        VARCHAR(32) NOT NULL DEFAULT 'draft',
  -- draft | active | expired | cancelled | renewed
  start_date    DATE NOT NULL,
  end_date      DATE NOT NULL,
  sla_response_hours INTEGER,
  sla_resolve_hours  INTEGER,
  coverage      VARCHAR(64), -- 8x5 | 24x7 | next_business_day
  annual_value  NUMERIC(14,2) NOT NULL DEFAULT 0,
  billing_frequency VARCHAR(32) DEFAULT 'annual', -- monthly | quarterly | annual
  notes         TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (org_id, contract_no)
);

CREATE TABLE service_contract_assets (
  contract_id   UUID NOT NULL REFERENCES service_contracts(id) ON DELETE CASCADE,
  asset_id      UUID NOT NULL REFERENCES assets(id),
  PRIMARY KEY (contract_id, asset_id)
);

CREATE TABLE service_contract_entitlements (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id   UUID NOT NULL REFERENCES service_contracts(id) ON DELETE CASCADE,
  entitlement   VARCHAR(100) NOT NULL, -- parts | labor | remote_support | onsite | software_updates
  included_qty  INTEGER,
  used_qty      INTEGER NOT NULL DEFAULT 0,
  notes         TEXT
);

-- =============================================================================
-- CRM: SERVICE REQUESTS & FIELD SERVICES
-- =============================================================================

CREATE TABLE service_requests (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id        UUID NOT NULL REFERENCES organizations(id),
  request_no    VARCHAR(32) NOT NULL,
  customer_id   UUID NOT NULL REFERENCES customers(id),
  asset_id      UUID REFERENCES assets(id),
  contract_id   UUID REFERENCES service_contracts(id),
  contact_id    UUID REFERENCES contacts(id),
  priority      VARCHAR(16) NOT NULL DEFAULT 'medium', -- low | medium | high | critical
  status        VARCHAR(32) NOT NULL DEFAULT 'open',
  -- open | assigned | in_progress | on_hold | resolved | closed | cancelled
  request_type  VARCHAR(32) NOT NULL, -- break_fix | preventive | install | inspection | consulting
  subject       VARCHAR(255) NOT NULL,
  description   TEXT,
  reported_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  due_at        TIMESTAMPTZ,
  resolved_at   TIMESTAMPTZ,
  created_by    UUID REFERENCES users(id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (org_id, request_no)
);

ALTER TABLE invoices
  ADD CONSTRAINT fk_invoices_service_request
  FOREIGN KEY (service_request_id) REFERENCES service_requests(id);

CREATE TABLE field_technicians (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID NOT NULL UNIQUE REFERENCES users(id),
  employee_no   VARCHAR(32),
  skills        TEXT[], -- e.g. {'HVAC','electrical','networking'}
  home_region   VARCHAR(100),
  is_available  BOOLEAN NOT NULL DEFAULT TRUE,
  current_lat   NUMERIC(10,7),
  current_lng   NUMERIC(10,7)
);

CREATE TABLE field_service_work_orders (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id        UUID NOT NULL REFERENCES organizations(id),
  work_order_no VARCHAR(32) NOT NULL,
  service_request_id UUID NOT NULL REFERENCES service_requests(id),
  technician_id UUID REFERENCES field_technicians(id),
  status        VARCHAR(32) NOT NULL DEFAULT 'scheduled',
  -- scheduled | en_route | on_site | completed | cancelled
  scheduled_start TIMESTAMPTZ,
  scheduled_end   TIMESTAMPTZ,
  actual_start    TIMESTAMPTZ,
  actual_end      TIMESTAMPTZ,
  site_address_id UUID REFERENCES addresses(id),
  travel_notes  TEXT,
  work_summary  TEXT,
  parts_used_notes TEXT,
  customer_signoff BOOLEAN DEFAULT FALSE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (org_id, work_order_no)
);

CREATE TABLE work_order_parts (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_order_id UUID NOT NULL REFERENCES field_service_work_orders(id) ON DELETE CASCADE,
  product_id    UUID NOT NULL REFERENCES products(id),
  quantity      NUMERIC(14,3) NOT NULL,
  warehouse_id  UUID REFERENCES warehouses(id)
);

CREATE TABLE service_request_notes (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  service_request_id UUID NOT NULL REFERENCES service_requests(id) ON DELETE CASCADE,
  author_id     UUID REFERENCES users(id),
  note          TEXT NOT NULL,
  is_internal   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- INDEXES
-- =============================================================================

CREATE INDEX idx_customers_org_status ON customers(org_id, status);
CREATE INDEX idx_products_org_sku ON products(org_id, sku);
CREATE INDEX idx_orders_customer ON sales_orders(customer_id, order_date DESC);
CREATE INDEX idx_invoices_customer ON invoices(customer_id, invoice_date DESC);
CREATE INDEX idx_invoices_status ON invoices(org_id, status);
CREATE INDEX idx_assets_customer ON assets(customer_id);
CREATE INDEX idx_sr_status ON service_requests(org_id, status, priority);
CREATE INDEX idx_wo_tech_schedule ON field_service_work_orders(technician_id, scheduled_start);
CREATE INDEX idx_contracts_customer ON service_contracts(customer_id, status);
