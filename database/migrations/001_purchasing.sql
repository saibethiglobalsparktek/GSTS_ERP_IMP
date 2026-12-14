CREATE TABLE IF NOT EXISTS vendors (
  id CHAR(36) PRIMARY KEY,
  org_id CHAR(36) NOT NULL,
  vendor_no VARCHAR(32) NOT NULL,
  name VARCHAR(200) NOT NULL,
  email VARCHAR(255) NULL,
  phone VARCHAR(40) NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'active',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_vendors_org_no (org_id, vendor_no),
  CONSTRAINT fk_vendors_org FOREIGN KEY (org_id) REFERENCES organizations(id)
);

CREATE TABLE IF NOT EXISTS purchase_orders (
  id CHAR(36) PRIMARY KEY,
  org_id CHAR(36) NOT NULL,
  po_no VARCHAR(32) NOT NULL,
  vendor_id CHAR(36) NOT NULL,
  warehouse_code VARCHAR(32) NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'draft',
  order_date DATE NOT NULL,
  expected_date DATE NULL,
  subtotal DECIMAL(14,2) NOT NULL DEFAULT 0,
  notes TEXT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_po_org_no (org_id, po_no),
  CONSTRAINT fk_po_org FOREIGN KEY (org_id) REFERENCES organizations(id),
  CONSTRAINT fk_po_vendor FOREIGN KEY (vendor_id) REFERENCES vendors(id)
);

CREATE TABLE IF NOT EXISTS purchase_order_lines (
  id CHAR(36) PRIMARY KEY,
  purchase_order_id CHAR(36) NOT NULL,
  line_no INT NOT NULL,
  product_id CHAR(36) NOT NULL,
  quantity DECIMAL(14,3) NOT NULL,
  qty_received DECIMAL(14,3) NOT NULL DEFAULT 0,
  unit_cost DECIMAL(14,4) NOT NULL,
  line_total DECIMAL(14,2) NOT NULL,
  UNIQUE KEY uq_po_line (purchase_order_id, line_no),
  CONSTRAINT fk_pol_po FOREIGN KEY (purchase_order_id) REFERENCES purchase_orders(id) ON DELETE CASCADE,
  CONSTRAINT fk_pol_product FOREIGN KEY (product_id) REFERENCES products(id)
);

