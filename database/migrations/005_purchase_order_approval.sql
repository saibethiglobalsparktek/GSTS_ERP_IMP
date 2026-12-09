ALTER TABLE purchase_orders
  ADD COLUMN created_by CHAR(36) NULL,
  ADD COLUMN approved_by CHAR(36) NULL,
  ADD COLUMN approved_at DATETIME(3) NULL,
  ADD COLUMN rejected_by CHAR(36) NULL,
  ADD COLUMN rejected_at DATETIME(3) NULL,
  ADD COLUMN approval_note VARCHAR(1000) NULL;

ALTER TABLE purchase_orders
  ADD CONSTRAINT fk_po_created_by FOREIGN KEY (created_by) REFERENCES users(id),
  ADD CONSTRAINT fk_po_approved_by FOREIGN KEY (approved_by) REFERENCES users(id),
  ADD CONSTRAINT fk_po_rejected_by FOREIGN KEY (rejected_by) REFERENCES users(id);
