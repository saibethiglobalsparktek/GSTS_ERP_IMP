import { Router } from 'express'
import { v4 as uuid } from 'uuid'
import { query, withConnection } from './db.js'
import { authenticate, authorize, createToken, hashPassword, verifyPassword } from './auth.js'
import {
  ORG_ID,
  mapAsset,
  mapContract,
  mapCustomer,
  mapInvoice,
  mapInvoiceLine,
  mapOrder,
  mapOrderLine,
  mapPayment,
  mapProduct,
  mapServiceRequest,
  mapWorkOrder,
} from './mappers.js'

export const router = Router()

function salesTaxRatePercent() {
  const rate = Number(process.env.SALES_TAX_RATE_PERCENT ?? 8)
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
    throw Object.assign(new Error('SALES_TAX_RATE_PERCENT must be between 0 and 100'), { status: 500 })
  }
  return rate
}

function roundMoney(amount) {
  return Math.round((amount + Number.EPSILON) * 100) / 100
}

function isDateOnly(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function invoiceDueDate(paymentTerms) {
  const days = { 'Due on receipt': 0, 'Net 15': 15, 'Net 30': 30, 'Net 45': 45, 'Net 60': 60 }[paymentTerms] ?? 30
  const date = new Date()
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

async function refreshCustomerOpenOrders(connection, customerId) {
  await connection.execute(
    `UPDATE customers c
     SET open_orders=(SELECT COUNT(*) FROM sales_orders o
                     WHERE o.customer_id=c.id AND o.org_id=c.org_id
                       AND o.status IN ('draft','confirmed','picking'))
     WHERE c.id=:customer AND c.org_id=:org`,
    { customer: customerId, org: ORG_ID },
  )
}

router.get('/auth/status', asyncHandler(async (_req, res) => {
  const rows = await query('SELECT COUNT(*) AS count FROM users WHERE password_hash IS NOT NULL')
  res.json({ needsSetup: Number(rows[0].count) === 0 })
}))

router.post('/auth/setup', asyncHandler(async (req, res) => {
  const passwordHash = await hashPassword(req.body?.password)
  const user = await inTransaction(async (connection) => {
    const [admins] = await connection.execute("SELECT id,org_id,email,role,full_name FROM users WHERE role='admin' ORDER BY email LIMIT 1 FOR UPDATE")
    if (!admins[0]) throw Object.assign(new Error('No seeded administrator account exists'), { status: 500 })
    const [configured] = await connection.execute('SELECT id FROM users WHERE password_hash IS NOT NULL FOR UPDATE')
    if (configured.length > 0) throw Object.assign(new Error('Administrator setup has already been completed'), { status: 409 })
    const token = createToken(admins[0])
    await connection.execute('UPDATE users SET password_hash=:hash WHERE id=:id', { hash: passwordHash, id: admins[0].id })
    return { ...admins[0], token }
  })
  res.status(201).json({ token: user.token, user: { id: user.id, name: user.full_name, email: user.email, role: user.role } })
}))

router.post('/auth/login', asyncHandler(async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase()
  const rows = await query('SELECT id,org_id,email,role,full_name,password_hash,is_active FROM users WHERE LOWER(email)=:email LIMIT 1', { email })
  const user = rows[0]
  if (!user || !user.is_active || !(await verifyPassword(req.body?.password, user.password_hash))) {
    return res.status(401).json({ error: 'Email or password is incorrect' })
  }
  res.json({ token: createToken(user), user: { id: user.id, name: user.full_name, email: user.email, role: user.role } })
}))

router.use((req, res, next) => {
  if (req.path === '/health') return authorize(req, res, next)
  return authenticate(req, res, () => authorize(req, res, next))
})

router.use((req, res, next) => {
  if (!req.user || req.method === 'GET' || req.path.startsWith('/auth/')) return next()
  res.on('finish', () => {
    if (res.statusCode < 400) {
      void query(
        `INSERT INTO audit_log (id,org_id,user_id,method,request_path,status_code)
         VALUES (:id,:org,:user,:method,:path,:status)`,
        { id: uuid(), org: req.user.org, user: req.user.sub, method: req.method,
          path: req.originalUrl.slice(0, 255), status: res.statusCode },
      ).catch((error) => console.error('Could not write audit record:', error.message))
    }
  })
  next()
})

router.get('/auth/me', asyncHandler(async (req, res) => {
  const rows = await query('SELECT id,email,full_name,role FROM users WHERE id=:id AND org_id=:org AND is_active=1', { id: req.user.sub, org: req.user.org })
  if (!rows[0]) return res.status(401).json({ error: 'Account is inactive' })
  res.json({ id: rows[0].id, email: rows[0].email, name: rows[0].full_name, role: rows[0].role })
}))

router.get('/users', asyncHandler(async (_req, res) => {
  const rows = await query('SELECT id,email,full_name AS name,role,is_active AS isActive FROM users WHERE org_id=:org ORDER BY full_name', { org: ORG_ID })
  res.json(rows)
}))

router.get('/audit-log', asyncHandler(async (_req, res) => {
  const rows = await query(
    `SELECT a.id,a.method,a.request_path AS path,a.status_code AS status,
            a.created_at AS createdAt,u.full_name AS userName
     FROM audit_log a LEFT JOIN users u ON u.id=a.user_id
     WHERE a.org_id=:org ORDER BY a.created_at DESC LIMIT 200`,
    { org: ORG_ID },
  )
  res.json(rows)
}))

router.get('/warehouses', asyncHandler(async (_req, res) => {
  const rows = await query('SELECT code,name FROM warehouses WHERE org_id=:org AND is_active=1 ORDER BY name', { org: ORG_ID })
  res.json(rows)
}))

router.post('/users', asyncHandler(async (req, res) => {
  const { email, name, role, password } = req.body ?? {}
  const normalizedEmail = String(email || '').trim().toLowerCase()
  const fullName = String(name || '').trim()
  if (!normalizedEmail || !fullName || !['admin', 'sales', 'inventory', 'finance', 'field_tech'].includes(role)) {
    return res.status(400).json({ error: 'Provide a name, valid email, and supported role' })
  }
  const passwordHash = await hashPassword(password)
  const id = uuid()
  await inTransaction(async (connection) => {
    await connection.execute('INSERT INTO users (id,org_id,email,full_name,role,password_hash) VALUES (:id,:org,:email,:name,:role,:passwordHash)',
      { id, org: ORG_ID, email: normalizedEmail, name: fullName, role, passwordHash })
    if (role === 'field_tech') await connection.execute(
      'INSERT INTO field_technicians (id,user_id,employee_no,skills_json,home_region,is_available,full_name) VALUES (:id,:user,:employee,NULL,NULL,1,:name)',
      { id: uuid(), user: id, employee: `EMP-${id.slice(0, 8).toUpperCase()}`, name: fullName },
    )
  })
  res.status(201).json({ id, email: normalizedEmail, name: fullName, role, isActive: true })
}))

function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next)
}

function positiveNumber(value, label) {
  const number = Number(value)
  if (!Number.isFinite(number) || number <= 0) {
    const error = new Error(`${label} must be greater than zero`)
    error.status = 400
    throw error
  }
  return number
}

async function inTransaction(fn) {
  return withConnection(async (connection) => {
    await connection.beginTransaction()
    try {
      const result = await fn(connection)
      await connection.commit()
      return result
    } catch (error) {
      await connection.rollback()
      throw error
    }
  })
}

router.get(
  '/health',
  asyncHandler(async (_req, res) => {
    await query('SELECT 1 AS ok')
    res.json({ status: 'ok', database: 'mysql' })
  }),
)

router.get(
  '/dashboard',
  asyncHandler(async (_req, res) => {
    const [openOrders, lowStock, overdue, openSr, contracts, workOrders, revenue, inventory] =
      await Promise.all([
        query(
          `SELECT COUNT(*) AS c FROM sales_orders
           WHERE org_id = :org AND status IN ('confirmed','picking','shipped')`,
          { org: ORG_ID },
        ),
        query(
          `SELECT COUNT(*) AS c FROM products
           WHERE org_id = :org AND product_type = 'stock'
             AND (qty_on_hand <= 0 OR (qty_on_hand - qty_reserved) <= reorder_point)`,
          { org: ORG_ID },
        ),
        query(
          `SELECT COUNT(*) AS c FROM invoices
           WHERE org_id = :org
             AND (total_amount - amount_paid) > 0
             AND (status = 'overdue'
               OR (status IN ('sent','partial') AND due_date < CURDATE()))`,
          { org: ORG_ID },
        ),
        query(
          `SELECT COUNT(*) AS c FROM service_requests
           WHERE org_id = :org AND status NOT IN ('resolved','closed','cancelled')`,
          { org: ORG_ID },
        ),
        query(
          `SELECT COUNT(*) AS c FROM service_contracts WHERE org_id = :org AND status = 'active'`,
          { org: ORG_ID },
        ),
        query(
          `SELECT COUNT(*) AS c FROM field_service_work_orders
           WHERE org_id = :org AND status IN ('scheduled','en_route','on_site')`,
          { org: ORG_ID },
        ),
        query(
          `SELECT COALESCE(SUM(total_amount),0) AS v FROM invoices
           WHERE org_id = :org AND MONTH(invoice_date) = MONTH(CURDATE())
             AND YEAR(invoice_date) = YEAR(CURDATE())`,
          { org: ORG_ID },
        ),
        query(
          `SELECT COALESCE(SUM(unit_cost * qty_on_hand),0) AS v FROM products WHERE org_id = :org`,
          { org: ORG_ID },
        ),
      ])

    res.json({
      openOrders: Number(openOrders[0].c),
      lowStockItems: Number(lowStock[0].c),
      overdueInvoices: Number(overdue[0].c),
      openServiceRequests: Number(openSr[0].c),
      activeContracts: Number(contracts[0].c),
      todaysWorkOrders: Number(workOrders[0].c),
      revenueMTD: Number(revenue[0].v),
      inventoryValue: Number(inventory[0].v),
    })
  }),
)

// ---- Customers ----
router.get(
  '/customers',
  asyncHandler(async (_req, res) => {
    const rows = await query(
      `SELECT c.*, u.full_name AS account_manager_name
              ,COALESCE((SELECT SUM(i.total_amount-i.amount_paid) FROM invoices i
                         WHERE i.customer_id=c.id AND i.org_id=c.org_id
                           AND i.status IN ('sent','partial','overdue')),0) AS accounts_receivable
              ,COALESCE((SELECT SUM(o.total_amount) FROM sales_orders o
                         WHERE o.customer_id=c.id AND o.org_id=c.org_id
                           AND o.status IN ('confirmed','picking','shipped')
                           AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.order_id=o.id)),0) AS unbilled_order_value
       FROM customers c
       LEFT JOIN users u ON u.id = c.account_manager_id
       WHERE c.org_id = :org
       ORDER BY c.name`,
      { org: ORG_ID },
    )
    res.json(rows.map(mapCustomer))
  }),
)

router.post(
  '/customers',
  asyncHandler(async (req, res) => {
    const body = req.body ?? {}
    const name = String(body.name || '').trim()
    if (!name) return res.status(400).json({ error: 'Customer name is required' })
    const status = body.status || 'prospect'
    if (!['active', 'prospect', 'inactive'].includes(status)) return res.status(400).json({ error: 'Choose a valid customer status' })
    const creditLimit = Number(body.creditLimit ?? 50000)
    if (!Number.isFinite(creditLimit) || creditLimit < 0) return res.status(400).json({ error: 'Credit limit cannot be negative' })
    const paymentTerms = String(body.paymentTerms || 'Net 30')
    if (!['Due on receipt', 'Net 15', 'Net 30', 'Net 45', 'Net 60'].includes(paymentTerms)) return res.status(400).json({ error: 'Choose valid payment terms' })
    const id = uuid()
    const countRows = await query(`SELECT COUNT(*) AS c FROM customers WHERE org_id = :org`, {
      org: ORG_ID,
    })
    const customerNo = body.customerNo || `CUS-${1000 + Number(countRows[0].c) + 1}`
    await query(
      `INSERT INTO customers
       (id, org_id, customer_no, name, type, industry, status, email, phone, city, state,
        credit_limit, payment_terms, open_orders, lifetime_value)
       VALUES
       (:id, :org, :customerNo, :name, 'business', :industry, :status, :email, :phone, :city, :state,
        :creditLimit, :paymentTerms, 0, 0)`,
      {
        id,
        org: ORG_ID,
        customerNo,
        name,
        status,
        creditLimit,
        paymentTerms,
        industry: body.industry || 'General',
        email: body.email || null,
        phone: body.phone || null,
        city: body.city || null,
        state: body.state || null,
      },
    )
    const rows = await query(
      `SELECT c.*, u.full_name AS account_manager_name,
              COALESCE((SELECT SUM(i.total_amount-i.amount_paid) FROM invoices i
                        WHERE i.customer_id=c.id AND i.org_id=c.org_id
                          AND i.status IN ('sent','partial','overdue')),0) AS accounts_receivable,
              COALESCE((SELECT SUM(o.total_amount) FROM sales_orders o
                        WHERE o.customer_id=c.id AND o.org_id=c.org_id
                          AND o.status IN ('confirmed','picking','shipped')
                          AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.order_id=o.id)),0) AS unbilled_order_value
       FROM customers c LEFT JOIN users u ON u.id = c.account_manager_id
       WHERE c.id = :id`,
      { id },
    )
    res.status(201).json(mapCustomer(rows[0]))
  }),
)

router.patch('/customers/:id', asyncHandler(async (req, res) => {
  const body = req.body ?? {}
  if (!String(body.name || '').trim()) return res.status(400).json({ error: 'Customer name is required' })
  const status = body.status || 'active'
  if (!['active', 'prospect', 'inactive'].includes(status)) return res.status(400).json({ error: 'Choose a valid customer status' })
  const creditLimit = Number(body.creditLimit ?? 0)
  if (!Number.isFinite(creditLimit) || creditLimit < 0) return res.status(400).json({ error: 'Credit limit cannot be negative' })
  const paymentTerms = String(body.paymentTerms || 'Net 30')
  if (!['Due on receipt', 'Net 15', 'Net 30', 'Net 45', 'Net 60'].includes(paymentTerms)) return res.status(400).json({ error: 'Choose valid payment terms' })
  const result = await query(
    `UPDATE customers SET name=:name,industry=:industry,status=:status,email=:email,phone=:phone,
       city=:city,state=:state,credit_limit=:creditLimit,payment_terms=:paymentTerms
     WHERE id=:id AND org_id=:org`,
    { id: req.params.id, org: ORG_ID, name: String(body.name || '').trim(), industry: body.industry || null,
      status, email: body.email || null, phone: body.phone || null, city: body.city || null,
      state: body.state || null, creditLimit, paymentTerms },
  )
  if (!result.affectedRows) return res.status(404).json({ error: 'Customer not found' })
  const rows = await query(
    `SELECT c.*,u.full_name AS account_manager_name,
            COALESCE((SELECT SUM(i.total_amount-i.amount_paid) FROM invoices i
                      WHERE i.customer_id=c.id AND i.org_id=c.org_id
                        AND i.status IN ('sent','partial','overdue')),0) AS accounts_receivable,
            COALESCE((SELECT SUM(o.total_amount) FROM sales_orders o
                      WHERE o.customer_id=c.id AND o.org_id=c.org_id
                        AND o.status IN ('confirmed','picking','shipped')
                        AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.order_id=o.id)),0) AS unbilled_order_value
     FROM customers c LEFT JOIN users u ON u.id=c.account_manager_id
     WHERE c.id=:id AND c.org_id=:org`,
    { id: req.params.id, org: ORG_ID },
  )
  res.json(mapCustomer(rows[0]))
}))

