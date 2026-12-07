CREATE TABLE IF NOT EXISTS vendor_invoices (
  id CHAR(36) PRIMARY KEY,
  org_id CHAR(36) NOT NULL,
  vendor_id CHAR(36) NOT NULL,
  purchase_order_id CHAR(36) NOT NULL,
  vendor_invoice_no VARCHAR(64) NOT NULL,
  invoice_date DATE NOT NULL,
  due_date DATE NOT NULL,
  subtotal DECIMAL(14,2) NOT NULL,
  amount_paid DECIMAL(14,2) NOT NULL DEFAULT 0,
  status VARCHAR(24) NOT NULL DEFAULT 'matched',
  created_by CHAR(36) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_vendor_invoice_number (org_id,vendor_id,vendor_invoice_no),
  CONSTRAINT fk_vi_org FOREIGN KEY (org_id) REFERENCES organizations(id),
  CONSTRAINT fk_vi_vendor FOREIGN KEY (vendor_id) REFERENCES vendors(id),
  CONSTRAINT fk_vi_po FOREIGN KEY (purchase_order_id) REFERENCES purchase_orders(id),
  CONSTRAINT fk_vi_user FOREIGN KEY (created_by) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS vendor_invoice_lines (
  id CHAR(36) PRIMARY KEY,
  vendor_invoice_id CHAR(36) NOT NULL,
  purchase_order_line_id CHAR(36) NOT NULL,
  quantity DECIMAL(14,3) NOT NULL,
  unit_cost DECIMAL(14,4) NOT NULL,
  line_total DECIMAL(14,2) NOT NULL,
  UNIQUE KEY uq_vendor_invoice_po_line (vendor_invoice_id,purchase_order_line_id),
  CONSTRAINT fk_vil_invoice FOREIGN KEY (vendor_invoice_id) REFERENCES vendor_invoices(id) ON DELETE CASCADE,
  CONSTRAINT fk_vil_po_line FOREIGN KEY (purchase_order_line_id) REFERENCES purchase_order_lines(id)
);

CREATE TABLE IF NOT EXISTS vendor_payments (
  id CHAR(36) PRIMARY KEY,
  vendor_invoice_id CHAR(36) NOT NULL,
  amount DECIMAL(14,2) NOT NULL,
  method VARCHAR(32) NOT NULL,
  reference VARCHAR(120) NULL,
  paid_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  created_by CHAR(36) NOT NULL,
  CONSTRAINT fk_vp_invoice FOREIGN KEY (vendor_invoice_id) REFERENCES vendor_invoices(id),
  CONSTRAINT fk_vp_user FOREIGN KEY (created_by) REFERENCES users(id)
);

UPDATE purchase_orders po
JOIN users admin_user ON admin_user.role='admin'
SET po.approved_by=COALESCE(po.approved_by,po.created_by,admin_user.id),
    po.approved_at=COALESCE(po.approved_at,po.created_at)
WHERE po.status IN ('ordered','partially_received','received') AND po.approved_by IS NULL;
