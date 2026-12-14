import { v4 as uuid } from 'uuid'
import { query, withConnection } from '../db.js'
import { ORG_ID } from '../mappers.js'
import { loadOrganizationTaxProfile } from './tax.js'
import { insertPreparedInvoice, prepareInvoiceLines } from './invoiceService.js'

function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next)
}

function validDate(value) {
  return typeof value === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(new Date(`${value}T00:00:00.000Z`).getTime())
    && new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value
}

async function ensureSettings() {
  await query('INSERT IGNORE INTO ar_settings (org_id) VALUES (:org)', { org: ORG_ID })
  const rows = await query('SELECT * FROM ar_settings WHERE org_id=:org', { org: ORG_ID })
  return rows[0]
}

async function inTransaction(work) {
  return withConnection(async (connection) => {
    await connection.beginTransaction()
    try {
      const result = await work(connection)
      await connection.commit()
      return result
    } catch (error) {
      await connection.rollback()
      throw error
    }
  })
}

function defaultDueDate(paymentTerms) {
  const days = Number(String(paymentTerms || 'Net 30').match(/\d+/)?.[0] || 0)
  const due = new Date()
  due.setUTCDate(due.getUTCDate() + days)
  return due.toISOString().slice(0, 10)
}

function mapSettings(row) {
  let schedule = []
  try {
    schedule = JSON.parse(row.reminder_schedule_json || '[]')
  } catch (error) {
    throw Object.assign(new Error(`Invalid stored reminder schedule: ${error.message}`), { status: 500 })
  }
  return {
    remindersEnabled: Boolean(row.reminders_enabled),
    reminderSchedule: schedule,
    creditBlockEnabled: Boolean(row.credit_block_enabled),
  }
}