router.delete('/customers/:id', asyncHandler(async (req, res) => {
  await inTransaction(async (connection) => {
    const [customers] = await connection.execute('SELECT id FROM customers WHERE id=:id AND org_id=:org FOR UPDATE', { id: req.params.id, org: ORG_ID })
    if (!customers[0]) throw Object.assign(new Error('Customer not found'), { status: 404 })
    const references = [
      ['sales_orders', 'orders'], ['invoices', 'invoices'], ['assets', 'assets'],
      ['installed_base', 'installed-base records'], ['service_contracts', 'service contracts'],
      ['service_requests', 'service requests'],
    ]
    for (const [table, label] of references) {
      const [rows] = await connection.execute(`SELECT 1 AS found FROM ${table} WHERE customer_id=:id LIMIT 1`, { id: req.params.id })
      if (rows[0]) throw Object.assign(new Error(`This customer has ${label}; mark the account inactive instead of deleting it.`), { status: 409 })
    }
    await connection.execute('DELETE FROM customers WHERE id=:id AND org_id=:org', { id: req.params.id, org: ORG_ID })
  })
  res.status(204).end()
}))

// ---- Products / Inventory ----
router.get(
  '/products',
  asyncHandler(async (_req, res) => {
    const rows = await query(
      `SELECT * FROM products WHERE org_id = :org ORDER BY sku`,
      { org: ORG_ID },
    )
    res.json(rows.map(mapProduct))
  }),
)

router.post(
  '/products',
  asyncHandler(async (req, res) => {
    const body = req.body ?? {}
    const id = uuid()
    const qty = Number(body.qtyOnHand || 0)
    const sku = String(body.sku || '').trim()
    const name = String(body.name || '').trim()
    if (!sku || !name) return res.status(400).json({ error: 'SKU and name are required' })
    if (!Number.isFinite(qty) || qty < 0) return res.status(400).json({ error: 'Initial quantity cannot be negative' })
    const warehouseCode = body.warehouse || 'WH-WEST'
    const existing = await query(
      'SELECT id FROM products WHERE org_id = :org AND sku = :sku LIMIT 1',
      { org: ORG_ID, sku },
    )
    if (existing.length) return res.status(409).json({ error: `SKU ${sku} already exists. Choose a different SKU.` })
    await inTransaction(async (connection) => {
      await connection.execute(
        `INSERT INTO products
         (id, org_id, sku, name, category_name, product_type, uom, unit_cost, list_price,
          reorder_point, qty_on_hand, qty_reserved, warehouse_code, is_serialized)
         VALUES
         (:id, :org, :sku, :name, :category, 'stock', 'EA', :unitCost, :listPrice,
          :reorderPoint, :qtyOnHand, 0, :warehouse, 0)`,
        {
          id, org: ORG_ID, sku, name,
          category: body.category || 'Controllers', unitCost: Number(body.unitCost || 0),
          listPrice: Number(body.listPrice || 0), reorderPoint: Number(body.reorderPoint || 0),
          qtyOnHand: qty, warehouse: warehouseCode,
        },
      )
      if (qty > 0) {
        const [warehouses] = await connection.execute(
          'SELECT id FROM warehouses WHERE org_id = :org AND code = :code LIMIT 1',
          { org: ORG_ID, code: warehouseCode },
        )
        if (!warehouses[0]) throw Object.assign(new Error('Warehouse not found'), { status: 400 })
        await connection.execute(
          `INSERT INTO inventory_balances (id,product_id,warehouse_id,qty_on_hand,qty_reserved)
           VALUES (:id,:product,:warehouse,:quantity,0)`,
          { id: uuid(), product: id, warehouse: warehouses[0].id, quantity: qty },
        )
        await connection.execute(
          `INSERT INTO inventory_transactions
           (id, org_id, product_id, warehouse_id, txn_type, quantity, reference_type, reference_id, notes)
           VALUES (:id, :org, :product, :warehouse, 'opening', :quantity, 'product', :product, 'Opening stock')`,
          { id: uuid(), org: ORG_ID, product: id, warehouse: warehouses[0].id, quantity: qty },
        )
      }
    })
    const rows = await query(`SELECT * FROM products WHERE id = :id`, { id })
    res.status(201).json(mapProduct(rows[0]))
  }),
)

router.get('/inventory/transactions', asyncHandler(async (_req, res) => {
  const rows = await query(
    `SELECT t.id, t.txn_type AS type, t.quantity, t.reference_type AS referenceType,
            t.notes, t.created_at AS createdAt, p.sku, p.name AS productName, w.code AS warehouse
     FROM inventory_transactions t
     JOIN products p ON p.id = t.product_id
     JOIN warehouses w ON w.id = t.warehouse_id
     WHERE t.org_id = :org ORDER BY t.created_at DESC LIMIT 100`,
    { org: ORG_ID },
  )
  res.json(rows)
}))

router.post('/inventory/adjustments', asyncHandler(async (req, res) => {
  const body = req.body ?? {}
  const quantity = positiveNumber(body.quantity, 'Quantity')
  const direction = body.direction === 'decrease' ? -1 : body.direction === 'increase' ? 1 : 0
  if (!direction) return res.status(400).json({ error: 'Direction must be increase or decrease' })
  await inTransaction(async (connection) => {
    const [products] = await connection.execute(
      'SELECT * FROM products WHERE id = :id AND org_id = :org FOR UPDATE',
      { id: body.productId, org: ORG_ID },
    )
    const product = products[0]
    if (!product) throw Object.assign(new Error('Product not found'), { status: 404 })
    const [warehouses] = await connection.execute(
      'SELECT id FROM warehouses WHERE org_id = :org AND code = :code LIMIT 1',
      { org: ORG_ID, code: product.warehouse_code },
    )
    if (!warehouses[0]) throw Object.assign(new Error('Warehouse not found'), { status: 400 })
    const [balances] = await connection.execute(
      'SELECT * FROM inventory_balances WHERE product_id=:product AND warehouse_id=:warehouse FOR UPDATE',
      { product: product.id, warehouse: warehouses[0].id },
    )
    const balance = balances[0]
    const change = direction * quantity
    if ((!balance && direction < 0) || (balance && Number(balance.qty_on_hand) + change < Number(balance.qty_reserved))) {
      throw Object.assign(new Error('Adjustment would reduce stock below reserved quantity'), { status: 409 })
    }
    await connection.execute('UPDATE products SET qty_on_hand = qty_on_hand + :change WHERE id = :id', { change, id: product.id })
    if (balance) await connection.execute('UPDATE inventory_balances SET qty_on_hand=qty_on_hand+:change WHERE id=:id', { change, id: balance.id })
    else await connection.execute('INSERT INTO inventory_balances (id,product_id,warehouse_id,qty_on_hand,qty_reserved) VALUES (:id,:product,:warehouse,:quantity,0)', { id: uuid(), product: product.id, warehouse: warehouses[0].id, quantity })
    await connection.execute(
      `INSERT INTO inventory_transactions
       (id, org_id, product_id, warehouse_id, txn_type, quantity, reference_type, notes)
       VALUES (:id, :org, :product, :warehouse, 'adjustment', :quantity, 'manual', :notes)`,
      { id: uuid(), org: ORG_ID, product: product.id, warehouse: warehouses[0].id, quantity: change, notes: String(body.reason || '').slice(0, 1000) || null },
    )
  })
  res.status(201).json({ status: 'recorded' })
}))

router.get('/vendors', asyncHandler(async (_req, res) => {
  const rows = await query('SELECT id, vendor_no AS vendorNo, name, email, phone, status FROM vendors WHERE org_id=:org ORDER BY name', { org: ORG_ID })
  res.json(rows)
}))

router.post('/vendors', asyncHandler(async (req, res) => {
  const name = String(req.body?.name || '').trim()
  if (!name) return res.status(400).json({ error: 'Vendor name is required' })
  const id = uuid()
  const vendorNo = `VEN-${id.slice(0, 8).toUpperCase()}`
  await query(
    'INSERT INTO vendors (id,org_id,vendor_no,name,email,phone) VALUES (:id,:org,:vendorNo,:name,:email,:phone)',
    { id, org: ORG_ID, vendorNo, name, email: req.body?.email || null, phone: req.body?.phone || null },
  )
  res.status(201).json({ id, vendorNo, name, email: req.body?.email || '', phone: req.body?.phone || '', status: 'active' })
}))

router.get('/purchase-orders', asyncHandler(async (_req, res) => {
  const rows = await query(
    `SELECT po.*, v.name AS vendor_name,
       creator.full_name AS created_by_name, approver.full_name AS approved_by_name,
       rejector.full_name AS rejected_by_name,
       (SELECT COUNT(*) FROM purchase_order_lines pol WHERE pol.purchase_order_id=po.id) AS line_count
     FROM purchase_orders po JOIN vendors v ON v.id=po.vendor_id
     LEFT JOIN users creator ON creator.id=po.created_by
     LEFT JOIN users approver ON approver.id=po.approved_by
     LEFT JOIN users rejector ON rejector.id=po.rejected_by
     WHERE po.org_id=:org ORDER BY po.created_at DESC`,
    { org: ORG_ID },
  )
  res.json(rows.map((row) => ({ id: row.id, poNo: row.po_no, vendorId: row.vendor_id,
    vendorName: row.vendor_name, warehouse: row.warehouse_code, status: row.status,
    orderDate: row.order_date, expectedDate: row.expected_date, subtotal: Number(row.subtotal),
    createdBy: row.created_by_name, approvedBy: row.approved_by_name, approvedAt: row.approved_at,
    rejectedBy: row.rejected_by_name, rejectedAt: row.rejected_at, approvalNote: row.approval_note,
    lineCount: Number(row.line_count) })))
}))

router.get('/purchase-orders/:id/lines', asyncHandler(async (req, res) => {
  const rows = await query(
    `SELECT pol.*, p.sku, p.name AS product_name,
       GREATEST(pol.qty_received-COALESCE(billed.qty_invoiced,0),0) AS qty_available_to_invoice
     FROM purchase_order_lines pol
     JOIN purchase_orders po ON po.id=pol.purchase_order_id
     JOIN products p ON p.id=pol.product_id
     LEFT JOIN (SELECT purchase_order_line_id,SUM(quantity) AS qty_invoiced FROM vendor_invoice_lines GROUP BY purchase_order_line_id) billed
       ON billed.purchase_order_line_id=pol.id
     WHERE pol.purchase_order_id=:id AND po.org_id=:org ORDER BY pol.line_no`,
    { id: req.params.id, org: ORG_ID },
  )
  res.json(rows.map((line) => ({ id: line.id, productId: line.product_id, sku: line.sku,
    productName: line.product_name, quantity: Number(line.quantity), qtyReceived: Number(line.qty_received),
    qtyAvailableToInvoice: Number(line.qty_available_to_invoice),
    unitCost: Number(line.unit_cost), lineTotal: Number(line.line_total) })))
}))

router.get('/vendor-invoices', asyncHandler(async (_req, res) => {
  const rows = await query(
    `SELECT vi.*,v.name AS vendor_name,po.po_no,creator.full_name AS created_by_name
     FROM vendor_invoices vi JOIN vendors v ON v.id=vi.vendor_id
     JOIN purchase_orders po ON po.id=vi.purchase_order_id
     JOIN users creator ON creator.id=vi.created_by
     WHERE vi.org_id=:org ORDER BY vi.created_at DESC`, { org: ORG_ID })
  res.json(rows.map((row) => ({ id: row.id, vendorName: row.vendor_name, vendorInvoiceNo: row.vendor_invoice_no,
    purchaseOrderId: row.purchase_order_id, poNo: row.po_no, invoiceDate: row.invoice_date,
    dueDate: row.due_date, subtotal: Number(row.subtotal), amountPaid: Number(row.amount_paid),
    balanceDue: roundMoney(Number(row.subtotal) - Number(row.amount_paid)), status: row.status,
    createdBy: row.created_by_name, createdAt: row.created_at })))
}))

router.post('/vendor-invoices', asyncHandler(async (req, res) => {
  const body = req.body ?? {}
  const invoiceNo = String(body.vendorInvoiceNo || '').trim().slice(0, 64)
  if (!invoiceNo || !body.purchaseOrderId) return res.status(400).json({ error: 'Enter the vendor invoice number and select a purchase order' })
  if (!isDateOnly(body.invoiceDate) || !isDateOnly(body.dueDate) || body.dueDate < body.invoiceDate) {
    return res.status(400).json({ error: 'Enter valid invoice and due dates; due date must be on or after invoice date' })
  }
  const requestedLines = Array.isArray(body.lines) ? body.lines : []
  if (!requestedLines.length) return res.status(400).json({ error: 'Add at least one received purchase order line' })
  const invoiceId = uuid()
  const matched = await inTransaction(async (connection) => {
    const [orders] = await connection.execute("SELECT * FROM purchase_orders WHERE id=:id AND org_id=:org AND status IN ('partially_received','received') AND approved_by IS NOT NULL FOR UPDATE", { id: body.purchaseOrderId, org: ORG_ID })
    const order = orders[0]
    if (!order) throw Object.assign(new Error('Select a partially or fully received purchase order'), { status: 409 })
    const [duplicate] = await connection.execute('SELECT id FROM vendor_invoices WHERE org_id=:org AND vendor_id=:vendor AND vendor_invoice_no=:invoiceNo', { org: ORG_ID, vendor: order.vendor_id, invoiceNo })
    if (duplicate.length) throw Object.assign(new Error('This vendor invoice number is already recorded for this vendor'), { status: 409 })
    const [poLines] = await connection.execute('SELECT * FROM purchase_order_lines WHERE purchase_order_id=:po FOR UPDATE', { po: order.id })
    const seen = new Set()
    const resolved = []
    let subtotal = 0
    for (const requested of requestedLines) {
      const line = poLines.find((candidate) => candidate.id === requested.poLineId)
      if (!line) throw Object.assign(new Error('An invoice line does not belong to the selected purchase order'), { status: 400 })
      if (seen.has(line.id)) throw Object.assign(new Error('A purchase order line can only be invoiced once per supplier invoice'), { status: 400 })
      seen.add(line.id)
      const quantity = positiveNumber(requested.quantity, 'Invoice quantity')
      const [billedRows] = await connection.execute('SELECT COALESCE(SUM(quantity),0) AS qty_invoiced FROM vendor_invoice_lines WHERE purchase_order_line_id=:line', { line: line.id })
      const available = Number(line.qty_received) - Number(billedRows[0].qty_invoiced)
      if (quantity - available > 0.000001) throw Object.assign(new Error(`Invoice quantity exceeds received, uninvoiced quantity for ${line.line_no}`), { status: 409 })
      const unitCost = Number(requested.unitCost)
      if (!Number.isFinite(unitCost) || Math.abs(unitCost - Number(line.unit_cost)) > 0.01) {
        throw Object.assign(new Error(`Invoice unit cost does not match the approved PO for line ${line.line_no}`), { status: 409 })
      }
      const lineTotal = roundMoney(quantity * unitCost)
      subtotal = roundMoney(subtotal + lineTotal)
      resolved.push({ poLine: line, quantity, unitCost, lineTotal })
    }
    await connection.execute(
      `INSERT INTO vendor_invoices (id,org_id,vendor_id,purchase_order_id,vendor_invoice_no,invoice_date,due_date,subtotal,status,created_by)
       VALUES (:id,:org,:vendor,:po,:invoiceNo,:invoiceDate,:dueDate,:subtotal,'matched',:actor)`,
      { id: invoiceId, org: ORG_ID, vendor: order.vendor_id, po: order.id, invoiceNo,
        invoiceDate: body.invoiceDate, dueDate: body.dueDate, subtotal, actor: req.user.sub },
    )
    for (const line of resolved) await connection.execute(
      `INSERT INTO vendor_invoice_lines (id,vendor_invoice_id,purchase_order_line_id,quantity,unit_cost,line_total)
       VALUES (:id,:invoice,:poLine,:quantity,:unitCost,:lineTotal)`,
      { id: uuid(), invoice: invoiceId, poLine: line.poLine.id, quantity: line.quantity, unitCost: line.unitCost, lineTotal: line.lineTotal },
    )
    return { invoiceId, vendorId: order.vendor_id, poNo: order.po_no, subtotal }
  })
  const rows = await query(
    `SELECT vi.*,v.name AS vendor_name,creator.full_name AS created_by_name FROM vendor_invoices vi
     JOIN vendors v ON v.id=vi.vendor_id JOIN users creator ON creator.id=vi.created_by WHERE vi.id=:id`, { id: matched.invoiceId })
  const row = rows[0]
  res.status(201).json({ id: row.id, vendorName: row.vendor_name, vendorInvoiceNo: row.vendor_invoice_no,
    purchaseOrderId: row.purchase_order_id, poNo: matched.poNo, invoiceDate: row.invoice_date,
    dueDate: row.due_date, subtotal: Number(row.subtotal), amountPaid: 0, balanceDue: Number(row.subtotal),
    status: row.status, createdBy: row.created_by_name, createdAt: row.created_at })
}))

