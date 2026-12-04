import { query } from '../config/database.js'

export function findCustomers(org) {
  return query(
    `SELECT c.*, u.full_name AS account_manager_name
     FROM customers c
     LEFT JOIN users u ON u.id = c.account_manager_id
     WHERE c.org_id = :org
     ORDER BY c.name`,
    { org },
  )
}

export function countCustomers(org) {
  return query('SELECT COUNT(*) AS c FROM customers WHERE org_id = :org', { org })
}

export function insertCustomer(customer) {
  return query(
    `INSERT INTO customers
     (id, org_id, customer_no, name, type, industry, status, email, phone, city, state,
      credit_limit, payment_terms, open_orders, lifetime_value)
     VALUES
     (:id, :org, :customerNo, :name, 'business', :industry, 'prospect', :email, :phone, :city, :state,
      50000, 'Net 30', 0, 0)`,
    customer,
  )
}

export function findCustomerById(id) {
  return query(
    `SELECT c.*, u.full_name AS account_manager_name
     FROM customers c LEFT JOIN users u ON u.id = c.account_manager_id
     WHERE c.id = :id`,
    { id },
  )
}
