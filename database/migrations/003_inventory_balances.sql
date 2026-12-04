INSERT INTO inventory_balances (id, product_id, warehouse_id, qty_on_hand, qty_reserved)
SELECT UUID(), p.id, w.id, p.qty_on_hand, p.qty_reserved
FROM products p
JOIN warehouses w ON w.org_id=p.org_id AND w.code=p.warehouse_code
WHERE NOT EXISTS (
  SELECT 1 FROM inventory_balances b WHERE b.product_id=p.id AND b.warehouse_id=w.id
);