router.patch('/vendor-invoices/:id/pay', asyncHandler(async (req, res) => {
  const invoice = await inTransaction(async (connection) => {
    const [invoices] = await connection.execute('SELECT * FROM vendor_invoices WHERE id=:id AND org_id=:org FOR UPDATE', { id: req.params.id, org: ORG_ID })
    const row = invoices[0]
    if (!row) throw Object.assign(new Error('Vendor invoice not found'), { status: 404 })
    if (!['matched', 'partial_paid'].includes(row.status)) throw Object.assign(new Error('This vendor invoice cannot accept a payment'), { status: 409 })
    const amount = roundMoney(positiveNumber(req.body?.amount, 'Payment amount'))
    if (amount < 0.01) throw Object.assign(new Error('Payment amount must be at least 0.01'), { status: 400 })
    const balance = roundMoney(Number(row.subtotal) - Number(row.amount_paid))
    if (amount - balance > 0.001) throw Object.assign(new Error('Payment cannot exceed the remaining invoice balance'), { status: 409 })
    const method = String(req.body?.method || '')
    if (!['bank_transfer', 'check', 'card', 'cash', 'other'].includes(method)) throw Object.assign(new Error('Choose a supported payment method'), { status: 400 })
    await connection.execute('INSERT INTO vendor_payments (id,vendor_invoice_id,amount,method,reference,created_by) VALUES (:id,:invoice,:amount,:method,:reference,:actor)',
      { id: uuid(), invoice: row.id, amount, method, reference: String(req.body?.reference || '').trim().slice(0, 120) || null, actor: req.user.sub })
    const nextPaid = roundMoney(Number(row.amount_paid) + amount)
    const nextStatus = nextPaid >= Number(row.subtotal) ? 'paid' : 'partial_paid'
    await connection.execute('UPDATE vendor_invoices SET amount_paid=:paid,status=:status WHERE id=:id', { paid: nextPaid, status: nextStatus, id: row.id })
    return { ...row, amount_paid: nextPaid, status: nextStatus }
  })
  const rows = await query(
    `SELECT vi.*,v.name AS vendor_name,po.po_no,creator.full_name AS created_by_name FROM vendor_invoices vi
     JOIN vendors v ON v.id=vi.vendor_id JOIN purchase_orders po ON po.id=vi.purchase_order_id
     JOIN users creator ON creator.id=vi.created_by WHERE vi.id=:id`, { id: invoice.id })
  const row = rows[0]
  res.json({ id: row.id, vendorName: row.vendor_name, vendorInvoiceNo: row.vendor_invoice_no,
    purchaseOrderId: row.purchase_order_id, poNo: row.po_no, invoiceDate: row.invoice_date, dueDate: row.due_date,
    subtotal: Number(row.subtotal), amountPaid: Number(row.amount_paid), balanceDue: roundMoney(Number(row.subtotal) - Number(row.amount_paid)),
    status: row.status, createdBy: row.created_by_name, createdAt: row.created_at })
}))

router.post('/purchase-orders', asyncHandler(async (req, res) => {
  const body = req.body ?? {}
  const lines = Array.isArray(body.lines) ? body.lines : []
  if (!body.vendorId || !lines.length) return res.status(400).json({ error: 'Choose a vendor and add at least one product line' })
  for (const line of lines) positiveNumber(line.quantity, 'Line quantity')
  const id = uuid()
  await inTransaction(async (connection) => {
    const [vendor] = await connection.execute('SELECT id FROM vendors WHERE id=:id AND org_id=:org', { id: body.vendorId, org: ORG_ID })
    if (!vendor[0]) throw Object.assign(new Error('Vendor not found'), { status: 404 })
    const [count] = await connection.execute('SELECT COUNT(*) AS c FROM purchase_orders WHERE org_id=:org', { org: ORG_ID })
    const poNo = `PO-${5001 + Number(count[0].c)}`
    let subtotal = 0
    const resolved = []
    for (const [index, line] of lines.entries()) {
      const [products] = await connection.execute('SELECT * FROM products WHERE id=:id AND org_id=:org', { id: line.productId, org: ORG_ID })
      const product = products[0]
      if (!product || product.product_type === 'service') throw Object.assign(new Error('Choose a valid stock product'), { status: 400 })
      const quantity = Number(line.quantity)
      const unitCost = Number(line.unitCost ?? product.unit_cost)
      if (!Number.isFinite(unitCost) || unitCost < 0) throw Object.assign(new Error('Unit cost cannot be negative'), { status: 400 })
      const lineTotal = Math.round(quantity * unitCost * 100) / 100
      subtotal += lineTotal
      resolved.push({ product, quantity, unitCost, lineTotal, lineNo: index + 1 })
    }
    await connection.execute(
      `INSERT INTO purchase_orders (id,org_id,po_no,vendor_id,warehouse_code,status,order_date,expected_date,subtotal,created_by)
       VALUES (:id,:org,:poNo,:vendor,:warehouse,'awaiting_approval',:orderDate,:expectedDate,:subtotal,:createdBy)`,
      { id, org: ORG_ID, poNo, vendor: body.vendorId, warehouse: body.warehouse || 'WH-WEST',
        orderDate: new Date().toISOString().slice(0, 10), expectedDate: body.expectedDate || null, subtotal, createdBy: req.user.sub },
    )
    for (const line of resolved) await connection.execute(
      `INSERT INTO purchase_order_lines (id,purchase_order_id,line_no,product_id,quantity,unit_cost,line_total)
       VALUES (:id,:po,:lineNo,:product,:quantity,:unitCost,:lineTotal)`,
      { id: uuid(), po: id, lineNo: line.lineNo, product: line.product.id,
        quantity: line.quantity, unitCost: line.unitCost, lineTotal: line.lineTotal },
    )
  })
  const rows = await query('SELECT po.*,v.name AS vendor_name FROM purchase_orders po JOIN vendors v ON v.id=po.vendor_id WHERE po.id=:id', { id })
  const row = rows[0]
  res.status(201).json({ id: row.id, poNo: row.po_no, vendorId: row.vendor_id, vendorName: row.vendor_name,
    warehouse: row.warehouse_code, status: row.status, orderDate: row.order_date,
    expectedDate: row.expected_date, subtotal: Number(row.subtotal), lineCount: lines.length })
}))

router.patch('/purchase-orders/:id/approval', asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Only an ERP administrator can approve purchase orders' })
  const decision = req.body?.decision
  const note = String(req.body?.note || '').trim().slice(0, 1000)
  if (!['approve', 'reject'].includes(decision)) return res.status(400).json({ error: 'Choose approve or reject' })
  if (decision === 'reject' && note.length < 5) return res.status(400).json({ error: 'Provide a rejection reason (at least 5 characters)' })
  const id = req.params.id
  await inTransaction(async (connection) => {
    const [orders] = await connection.execute('SELECT * FROM purchase_orders WHERE id=:id AND org_id=:org FOR UPDATE', { id, org: ORG_ID })
    const order = orders[0]
    if (!order) throw Object.assign(new Error('Purchase order not found'), { status: 404 })
    if (order.status !== 'awaiting_approval') throw Object.assign(new Error('This purchase order is no longer awaiting approval'), { status: 409 })
    if (order.created_by === req.user.sub) throw Object.assign(new Error('The PO creator cannot approve or reject their own purchase order'), { status: 403 })
    if (decision === 'approve') {
      await connection.execute("UPDATE purchase_orders SET status='ordered',approved_by=:actor,approved_at=CURRENT_TIMESTAMP(3),approval_note=:note WHERE id=:id", { actor: req.user.sub, note: note || null, id })
    } else {
      await connection.execute("UPDATE purchase_orders SET status='rejected',rejected_by=:actor,rejected_at=CURRENT_TIMESTAMP(3),approval_note=:note WHERE id=:id", { actor: req.user.sub, note, id })
    }
  })
  const rows = await query(
    `SELECT po.*,v.name AS vendor_name,creator.full_name AS created_by_name,
            approver.full_name AS approved_by_name,rejector.full_name AS rejected_by_name,
            (SELECT COUNT(*) FROM purchase_order_lines pol WHERE pol.purchase_order_id=po.id) AS line_count
     FROM purchase_orders po JOIN vendors v ON v.id=po.vendor_id
     LEFT JOIN users creator ON creator.id=po.created_by LEFT JOIN users approver ON approver.id=po.approved_by
     LEFT JOIN users rejector ON rejector.id=po.rejected_by WHERE po.id=:id AND po.org_id=:org`, { id, org: ORG_ID })
  const row = rows[0]
  res.json({ id: row.id, poNo: row.po_no, vendorId: row.vendor_id, vendorName: row.vendor_name,
    warehouse: row.warehouse_code, status: row.status, orderDate: row.order_date, expectedDate: row.expected_date,
    subtotal: Number(row.subtotal), lineCount: Number(row.line_count), createdBy: row.created_by_name,
    approvedBy: row.approved_by_name, approvedAt: row.approved_at, rejectedBy: row.rejected_by_name,
    rejectedAt: row.rejected_at, approvalNote: row.approval_note })
}))

router.post('/purchase-orders/:id/receive', asyncHandler(async (req, res) => {
  const received = await inTransaction(async (connection) => {
    const [orders] = await connection.execute('SELECT * FROM purchase_orders WHERE id=:id AND org_id=:org FOR UPDATE', { id: req.params.id, org: ORG_ID })
    const order = orders[0]
    if (!order) throw Object.assign(new Error('Purchase order not found'), { status: 404 })
    if (!['ordered', 'partially_received'].includes(order.status)) throw Object.assign(new Error('This purchase order cannot receive more stock'), { status: 409 })
    const [warehouse] = await connection.execute('SELECT id FROM warehouses WHERE org_id=:org AND code=:code', { org: ORG_ID, code: order.warehouse_code })
    if (!warehouse[0]) throw Object.assign(new Error('Purchase order warehouse not found'), { status: 400 })
    const [lines] = await connection.execute('SELECT * FROM purchase_order_lines WHERE purchase_order_id=:id FOR UPDATE', { id: order.id })
    const requestedLines = req.body?.lines
    if (!Array.isArray(requestedLines) || requestedLines.length === 0) {
      throw Object.assign(new Error('Enter a receipt quantity for at least one purchase order line'), { status: 400 })
    }
    const seenLineIds = new Set()
    let quantityReceived = 0
    for (const requested of requestedLines) {
      const line = lines.find((candidate) => candidate.id === requested.lineId)
      if (!line) throw Object.assign(new Error('A selected line does not belong to this purchase order'), { status: 400 })
      if (seenLineIds.has(line.id)) throw Object.assign(new Error('A purchase order line can only be received once per submission'), { status: 400 })
      seenLineIds.add(line.id)
      const qty = positiveNumber(requested.quantity, 'Receipt quantity')
      const remaining = Number(line.quantity) - Number(line.qty_received)
      if (qty - remaining > 0.000001) throw Object.assign(new Error(`Receipt quantity exceeds the remaining quantity for line ${line.line_no}`), { status: 409 })
      quantityReceived += qty
      await connection.execute('UPDATE products SET qty_on_hand=qty_on_hand+:qty, unit_cost=:cost WHERE id=:id', { qty, cost: line.unit_cost, id: line.product_id })
      const [balances] = await connection.execute('SELECT id FROM inventory_balances WHERE product_id=:product AND warehouse_id=:warehouse FOR UPDATE', { product: line.product_id, warehouse: warehouse[0].id })
      if (balances[0]) await connection.execute('UPDATE inventory_balances SET qty_on_hand=qty_on_hand+:qty WHERE id=:id', { qty, id: balances[0].id })
      else await connection.execute('INSERT INTO inventory_balances (id,product_id,warehouse_id,qty_on_hand,qty_reserved) VALUES (:id,:product,:warehouse,:qty,0)', { id: uuid(), product: line.product_id, warehouse: warehouse[0].id, qty })
      await connection.execute('UPDATE purchase_order_lines SET qty_received=qty_received+:qty WHERE id=:id', { qty, id: line.id })
      await connection.execute(
        `INSERT INTO inventory_transactions (id,org_id,product_id,warehouse_id,txn_type,quantity,reference_type,reference_id,notes)
         VALUES (:id,:org,:product,:warehouse,'receipt',:quantity,'purchase_order',:po,:notes)`,
        { id: uuid(), org: ORG_ID, product: line.product_id, warehouse: warehouse[0].id,
          quantity: qty, po: order.id, notes: order.po_no },
      )
    }
    const [totals] = await connection.execute('SELECT SUM(quantity) AS ordered_qty,SUM(qty_received) AS received_qty FROM purchase_order_lines WHERE purchase_order_id=:id', { id: order.id })
    const nextStatus = Number(totals[0].received_qty) + 0.000001 >= Number(totals[0].ordered_qty) ? 'received' : 'partially_received'
    await connection.execute('UPDATE purchase_orders SET status=:status WHERE id=:id', { status: nextStatus, id: order.id })
    return { quantityReceived, status: nextStatus }
  })
  res.json(received)
}))