export function registerArRoutes(router) {
  router.get('/ar/aging', asyncHandler(async (req, res) => {
    const asOf = req.query.asOf || new Date().toISOString().slice(0, 10)
    if (!validDate(asOf)) return res.status(400).json({ error: 'As-of date must be a valid YYYY-MM-DD date' })
    const rows = await query(
      `SELECT i.id, i.invoice_no, i.invoice_date, i.due_date, i.total_amount,
              i.amount_paid, c.id AS customer_id, c.name AS customer_name,
              c.collection_owner_id, owner.full_name AS collection_owner,
              COALESCE(exec.full_name, NULLIF(o.sales_rep, ''), account_manager.full_name, 'Unassigned') AS sales_executive,
              DATEDIFF(:asOf, i.due_date) AS days_overdue,
              GREATEST(i.total_amount-i.amount_paid,0) AS balance_due
       FROM invoices i
       JOIN customers c ON c.id=i.customer_id
       LEFT JOIN sales_orders o ON o.id=i.order_id AND o.org_id=i.org_id
       LEFT JOIN users exec ON LOWER(exec.email)=LOWER(o.sales_rep) AND exec.org_id=i.org_id
       LEFT JOIN users account_manager ON account_manager.id=c.account_manager_id AND account_manager.org_id=c.org_id
       LEFT JOIN users owner ON owner.id=c.collection_owner_id AND owner.org_id=c.org_id
       WHERE i.org_id=:org AND i.status IN ('sent','partial','overdue')
         AND i.document_type <> 'credit_note'
         AND i.invoice_date <= :asOf
         AND GREATEST(i.total_amount-i.amount_paid,0) > 0
       ORDER BY i.due_date, c.name, i.invoice_no`,
      { asOf, org: ORG_ID },
    )
    const buckets = [
      { key: 'not_due', label: 'Not Due', amount: 0, invoiceCount: 0 },
      { key: 'days_1_30', label: '1–30 Days', amount: 0, invoiceCount: 0 },
      { key: 'days_31_60', label: '31–60 Days', amount: 0, invoiceCount: 0 },
      { key: 'days_61_90', label: '61–90 Days', amount: 0, invoiceCount: 0 },
      { key: 'over_90', label: 'Over 90 Days', amount: 0, invoiceCount: 0 },
    ]
    const customerMap = new Map()
    const executiveMap = new Map()
    const bucketFor = (days) => days <= 0 ? 0 : days <= 30 ? 1 : days <= 60 ? 2 : days <= 90 ? 3 : 4
    for (const row of rows) {
      const amount = Number(row.balance_due)
      const bucketIndex = bucketFor(Number(row.days_overdue))
      buckets[bucketIndex].amount += amount
      buckets[bucketIndex].invoiceCount += 1
      const addGrouped = (map, key, label) => {
        const group = map.get(key) || { id: key, name: label, amount: 0, invoiceCount: 0 }
        group.amount += amount
        group.invoiceCount += 1
        map.set(key, group)
      }
      addGrouped(customerMap, row.customer_id, row.customer_name)
      const executiveId = row.sales_executive === 'Unassigned' ? 'unassigned' : row.sales_executive
      addGrouped(executiveMap, executiveId, row.sales_executive)
    }
    res.json({
      asOf,
      totalOutstanding: rows.reduce((sum, row) => sum + Number(row.balance_due), 0),
      buckets,
      customers: [...customerMap.values()].sort((a, b) => b.amount - a.amount),
      salesExecutives: [...executiveMap.values()].sort((a, b) => b.amount - a.amount),
      invoices: rows.map((row) => ({
        id: row.id,
        invoiceNo: row.invoice_no,
        invoiceDate: row.invoice_date,
        dueDate: row.due_date,
        customerId: row.customer_id,
        customerName: row.customer_name,
        collectionOwner: row.collection_owner || '',
        salesExecutive: row.sales_executive,
        daysOverdue: Math.max(Number(row.days_overdue), 0),
        balanceDue: Number(row.balance_due),
        agingBucket: buckets[bucketFor(Number(row.days_overdue))].key,
      })),
    })
  }))

  router.get('/ar/collections', asyncHandler(async (_req, res) => {
    const [invoices, tasks, owners] = await Promise.all([
      query(
        `SELECT i.id AS invoice_id, i.invoice_no, i.due_date, i.total_amount, i.amount_paid,
                c.id AS customer_id, c.name AS customer_name, c.email, c.phone,
                c.collection_owner_id, owner.full_name AS collection_owner,
                (SELECT n.promised_to_pay_date FROM ar_collection_notes n
                 WHERE n.invoice_id=i.id AND n.org_id=i.org_id
                 ORDER BY n.created_at DESC LIMIT 1) AS promised_to_pay_date,
                (SELECT n.next_follow_up_at FROM ar_collection_notes n
                 WHERE n.invoice_id=i.id AND n.org_id=i.org_id
                 ORDER BY n.created_at DESC LIMIT 1) AS next_follow_up_at,
                (SELECT COUNT(*) FROM ar_collection_tasks t
                 WHERE t.invoice_id=i.id AND t.org_id=i.org_id AND t.status='open') AS open_task_count
         FROM invoices i
         JOIN customers c ON c.id=i.customer_id
         LEFT JOIN users owner ON owner.id=c.collection_owner_id AND owner.org_id=c.org_id
         WHERE i.org_id=:org AND i.status IN ('sent','partial','overdue')
           AND i.document_type <> 'credit_note'
           AND i.due_date <= DATE_ADD(CURDATE(), INTERVAL 30 DAY)
           AND i.total_amount > i.amount_paid
         ORDER BY i.due_date, c.name`,
        { org: ORG_ID },
      ),
      query(
        `SELECT t.*, c.name AS customer_name, i.invoice_no, u.full_name AS owner_name
         FROM ar_collection_tasks t
         JOIN customers c ON c.id=t.customer_id
         LEFT JOIN invoices i ON i.id=t.invoice_id
         LEFT JOIN users u ON u.id=t.owner_id AND u.org_id=t.org_id
         WHERE t.org_id=:org AND t.status='open'
         ORDER BY t.due_at LIMIT 300`,
        { org: ORG_ID },
      ),
      query("SELECT id,full_name AS name FROM users WHERE org_id=:org AND is_active=1 AND role IN ('admin','finance','sales') ORDER BY full_name", { org: ORG_ID }),
    ])
    res.json({
      invoices: invoices.map((row) => ({
        id: row.invoice_id,
        invoiceNo: row.invoice_no,
        customerId: row.customer_id,
        customerName: row.customer_name,
        email: row.email || '',
        phone: row.phone || '',
        balanceDue: Number(row.total_amount) - Number(row.amount_paid),
        dueDate: row.due_date,
        collectionOwnerId: row.collection_owner_id,
        collectionOwner: row.collection_owner || '',
        promisedToPayDate: row.promised_to_pay_date,
        nextFollowUpAt: row.next_follow_up_at,
        openTaskCount: Number(row.open_task_count),
      })),
      tasks: tasks.map((row) => ({
        id: row.id,
        customerId: row.customer_id,
        customerName: row.customer_name,
        invoiceId: row.invoice_id,
        invoiceNo: row.invoice_no,
        title: row.title,
        dueAt: row.due_at,
        ownerId: row.owner_id,
        ownerName: row.owner_name || '',
        status: row.status,
      })),
      owners,
    })
  }))

  router.get('/ar/collections/:customerId/history', asyncHandler(async (req, res) => {
    const [notes, tasks, communications] = await Promise.all([
      query(
        `SELECT n.*, u.full_name AS owner_name, creator.full_name AS created_by_name, i.invoice_no
         FROM ar_collection_notes n
         LEFT JOIN users u ON u.id=n.owner_id AND u.org_id=n.org_id
         LEFT JOIN users creator ON creator.id=n.created_by AND creator.org_id=n.org_id
         LEFT JOIN invoices i ON i.id=n.invoice_id
         WHERE n.org_id=:org AND n.customer_id=:customer ORDER BY n.created_at DESC LIMIT 200`,
        { org: ORG_ID, customer: req.params.customerId },
      ),
      query(
        `SELECT t.*, u.full_name AS owner_name, i.invoice_no
         FROM ar_collection_tasks t LEFT JOIN users u ON u.id=t.owner_id AND u.org_id=t.org_id
         LEFT JOIN invoices i ON i.id=t.invoice_id
         WHERE t.org_id=:org AND t.customer_id=:customer ORDER BY t.created_at DESC LIMIT 200`,
        { org: ORG_ID, customer: req.params.customerId },
      ),
      query(
        `SELECT e.id,e.event_type,e.to_email,e.subject,e.status,e.error_message,e.created_at,i.invoice_no
         FROM invoice_email_events e JOIN invoices i ON i.id=e.invoice_id
         WHERE e.org_id=:org AND i.customer_id=:customer
         ORDER BY e.created_at DESC LIMIT 200`,
        { org: ORG_ID, customer: req.params.customerId },
      ),
    ])
    res.json({ notes, tasks, communications })
  }))

  router.post('/ar/collections/notes', asyncHandler(async (req, res) => {
    const body = req.body || {}
    const note = String(body.note || '').trim()
    if (!body.customerId || !note) return res.status(400).json({ error: 'Choose a customer and enter a collection note' })
    if (body.promisedToPayDate && !validDate(body.promisedToPayDate)) return res.status(400).json({ error: 'Promised-to-pay date must be valid' })
    if (body.nextFollowUpAt && !Number.isFinite(new Date(body.nextFollowUpAt).getTime())) return res.status(400).json({ error: 'Next follow-up must be a valid date and time' })
    const [customer] = await query('SELECT id FROM customers WHERE id=:id AND org_id=:org', { id: body.customerId, org: ORG_ID })
    if (!customer) return res.status(404).json({ error: 'Customer not found' })
    if (body.invoiceId) {
      const [invoice] = await query('SELECT id FROM invoices WHERE id=:id AND customer_id=:customer AND org_id=:org', { id: body.invoiceId, customer: body.customerId, org: ORG_ID })
      if (!invoice) return res.status(400).json({ error: 'Invoice does not belong to this customer' })
    }
    if (body.ownerId) {
      const [owner] = await query("SELECT id FROM users WHERE id=:id AND org_id=:org AND is_active=1 AND role IN ('admin','finance','sales')", { id: body.ownerId, org: ORG_ID })
      if (!owner) return res.status(400).json({ error: 'Collection owner is not an active finance user, sales executive or administrator' })
    }
    const id = uuid()
    await query(
      `INSERT INTO ar_collection_notes
       (id,org_id,customer_id,invoice_id,note,promised_to_pay_date,next_follow_up_at,owner_id,created_by)
       VALUES (:id,:org,:customer,:invoice,:note,:promise,:nextFollowUp,:owner,:actor)`,
      {
        id, org: ORG_ID, customer: body.customerId, invoice: body.invoiceId || null,
        note: note.slice(0, 5000), promise: body.promisedToPayDate || null,
        nextFollowUp: body.nextFollowUpAt || null, owner: body.ownerId || null, actor: req.user?.sub,
      },
    )
    res.status(201).json({ id })
  }))

  router.post('/ar/collections/tasks', asyncHandler(async (req, res) => {
    const body = req.body || {}
    const title = String(body.title || '').trim()
    if (!body.customerId || !title || !body.dueAt || !Number.isFinite(new Date(body.dueAt).getTime())) {
      return res.status(400).json({ error: 'Choose a customer, task title and valid follow-up date' })
    }
    const [customer] = await query('SELECT id FROM customers WHERE id=:id AND org_id=:org', { id: body.customerId, org: ORG_ID })
    if (!customer) return res.status(404).json({ error: 'Customer not found' })
    if (body.invoiceId) {
      const [invoice] = await query('SELECT id FROM invoices WHERE id=:id AND customer_id=:customer AND org_id=:org', { id: body.invoiceId, customer: body.customerId, org: ORG_ID })
      if (!invoice) return res.status(400).json({ error: 'Invoice does not belong to this customer' })
    }
    if (body.ownerId) {
      const [owner] = await query("SELECT id FROM users WHERE id=:id AND org_id=:org AND is_active=1 AND role IN ('admin','finance','sales')", { id: body.ownerId, org: ORG_ID })
      if (!owner) return res.status(400).json({ error: 'Collection task owner is not an active finance user, sales executive or administrator' })
    }
    const id = uuid()
    await query(
      `INSERT INTO ar_collection_tasks (id,org_id,customer_id,invoice_id,title,due_at,owner_id,created_by)
       VALUES (:id,:org,:customer,:invoice,:title,:dueAt,:owner,:actor)`,
      {
        id, org: ORG_ID, customer: body.customerId, invoice: body.invoiceId || null,
        title: title.slice(0, 255), dueAt: new Date(body.dueAt), owner: body.ownerId || req.user?.sub,
        actor: req.user?.sub,
      },
    )
    res.status(201).json({ id })
  }))

  router.patch('/ar/collections/:customerId/owner', asyncHandler(async (req, res) => {
    const ownerId = req.body?.ownerId || null
    if (ownerId) {
      const [owners] = await query(
        "SELECT id FROM users WHERE id=:id AND org_id=:org AND is_active=1 AND role IN ('admin','finance','sales')",
        { id: ownerId, org: ORG_ID },
      )
      if (!owners[0]) return res.status(400).json({ error: 'Choose an active finance user, sales executive or administrator' })
    }
    const result = await query(
      'UPDATE customers SET collection_owner_id=:owner WHERE id=:id AND org_id=:org',
      { id: req.params.customerId, org: ORG_ID, owner: ownerId },
    )
    if (!result.affectedRows) return res.status(404).json({ error: 'Customer not found' })
    res.json({ customerId: req.params.customerId, ownerId })
  }))

  router.patch('/ar/collections/tasks/:id', asyncHandler(async (req, res) => {
    const status = req.body?.status
    if (!['open', 'completed', 'cancelled'].includes(status)) return res.status(400).json({ error: 'Choose a valid task status' })
    const result = await query(
      `UPDATE ar_collection_tasks SET status=:status,
       completed_at=IF(:status='completed',CURRENT_TIMESTAMP(3),NULL)
       WHERE id=:id AND org_id=:org`,
      { id: req.params.id, org: ORG_ID, status },
    )
    if (!result.affectedRows) return res.status(404).json({ error: 'Collection task not found' })
    res.json({ id: req.params.id, status })
  }))

  router.get('/ar/settings', asyncHandler(async (_req, res) => {
    res.json(mapSettings(await ensureSettings()))
  }))

  router.patch('/ar/settings', asyncHandler(async (req, res) => {
    const body = req.body || {}
    const schedule = body.reminderSchedule
    if (schedule !== undefined && (!Array.isArray(schedule) || schedule.some((item) =>
      !Number.isInteger(item.daysFromDue) || item.daysFromDue < -60 || item.daysFromDue > 365
      || typeof item.enabled !== 'boolean'
    ))) {
      return res.status(400).json({ error: 'Reminder schedule entries need an enabled flag and a days-from-due value from -60 to 365' })
    }
    const settings = await ensureSettings()
    await query(
      `UPDATE ar_settings SET reminders_enabled=:remindersEnabled,
       reminder_schedule_json=:schedule, credit_block_enabled=:creditBlock, updated_by=:actor
       WHERE org_id=:org`,
      {
        org: ORG_ID,
        remindersEnabled: body.remindersEnabled === undefined ? settings.reminders_enabled : (body.remindersEnabled ? 1 : 0),
        schedule: schedule === undefined ? settings.reminder_schedule_json : JSON.stringify(schedule),
        creditBlock: body.creditBlockEnabled === undefined ? settings.credit_block_enabled : (body.creditBlockEnabled ? 1 : 0),
        actor: req.user?.sub || null,
      },
    )
    res.json(mapSettings(await ensureSettings()))
  }))

  router.get('/ar/reminders/history', asyncHandler(async (_req, res) => {
    const rows = await query(
      `SELECT h.*,i.invoice_no,c.name AS customer_name
       FROM ar_reminder_history h JOIN invoices i ON i.id=h.invoice_id
       JOIN customers c ON c.id=i.customer_id
       WHERE h.org_id=:org ORDER BY h.created_at DESC LIMIT 300`,
      { org: ORG_ID },
    )
    res.json(rows.map((row) => ({
      id: row.id, invoiceNo: row.invoice_no, customerName: row.customer_name,
      reminderKey: row.reminder_key, scheduledFor: row.scheduled_for, recipient: row.recipient,
      status: row.status, errorMessage: row.error_message, createdAt: row.created_at,
    })))
  }))

  router.get('/ar/credit-overrides', asyncHandler(async (_req, res) => {
    const rows = await query(
      `SELECT r.*,c.name AS customer_name,o.order_no,requester.full_name AS requester_name,
              decider.full_name AS decider_name
       FROM credit_override_requests r
       JOIN customers c ON c.id=r.customer_id
       JOIN sales_orders o ON o.id=r.order_id
       LEFT JOIN users requester ON requester.id=r.requested_by
       LEFT JOIN users decider ON decider.id=r.decided_by
       WHERE r.org_id=:org ORDER BY r.created_at DESC LIMIT 300`,
      { org: ORG_ID },
    )
    res.json(rows.map((row) => ({
      id: row.id, customerId: row.customer_id, customerName: row.customer_name,
      orderId: row.order_id, orderNo: row.order_no, requestedBy: row.requester_name,
      requestedExposure: Number(row.requested_exposure), creditLimit: Number(row.credit_limit),
      reason: row.reason, status: row.status, decidedBy: row.decider_name,
      decisionNote: row.decision_note, createdAt: row.created_at, decidedAt: row.decided_at,
    })))
  }))

  router.get('/ar/billable-service-requests', asyncHandler(async (_req, res) => {
    const rows = await query(
      `SELECT sr.id,sr.request_no,sr.customer_id,c.name AS customer_name,sr.subject,
              sr.status,sr.billing_amount,sr.billing_approved_at,approver.full_name AS approved_by
       FROM service_requests sr JOIN customers c ON c.id=sr.customer_id
       LEFT JOIN users approver ON approver.id=sr.billing_approved_by
       WHERE sr.org_id=:org AND sr.status IN ('resolved','closed')
         AND sr.billing_invoice_id IS NULL
       ORDER BY sr.billing_approved_at DESC,sr.updated_at DESC`,
      { org: ORG_ID },
    )
    res.json(rows.map((row) => ({
      id: row.id, requestNo: row.request_no, customerId: row.customer_id,
      customerName: row.customer_name, subject: row.subject, status: row.status,
      billingAmount: Number(row.billing_amount), approvedAt: row.billing_approved_at,
      approvedBy: row.approved_by, billingApproved: Boolean(row.billing_approved_at),
    })))
  }))

  router.patch('/ar/service-requests/:id/billing-approval', asyncHandler(async (req, res) => {
    if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Only an ERP administrator can approve service-request billing' })
    const amount = Number(req.body?.amount)
    if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ error: 'Approved billing amount must be greater than zero' })
    const result = await query(
      `UPDATE service_requests SET billing_amount=:amount,billing_approved_by=:actor,
       billing_approved_at=CURRENT_TIMESTAMP(3)
       WHERE id=:id AND org_id=:org AND status IN ('resolved','closed') AND billing_invoice_id IS NULL`,
      { id: req.params.id, org: ORG_ID, amount, actor: req.user.sub },
    )
    if (!result.affectedRows) return res.status(409).json({ error: 'Only resolved, unbilled service requests can be approved for billing' })
    res.json({ id: req.params.id, status: 'approved', amount })
  }))

  router.post('/ar/service-requests/:id/invoice', asyncHandler(async (req, res) => {
    const invoiceId = await inTransaction(async (connection) => {
      const [requests] = await connection.execute(
        `SELECT sr.*,c.payment_terms FROM service_requests sr
         JOIN customers c ON c.id=sr.customer_id
         WHERE sr.id=:id AND sr.org_id=:org FOR UPDATE`,
        { id: req.params.id, org: ORG_ID },
      )
      const serviceRequest = requests[0]
      if (!serviceRequest) throw Object.assign(new Error('Service request not found'), { status: 404 })
      if (!['resolved', 'closed'].includes(serviceRequest.status)
        || !serviceRequest.billing_approved_at || serviceRequest.billing_invoice_id) {
        throw Object.assign(new Error('The service request must be resolved, approved for billing and not already invoiced'), { status: 409 })
      }
      const [customers] = await connection.execute(
        'SELECT * FROM customers WHERE id=:id AND org_id=:org FOR UPDATE',
        { id: serviceRequest.customer_id, org: ORG_ID },
      )
      const customer = customers[0]
      if (!customer || customer.status !== 'active') throw Object.assign(new Error('The customer must be active to issue an invoice'), { status: 409 })
      const org = await loadOrganizationTaxProfile(connection, ORG_ID)
      const invoiceDate = new Date().toISOString().slice(0, 10)
      const prepared = await prepareInvoiceLines(connection, org, customer, [{
        description: `${serviceRequest.request_no}: ${serviceRequest.subject}`,
        quantity: 1,
        unitPrice: Number(serviceRequest.billing_amount),
      }], { placeOfSupply: customer.place_of_supply || customer.state_code })
      const id = await insertPreparedInvoice(connection, {
        org, customer, body: { invoiceDate, dueDate: defaultDueDate(serviceRequest.payment_terms) },
        prepared, status: 'sent', serviceRequestId: serviceRequest.id,
        billingSourceType: 'service_request', billingSourceId: serviceRequest.id,
      })
      await connection.execute(
        'UPDATE service_requests SET billing_invoice_id=:invoice WHERE id=:id',
        { invoice: id, id: serviceRequest.id },
      )
      return id
    })
    res.status(201).json({ id: invoiceId, serviceRequestId: req.params.id })
  }))

  router.get('/ar/billing-milestones', asyncHandler(async (_req, res) => {
    const rows = await query(
      `SELECT m.*,c.name AS customer_name,sc.contract_no,sc.name AS contract_name
       FROM invoice_billing_milestones m
       LEFT JOIN service_contracts sc ON sc.id=m.contract_id
       JOIN customers c ON c.id=m.customer_id
       WHERE m.org_id=:org AND m.status='pending'
       ORDER BY m.due_date,m.created_at`,
      { org: ORG_ID },
    )
    res.json(rows.map((row) => ({
      id: row.id, customerId: row.customer_id, customerName: row.customer_name,
      contractId: row.contract_id, contractNo: row.contract_no,
      contractName: row.contract_name, milestoneName: row.milestone_name,
      amount: Number(row.amount), dueDate: row.due_date, status: row.status,
    })))
  }))

  router.post('/ar/contracts/:id/milestones', asyncHandler(async (req, res) => {
    const name = String(req.body?.name || '').trim()
    const amount = Number(req.body?.amount)
    if (!name || !Number.isFinite(amount) || amount <= 0) return res.status(400).json({ error: 'Enter a milestone name and a positive billing amount' })
    if (req.body?.dueDate && !validDate(req.body.dueDate)) return res.status(400).json({ error: 'Milestone due date must be valid' })
    const [contracts] = await query(
      `SELECT sc.id,sc.customer_id,sc.status,c.status AS customer_status
       FROM service_contracts sc JOIN customers c ON c.id=sc.customer_id
       WHERE sc.id=:id AND sc.org_id=:org`,
      { id: req.params.id, org: ORG_ID },
    )
    if (!contracts[0] || contracts[0].status !== 'active') return res.status(409).json({ error: 'Milestones can only be added to active service contracts' })
    if (contracts[0].customer_status !== 'active') return res.status(409).json({ error: 'The contract customer must be active for billing' })
    const id = uuid()
    await query(
      `INSERT INTO invoice_billing_milestones
       (id,org_id,customer_id,contract_id,milestone_name,amount,due_date,created_by)
       VALUES (:id,:org,:customer,:contract,:name,:amount,:dueDate,:actor)`,
      {
        id, org: ORG_ID, customer: contracts[0].customer_id, contract: req.params.id,
        name: name.slice(0, 200), amount, dueDate: req.body?.dueDate || null, actor: req.user?.sub,
      },
    )
    res.status(201).json({ id, status: 'pending' })
  }))

  router.post('/ar/billing-milestones/:id/invoice', asyncHandler(async (req, res) => {
    const invoiceId = await inTransaction(async (connection) => {
      const [milestones] = await connection.execute(
        `SELECT m.*,sc.status AS contract_status,c.payment_terms
         FROM invoice_billing_milestones m
         JOIN service_contracts sc ON sc.id=m.contract_id
         JOIN customers c ON c.id=m.customer_id
         WHERE m.id=:id AND m.org_id=:org FOR UPDATE`,
        { id: req.params.id, org: ORG_ID },
      )
      const milestone = milestones[0]
      if (!milestone || milestone.status !== 'pending' || milestone.invoice_id) throw Object.assign(new Error('Pending billing milestone not found'), { status: 409 })
      if (milestone.contract_status !== 'active') throw Object.assign(new Error('The service contract must be active to invoice its milestone'), { status: 409 })
      const [customers] = await connection.execute(
        'SELECT * FROM customers WHERE id=:id AND org_id=:org FOR UPDATE',
        { id: milestone.customer_id, org: ORG_ID },
      )
      const customer = customers[0]
      if (!customer || customer.status !== 'active') throw Object.assign(new Error('The customer must be active to issue an invoice'), { status: 409 })
      const org = await loadOrganizationTaxProfile(connection, ORG_ID)
      const invoiceDate = new Date().toISOString().slice(0, 10)
      const dueDate = milestone.due_date && milestone.due_date >= invoiceDate
        ? milestone.due_date
        : defaultDueDate(milestone.payment_terms)
      const prepared = await prepareInvoiceLines(connection, org, customer, [{
        description: `${milestone.contract_no || 'Contract'}: ${milestone.milestone_name}`,
        quantity: 1,
        unitPrice: Number(milestone.amount),
      }], { placeOfSupply: customer.place_of_supply || customer.state_code })
      const id = await insertPreparedInvoice(connection, {
        org, customer, body: { invoiceDate, dueDate }, prepared, status: 'sent',
        billingSourceType: 'contract_milestone', billingSourceId: milestone.id,
      })
      await connection.execute(
        "UPDATE invoice_billing_milestones SET status='invoiced',invoice_id=:invoice WHERE id=:id",
        { invoice: id, id: milestone.id },
      )
      return id
    })
    res.status(201).json({ id: invoiceId, milestoneId: req.params.id })
  }))

  router.patch('/ar/credit-overrides/:id/approval', asyncHandler(async (req, res) => {
    if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Only an ERP administrator can approve credit overrides' })
    const decision = req.body?.decision
    const note = String(req.body?.note || '').trim().slice(0, 1000)
    if (!['approve', 'reject'].includes(decision)) return res.status(400).json({ error: 'Choose approve or reject' })
    if (decision === 'reject' && note.length < 5) return res.status(400).json({ error: 'Provide a rejection reason' })
    const result = await query(
      `UPDATE credit_override_requests SET status=:status,decided_by=:actor,decided_at=CURRENT_TIMESTAMP(3),decision_note=:note
       WHERE id=:id AND org_id=:org AND status='pending' AND requested_by<>:actor`,
      { id: req.params.id, org: ORG_ID, status: decision === 'approve' ? 'approved' : 'rejected', actor: req.user.sub, note: note || null },
    )
    if (!result.affectedRows) return res.status(409).json({ error: 'Override request not found, already decided, or cannot be approved by its requester' })
    res.json({ id: req.params.id, status: decision === 'approve' ? 'approved' : 'rejected' })
  }))
}
