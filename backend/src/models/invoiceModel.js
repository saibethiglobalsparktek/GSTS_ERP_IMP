import { query } from '../config/database.js'

export function findInvoices(org) {
  return query(
    `SELECT i.*, c.name AS customer_name
     FROM invoices i
     JOIN customers c ON c.id = i.customer_id
     WHERE i.org_id = :org
     ORDER BY i.invoice_date DESC`,
    { org },
  )
}

export function countInvoices(org) {
  return query('SELECT COUNT(*) AS c FROM invoices WHERE org_id = :org', { org })
}

export function insertInvoice(invoice) {
  return query(
    `INSERT INTO invoices
     (id, org_id, invoice_no, customer_id, status, invoice_date, due_date,
      subtotal, tax_amount, total_amount, amount_paid)
     VALUES
     (:id, :org, :invoiceNo, :customerId, 'draft', :invoiceDate, :dueDate,
      :subtotal, :taxAmount, :totalAmount, 0)`,
    invoice,
  )
}

export function markInvoicePaid(id, org) {
  return query(
    `UPDATE invoices
     SET amount_paid = total_amount, status = 'paid'
     WHERE id = :id AND org_id = :org`,
    { id, org },
  )
}

export function findInvoiceById(id) {
  return query(
    `SELECT i.*, c.name AS customer_name
     FROM invoices i JOIN customers c ON c.id = i.customer_id
     WHERE i.id = :id`,
    { id },
  )
}