// ---- Orders ----
router.get(
  '/orders',
  asyncHandler(async (_req, res) => {
    const rows = await query(
      `SELECT o.*, c.name AS customer_name
       FROM sales_orders o
       JOIN customers c ON c.id = o.customer_id
       WHERE o.org_id = :org
       ORDER BY o.order_date DESC, o.order_no DESC`,
      { org: ORG_ID },
    )
    res.json(rows.map(mapOrder))
  }),
)

router.get(
  '/orders/:id/lines',
  asyncHandler(async (req, res) => {
    const rows = await query(
      `SELECT sol.* FROM sales_order_lines sol JOIN sales_orders so ON so.id=sol.order_id
       WHERE sol.order_id = :id AND so.org_id=:org ORDER BY sol.line_no`,
      { id: req.params.id, org: ORG_ID },
    )
    res.json(rows.map(mapOrderLine))
  }),
)

router.post('/orders/:id/invoice', asyncHandler(async (req, res) => {
  const invoiceId = uuid()
  await inTransaction(async (connection) => {
    const [orders] = await connection.execute(
      `SELECT o.*,c.payment_terms FROM sales_orders o
       JOIN customers c ON c.id=o.customer_id
       WHERE o.id=:id AND o.org_id=:org FOR UPDATE`,
      { id: req.params.id, org: ORG_ID },
    )
    const order = orders[0]
    if (!order) throw Object.assign(new Error('Order not found'), { status: 404 })
    if (!['shipped', 'delivered'].includes(order.status)) throw Object.assign(new Error('Only shipped orders can be invoiced'), { status: 409 })
    const [existing] = await connection.execute('SELECT id FROM invoices WHERE order_id=:id LIMIT 1', { id: order.id })
    if (existing[0]) throw Object.assign(new Error('This order already has an invoice'), { status: 409 })
    const [lines] = await connection.execute('SELECT * FROM sales_order_lines WHERE order_id=:id ORDER BY line_no', { id: order.id })
    const [count] = await connection.execute('SELECT COUNT(*) AS c FROM invoices WHERE org_id=:org', { org: ORG_ID })
    const invoiceNo = `INV-${3101 + Number(count[0].c)}`
    const today = new Date().toISOString().slice(0, 10)
    const dueDate = invoiceDueDate(order.payment_terms)
    const taxAmount = roundMoney(Number(order.tax_amount))
    const taxRate = Number(order.subtotal) > 0 ? taxAmount / Number(order.subtotal) * 100 : 0
    const invoiceTotal = roundMoney(Number(order.total_amount))
    await connection.execute(
      `INSERT INTO invoices (id,org_id,invoice_no,customer_id,order_id,order_no,status,invoice_date,due_date,subtotal,tax_amount,total_amount,amount_paid)
       VALUES (:id,:org,:invoiceNo,:customer,:orderId,:orderNo,'sent',:invoiceDate,:dueDate,:subtotal,:tax,:total,0)`,
      { id: invoiceId, org: ORG_ID, invoiceNo, customer: order.customer_id, orderId: order.id, orderNo: order.order_no,
        invoiceDate: today, dueDate, subtotal: order.subtotal, tax: taxAmount,
        total: invoiceTotal },
    )
    for (const line of lines) await connection.execute(
      `INSERT INTO invoice_lines (id,invoice_id,line_no,product_id,description,quantity,unit_price,tax_rate,line_total)
       VALUES (:id,:invoice,:lineNo,:product,:description,:quantity,:price,:taxRate,:total)`,
      { id: uuid(), invoice: invoiceId, lineNo: line.line_no, product: line.product_id,
        description: line.product_name, quantity: line.quantity, price: line.unit_price, taxRate, total: line.line_total },
    )
    if (Number(order.shipping_amount) > 0) await connection.execute(
      `INSERT INTO invoice_lines (id,invoice_id,line_no,description,quantity,unit_price,tax_rate,line_total)
       VALUES (:id,:invoice,:lineNo,'Shipping',1,:price,0,:total)`,
      { id: uuid(), invoice: invoiceId, lineNo: lines.length + 1,
        price: order.shipping_amount, total: order.shipping_amount },
    )
    await connection.execute(
      'UPDATE customers SET lifetime_value=lifetime_value+:amount WHERE id=:customer AND org_id=:org',
      { amount: invoiceTotal, customer: order.customer_id, org: ORG_ID },
    )
  })
  const rows = await query('SELECT i.*,c.name AS customer_name FROM invoices i JOIN customers c ON c.id=i.customer_id WHERE i.id=:id AND i.org_id=:org', { id: invoiceId, org: ORG_ID })
  res.status(201).json(mapInvoice(rows[0]))
}))

router.post(
  '/orders',
  asyncHandler(async (req, res) => {
    const body = req.body ?? {}
    const lines = Array.isArray(body.lines) ? body.lines : []
    if (!body.customerId || lines.length === 0) return res.status(400).json({ error: 'Choose a customer and at least one order line' })
    if (body.requestedDate && !isDateOnly(body.requestedDate)) return res.status(400).json({ error: 'Requested date must be a valid date' })
    for (const line of lines) {
      positiveNumber(line.quantity, 'Line quantity')
      if (!line.productId) return res.status(400).json({ error: 'Each order line must have a product' })
    }
    const id = uuid()
    await inTransaction(async (connection) => {
      const [countRows] = await connection.execute('SELECT COUNT(*) AS c FROM sales_orders WHERE org_id = :org', { org: ORG_ID })
      const orderNo = body.orderNo || `SO-${24081 + Number(countRows[0].c)}`
      const [customers] = await connection.execute(
        'SELECT status FROM customers WHERE id=:id AND org_id=:org FOR UPDATE',
        { id: body.customerId, org: ORG_ID },
      )
      if (!customers[0]) throw Object.assign(new Error('Customer not found'), { status: 404 })
      if (customers[0].status !== 'active') throw Object.assign(new Error('Only active customers can be selected for a sales order'), { status: 409 })
      const warehouseCode = String(body.warehouse || 'WH-WEST')
      const [warehouses] = await connection.execute(
        'SELECT code FROM warehouses WHERE org_id=:org AND code=:code AND is_active=1 LIMIT 1',
        { org: ORG_ID, code: warehouseCode },
      )
      if (!warehouses[0]) throw Object.assign(new Error('Choose an active warehouse'), { status: 400 })
      let subtotal = 0
      const resolvedLines = []
      for (const [index, line] of lines.entries()) {
        const [products] = await connection.execute(
          'SELECT * FROM products WHERE id = :id AND org_id = :org AND is_active=1 FOR UPDATE',
          { id: line.productId, org: ORG_ID },
        )
        const product = products[0]
        if (!product || product.product_type === 'service') throw Object.assign(new Error('A selected stock product was not found'), { status: 400 })
        const quantity = Number(line.quantity)
        const unitPrice = Number(line.unitPrice ?? product.list_price)
        if (!Number.isFinite(unitPrice) || unitPrice < 0) throw Object.assign(new Error('Line price cannot be negative'), { status: 400 })
        const lineTotal = Math.round(quantity * unitPrice * 100) / 100
        subtotal += lineTotal
        resolvedLines.push({ product, quantity, unitPrice, lineTotal, lineNo: index + 1 })
      }
      subtotal = roundMoney(subtotal)
      const taxRate = salesTaxRatePercent()
      const taxAmount = roundMoney(subtotal * taxRate / 100)
      const shippingAmount = Number(body.shippingAmount || 0)
      if (!Number.isFinite(shippingAmount) || shippingAmount < 0) throw Object.assign(new Error('Shipping cannot be negative'), { status: 400 })
      await connection.execute(
        `INSERT INTO sales_orders
         (id, org_id, order_no, customer_id, status, order_date, requested_date, warehouse_code,
          subtotal, tax_amount, shipping_amount, total_amount, sales_rep, line_count)
         VALUES (:id, :org, :orderNo, :customerId, 'draft', :orderDate, :requestedDate, :warehouse,
          :subtotal, :taxAmount, :shippingAmount, :totalAmount, :salesRep, :lineCount)`,
        { id, org: ORG_ID, orderNo, customerId: body.customerId, orderDate: new Date().toISOString().slice(0, 10),
          requestedDate: body.requestedDate || null, warehouse: warehouseCode, subtotal, taxAmount,
          shippingAmount: roundMoney(shippingAmount), totalAmount: roundMoney(subtotal + taxAmount + shippingAmount),
          salesRep: req.user.email, lineCount: resolvedLines.length },
      )
      for (const line of resolvedLines) {
        await connection.execute(
          `INSERT INTO sales_order_lines
           (id, order_id, line_no, product_id, sku, product_name, quantity, unit_price, line_total)
           VALUES (:id, :orderId, :lineNo, :productId, :sku, :name, :quantity, :unitPrice, :lineTotal)`,
          { id: uuid(), orderId: id, lineNo: line.lineNo, productId: line.product.id, sku: line.product.sku,
            name: line.product.name, quantity: line.quantity, unitPrice: line.unitPrice, lineTotal: line.lineTotal },
        )
      }
      await refreshCustomerOpenOrders(connection, body.customerId)
    })

    const rows = await query(
      `SELECT o.*, c.name AS customer_name
       FROM sales_orders o JOIN customers c ON c.id = o.customer_id
       WHERE o.id = :id`,
      { id },
    )
    res.status(201).json(mapOrder(rows[0]))
  }),
)

router.patch('/orders/:id/confirm', asyncHandler(async (req, res) => {
  await inTransaction(async (connection) => {
    const [orders] = await connection.execute(
      `SELECT o.*,c.status AS customer_status,c.credit_limit
       FROM sales_orders o JOIN customers c ON c.id=o.customer_id
       WHERE o.id=:id AND o.org_id=:org FOR UPDATE`,
      { id: req.params.id, org: ORG_ID },
    )
    const order = orders[0]
    if (!order) throw Object.assign(new Error('Order not found'), { status: 404 })
    if (order.status !== 'draft') throw Object.assign(new Error('Only draft orders can be confirmed'), { status: 409 })
    if (order.customer_status !== 'active') throw Object.assign(new Error('The customer must be active before confirming this order'), { status: 409 })
    const [receivables] = await connection.execute(
      `SELECT COALESCE(SUM(total_amount-amount_paid),0) AS total
       FROM invoices WHERE customer_id=:customer AND org_id=:org AND status IN ('sent','partial','overdue')`,
      { customer: order.customer_id, org: ORG_ID },
    )
    const [unbilledOrders] = await connection.execute(
      `SELECT COALESCE(SUM(o.total_amount),0) AS total FROM sales_orders o
       WHERE o.customer_id=:customer AND o.org_id=:org AND o.status IN ('confirmed','picking','shipped')
         AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.order_id=o.id)`,
      { customer: order.customer_id, org: ORG_ID },
    )
    const creditExposure = Number(receivables[0].total) + Number(unbilledOrders[0].total) + Number(order.total_amount)
    if (creditExposure > Number(order.credit_limit)) {
      throw Object.assign(new Error(`Order exceeds the customer's credit limit. Exposure would be ${creditExposure.toFixed(2)} against ${Number(order.credit_limit).toFixed(2)}.`), { status: 409 })
    }
    const [lines] = await connection.execute('SELECT * FROM sales_order_lines WHERE order_id = :id FOR UPDATE', { id: order.id })
    if (!lines.length) throw Object.assign(new Error('This draft has no order items. Cancel it and create a new order with at least one product.'), { status: 400 })
    const [warehouses] = await connection.execute('SELECT id FROM warehouses WHERE org_id=:org AND code=:code LIMIT 1', { org: ORG_ID, code: order.warehouse_code })
    if (!warehouses[0]) throw Object.assign(new Error('Order warehouse not found'), { status: 400 })
    for (const line of lines) {
      const [balances] = await connection.execute('SELECT * FROM inventory_balances WHERE product_id=:product AND warehouse_id=:warehouse FOR UPDATE', { product: line.product_id, warehouse: warehouses[0].id })
      const balance = balances[0]
      if (!balance || Number(balance.qty_on_hand) - Number(balance.qty_reserved) < Number(line.quantity)) {
        throw Object.assign(new Error(`Insufficient available stock for ${line.sku}`), { status: 409 })
      }
      await connection.execute('UPDATE inventory_balances SET qty_reserved=qty_reserved+:quantity WHERE id=:id', { quantity: line.quantity, id: balance.id })
      await connection.execute('UPDATE products SET qty_reserved = qty_reserved + :quantity WHERE id = :id', { quantity: line.quantity, id: line.product_id })
    }
    await connection.execute("UPDATE sales_orders SET status = 'confirmed' WHERE id = :id", { id: order.id })
  })
  const rows = await query('SELECT o.*, c.name AS customer_name FROM sales_orders o JOIN customers c ON c.id=o.customer_id WHERE o.id=:id', { id: req.params.id })
  res.json(mapOrder(rows[0]))
}))

router.patch('/orders/:id/cancel', asyncHandler(async (req, res) => {
  await inTransaction(async (connection) => {
    const [orders] = await connection.execute(
      'SELECT * FROM sales_orders WHERE id=:id AND org_id=:org FOR UPDATE',
      { id: req.params.id, org: ORG_ID },
    )
    const order = orders[0]
    if (!order) throw Object.assign(new Error('Order not found'), { status: 404 })
    if (!['draft', 'confirmed', 'picking'].includes(order.status)) {
      throw Object.assign(new Error('Only draft or unshipped orders can be cancelled'), { status: 409 })
    }
    if (['confirmed', 'picking'].includes(order.status)) {
      const [lines] = await connection.execute('SELECT * FROM sales_order_lines WHERE order_id=:id FOR UPDATE', { id: order.id })
      const [warehouses] = await connection.execute(
        'SELECT id FROM warehouses WHERE org_id=:org AND code=:code LIMIT 1',
        { org: ORG_ID, code: order.warehouse_code },
      )
      if (!warehouses[0]) throw Object.assign(new Error('Order warehouse not found'), { status: 400 })
      for (const line of lines) {
        const remaining = Number(line.quantity) - Number(line.qty_shipped)
        if (remaining <= 0) continue
        const [balances] = await connection.execute(
          'SELECT * FROM inventory_balances WHERE product_id=:product AND warehouse_id=:warehouse FOR UPDATE',
          { product: line.product_id, warehouse: warehouses[0].id },
        )
        const balance = balances[0]
        if (!balance || Number(balance.qty_reserved) < remaining) {
          throw Object.assign(new Error(`Reserved stock could not be released for ${line.sku}`), { status: 409 })
        }
        await connection.execute('UPDATE inventory_balances SET qty_reserved=qty_reserved-:qty WHERE id=:id', { qty: remaining, id: balance.id })
        await connection.execute('UPDATE products SET qty_reserved=GREATEST(0,qty_reserved-:qty) WHERE id=:id', { qty: remaining, id: line.product_id })
      }
    }
    await connection.execute("UPDATE sales_orders SET status='cancelled' WHERE id=:id", { id: order.id })
    await refreshCustomerOpenOrders(connection, order.customer_id)
  })
  const rows = await query('SELECT o.*,c.name AS customer_name FROM sales_orders o JOIN customers c ON c.id=o.customer_id WHERE o.id=:id AND o.org_id=:org', { id: req.params.id, org: ORG_ID })
  res.json(mapOrder(rows[0]))
}))

