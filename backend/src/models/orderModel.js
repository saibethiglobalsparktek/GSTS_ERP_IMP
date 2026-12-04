import { query } from '../config/database.js'

export function findOrders(org) {
  return query(
    `SELECT o.*, c.name AS customer_name
     FROM sales_orders o
     JOIN customers c ON c.id = o.customer_id
     WHERE o.org_id = :org
     ORDER BY o.order_date DESC, o.order_no DESC`,
    { org },
  )
}

export function findOrderLines(id) {
  return query('SELECT * FROM sales_order_lines WHERE order_id = :id ORDER BY line_no', { id })
}

export function countOrders(org) {
  return query('SELECT COUNT(*) AS c FROM sales_orders WHERE org_id = :org', { org })
}

export function insertOrder(order) {
  return query(
    `INSERT INTO sales_orders
     (id, org_id, order_no, customer_id, status, order_date, requested_date, warehouse_code,
      subtotal, tax_amount, shipping_amount, total_amount, sales_rep, line_count)
     VALUES
     (:id, :org, :orderNo, :customerId, 'draft', :orderDate, :requestedDate, :warehouse,
      :subtotal, :taxAmount, :shippingAmount, :totalAmount, 'Sam Rivera', 1)`,
    order,
  )
}

export function findOrderById(id) {
  return query(
    `SELECT o.*, c.name AS customer_name
     FROM sales_orders o JOIN customers c ON c.id = o.customer_id
     WHERE o.id = :id`,
    { id },
  )
}
