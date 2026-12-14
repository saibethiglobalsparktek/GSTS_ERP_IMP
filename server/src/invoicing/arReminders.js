import { v4 as uuid } from 'uuid'
import { query, withConnection } from '../db.js'
import { ORG_ID } from '../mappers.js'
import { loadOrganizationTaxProfile } from './tax.js'
import { sendInvoiceEmail } from './email.js'

let runInProgress = false
let schemaWarningShown = false

function dateOffset(date, offset) {
  const result = new Date(`${String(date).slice(0, 10)}T00:00:00.000Z`)
  result.setUTCDate(result.getUTCDate() + offset)
  return result.toISOString().slice(0, 10)
}

export async function runScheduledArReminders() {
  if (runInProgress) return
  runInProgress = true
  try {
    const tables = await query(
      `SELECT TABLE_NAME FROM information_schema.TABLES
       WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='ar_settings'`,
    )
    if (!tables.length) {
      if (!schemaWarningShown) {
        console.warn('AR reminders are paused because migration 013_accounts_receivable.sql has not been applied. Run npm run db:migrate to enable Accounts Receivable.')
        schemaWarningShown = true
      }
      return
    }
    schemaWarningShown = false
    const [settings] = await query('SELECT * FROM ar_settings WHERE org_id=:org AND reminders_enabled=1', { org: ORG_ID })
    if (!settings) return
    let schedule
    try {
      schedule = JSON.parse(settings.reminder_schedule_json || '[]')
    } catch (error) {
      throw new Error(`Could not read the configured AR reminder schedule: ${error.message}`)
    }
    const enabledEntries = schedule.filter((entry) => entry.enabled && Number.isInteger(entry.daysFromDue))
    const today = new Date().toISOString().slice(0, 10)
    if (!enabledEntries.length) return

    for (const entry of enabledEntries) {
      const dueDate = dateOffset(today, -entry.daysFromDue)
      const invoices = await query(
        `SELECT i.*,c.name AS customer_name,c.email AS customer_email,
                c.billing_contact_email,c.billing_contact_name
         FROM invoices i JOIN customers c ON c.id=i.customer_id
         WHERE i.org_id=:org AND i.due_date=:dueDate
           AND i.status IN ('sent','partial','overdue')
           AND i.document_type <> 'credit_note'
           AND i.total_amount > i.amount_paid`,
        { org: ORG_ID, dueDate },
      )
      const reminderKey = `due_${entry.daysFromDue}`
      for (const invoice of invoices) {
        const recipient = invoice.billing_contact_email || invoice.customer_email
        const id = uuid()
        const inserted = await query(
          `INSERT IGNORE INTO ar_reminder_history
           (id,org_id,invoice_id,reminder_key,scheduled_for,recipient,status)
           VALUES (:id,:org,:invoice,:key,:date,:recipient,:status)`,
          {
            id, org: ORG_ID, invoice: invoice.id, key: reminderKey,
            date: today, recipient: recipient || null, status: recipient ? 'processing' : 'skipped',
          },
        )
        if (!inserted.affectedRows || !recipient) continue
        try {
          const [lines, customers] = await Promise.all([
            query(
              `SELECT il.*,p.sku,COALESCE(p.name,'') AS product_name
               FROM invoice_lines il LEFT JOIN products p ON p.id=il.product_id
               WHERE il.invoice_id=:id ORDER BY il.line_no`,
              { id: invoice.id },
            ),
            query('SELECT * FROM customers WHERE id=:id AND org_id=:org', { id: invoice.customer_id, org: ORG_ID }),
          ])
          const org = await withConnection((connection) => loadOrganizationTaxProfile(connection, ORG_ID))
          const direction = entry.daysFromDue < 0
            ? `is due in ${Math.abs(entry.daysFromDue)} day(s)`
            : entry.daysFromDue === 0 ? 'is due today' : `is ${entry.daysFromDue} day(s) overdue`
          const message = `Dear ${invoice.billing_contact_name || invoice.customer_name},\n\nInvoice ${invoice.invoice_no} ${direction}. The outstanding balance is ${Number(invoice.total_amount) - Number(invoice.amount_paid)}.\n\nPlease arrange payment by the due date or contact us if you need assistance.\n\nThank you.`
          const result = await withConnection((connection) => sendInvoiceEmail({
            connection,
            org,
            invoice,
            lines,
            customer: customers[0],
            toEmail: recipient,
            subject: `Payment reminder: invoice ${invoice.invoice_no}`,
            message,
            apiPublicBase: null,
            eventType: 'reminder',
          }))
          await query(
            `UPDATE ar_reminder_history SET status=:status,email_event_id=:eventId
             WHERE id=:id`,
            { id, status: result.status, eventId: result.eventId },
          )
        } catch (error) {
          await query(
            'UPDATE ar_reminder_history SET status=:status,error_message=:error WHERE id=:id',
            { id, status: 'failed', error: String(error.message || error).slice(0, 2000) },
          )
          console.error(`AR reminder failed for invoice ${invoice.invoice_no}:`, error)
        }
      }
    }
  } finally {
    runInProgress = false
  }
}

export function startArReminderScheduler() {
  const interval = setInterval(() => {
    void runScheduledArReminders().catch((error) => console.error('AR reminder scheduler failed:', error))
  }, 15 * 60 * 1000)
  interval.unref()
  void runScheduledArReminders().catch((error) => console.error('Initial AR reminder run failed:', error))
}