router.patch('/orders/:id/ship', asyncHandler(async (req, res) => {
  await inTransaction(async (connection) => {
    const [orders] = await connection.execute('SELECT * FROM sales_orders WHERE id=:id AND org_id=:org FOR UPDATE', { id: req.params.id, org: ORG_ID })
    const order = orders[0]
    if (!order) throw Object.assign(new Error('Order not found'), { status: 404 })
    if (!['confirmed', 'picking'].includes(order.status)) throw Object.assign(new Error('Only confirmed or picking orders can ship'), { status: 409 })
    const [lines] = await connection.execute('SELECT * FROM sales_order_lines WHERE order_id=:id FOR UPDATE', { id: order.id })
    const [warehouses] = await connection.execute('SELECT id FROM warehouses WHERE org_id=:org AND code=:code LIMIT 1', { org: ORG_ID, code: order.warehouse_code })
    if (!warehouses[0]) throw Object.assign(new Error('Order warehouse not found'), { status: 400 })
    for (const line of lines) {
      const remaining = Number(line.quantity) - Number(line.qty_shipped)
      if (remaining <= 0) continue
      const [products] = await connection.execute('SELECT * FROM products WHERE id=:id FOR UPDATE', { id: line.product_id })
      const product = products[0]
      const [balances] = await connection.execute('SELECT * FROM inventory_balances WHERE product_id=:product AND warehouse_id=:warehouse FOR UPDATE', { product: line.product_id, warehouse: warehouses[0].id })
      const balance = balances[0]
      if (!product || !balance || Number(balance.qty_on_hand) < remaining || Number(balance.qty_reserved) < remaining) {
        throw Object.assign(new Error(`Reserved stock is unavailable for ${line.sku}`), { status: 409 })
      }
      await connection.execute('UPDATE products SET qty_on_hand=qty_on_hand-:qty, qty_reserved=qty_reserved-:qty WHERE id=:id', { qty: remaining, id: product.id })
      await connection.execute('UPDATE inventory_balances SET qty_on_hand=qty_on_hand-:qty, qty_reserved=qty_reserved-:qty WHERE id=:id', { qty: remaining, id: balance.id })
      await connection.execute('UPDATE sales_order_lines SET qty_shipped=quantity WHERE id=:id', { id: line.id })
      await connection.execute(
        `INSERT INTO inventory_transactions (id,org_id,product_id,warehouse_id,txn_type,quantity,reference_type,reference_id,notes)
         VALUES (:id,:org,:product,:warehouse,'shipment',:quantity,'sales_order',:orderId,:notes)`,
        { id: uuid(), org: ORG_ID, product: product.id, warehouse: warehouses[0].id, quantity: -remaining, orderId: order.id, notes: order.order_no },
      )
    }
    await connection.execute("UPDATE sales_orders SET status='shipped' WHERE id=:id", { id: order.id })
    await refreshCustomerOpenOrders(connection, order.customer_id)
  })
  const rows = await query('SELECT o.*, c.name AS customer_name FROM sales_orders o JOIN customers c ON c.id=o.customer_id WHERE o.id=:id', { id: req.params.id })
  res.json(mapOrder(rows[0]))
}))

// ---- Invoices ----
router.get(
  '/invoices',
  asyncHandler(async (_req, res) => {
    const rows = await query(
      `SELECT i.*, c.name AS customer_name
       FROM invoices i
       JOIN customers c ON c.id = i.customer_id
       WHERE i.org_id = :org
       ORDER BY i.invoice_date DESC`,
      { org: ORG_ID },
    )
    res.json(rows.map(mapInvoice))
  }),
)

router.get('/invoices/:id/lines', asyncHandler(async (req, res) => {
  const rows = await query(
    `SELECT il.*, p.sku, COALESCE(p.name, '') AS product_name
     FROM invoice_lines il
     JOIN invoices i ON i.id = il.invoice_id
     LEFT JOIN products p ON p.id = il.product_id
     WHERE il.invoice_id = :id AND i.org_id = :org
     ORDER BY il.line_no`,
    { id: req.params.id, org: ORG_ID },
  )
  res.json(rows.map(mapInvoiceLine))
}))

router.get('/invoices/:id/payments', asyncHandler(async (req, res) => {
  const rows = await query(
    `SELECT p.* FROM payments p
     JOIN invoices i ON i.id = p.invoice_id
     WHERE p.invoice_id = :id AND i.org_id = :org
     ORDER BY p.payment_date DESC, p.created_at DESC`,
    { id: req.params.id, org: ORG_ID },
  )
  res.json(rows.map(mapPayment))
}))

router.post(
  '/invoices',
  asyncHandler(async (req, res) => {
    const body = req.body ?? {}
    if (!body.customerId) return res.status(400).json({ error: 'Choose a customer' })
    const id = uuid()
    const countRows = await query(`SELECT COUNT(*) AS c FROM invoices WHERE org_id = :org`, {
      org: ORG_ID,
    })
    const invoiceNo = body.invoiceNo || `INV-${3100 + Number(countRows[0].c) + 1}`
    const requestedLines = Array.isArray(body.lines) ? body.lines : []
    const taxRate = salesTaxRatePercent()
    const resolvedLines = requestedLines.map((line, index) => {
      const quantity = positiveNumber(line.quantity, 'Line quantity')
      const unitPrice = Number(line.unitPrice)
      const discountPct = Number(line.discountPct || 0)
      if (!Number.isFinite(unitPrice) || unitPrice < 0) throw Object.assign(new Error('Line price cannot be negative'), { status: 400 })
      if (!Number.isFinite(discountPct) || discountPct < 0 || discountPct > 100) throw Object.assign(new Error('Discount must be between 0 and 100 percent'), { status: 400 })
      const gross = roundMoney(quantity * unitPrice)
      return { ...line, lineNo: index + 1, quantity, unitPrice, discountPct, lineTotal: roundMoney(gross * (1 - discountPct / 100)), description: String(line.description || 'Service').slice(0, 255) }
    })
    const subtotal = resolvedLines.length ? roundMoney(resolvedLines.reduce((sum, line) => sum + line.lineTotal, 0)) : roundMoney(Number(body.subtotal || body.totalAmount || 0))
    if (!Number.isFinite(subtotal) || subtotal <= 0) return res.status(400).json({ error: 'Invoice amount must be greater than zero' })
    const taxAmount = roundMoney(subtotal * taxRate / 100)
    const totalAmount = roundMoney(subtotal + taxAmount)
    const today = new Date().toISOString().slice(0, 10)
    const invoiceDate = body.invoiceDate || today
    if (!isDateOnly(invoiceDate)) return res.status(400).json({ error: 'Invoice date must be a valid date' })
    if (body.dueDate && !isDateOnly(body.dueDate)) return res.status(400).json({ error: 'Due date must be a valid date' })
    const asDraft = body.asDraft === true || body.status === 'draft'
    const status = asDraft ? 'draft' : 'sent'
    const notes = body.notes != null ? String(body.notes).slice(0, 2000) : null

    await inTransaction(async (connection) => {
      const [customers] = await connection.execute(
        'SELECT id,payment_terms,status FROM customers WHERE id=:id AND org_id=:org FOR UPDATE',
        { id: body.customerId, org: ORG_ID },
      )
      if (!customers[0]) throw Object.assign(new Error('Customer not found'), { status: 404 })
      if (customers[0].status !== 'active') {
        throw Object.assign(new Error('Only active customers can be selected for an invoice'), { status: 409 })
      }
      const dueDate = body.dueDate || invoiceDueDate(customers[0].payment_terms)
      if (dueDate < invoiceDate) {
        throw Object.assign(new Error('Due date must be on or after the invoice date'), { status: 400 })
      }
      await connection.execute(
        `INSERT INTO invoices
         (id, org_id, invoice_no, customer_id, status, invoice_date, due_date,
          subtotal, tax_amount, total_amount, amount_paid, notes)
         VALUES (:id, :org, :invoiceNo, :customerId, :status, :invoiceDate, :dueDate,
          :subtotal, :taxAmount, :totalAmount, 0, :notes)`,
        { id, org: ORG_ID, invoiceNo, customerId: body.customerId, status, invoiceDate,
          dueDate, subtotal, taxAmount, totalAmount, notes },
      )
      const linesToInsert = resolvedLines.length ? resolvedLines : [{ lineNo: 1, description: String(body.description || 'Professional services').slice(0, 255), quantity: 1, unitPrice: subtotal, lineTotal: subtotal }]
      for (const line of linesToInsert) {
        await connection.execute(
          `INSERT INTO invoice_lines (id,invoice_id,line_no,product_id,description,quantity,unit_price,tax_rate,line_total)
           VALUES (:id,:invoice,:lineNo,:product,:description,:quantity,:price,:taxRate,:total)`,
          { id: uuid(), invoice: id, lineNo: line.lineNo, product: line.productId || null, description: line.discountPct ? `${line.description} (Discount ${line.discountPct}%)` : line.description, quantity: line.quantity, price: line.unitPrice, taxRate, total: line.lineTotal },
        )
      }
      if (status === 'sent') {
        await connection.execute('UPDATE customers SET lifetime_value=lifetime_value+:amount WHERE id=:id AND org_id=:org', {
          amount: totalAmount, id: body.customerId, org: ORG_ID,
        })
      }
    })

    const rows = await query(
      `SELECT i.*, c.name AS customer_name
       FROM invoices i JOIN customers c ON c.id = i.customer_id
       WHERE i.id = :id`,
      { id },
    )
    res.status(201).json(mapInvoice(rows[0]))
  }),
)

router.patch('/invoices/:id', asyncHandler(async (req, res) => {
  const body = req.body ?? {}
  await inTransaction(async (connection) => {
    const [invoices] = await connection.execute(
      'SELECT * FROM invoices WHERE id=:id AND org_id=:org FOR UPDATE',
      { id: req.params.id, org: ORG_ID },
    )
    const invoice = invoices[0]
    if (!invoice) throw Object.assign(new Error('Invoice not found'), { status: 404 })
    if (invoice.status !== 'draft') throw Object.assign(new Error('Only draft invoices can be edited'), { status: 409 })

    let customerId = invoice.customer_id
    if (body.customerId && body.customerId !== invoice.customer_id) {
      const [customers] = await connection.execute(
        'SELECT id,status,payment_terms FROM customers WHERE id=:id AND org_id=:org FOR UPDATE',
        { id: body.customerId, org: ORG_ID },
      )
      if (!customers[0]) throw Object.assign(new Error('Customer not found'), { status: 404 })
      if (customers[0].status !== 'active') {
        throw Object.assign(new Error('Only active customers can be selected for an invoice'), { status: 409 })
      }
      customerId = customers[0].id
    }

    const invoiceDate = body.invoiceDate || (invoice.invoice_date instanceof Date
      ? invoice.invoice_date.toISOString().slice(0, 10)
      : String(invoice.invoice_date).slice(0, 10))
    const dueDate = body.dueDate || (invoice.due_date instanceof Date
      ? invoice.due_date.toISOString().slice(0, 10)
      : String(invoice.due_date).slice(0, 10))
    if (!isDateOnly(invoiceDate) || !isDateOnly(dueDate)) {
      throw Object.assign(new Error('Invoice and due dates must be valid dates'), { status: 400 })
    }
    if (dueDate < invoiceDate) {
      throw Object.assign(new Error('Due date must be on or after the invoice date'), { status: 400 })
    }

    let subtotal = Number(invoice.subtotal)
    let taxAmount = Number(invoice.tax_amount)
    let totalAmount = Number(invoice.total_amount)
    const taxRate = salesTaxRatePercent()
    const description = body.description != null
      ? String(body.description).slice(0, 255)
      : null
    if (body.subtotal != null || body.totalAmount != null) {
      subtotal = roundMoney(Number(body.subtotal ?? body.totalAmount))
      if (!Number.isFinite(subtotal) || subtotal <= 0) {
        throw Object.assign(new Error('Invoice amount must be greater than zero'), { status: 400 })
      }
      taxAmount = roundMoney(subtotal * taxRate / 100)
      totalAmount = roundMoney(subtotal + taxAmount)
    }
    const notes = body.notes !== undefined ? String(body.notes || '').slice(0, 2000) || null : invoice.notes

    await connection.execute(
      `UPDATE invoices
       SET customer_id=:customerId, invoice_date=:invoiceDate, due_date=:dueDate,
           subtotal=:subtotal, tax_amount=:taxAmount, total_amount=:totalAmount, notes=:notes
       WHERE id=:id`,
      { customerId, invoiceDate, dueDate, subtotal, taxAmount, totalAmount, notes, id: invoice.id },
    )

    if (body.subtotal != null || body.totalAmount != null || description != null) {
      const [lines] = await connection.execute(
        'SELECT id FROM invoice_lines WHERE invoice_id=:id ORDER BY line_no LIMIT 1',
        { id: invoice.id },
      )
      if (lines[0]) {
        await connection.execute(
          `UPDATE invoice_lines
           SET description=COALESCE(:description, description), quantity=1, unit_price=:price, tax_rate=:taxRate, line_total=:total
           WHERE id=:id`,
          {
            description,
            price: subtotal,
            taxRate,
            total: subtotal,
            id: lines[0].id,
          },
        )
      }
    }
  })

  const rows = await query(
    'SELECT i.*,c.name AS customer_name FROM invoices i JOIN customers c ON c.id=i.customer_id WHERE i.id=:id AND i.org_id=:org',
    { id: req.params.id, org: ORG_ID },
  )
  res.json(mapInvoice(rows[0]))
}))

router.patch('/invoices/:id/issue', asyncHandler(async (req, res) => {
  await inTransaction(async (connection) => {
    const [invoices] = await connection.execute(
      'SELECT * FROM invoices WHERE id=:id AND org_id=:org FOR UPDATE',
      { id: req.params.id, org: ORG_ID },
    )
    const invoice = invoices[0]
    if (!invoice) throw Object.assign(new Error('Invoice not found'), { status: 404 })
    if (invoice.status !== 'draft') throw Object.assign(new Error('Only draft invoices can be issued'), { status: 409 })
    const [customers] = await connection.execute(
      'SELECT id,status FROM customers WHERE id=:id AND org_id=:org FOR UPDATE',
      { id: invoice.customer_id, org: ORG_ID },
    )
    if (!customers[0] || customers[0].status !== 'active') {
      throw Object.assign(new Error('The customer must be active before issuing this invoice'), { status: 409 })
    }
    await connection.execute("UPDATE invoices SET status='sent' WHERE id=:id", { id: invoice.id })
    await connection.execute(
      'UPDATE customers SET lifetime_value=lifetime_value+:amount WHERE id=:id AND org_id=:org',
      { amount: Number(invoice.total_amount), id: invoice.customer_id, org: ORG_ID },
    )
  })
  const rows = await query(
    'SELECT i.*,c.name AS customer_name FROM invoices i JOIN customers c ON c.id=i.customer_id WHERE i.id=:id AND i.org_id=:org',
    { id: req.params.id, org: ORG_ID },
  )
  res.json(mapInvoice(rows[0]))
}))

