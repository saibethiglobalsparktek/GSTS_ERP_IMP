import { query } from '../config/database.js'

export function getDashboardRows(org) {
  return Promise.all([
    query(
      `SELECT COUNT(*) AS c FROM sales_orders
       WHERE org_id = :org AND status IN ('confirmed','picking','shipped')`,
      { org },
    ),
    query(
      `SELECT COUNT(*) AS c FROM products
       WHERE org_id = :org AND product_type = 'stock'
         AND (qty_on_hand <= 0 OR (qty_on_hand - qty_reserved) <= reorder_point)`,
      { org },
    ),
    query(
      `SELECT COUNT(*) AS c FROM invoices WHERE org_id = :org AND status = 'overdue'`,
      { org },
    ),
    query(
      `SELECT COUNT(*) AS c FROM service_requests
       WHERE org_id = :org AND status NOT IN ('resolved','closed','cancelled')`,
      { org },
    ),
    query(
      `SELECT COUNT(*) AS c FROM service_contracts WHERE org_id = :org AND status = 'active'`,
      { org },
    ),
    query(
      `SELECT COUNT(*) AS c FROM field_service_work_orders
       WHERE org_id = :org AND status IN ('scheduled','en_route','on_site')`,
      { org },
    ),
    query(
      `SELECT COALESCE(SUM(total_amount),0) AS v FROM invoices
       WHERE org_id = :org AND MONTH(invoice_date) = MONTH(CURDATE())
         AND YEAR(invoice_date) = YEAR(CURDATE())`,
      { org },
    ),
    query(
      `SELECT COALESCE(SUM(unit_cost * qty_on_hand),0) AS v FROM products WHERE org_id = :org`,
      { org },
    ),
  ])
}
