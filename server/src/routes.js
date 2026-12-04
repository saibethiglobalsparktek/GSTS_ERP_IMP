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
  mapOrder,
  mapOrderLine,
  mapProduct,
  mapServiceRequest,
  mapWorkOrder,
} from './mappers.js'

export const router = Router()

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
  if (!normalizedEmail || !fullName || !['admin', 'sales', 'procurement', 'inventory', 'finance', 'service_manager', 'field_tech'].includes(role)) {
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
          `SELECT COUNT(*) AS c FROM invoices WHERE org_id = :org AND status = 'overdue'`,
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
       (:id, :org, :customerNo, :name, 'business', :industry, 'prospect', :email, :phone, :city, :state,
        50000, 'Net 30', 0, 0)`,
      {
        id,
        org: ORG_ID,
        customerNo,
        name: body.name || 'New customer',
        industry: body.industry || 'General',
        email: body.email || null,
        phone: body.phone || null,
        city: body.city || null,
        state: body.state || null,
      },
    )
    const rows = await query(
      `SELECT c.*, u.full_name AS account_manager_name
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
  const result = await query(
    `UPDATE customers SET name=:name,industry=:industry,status=:status,email=:email,phone=:phone,
       city=:city,state=:state,credit_limit=:creditLimit,payment_terms=:paymentTerms
     WHERE id=:id AND org_id=:org`,
    { id: req.params.id, org: ORG_ID, name: String(body.name || '').trim(), industry: body.industry || null,
      status, email: body.email || null, phone: body.phone || null, city: body.city || null,
      state: body.state || null, creditLimit, paymentTerms: body.paymentTerms || 'Net 30' },
  )
  if (!result.affectedRows) return res.status(404).json({ error: 'Customer not found' })
  const rows = await query('SELECT c.*,u.full_name AS account_manager_name FROM customers c LEFT JOIN users u ON u.id=c.account_manager_id WHERE c.id=:id AND c.org_id=:org', { id: req.params.id, org: ORG_ID })
  res.json(mapCustomer(rows[0]))
}))