router.patch('/invoices/:id/void', asyncHandler(async (req, res) => {
  await inTransaction(async (connection) => {
    const [invoices] = await connection.execute(
      'SELECT * FROM invoices WHERE id=:id AND org_id=:org FOR UPDATE',
      { id: req.params.id, org: ORG_ID },
    )
    const invoice = invoices[0]
    if (!invoice) throw Object.assign(new Error('Invoice not found'), { status: 404 })
    if (!['draft', 'sent', 'overdue'].includes(invoice.status)) {
      throw Object.assign(new Error('Only unpaid draft or issued invoices can be voided'), { status: 409 })
    }
    if (Number(invoice.amount_paid) > 0) {
      throw Object.assign(new Error('Invoices with payments cannot be voided'), { status: 409 })
    }
    await connection.execute("UPDATE invoices SET status='void' WHERE id=:id", { id: invoice.id })
    if (invoice.status === 'sent' || invoice.status === 'overdue') {
      await connection.execute(
        'UPDATE customers SET lifetime_value=GREATEST(lifetime_value-:amount,0) WHERE id=:id AND org_id=:org',
        { amount: Number(invoice.total_amount), id: invoice.customer_id, org: ORG_ID },
      )
    }
  })
  const rows = await query(
    'SELECT i.*,c.name AS customer_name FROM invoices i JOIN customers c ON c.id=i.customer_id WHERE i.id=:id AND i.org_id=:org',
    { id: req.params.id, org: ORG_ID },
  )
  res.json(mapInvoice(rows[0]))
}))

router.patch(
  '/invoices/:id/pay',
  asyncHandler(async (req, res) => {
    const rawAmount = positiveNumber(req.body?.amount, 'Payment amount')
    const amount = roundMoney(rawAmount)
    if (amount <= 0) return res.status(400).json({ error: 'Payment amount must be at least one cent' })
    const method = String(req.body?.method || '').trim()
    if (!['cash', 'check', 'bank_transfer', 'card', 'other'].includes(method)) {
      return res.status(400).json({ error: 'Choose a valid payment method' })
    }
    await inTransaction(async (connection) => {
      const [invoices] = await connection.execute(
        'SELECT * FROM invoices WHERE id=:id AND org_id=:org FOR UPDATE',
        { id: req.params.id, org: ORG_ID },
      )
      const invoice = invoices[0]
      if (!invoice) throw Object.assign(new Error('Invoice not found'), { status: 404 })
      if (!['sent', 'partial', 'overdue'].includes(invoice.status)) throw Object.assign(new Error('Only issued invoices can receive payments'), { status: 409 })
      if (req.body?.paymentDate && !isDateOnly(req.body.paymentDate)) throw Object.assign(new Error('Payment date must be a valid date'), { status: 400 })
      const balance = Number(invoice.total_amount) - Number(invoice.amount_paid)
      if (amount > balance) throw Object.assign(new Error('Payment exceeds the invoice balance'), { status: 400 })
      const paymentNo = `PAY-${uuid().slice(0, 8).toUpperCase()}`
      await connection.execute(
        `INSERT INTO payments (id,org_id,invoice_id,payment_no,payment_date,amount,method,reference)
         VALUES (:id,:org,:invoice,:paymentNo,:paymentDate,:amount,:method,:reference)`,
        { id: uuid(), org: ORG_ID, invoice: invoice.id, paymentNo,
          paymentDate: req.body?.paymentDate || new Date().toISOString().slice(0, 10),
          amount, method, reference: String(req.body?.reference || '').slice(0, 100) || null },
      )
      const amountPaid = Number(invoice.amount_paid) + amount
      await connection.execute(
        'UPDATE invoices SET amount_paid=:paid, status=:status WHERE id=:id',
        { paid: amountPaid, status: amountPaid >= Number(invoice.total_amount) ? 'paid' : 'partial', id: invoice.id },
      )
    })
    const rows = await query(
      `SELECT i.*, c.name AS customer_name
       FROM invoices i JOIN customers c ON c.id = i.customer_id
       WHERE i.id = :id`,
      { id: req.params.id },
    )
    res.json(mapInvoice(rows[0]))
  }),
)

// ---- Assets ----
router.get(
  '/assets',
  asyncHandler(async (_req, res) => {
    const rows = await query(
      `SELECT a.*, c.name AS customer_name
       FROM assets a
       JOIN customers c ON c.id = a.customer_id
       WHERE a.org_id = :org
       ORDER BY a.asset_tag`,
      { org: ORG_ID },
    )
    res.json(rows.map(mapAsset))
  }),
)

router.post(
  '/assets',
  asyncHandler(async (req, res) => {
    const body = req.body ?? {}
    const productId = body.productId || null
    let productName = body.productName || 'Equipment'
    if (productId) {
      const productRows = await query(
        `SELECT id, name, product_type FROM products WHERE id = :productId AND org_id = :org LIMIT 1`,
        { productId, org: ORG_ID },
      )
      if (!productRows[0]) return res.status(400).json({ error: 'Selected product was not found' })
      if (productRows[0].product_type === 'service') return res.status(400).json({ error: 'A service cannot be registered as an installed asset' })
      productName = productRows[0].name
    }
    const id = uuid()
    const countRows = await query(`SELECT COUNT(*) AS c FROM assets WHERE org_id = :org`, {
      org: ORG_ID,
    })
    const assetTag = body.assetTag || `AST-${8800 + Number(countRows[0].c) + 1}`
    const today = new Date().toISOString().slice(0, 10)

    await query(
      `INSERT INTO assets
       (id, org_id, asset_tag, serial_number, product_id, product_name, customer_id, name, status,
        install_date, warranty_end, location_name, health_status)
       VALUES
       (:id, :org, :assetTag, :serialNumber, :productId, :productName, :customerId, :name, 'installed',
        :installDate, :warrantyEnd, :location, 'healthy')`,
      {
        id,
        org: ORG_ID,
        assetTag,
        serialNumber: body.serialNumber || `SN-${Date.now()}`,
        productId,
        productName,
        customerId: body.customerId,
        name: body.name || 'Installed asset',
        installDate: today,
        warrantyEnd: new Date(Date.now() + 2 * 365 * 86400000).toISOString().slice(0, 10),
        location: body.location || 'Customer site',
      },
    )

    const rows = await query(
      `SELECT a.*, c.name AS customer_name
       FROM assets a JOIN customers c ON c.id = a.customer_id
       WHERE a.id = :id`,
      { id },
    )
    res.status(201).json(mapAsset(rows[0]))
  }),
)

// ---- Contracts ----
router.get(
  '/contracts',
  asyncHandler(async (_req, res) => {
    const rows = await query(
      `SELECT sc.*, c.name AS customer_name
       FROM service_contracts sc
       JOIN customers c ON c.id = sc.customer_id
       WHERE sc.org_id = :org
       ORDER BY sc.start_date DESC`,
      { org: ORG_ID },
    )
    res.json(rows.map(mapContract))
  }),
)

router.post(
  '/contracts',
  asyncHandler(async (req, res) => {
    const body = req.body ?? {}
    const id = uuid()
    const countRows = await query(
      `SELECT COUNT(*) AS c FROM service_contracts WHERE org_id = :org`,
      { org: ORG_ID },
    )
    const contractNo = body.contractNo || `CNT-${500 + Number(countRows[0].c) + 1}`

    await query(
      `INSERT INTO service_contracts
       (id, org_id, contract_no, customer_id, name, contract_type, status, start_date, end_date,
        sla_response_hours, sla_resolve_hours, coverage, annual_value, asset_count)
       VALUES
       (:id, :org, :contractNo, :customerId, :name, :contractType, 'draft', :startDate, :endDate,
        :slaResponseHours, :slaResolveHours, :coverage, :annualValue, 0)`,
      {
        id,
        org: ORG_ID,
        contractNo,
        customerId: body.customerId,
        name: body.name || 'Service agreement',
        contractType: body.contractType || 'maintenance',
        startDate: body.startDate,
        endDate: body.endDate,
        slaResponseHours: Number(body.slaResponseHours || 8),
        slaResolveHours: Number(body.slaResolveHours || 48),
        coverage: body.coverage || '8x5',
        annualValue: Number(body.annualValue || 0),
      },
    )

    const rows = await query(
      `SELECT sc.*, c.name AS customer_name
       FROM service_contracts sc JOIN customers c ON c.id = sc.customer_id
       WHERE sc.id = :id`,
      { id },
    )
    res.status(201).json(mapContract(rows[0]))
  }),
)

router.patch(
  '/contracts/:id/activate',
  asyncHandler(async (req, res) => {
    const result = await query(
      `UPDATE service_contracts SET status = 'active'
       WHERE id = :id AND org_id = :org AND status = 'draft'`,
      { id: req.params.id, org: ORG_ID },
    )
    if (!result.affectedRows) {
      const rows = await query(
        `SELECT status FROM service_contracts WHERE id = :id AND org_id = :org`,
        { id: req.params.id, org: ORG_ID },
      )
      if (!rows[0]) throw Object.assign(new Error('Contract not found'), { status: 404 })
      throw Object.assign(new Error('Only draft contracts can be activated'), { status: 409 })
    }
    const rows = await query(
      `SELECT sc.*, c.name AS customer_name
       FROM service_contracts sc JOIN customers c ON c.id = sc.customer_id
       WHERE sc.id = :id AND sc.org_id = :org`,
      { id: req.params.id, org: ORG_ID },
    )
    res.json(mapContract(rows[0]))
  }),
)

router.patch(
  '/contracts/:id/cancel',
  asyncHandler(async (req, res) => {
    const result = await query(
      `UPDATE service_contracts SET status = 'cancelled'
       WHERE id = :id AND org_id = :org AND status IN ('draft','active')`,
      { id: req.params.id, org: ORG_ID },
    )
    if (!result.affectedRows) {
      const rows = await query(
        `SELECT status FROM service_contracts WHERE id = :id AND org_id = :org`,
        { id: req.params.id, org: ORG_ID },
      )
      if (!rows[0]) throw Object.assign(new Error('Contract not found'), { status: 404 })
      throw Object.assign(new Error('Only draft or active contracts can be cancelled'), { status: 409 })
    }
    const rows = await query(
      `SELECT sc.*, c.name AS customer_name
       FROM service_contracts sc JOIN customers c ON c.id = sc.customer_id
       WHERE sc.id = :id AND sc.org_id = :org`,
      { id: req.params.id, org: ORG_ID },
    )
    res.json(mapContract(rows[0]))
  }),
)

// ---- Service requests ----
router.get(
  '/service-requests',
  asyncHandler(async (req, res) => {
    const rows = await query(
      `SELECT sr.*, c.name AS customer_name
       FROM service_requests sr
       JOIN customers c ON c.id = sr.customer_id
       WHERE sr.org_id = :org
       ORDER BY sr.reported_at DESC`,
      { org: ORG_ID },
    )
    res.json(rows.map(mapServiceRequest))
  }),
)

router.post(
  '/service-requests',
  asyncHandler(async (req, res) => {
    const body = req.body ?? {}
    const customerId = String(body.customerId || '').trim()
    if (!customerId) throw Object.assign(new Error('Customer is required'), { status: 400 })
    const customers = await query(
      `SELECT id FROM customers WHERE id = :id AND org_id = :org`,
      { id: customerId, org: ORG_ID },
    )
    if (!customers[0]) throw Object.assign(new Error('Customer not found'), { status: 400 })

    const id = uuid()
    const countRows = await query(
      `SELECT COUNT(*) AS c FROM service_requests WHERE org_id = :org`,
      { org: ORG_ID },
    )
    const requestNo = body.requestNo || `SR-${9000 + Number(countRows[0].c) + 1}`

    let contractNo = body.contractNo || null
    let contractId = null
    if (!contractNo) {
      const contracts = await query(
        `SELECT id, contract_no FROM service_contracts
         WHERE org_id = :org AND customer_id = :customerId AND status = 'active'
         ORDER BY start_date DESC LIMIT 1`,
        { org: ORG_ID, customerId },
      )
      if (contracts[0]) {
        contractId = contracts[0].id
        contractNo = contracts[0].contract_no
      }
    }

    let assetId = null
    if (body.assetTag) {
      const assets = await query(
        `SELECT id FROM assets
         WHERE asset_tag = :tag AND org_id = :org AND customer_id = :customerId
         LIMIT 1`,
        { tag: body.assetTag, org: ORG_ID, customerId },
      )
      if (!assets[0]) {
        throw Object.assign(new Error('Asset must belong to the selected customer'), { status: 400 })
      }
      assetId = assets[0].id
    }

    const now = new Date()
    const due = new Date(now.getTime() + 24 * 60 * 60 * 1000)

    await query(
      `INSERT INTO service_requests
       (id, org_id, request_no, customer_id, asset_id, asset_tag, contract_id, contract_no,
        priority, status, request_type, subject, description, reported_at, due_at)
       VALUES
       (:id, :org, :requestNo, :customerId, :assetId, :assetTag, :contractId, :contractNo,
        :priority, 'open', :requestType, :subject, :description, :reportedAt, :dueAt)`,
      {
        id,
        org: ORG_ID,
        requestNo,
        customerId,
        assetId,
        assetTag: body.assetTag || null,
        contractId,
        contractNo,
        priority: body.priority || 'medium',
        requestType: body.requestType || 'break_fix',
        subject: body.subject || 'New service request',
        description: body.description || null,
        reportedAt: now.toISOString().slice(0, 19).replace('T', ' '),
        dueAt: due.toISOString().slice(0, 19).replace('T', ' '),
      },
    )

    const rows = await query(
      `SELECT sr.*, c.name AS customer_name
       FROM service_requests sr JOIN customers c ON c.id = sr.customer_id
       WHERE sr.id = :id`,
      { id },
    )
    res.status(201).json(mapServiceRequest(rows[0]))
  }),
)

router.patch('/service-requests/:id/status', asyncHandler(async (req, res) => {
  const transitions = { open: ['assigned'], assigned: ['in_progress', 'open'], in_progress: ['on_hold', 'resolved'], on_hold: ['in_progress', 'cancelled'], resolved: ['closed'] }
  await inTransaction(async (connection) => {
    const [requests] = await connection.execute('SELECT * FROM service_requests WHERE id=:id AND org_id=:org FOR UPDATE', { id: req.params.id, org: ORG_ID })
    const serviceRequest = requests[0]
    if (!serviceRequest) throw Object.assign(new Error('Service request not found'), { status: 404 })
    const nextStatus = req.body?.status
    if (!(transitions[serviceRequest.status] || []).includes(nextStatus)) throw Object.assign(new Error('That service request status transition is not allowed'), { status: 409 })
    let assignee = serviceRequest.assignee
    if (nextStatus === 'assigned' && !assignee) {
      const [users] = await connection.execute('SELECT full_name FROM users WHERE id=:id', { id: req.user.sub })
      assignee = users[0]?.full_name || req.user.email
    }
    await connection.execute('UPDATE service_requests SET status=:status,assignee=:assignee WHERE id=:id',
      { status: nextStatus, assignee, id: serviceRequest.id })
  })
  const rows = await query('SELECT sr.*,c.name AS customer_name FROM service_requests sr JOIN customers c ON c.id=sr.customer_id WHERE sr.id=:id AND sr.org_id=:org', { id: req.params.id, org: ORG_ID })
  res.json(mapServiceRequest(rows[0]))
}))

// ---- Field work orders ----
router.get(
  '/work-orders',
  asyncHandler(async (req, res) => {
    const rows = await query(
      `SELECT wo.* FROM field_service_work_orders wo
       WHERE wo.org_id = :org
       ORDER BY wo.scheduled_start DESC`,
      { org: ORG_ID },
    )
    res.json(rows.map(mapWorkOrder))
  }),
)

router.post(
  '/work-orders',
  asyncHandler(async (req, res) => {
    const body = req.body ?? {}
    const id = uuid()
    await inTransaction(async (connection) => {
      const [requests] = await connection.execute(
        `SELECT sr.*, c.name AS customer_name
         FROM service_requests sr
         JOIN customers c ON c.id = sr.customer_id
         WHERE sr.request_no = :requestNo AND sr.org_id = :org
         LIMIT 1 FOR UPDATE`,
        { requestNo: body.requestNo, org: ORG_ID },
      )
      const request = requests[0]
      if (!request) throw Object.assign(new Error('Service request not found'), { status: 400 })
      if (['resolved', 'closed', 'cancelled'].includes(request.status)) {
        throw Object.assign(new Error('A work order cannot be created for a closed service request'), { status: 409 })
      }

      const [openOrders] = await connection.execute(
        `SELECT id FROM field_service_work_orders
         WHERE service_request_id = :requestId AND org_id = :org
           AND status IN ('scheduled','en_route','on_site')
         LIMIT 1 FOR UPDATE`,
        { requestId: request.id, org: ORG_ID },
      )
      if (openOrders[0]) {
        throw Object.assign(new Error('An open work order already exists for this service request'), { status: 409 })
      }

      const [techs] = body.technicianId
        ? await connection.execute(
          `SELECT ft.* FROM field_technicians ft
           JOIN users u ON u.id = ft.user_id
           WHERE ft.id = :technicianId AND u.org_id = :org LIMIT 1`,
          { technicianId: body.technicianId, org: ORG_ID },
        )
        : await connection.execute(
          `SELECT ft.* FROM field_technicians ft
           JOIN users u ON u.id = ft.user_id
           WHERE ft.full_name = :name AND u.org_id = :org LIMIT 1`,
          { name: body.technician || '', org: ORG_ID },
        )
      const tech = techs[0]
      if (!tech) throw Object.assign(new Error('Choose a valid technician'), { status: 400 })
      if (Number(tech.is_available) === 0) {
        throw Object.assign(new Error('The selected technician is unavailable'), { status: 409 })
      }

      const [numberRows] = await connection.execute(
        `SELECT MAX(CAST(SUBSTRING(work_order_no, 4) AS UNSIGNED)) AS maxNumber
         FROM field_service_work_orders
         WHERE org_id = :org AND work_order_no REGEXP '^WO-[0-9]+$'`,
        { org: ORG_ID },
      )
      // Counts fail when older work orders have been deleted or numbering has gaps.
      // Continue from the highest existing number so a valid number is never reused.
      const workOrderNo = body.workOrderNo || `WO-${Math.max(4400, Number(numberRows[0].maxNumber) || 0) + 1}`
      await connection.execute(
        `INSERT INTO field_service_work_orders
         (id, org_id, work_order_no, service_request_id, request_no, technician_id, technician_name,
          customer_name, status, priority, scheduled_start, scheduled_end, site_name)
         VALUES
         (:id, :org, :workOrderNo, :serviceRequestId, :requestNo, :technicianId, :technicianName,
          :customerName, 'scheduled', :priority, :scheduledStart, :scheduledEnd, :site)`,
        {
          id,
          org: ORG_ID,
          workOrderNo,
          serviceRequestId: request.id,
          requestNo: request.request_no,
          technicianId: tech.id,
          technicianName: tech.full_name,
          customerName: request.customer_name,
          priority: request.priority || 'medium',
          scheduledStart: (body.scheduledStart || '').replace('T', ' '),
          scheduledEnd: (body.scheduledEnd || '').replace('T', ' '),
          site: body.site || 'Customer site',
        },
      )
      await connection.execute(
        "UPDATE service_requests SET status='assigned' WHERE id=:id AND org_id=:org AND status IN ('open','assigned')",
        { id: request.id, org: ORG_ID },
      )
    })

    const rows = await query(
      `SELECT * FROM field_service_work_orders WHERE id = :id AND org_id = :org`,
      { id, org: ORG_ID },
    )
    res.status(201).json(mapWorkOrder(rows[0]))
  }),
)

router.patch(
  '/work-orders/:id/advance',
  asyncHandler(async (req, res) => {
    const flow = ['scheduled', 'en_route', 'on_site', 'completed']
    await inTransaction(async (connection) => {
      const [rows] = await connection.execute(
        `SELECT wo.*,ft.user_id AS technician_user_id FROM field_service_work_orders wo
         LEFT JOIN field_technicians ft ON ft.id=wo.technician_id
         WHERE wo.id=:id AND wo.org_id=:org FOR UPDATE`,
        { id: req.params.id, org: ORG_ID },
      )
      const current = rows[0]
      if (!current) throw Object.assign(new Error('Work order not found'), { status: 404 })
      if (req.user.role === 'field_tech' && current.technician_user_id !== req.user.sub) {
        throw Object.assign(new Error('You can only update work assigned to you'), { status: 403 })
      }
      const idx = flow.indexOf(current.status)
      if (idx < 0 || idx >= flow.length - 1) {
        throw Object.assign(new Error('This work order cannot advance further'), { status: 409 })
      }
      const next = flow[idx + 1]
      const [result] = await connection.execute(
        `UPDATE field_service_work_orders SET status=:status,
           actual_start=CASE WHEN :status='on_site' THEN COALESCE(actual_start,CURRENT_TIMESTAMP(3)) ELSE actual_start END,
           actual_end=CASE WHEN :status='completed' THEN CURRENT_TIMESTAMP(3) ELSE actual_end END
         WHERE id=:id AND org_id=:org AND status=:currentStatus`,
        { status: next, id: current.id, org: ORG_ID, currentStatus: current.status },
      )
      if (!result.affectedRows) {
        throw Object.assign(new Error('Work order status changed; refresh and try again'), { status: 409 })
      }
      if (next === 'on_site') await connection.execute("UPDATE service_requests SET status='in_progress' WHERE id=:id", { id: current.service_request_id })
      if (next === 'completed') await connection.execute("UPDATE service_requests SET status='resolved' WHERE id=:id", { id: current.service_request_id })
    })
    const updated = await query('SELECT * FROM field_service_work_orders WHERE id=:id AND org_id=:org', { id: req.params.id, org: ORG_ID })
    res.json(mapWorkOrder(updated[0]))
  }),
)

router.post('/work-orders/:id/parts', asyncHandler(async (req, res) => {
  const productId = req.body?.productId
  const quantity = positiveNumber(req.body?.quantity, 'Quantity')
  await inTransaction(async (connection) => {
    const [orders] = await connection.execute(
      `SELECT wo.*,ft.user_id AS technician_user_id FROM field_service_work_orders wo
       LEFT JOIN field_technicians ft ON ft.id=wo.technician_id
       WHERE wo.id=:id AND wo.org_id=:org FOR UPDATE`,
      { id: req.params.id, org: ORG_ID },
    )
    const order = orders[0]
    if (!order) throw Object.assign(new Error('Work order not found'), { status: 404 })
    if (req.user.role === 'field_tech' && order.technician_user_id !== req.user.sub) throw Object.assign(new Error('You can only record parts for work assigned to you'), { status: 403 })
    if (order.status !== 'on_site') throw Object.assign(new Error('Parts can be consumed when the work order is on site'), { status: 409 })
    const [products] = await connection.execute('SELECT * FROM products WHERE id=:id AND org_id=:org FOR UPDATE', { id: productId, org: ORG_ID })
    const product = products[0]
    if (!product || product.product_type === 'service') throw Object.assign(new Error('Choose a valid inventory product'), { status: 400 })
    const [warehouses] = await connection.execute('SELECT id FROM warehouses WHERE org_id=:org AND code=:code LIMIT 1', { org: ORG_ID, code: product.warehouse_code })
    const warehouse = warehouses[0]
    if (!warehouse) throw Object.assign(new Error('Product warehouse was not found'), { status: 400 })
    const [balances] = await connection.execute('SELECT * FROM inventory_balances WHERE product_id=:product AND warehouse_id=:warehouse FOR UPDATE', { product: product.id, warehouse: warehouse.id })
    const balance = balances[0]
    if (!balance || Number(balance.qty_on_hand) - Number(balance.qty_reserved) < quantity) throw Object.assign(new Error(`Insufficient available stock for ${product.sku}`), { status: 409 })
    await connection.execute('UPDATE products SET qty_on_hand=qty_on_hand-:quantity WHERE id=:id', { quantity, id: product.id })
    await connection.execute('UPDATE inventory_balances SET qty_on_hand=qty_on_hand-:quantity WHERE id=:id', { quantity, id: balance.id })
    await connection.execute('INSERT INTO work_order_parts (id,work_order_id,product_id,quantity,warehouse_id) VALUES (:id,:order,:product,:quantity,:warehouse)',
      { id: uuid(), order: order.id, product: product.id, quantity, warehouse: warehouse.id })
    await connection.execute(
      `INSERT INTO inventory_transactions (id,org_id,product_id,warehouse_id,txn_type,quantity,reference_type,reference_id,notes)
       VALUES (:id,:org,:product,:warehouse,'service_usage',:quantity,'work_order',:order,:notes)`,
      { id: uuid(), org: ORG_ID, product: product.id, warehouse: warehouse.id, quantity: -quantity, order: order.id, notes: order.work_order_no },
    )
  })
  res.status(201).json({ status: 'recorded' })
}))

router.get(
  '/technicians',
  asyncHandler(async (_req, res) => {
    const rows = await query(
      `SELECT ft.id, ft.full_name AS name, ft.is_available
       FROM field_technicians ft
       JOIN users u ON u.id = ft.user_id
       WHERE u.org_id = :org AND u.is_active = 1 AND ft.is_available = 1
       ORDER BY ft.full_name`,
      { org: ORG_ID },
    )
    res.json(rows)
  }),
)

// ---- CRM Leads ----
async function recordLeadActivity(connection, leadId, type, details, userId) {
  await connection.execute(
    `INSERT INTO lead_activities (id,org_id,lead_id,user_id,activity_type,details)
     VALUES (:id,:org,:lead,:user,:type,:details)`,
    { id: uuid(), org: ORG_ID, lead: leadId, user: userId, type, details },
  )
}

const leadSelect = `SELECT l.id,l.lead_no AS leadNo,l.name,l.company,l.email,l.phone,l.source,l.status,
  l.follow_up_at AS followUpAt,l.assigned_to AS assignedTo,l.created_by AS createdBy,
  l.created_at AS createdAt,l.updated_at AS updatedAt,
  owner.full_name AS assignedName,creator.full_name AS createdByName
  FROM leads l LEFT JOIN users owner ON owner.id=l.assigned_to
  JOIN users creator ON creator.id=l.created_by`;

router.get('/lead-dashboard', asyncHandler(async (_req, res) => {
  const [totals, activities] = await Promise.all([
    query(`SELECT COUNT(*) AS total, SUM(status NOT IN ('won','lost')) AS openCount,
      SUM(assigned_to IS NULL) AS unassignedCount,
      SUM(follow_up_at IS NOT NULL AND follow_up_at <= NOW() AND status NOT IN ('won','lost')) AS pendingFollowUps
      FROM leads WHERE org_id=:org AND is_deleted=0`, { org: ORG_ID }),
    query(`SELECT a.id,a.activity_type AS type,a.details,a.created_at AS createdAt,
      l.id AS leadId,l.lead_no AS leadNo,l.name AS leadName,u.full_name AS userName
      FROM lead_activities a JOIN leads l ON l.id=a.lead_id JOIN users u ON u.id=a.user_id
      WHERE a.org_id=:org AND l.is_deleted=0 ORDER BY a.created_at DESC LIMIT 8`, { org: ORG_ID }),
  ])
  const customers = await query('SELECT COUNT(*) AS c FROM customers WHERE org_id=:org', { org: ORG_ID })
  res.json({ totalLeads: Number(totals[0].total || 0), openLeads: Number(totals[0].openCount || 0),
    unassignedLeads: Number(totals[0].unassignedCount || 0), pendingFollowUps: Number(totals[0].pendingFollowUps || 0),
    totalCustomers: Number(customers[0].c || 0), recentActivities: activities })
}))

router.get('/sales-executives', asyncHandler(async (_req, res) => {
  const rows = await query("SELECT id,full_name AS name,email FROM users WHERE org_id=:org AND role='sales' AND is_active=1 ORDER BY full_name", { org: ORG_ID })
  res.json(rows)
}))

router.get('/leads', asyncHandler(async (req, res) => {
  const search = `%${String(req.query.search || '').trim()}%`
  const status = String(req.query.status || 'all')
  const owner = String(req.query.owner || 'all')
  const rows = await query(`${leadSelect}
    WHERE l.org_id=:org AND l.is_deleted=0
      AND (:search='%%' OR l.name LIKE :search OR l.company LIKE :search OR l.email LIKE :search OR l.lead_no LIKE :search)
      AND (:status='all' OR l.status=:status)
      AND (:owner='all' OR (:owner='unassigned' AND l.assigned_to IS NULL) OR l.assigned_to=:owner)
    ORDER BY l.created_at DESC`, { org: ORG_ID, search, status, owner })
  res.json(rows)
}))

router.get('/leads/:id/history', asyncHandler(async (req, res) => {
  const [assignments, activities] = await Promise.all([
    query(`SELECT h.action,h.created_at AS createdAt,u.full_name AS assignedByName,owner.full_name AS assignedToName
      FROM lead_assignment_history h JOIN users u ON u.id=h.assigned_by LEFT JOIN users owner ON owner.id=h.assigned_to
      WHERE h.org_id=:org AND h.lead_id=:id ORDER BY h.created_at DESC`, { org: ORG_ID, id: req.params.id }),
    query(`SELECT a.activity_type AS type,a.details,a.created_at AS createdAt,u.full_name AS userName
      FROM lead_activities a JOIN users u ON u.id=a.user_id WHERE a.org_id=:org AND a.lead_id=:id
      ORDER BY a.created_at DESC`, { org: ORG_ID, id: req.params.id }),
  ])
  res.json({ assignments, activities })
}))