router.patch('/customers/:id', asyncHandler(async (req, res) => {
  const body = req.body ?? {}
  const status = body.status || 'active'
  if (!['active', 'prospect', 'inactive'].includes(status)) return res.status(400).json({ error: 'Choose a valid customer status' })
  const creditLimit = Number(body.creditLimit ?? 0)
  if (!Number.isFinite(creditLimit) || creditLimit < 0) return res.status(400).json({ error: 'Credit limit cannot be negative' })
  const result = await query(
    `UPDATE customers SET name=:name,industry=:industry,status=:status,email=:email,phone=:phone,
       city=:city,state=:state,credit_limit=:creditLimit,payment_terms=:paymentTerms
     WHERE id=:id AND org_id=:org`,
    { id: req.params.id, org: ORG_ID, name: String(body.name || '').trim(), industry: body.industry || null,
      status, email: body.email || null, phone: body.phone || null, city: body.city || null,
      state: body.state || null, creditLimit, paymentTerms: body.paymentTerms || 'Net 30' },
  )
  if (!result.affectedRows) return res.status(404).json({ error: 'Customer not found' })
  const rows = await query('SELECT c.*,u.full_name AS account_manager_name FROM customers c LEFT JOIN users u ON u.id=c.account_manager_id WHERE c.id=:id AND c.org_id=:org', { id: req.params.id, org: ORG_ID })
  res.json(mapCustomer(rows[0]))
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
    if (!body.sku || !body.name) return res.status(400).json({ error: 'SKU and name are required' })
    if (!Number.isFinite(qty) || qty < 0) return res.status(400).json({ error: 'Initial quantity cannot be negative' })
    const warehouseCode = body.warehouse || 'WH-WEST'
    await inTransaction(async (connection) => {
      await connection.execute(
        `INSERT INTO products
         (id, org_id, sku, name, category_name, product_type, uom, unit_cost, list_price,
          reorder_point, qty_on_hand, qty_reserved, warehouse_code, is_serialized)
         VALUES
         (:id, :org, :sku, :name, :category, 'stock', 'EA', :unitCost, :listPrice,
          :reorderPoint, :qtyOnHand, 0, :warehouse, 0)`,
        {
          id, org: ORG_ID, sku: body.sku.trim(), name: body.name.trim(),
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
       (SELECT COUNT(*) FROM purchase_order_lines pol WHERE pol.purchase_order_id=po.id) AS line_count
     FROM purchase_orders po JOIN vendors v ON v.id=po.vendor_id
     WHERE po.org_id=:org ORDER BY po.created_at DESC`,
    { org: ORG_ID },
  )
  res.json(rows.map((row) => ({ id: row.id, poNo: row.po_no, vendorId: row.vendor_id,
    vendorName: row.vendor_name, warehouse: row.warehouse_code, status: row.status,
    orderDate: row.order_date, expectedDate: row.expected_date, subtotal: Number(row.subtotal),
    lineCount: Number(row.line_count) })))
}))

router.get('/purchase-orders/:id/lines', asyncHandler(async (req, res) => {
  const rows = await query(
    `SELECT pol.*, p.sku, p.name AS product_name FROM purchase_order_lines pol
     JOIN purchase_orders po ON po.id=pol.purchase_order_id
     JOIN products p ON p.id=pol.product_id
     WHERE pol.purchase_order_id=:id AND po.org_id=:org ORDER BY pol.line_no`,
    { id: req.params.id, org: ORG_ID },
  )
  res.json(rows.map((line) => ({ id: line.id, productId: line.product_id, sku: line.sku,
    productName: line.product_name, quantity: Number(line.quantity), qtyReceived: Number(line.qty_received),
    unitCost: Number(line.unit_cost), lineTotal: Number(line.line_total) })))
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
      `INSERT INTO purchase_orders (id,org_id,po_no,vendor_id,warehouse_code,status,order_date,expected_date,subtotal)
       VALUES (:id,:org,:poNo,:vendor,:warehouse,'ordered',:orderDate,:expectedDate,:subtotal)`,
      { id, org: ORG_ID, poNo, vendor: body.vendorId, warehouse: body.warehouse || 'WH-WEST',
        orderDate: new Date().toISOString().slice(0, 10), expectedDate: body.expectedDate || null, subtotal },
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

router.post('/purchase-orders/:id/receive', asyncHandler(async (req, res) => {
  const received = await inTransaction(async (connection) => {
    const [orders] = await connection.execute('SELECT * FROM purchase_orders WHERE id=:id AND org_id=:org FOR UPDATE', { id: req.params.id, org: ORG_ID })
    const order = orders[0]
    if (!order) throw Object.assign(new Error('Purchase order not found'), { status: 404 })
    if (!['ordered', 'partially_received'].includes(order.status)) throw Object.assign(new Error('This purchase order cannot receive more stock'), { status: 409 })
    const [warehouse] = await connection.execute('SELECT id FROM warehouses WHERE org_id=:org AND code=:code', { org: ORG_ID, code: order.warehouse_code })
    if (!warehouse[0]) throw Object.assign(new Error('Purchase order warehouse not found'), { status: 400 })
    const [lines] = await connection.execute('SELECT * FROM purchase_order_lines WHERE purchase_order_id=:id FOR UPDATE', { id: order.id })
    let remaining = 0
    for (const line of lines) {
      const qty = Number(line.quantity) - Number(line.qty_received)
      if (qty <= 0) continue
      remaining += qty
      await connection.execute('UPDATE products SET qty_on_hand=qty_on_hand+:qty, unit_cost=:cost WHERE id=:id', { qty, cost: line.unit_cost, id: line.product_id })
      const [balances] = await connection.execute('SELECT id FROM inventory_balances WHERE product_id=:product AND warehouse_id=:warehouse FOR UPDATE', { product: line.product_id, warehouse: warehouse[0].id })
      if (balances[0]) await connection.execute('UPDATE inventory_balances SET qty_on_hand=qty_on_hand+:qty WHERE id=:id', { qty, id: balances[0].id })
      else await connection.execute('INSERT INTO inventory_balances (id,product_id,warehouse_id,qty_on_hand,qty_reserved) VALUES (:id,:product,:warehouse,:qty,0)', { id: uuid(), product: line.product_id, warehouse: warehouse[0].id, qty })
      await connection.execute('UPDATE purchase_order_lines SET qty_received=quantity WHERE id=:id', { id: line.id })
      await connection.execute(
        `INSERT INTO inventory_transactions (id,org_id,product_id,warehouse_id,txn_type,quantity,reference_type,reference_id,notes)
         VALUES (:id,:org,:product,:warehouse,'receipt',:quantity,'purchase_order',:po,:notes)`,
        { id: uuid(), org: ORG_ID, product: line.product_id, warehouse: warehouse[0].id,
          quantity: qty, po: order.id, notes: order.po_no },
      )
    }
    await connection.execute("UPDATE purchase_orders SET status='received' WHERE id=:id", { id: order.id })
    return remaining
  })
  res.json({ status: 'received', quantityReceived: received })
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
    const [orders] = await connection.execute('SELECT * FROM sales_orders WHERE id=:id AND org_id=:org FOR UPDATE', { id: req.params.id, org: ORG_ID })
    const order = orders[0]
    if (!order) throw Object.assign(new Error('Order not found'), { status: 404 })
    if (!['shipped', 'delivered'].includes(order.status)) throw Object.assign(new Error('Only shipped orders can be invoiced'), { status: 409 })
    const [existing] = await connection.execute('SELECT id FROM invoices WHERE order_id=:id LIMIT 1', { id: order.id })
    if (existing[0]) throw Object.assign(new Error('This order already has an invoice'), { status: 409 })
    const [lines] = await connection.execute('SELECT * FROM sales_order_lines WHERE order_id=:id ORDER BY line_no', { id: order.id })
    const [count] = await connection.execute('SELECT COUNT(*) AS c FROM invoices WHERE org_id=:org', { org: ORG_ID })
    const invoiceNo = `INV-${3101 + Number(count[0].c)}`
    const today = new Date().toISOString().slice(0, 10)
    const dueDate = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)
    await connection.execute(
      `INSERT INTO invoices (id,org_id,invoice_no,customer_id,order_id,order_no,status,invoice_date,due_date,subtotal,tax_amount,total_amount,amount_paid)
       VALUES (:id,:org,:invoiceNo,:customer,:orderId,:orderNo,'sent',:invoiceDate,:dueDate,:subtotal,:tax,:total,0)`,
      { id: invoiceId, org: ORG_ID, invoiceNo, customer: order.customer_id, orderId: order.id, orderNo: order.order_no,
        invoiceDate: today, dueDate, subtotal: order.subtotal, tax: order.tax_amount,
        total: Number(order.subtotal) + Number(order.tax_amount) + Number(order.shipping_amount) },
    )
    for (const line of lines) await connection.execute(
      `INSERT INTO invoice_lines (id,invoice_id,line_no,product_id,description,quantity,unit_price,tax_rate,line_total)
       VALUES (:id,:invoice,:lineNo,:product,:description,:quantity,:price,8,:total)`,
      { id: uuid(), invoice: invoiceId, lineNo: line.line_no, product: line.product_id,
        description: line.product_name, quantity: line.quantity, price: line.unit_price, total: line.line_total },
    )
    if (Number(order.shipping_amount) > 0) await connection.execute(
      `INSERT INTO invoice_lines (id,invoice_id,line_no,description,quantity,unit_price,tax_rate,line_total)
       VALUES (:id,:invoice,:lineNo,'Shipping',1,:price,0,:total)`,
      { id: uuid(), invoice: invoiceId, lineNo: lines.length + 1,
        price: order.shipping_amount, total: order.shipping_amount },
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
    for (const line of lines) {
      positiveNumber(line.quantity, 'Line quantity')
      if (!line.productId) return res.status(400).json({ error: 'Each order line must have a product' })
    }
    const id = uuid()
    await inTransaction(async (connection) => {
      const [countRows] = await connection.execute('SELECT COUNT(*) AS c FROM sales_orders WHERE org_id = :org', { org: ORG_ID })
      const orderNo = body.orderNo || `SO-${24081 + Number(countRows[0].c)}`
      let subtotal = 0
      const resolvedLines = []
      for (const [index, line] of lines.entries()) {
        const [products] = await connection.execute(
          'SELECT * FROM products WHERE id = :id AND org_id = :org FOR UPDATE',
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
      const taxAmount = Math.round(subtotal * 0.08 * 100) / 100
      const shippingAmount = Number(body.shippingAmount || 0)
      if (!Number.isFinite(shippingAmount) || shippingAmount < 0) throw Object.assign(new Error('Shipping cannot be negative'), { status: 400 })
      await connection.execute(
        `INSERT INTO sales_orders
         (id, org_id, order_no, customer_id, status, order_date, requested_date, warehouse_code,
          subtotal, tax_amount, shipping_amount, total_amount, sales_rep, line_count)
         VALUES (:id, :org, :orderNo, :customerId, 'draft', :orderDate, :requestedDate, :warehouse,
          :subtotal, :taxAmount, :shippingAmount, :totalAmount, 'Sam Rivera', :lineCount)`,
        { id, org: ORG_ID, orderNo, customerId: body.customerId, orderDate: new Date().toISOString().slice(0, 10),
          requestedDate: body.requestedDate || null, warehouse: body.warehouse || 'WH-WEST', subtotal, taxAmount,
          shippingAmount, totalAmount: subtotal + taxAmount + shippingAmount, lineCount: resolvedLines.length },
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
    const [orders] = await connection.execute('SELECT * FROM sales_orders WHERE id = :id AND org_id = :org FOR UPDATE', { id: req.params.id, org: ORG_ID })
    const order = orders[0]
    if (!order) throw Object.assign(new Error('Order not found'), { status: 404 })
    if (order.status !== 'draft') throw Object.assign(new Error('Only draft orders can be confirmed'), { status: 409 })
    const [lines] = await connection.execute('SELECT * FROM sales_order_lines WHERE order_id = :id FOR UPDATE', { id: order.id })
    if (!lines.length) throw Object.assign(new Error('Order has no lines'), { status: 400 })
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
    const subtotal = Number(body.subtotal || body.totalAmount || 0)
    if (!Number.isFinite(subtotal) || subtotal <= 0) return res.status(400).json({ error: 'Invoice amount must be greater than zero' })
    const taxAmount = subtotal * 0.08
    const totalAmount = subtotal + taxAmount
    const today = new Date().toISOString().slice(0, 10)

    await inTransaction(async (connection) => {
      const [customers] = await connection.execute('SELECT id FROM customers WHERE id=:id AND org_id=:org', { id: body.customerId, org: ORG_ID })
      if (!customers[0]) throw Object.assign(new Error('Customer not found'), { status: 404 })
      await connection.execute(
        `INSERT INTO invoices
         (id, org_id, invoice_no, customer_id, status, invoice_date, due_date,
          subtotal, tax_amount, total_amount, amount_paid)
         VALUES (:id, :org, :invoiceNo, :customerId, 'draft', :invoiceDate, :dueDate,
          :subtotal, :taxAmount, :totalAmount, 0)`,
        { id, org: ORG_ID, invoiceNo, customerId: body.customerId, invoiceDate: today,
          dueDate: body.dueDate || today, subtotal, taxAmount, totalAmount },
      )
      await connection.execute(
        `INSERT INTO invoice_lines (id,invoice_id,line_no,description,quantity,unit_price,tax_rate,line_total)
         VALUES (:id,:invoice,1,:description,1,:price,8,:total)`,
        { id: uuid(), invoice: id, description: String(body.description || 'Professional services').slice(0, 255), price: subtotal, total: subtotal },
      )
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

router.patch(
  '/invoices/:id/pay',
  asyncHandler(async (req, res) => {
    const amount = positiveNumber(req.body?.amount, 'Payment amount')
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
    const id = uuid()
    const countRows = await query(`SELECT COUNT(*) AS c FROM assets WHERE org_id = :org`, {
      org: ORG_ID,
    })
    const assetTag = body.assetTag || `AST-${8800 + Number(countRows[0].c) + 1}`
    const today = new Date().toISOString().slice(0, 10)

    await query(
      `INSERT INTO assets
       (id, org_id, asset_tag, serial_number, product_name, customer_id, name, status,
        install_date, warranty_end, location_name, health_status)
       VALUES
       (:id, :org, :assetTag, :serialNumber, :productName, :customerId, :name, 'installed',
        :installDate, :warrantyEnd, :location, 'healthy')`,
      {
        id,
        org: ORG_ID,
        assetTag,
        serialNumber: body.serialNumber || `SN-${Date.now()}`,
        productName: body.productName || 'Equipment',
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

// ---- Service requests ----
router.get(
  '/service-requests',
  asyncHandler(async (req, res) => {
    const rows = await query(
      `SELECT sr.*, c.name AS customer_name
       FROM service_requests sr
       JOIN customers c ON c.id = sr.customer_id
       WHERE sr.org_id = :org
         AND (:tech = 0 OR EXISTS (
           SELECT 1 FROM field_service_work_orders wo
           JOIN field_technicians ft ON ft.id = wo.technician_id
           WHERE wo.service_request_id = sr.id AND ft.user_id = :userId
         ))
       ORDER BY sr.reported_at DESC`,
      { org: ORG_ID, tech: req.user.role === 'field_tech' ? 1 : 0, userId: req.user.sub },
    )
    res.json(rows.map(mapServiceRequest))
  }),
)

router.post(
  '/service-requests',
  asyncHandler(async (req, res) => {
    const body = req.body ?? {}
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
         WHERE customer_id = :customerId AND status = 'active'
         ORDER BY start_date DESC LIMIT 1`,
        { customerId: body.customerId },
      )
      if (contracts[0]) {
        contractId = contracts[0].id
        contractNo = contracts[0].contract_no
      }
    }

    let assetId = null
    if (body.assetTag) {
      const assets = await query(`SELECT id FROM assets WHERE asset_tag = :tag LIMIT 1`, {
        tag: body.assetTag,
      })
      assetId = assets[0]?.id ?? null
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
        customerId: body.customerId,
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
       LEFT JOIN field_technicians ft ON ft.id = wo.technician_id
       WHERE wo.org_id = :org
         AND (:tech = 0 OR ft.user_id = :userId)
       ORDER BY wo.scheduled_start DESC`,
      { org: ORG_ID, tech: req.user.role === 'field_tech' ? 1 : 0, userId: req.user.sub },
    )
    res.json(rows.map(mapWorkOrder))
  }),
)

router.post(
  '/work-orders',
  asyncHandler(async (req, res) => {
    const body = req.body ?? {}
    const id = uuid()
    const workOrder = await inTransaction(async (connection) => {
      // Serialize generated work-order numbers for this organization.
      await connection.execute('SELECT id FROM organizations WHERE id=:org FOR UPDATE', { org: ORG_ID })
      const [numberRows] = await connection.execute(
        `SELECT COALESCE(MAX(CAST(SUBSTRING(work_order_no, 4) AS UNSIGNED)), 4400) + 1 AS next_number
         FROM field_service_work_orders
         WHERE org_id = :org AND work_order_no REGEXP '^WO-[0-9]+$'`,
        { org: ORG_ID },
      )
      const workOrderNo = body.workOrderNo || `WO-${Number(numberRows[0].next_number)}`

      const [requests] = await connection.execute(
        `SELECT sr.*, c.name AS customer_name
         FROM service_requests sr
         JOIN customers c ON c.id = sr.customer_id
         WHERE sr.request_no = :requestNo
         LIMIT 1`,
        { requestNo: body.requestNo },
      )
      const request = requests[0]
      if (!request) throw Object.assign(new Error('Service request not found'), { status: 400 })

      const [techs] = await connection.execute(
        'SELECT * FROM field_technicians WHERE full_name = :name LIMIT 1',
        { name: body.technician || '' },
      )
      const tech = techs[0]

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
          technicianId: tech?.id ?? null,
          technicianName: body.technician || tech?.full_name || 'Unassigned',
          customerName: request.customer_name,
          priority: request.priority || 'medium',
          scheduledStart: (body.scheduledStart || '').replace('T', ' '),
          scheduledEnd: (body.scheduledEnd || '').replace('T', ' '),
          site: body.site || 'Customer site',
        },
      )

      const [rows] = await connection.execute('SELECT * FROM field_service_work_orders WHERE id=:id', { id })
      await connection.execute(
        "UPDATE service_requests SET status='assigned' WHERE id=:id AND status IN ('open','assigned')",
        { id: request.id },
      )
      return mapWorkOrder(rows[0])
    })
    res.status(201).json(workOrder)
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
      if (idx < 0 || idx >= flow.length - 1) return
      const next = flow[idx + 1]
      await connection.execute(
        `UPDATE field_service_work_orders SET status=:status,
           actual_start=CASE WHEN :status='on_site' THEN COALESCE(actual_start,CURRENT_TIMESTAMP(3)) ELSE actual_start END,
           actual_end=CASE WHEN :status='completed' THEN CURRENT_TIMESTAMP(3) ELSE actual_end END
         WHERE id=:id`,
        { status: next, id: current.id },
      )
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
    const rows = await query(`SELECT id, full_name AS name, is_available FROM field_technicians`)
    res.json(rows)
  }),
)