router.post('/leads', asyncHandler(async (req, res) => {
  const body = req.body || {}
  const name = String(body.name || '').trim()
  if (!name) return res.status(400).json({ error: 'Lead name is required' })
  const id = uuid()
  const leadNo = `LEAD-${Date.now().toString().slice(-8)}-${id.slice(0, 4).toUpperCase()}`
  await inTransaction(async (connection) => {
    await connection.execute(`INSERT INTO leads
      (id,org_id,lead_no,name,company,email,phone,source,status,follow_up_at,created_by)
      VALUES (:id,:org,:leadNo,:name,:company,:email,:phone,:source,'new',:followUp,:user)`, {
      id, org: ORG_ID, leadNo, name, company: String(body.company || '').trim() || null,
      email: String(body.email || '').trim() || null, phone: String(body.phone || '').trim() || null,
      source: String(body.source || '').trim() || null, followUp: body.followUpAt || null, user: req.user.sub,
    })
    await recordLeadActivity(connection, id, 'created', `Lead ${leadNo} created`, req.user.sub)
  })
  const [created] = await query(`${leadSelect} WHERE l.id=:id AND l.org_id=:org`, { id, org: ORG_ID })
  res.status(201).json(created)
}))

router.patch('/leads/:id', asyncHandler(async (req, res) => {
  const { name, company, email, phone, source, status, followUpAt } = req.body || {}
  if (status && !['new','contacted','qualified','unqualified','won','lost'].includes(status)) return res.status(400).json({ error: 'Invalid lead status' })
  await inTransaction(async (connection) => {
    const [rows] = await connection.execute('SELECT id,status FROM leads WHERE id=:id AND org_id=:org AND is_deleted=0 FOR UPDATE', { id: req.params.id, org: ORG_ID })
    if (!rows[0]) throw Object.assign(new Error('Lead not found'), { status: 404 })
    const fields = { name: name === undefined ? undefined : String(name).trim(),
      company: company === undefined ? undefined : String(company).trim() || null,
      email: email === undefined ? undefined : String(email).trim() || null,
      phone: phone === undefined ? undefined : String(phone).trim() || null,
      source: source === undefined ? undefined : String(source).trim() || null,
      status, follow_up_at: followUpAt === undefined ? undefined : followUpAt || null }
    const entries = Object.entries(fields).filter(([, value]) => value !== undefined)
    if (!entries.length) return
    const setClause = entries.map(([key]) => `\`${key}\`=:${key}`).join(',')
    await connection.execute(`UPDATE leads SET ${setClause} WHERE id=:id AND org_id=:org`, { ...Object.fromEntries(entries), id: req.params.id, org: ORG_ID })
    if (status && status !== rows[0].status) await recordLeadActivity(connection, req.params.id, 'status', `Status changed to ${status}`, req.user.sub)
    else await recordLeadActivity(connection, req.params.id, 'updated', 'Lead details updated', req.user.sub)
  })
  const [updated] = await query(`${leadSelect} WHERE l.id=:id AND l.org_id=:org`, { id: req.params.id, org: ORG_ID })
  res.json(updated)
}))

router.patch('/leads/:id/assignment', asyncHandler(async (req, res) => {
  const assignedTo = req.body?.assignedTo || null
  await inTransaction(async (connection) => {
    const [leadRows] = await connection.execute('SELECT id,assigned_to AS assignedTo FROM leads WHERE id=:id AND org_id=:org AND is_deleted=0 FOR UPDATE', { id: req.params.id, org: ORG_ID })
    if (!leadRows[0]) throw Object.assign(new Error('Lead not found'), { status: 404 })
    if (assignedTo) {
      const [users] = await connection.execute("SELECT id FROM users WHERE id=:id AND org_id=:org AND role='sales' AND is_active=1", { id: assignedTo, org: ORG_ID })
      if (!users[0]) throw Object.assign(new Error('Select an active sales executive'), { status: 400 })
    }
    await connection.execute('UPDATE leads SET assigned_to=:owner WHERE id=:id AND org_id=:org', { owner: assignedTo, id: req.params.id, org: ORG_ID })
    await connection.execute(`INSERT INTO lead_assignment_history (id,org_id,lead_id,assigned_to,assigned_by,action)
      VALUES (:id,:org,:lead,:owner,:actor,:action)`, { id: uuid(), org: ORG_ID, lead: req.params.id, owner: assignedTo, actor: req.user.sub, action: assignedTo ? (leadRows[0].assignedTo ? 'reassigned' : 'assigned') : 'unassigned' })
    await recordLeadActivity(connection, req.params.id, 'assignment', assignedTo ? 'Lead assigned or reassigned' : 'Lead unassigned', req.user.sub)
  })
  const [updated] = await query(`${leadSelect} WHERE l.id=:id AND l.org_id=:org`, { id: req.params.id, org: ORG_ID })
  res.json(updated)
}))

router.delete('/leads/:id', asyncHandler(async (req, res) => {
  const [rows] = await query('SELECT id FROM leads WHERE id=:id AND org_id=:org AND is_deleted=0', { id: req.params.id, org: ORG_ID })
  if (!rows) return res.status(404).json({ error: 'Lead not found' })
  await query('UPDATE leads SET is_deleted=1 WHERE id=:id AND org_id=:org', { id: req.params.id, org: ORG_ID })
  res.status(204).end()
}))

// ---- CRM activities ----
const activitySelect = `SELECT a.id,a.customer_id AS customerId,c.name AS customerName,
  a.activity_type AS activityType,a.subject,a.scheduled_at AS scheduledAt,a.status,a.notes,
  a.created_by AS createdBy,u.full_name AS createdByName,a.created_at AS createdAt,a.updated_at AS updatedAt
  FROM customer_activities a JOIN customers c ON c.id=a.customer_id
  JOIN users u ON u.id=a.created_by`;
const activityTypes = ['task','follow_up','call','meeting','note']
const activityStatuses = ['scheduled','completed','cancelled']

async function recordCustomerActivityEvent(connection, activityId, actorId, eventType, details) {
  await connection.execute(`INSERT INTO customer_activity_history
    (id,org_id,activity_id,actor_id,event_type,details) VALUES (:id,:org,:activity,:actor,:type,:details)`,
  { id: uuid(), org: ORG_ID, activity: activityId, actor: actorId, type: eventType, details })
}

router.get('/activities', asyncHandler(async (req, res) => {
  const customerId = String(req.query.customerId || '')
  const rows = await query(`${activitySelect} WHERE a.org_id=:org
    AND (:customerId='' OR a.customer_id=:customerId) ORDER BY a.scheduled_at DESC,a.created_at DESC`,
  { org: ORG_ID, customerId })
  res.json(rows)
}))

router.get('/activities/:id/history', asyncHandler(async (req, res) => {
  const rows = await query(`SELECT h.id,h.event_type AS eventType,h.details,h.created_at AS createdAt,u.full_name AS actorName
    FROM customer_activity_history h JOIN users u ON u.id=h.actor_id
    JOIN customer_activities a ON a.id=h.activity_id
    WHERE h.activity_id=:id AND h.org_id=:org AND a.org_id=:org ORDER BY h.created_at DESC`,
  { id: req.params.id, org: ORG_ID })
  res.json(rows)
}))

router.post('/activities', asyncHandler(async (req, res) => {
  const body = req.body || {}
  const subject = String(body.subject || '').trim()
  const activityType = String(body.activityType || '')
  const scheduledAt = String(body.scheduledAt || '')
  const status = String(body.status || 'scheduled')
  if (!subject) return res.status(400).json({ error: 'Activity subject is required' })
  if (!activityTypes.includes(activityType)) return res.status(400).json({ error: 'Choose a valid activity type' })
  if (!activityStatuses.includes(status)) return res.status(400).json({ error: 'Choose a valid activity status' })
  if (!scheduledAt || Number.isNaN(Date.parse(scheduledAt))) return res.status(400).json({ error: 'Choose a valid activity date and time' })
  const id = uuid()
  await inTransaction(async (connection) => {
    const [customers] = await connection.execute('SELECT id FROM customers WHERE id=:id AND org_id=:org', { id: body.customerId, org: ORG_ID })
    if (!customers[0]) throw Object.assign(new Error('Choose a valid customer'), { status: 400 })
    await connection.execute(`INSERT INTO customer_activities
      (id,org_id,customer_id,activity_type,subject,scheduled_at,status,notes,created_by)
      VALUES (:id,:org,:customer,:type,:subject,:scheduled,:status,:notes,:user)`,
    { id, org: ORG_ID, customer: body.customerId, type: activityType, subject, scheduled: scheduledAt.replace('T',' '), status, notes: String(body.notes || '').trim() || null, user: req.user.sub })
    await recordCustomerActivityEvent(connection, id, req.user.sub, 'created', `${activityType.replace('_',' ')} scheduled: ${subject}`)
  })
  const [created] = await query(`${activitySelect} WHERE a.id=:id AND a.org_id=:org`, { id, org: ORG_ID })
  res.status(201).json(created)
}))

router.patch('/activities/:id', asyncHandler(async (req, res) => {
  const body = req.body || {}
  const [current] = await query('SELECT * FROM customer_activities WHERE id=:id AND org_id=:org', { id: req.params.id, org: ORG_ID })
  if (!current) throw Object.assign(new Error('Activity not found'), { status: 404 })
  const subject = body.subject === undefined ? current.subject : String(body.subject).trim()
  const activityType = body.activityType === undefined ? current.activity_type : String(body.activityType)
  const scheduledAt = body.scheduledAt === undefined ? current.scheduled_at : String(body.scheduledAt)
  const status = body.status === undefined ? current.status : String(body.status)
  const notes = body.notes === undefined ? current.notes : String(body.notes || '').trim() || null
  if (!subject) return res.status(400).json({ error: 'Activity subject is required' })
  if (!activityTypes.includes(activityType)) return res.status(400).json({ error: 'Choose a valid activity type' })
  if (!activityStatuses.includes(status)) return res.status(400).json({ error: 'Choose a valid activity status' })
  if (!scheduledAt || Number.isNaN(Date.parse(String(scheduledAt).replace(' ','T')))) return res.status(400).json({ error: 'Choose a valid activity date and time' })
  await inTransaction(async (connection) => {
    await connection.execute(`UPDATE customer_activities SET subject=:subject,activity_type=:type,
      scheduled_at=:scheduled,status=:status,notes=:notes WHERE id=:id AND org_id=:org`,
    { id: req.params.id, org: ORG_ID, subject, type: activityType, scheduled: String(scheduledAt).replace('T',' '), status, notes })
    const changed = status !== current.status ? `Status changed to ${status}` : `Activity details updated: ${subject}`
    await recordCustomerActivityEvent(connection, req.params.id, req.user.sub, status !== current.status ? 'status' : 'updated', changed)
  })
  const [updated] = await query(`${activitySelect} WHERE a.id=:id AND a.org_id=:org`, { id: req.params.id, org: ORG_ID })
  res.json(updated)
}))

router.post('/activities/:id/comments', asyncHandler(async (req, res) => {
  const details = String(req.body?.details || '').trim()
  if (!details) return res.status(400).json({ error: 'Comment cannot be empty' })
  await inTransaction(async (connection) => {
    const [rows] = await connection.execute('SELECT id FROM customer_activities WHERE id=:id AND org_id=:org FOR UPDATE', { id: req.params.id, org: ORG_ID })
    if (!rows[0]) throw Object.assign(new Error('Activity not found'), { status: 404 })
    await recordCustomerActivityEvent(connection, req.params.id, req.user.sub, 'comment', details.slice(0, 2000))
  })
  res.status(201).json({ status: 'created' })
}))

// ---- CRM opportunities ----
const opportunityStages = ['qualification','needs_analysis','proposal','negotiation','won','lost']
const opportunitySelect = `SELECT o.id,o.opportunity_no AS opportunityNo,o.customer_id AS customerId,
  c.name AS customerName,o.name,o.estimated_value AS estimatedValue,
  o.expected_close_date AS expectedCloseDate,o.stage,o.notes,o.created_at AS createdAt,o.updated_at AS updatedAt
  FROM opportunities o JOIN customers c ON c.id=o.customer_id`;

router.get('/opportunities', asyncHandler(async (_req, res) => {
  const rows = await query(`${opportunitySelect} WHERE o.org_id=:org ORDER BY o.updated_at DESC`, { org: ORG_ID })
  res.json(rows)
}))

router.post('/opportunities', asyncHandler(async (req, res) => {
  const body = req.body || {}
  const customerId = String(body.customerId || '')
  const name = String(body.name || '').trim()
  const stage = String(body.stage || 'qualification')
  const estimatedValue = Number(body.estimatedValue || 0)
  if (!customerId || !name) return res.status(400).json({ error: 'Choose a customer and enter an opportunity name' })
  if (!opportunityStages.includes(stage)) return res.status(400).json({ error: 'Choose a valid opportunity stage' })
  if (!Number.isFinite(estimatedValue) || estimatedValue < 0) return res.status(400).json({ error: 'Estimated value cannot be negative' })
  const id = uuid()
  const opportunityNo = `OPP-${Date.now()}-${id.slice(0,4).toUpperCase()}`
  const closeDate = body.expectedCloseDate || null
  await query(`INSERT INTO opportunities
    (id,org_id,opportunity_no,customer_id,name,estimated_value,expected_close_date,stage,notes,created_by)
    SELECT :id,:org,:number,c.id,:name,:value,:closeDate,:stage,:notes,:user
    FROM customers c WHERE c.id=:customer AND c.org_id=:org`,
  { id, org: ORG_ID, number: opportunityNo, customer: customerId, name, value: estimatedValue, closeDate, stage, notes: String(body.notes || '').trim() || null, user: req.user.sub })
  const [created] = await query(`${opportunitySelect} WHERE o.id=:id AND o.org_id=:org`, { id, org: ORG_ID })
  if (!created) throw Object.assign(new Error('Customer not found'), { status: 400 })
  res.status(201).json(created)
}))

router.patch('/opportunities/:id', asyncHandler(async (req, res) => {
  const body = req.body || {}
  const [current] = await query('SELECT * FROM opportunities WHERE id=:id AND org_id=:org', { id: req.params.id, org: ORG_ID })
  if (!current) throw Object.assign(new Error('Opportunity not found'), { status: 404 })
  const customerId = body.customerId === undefined ? current.customer_id : String(body.customerId)
  const name = body.name === undefined ? current.name : String(body.name).trim()
  const stage = body.stage === undefined ? current.stage : String(body.stage)
  const estimatedValue = body.estimatedValue === undefined ? Number(current.estimated_value) : Number(body.estimatedValue)
  const closeDate = body.expectedCloseDate === undefined ? current.expected_close_date : body.expectedCloseDate || null
  const notes = body.notes === undefined ? current.notes : String(body.notes || '').trim() || null
  if (!name || !opportunityStages.includes(stage) || !Number.isFinite(estimatedValue) || estimatedValue < 0) return res.status(400).json({ error: 'Check the opportunity name, stage, and estimated value' })
  const [customers] = await query('SELECT id FROM customers WHERE id=:id AND org_id=:org', { id: customerId, org: ORG_ID })
  if (!customers[0]) return res.status(400).json({ error: 'Choose a valid customer' })
  await query(`UPDATE opportunities SET customer_id=:customer,name=:name,estimated_value=:value,
    expected_close_date=:closeDate,stage=:stage,notes=:notes WHERE id=:id AND org_id=:org`,
  { id: req.params.id, org: ORG_ID, customer: customerId, name, value: estimatedValue, closeDate, stage, notes })
  const [updated] = await query(`${opportunitySelect} WHERE o.id=:id AND o.org_id=:org`, { id: req.params.id, org: ORG_ID })
  res.json(updated)
}))
