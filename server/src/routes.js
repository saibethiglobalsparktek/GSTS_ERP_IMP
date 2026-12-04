import { Router } from 'express'
import { v4 as uuid } from 'uuid'
import { query } from './db.js'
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

function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next)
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
    await query(
      `INSERT INTO products
       (id, org_id, sku, name, category_name, product_type, uom, unit_cost, list_price,
        reorder_point, qty_on_hand, qty_reserved, warehouse_code, is_serialized)
       VALUES
       (:id, :org, :sku, :name, :category, 'stock', 'EA', :unitCost, :listPrice,
        :reorderPoint, :qtyOnHand, 0, :warehouse, 0)`,
      {
        id,
        org: ORG_ID,
        sku: body.sku || `SKU-${Date.now()}`,
        name: body.name || 'New product',
        category: body.category || 'Controllers',
        unitCost: Number(body.unitCost || 0),
        listPrice: Number(body.listPrice || 0),
        reorderPoint: Number(body.reorderPoint || 0),
        qtyOnHand: qty,
        warehouse: body.warehouse || 'WH-WEST',
      },
    )
    const rows = await query(`SELECT * FROM products WHERE id = :id`, { id })
    res.status(201).json(mapProduct(rows[0]))
  }),
)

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
      `SELECT * FROM sales_order_lines WHERE order_id = :id ORDER BY line_no`,
      { id: req.params.id },
    )
    res.json(rows.map(mapOrderLine))
  }),
)

router.post(
  '/orders',
  asyncHandler(async (req, res) => {
    const body = req.body ?? {}
    const id = uuid()
    const countRows = await query(`SELECT COUNT(*) AS c FROM sales_orders WHERE org_id = :org`, {
      org: ORG_ID,
    })
    const orderNo = body.orderNo || `SO-${24080 + Number(countRows[0].c) + 1}`
    const subtotal = Number(body.subtotal || body.totalAmount || 0)
    const taxAmount = subtotal * 0.08
    const shippingAmount = 100
    const totalAmount = subtotal + taxAmount + shippingAmount
    const today = new Date().toISOString().slice(0, 10)

    await query(
      `INSERT INTO sales_orders
       (id, org_id, order_no, customer_id, status, order_date, requested_date, warehouse_code,
        subtotal, tax_amount, shipping_amount, total_amount, sales_rep, line_count)
       VALUES
       (:id, :org, :orderNo, :customerId, 'draft', :orderDate, :requestedDate, :warehouse,
        :subtotal, :taxAmount, :shippingAmount, :totalAmount, 'Sam Rivera', 1)`,
      {
        id,
        org: ORG_ID,
        orderNo,
        customerId: body.customerId,
        orderDate: today,
        requestedDate: body.requestedDate || today,
        warehouse: body.warehouse || 'WH-WEST',
        subtotal,
        taxAmount,
        shippingAmount,
        totalAmount,
      },
    )

    const rows = await query(
      `SELECT o.*, c.name AS customer_name
       FROM sales_orders o JOIN customers c ON c.id = o.customer_id
       WHERE o.id = :id`,
      { id },
    )
    res.status(201).json(mapOrder(rows[0]))
  }),
)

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
    const id = uuid()
    const countRows = await query(`SELECT COUNT(*) AS c FROM invoices WHERE org_id = :org`, {
      org: ORG_ID,
    })
    const invoiceNo = body.invoiceNo || `INV-${3100 + Number(countRows[0].c) + 1}`
    const subtotal = Number(body.subtotal || body.totalAmount || 0)
    const taxAmount = subtotal * 0.08
    const totalAmount = subtotal + taxAmount
    const today = new Date().toISOString().slice(0, 10)

    await query(
      `INSERT INTO invoices
       (id, org_id, invoice_no, customer_id, status, invoice_date, due_date,
        subtotal, tax_amount, total_amount, amount_paid)
       VALUES
       (:id, :org, :invoiceNo, :customerId, 'draft', :invoiceDate, :dueDate,
        :subtotal, :taxAmount, :totalAmount, 0)`,
      {
        id,
        org: ORG_ID,
        invoiceNo,
        customerId: body.customerId,
        invoiceDate: today,
        dueDate: body.dueDate || today,
        subtotal,
        taxAmount,
        totalAmount,
      },
    )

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
    await query(
      `UPDATE invoices
       SET amount_paid = total_amount, status = 'paid'
       WHERE id = :id AND org_id = :org`,
      { id: req.params.id, org: ORG_ID },
    )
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
        warrantyEnd: '2028-04-03',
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
  asyncHandler(async (_req, res) => {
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

// ---- Field work orders ----
router.get(
  '/work-orders',
  asyncHandler(async (_req, res) => {
    const rows = await query(
      `SELECT * FROM field_service_work_orders
       WHERE org_id = :org
       ORDER BY scheduled_start DESC`,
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
    const countRows = await query(
      `SELECT COUNT(*) AS c FROM field_service_work_orders WHERE org_id = :org`,
      { org: ORG_ID },
    )
    const workOrderNo = body.workOrderNo || `WO-${4400 + Number(countRows[0].c) + 1}`

    const requests = await query(
      `SELECT sr.*, c.name AS customer_name
       FROM service_requests sr
       JOIN customers c ON c.id = sr.customer_id
       WHERE sr.request_no = :requestNo
       LIMIT 1`,
      { requestNo: body.requestNo },
    )
    const request = requests[0]
    if (!request) {
      res.status(400).json({ error: 'Service request not found' })
      return
    }

    const techs = await query(
      `SELECT * FROM field_technicians WHERE full_name = :name LIMIT 1`,
      { name: body.technician || 'Jordan Lee' },
    )
    const tech = techs[0]

    await query(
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
        technicianName: body.technician || tech?.full_name || 'Jordan Lee',
        customerName: request.customer_name,
        priority: request.priority || 'medium',
        scheduledStart: (body.scheduledStart || '').replace('T', ' '),
        scheduledEnd: (body.scheduledEnd || '').replace('T', ' '),
        site: body.site || 'Customer site',
      },
    )

    const rows = await query(`SELECT * FROM field_service_work_orders WHERE id = :id`, { id })
    res.status(201).json(mapWorkOrder(rows[0]))
  }),
)

router.patch(
  '/work-orders/:id/advance',
  asyncHandler(async (req, res) => {
    const flow = ['scheduled', 'en_route', 'on_site', 'completed']
    const rows = await query(`SELECT * FROM field_service_work_orders WHERE id = :id`, {
      id: req.params.id,
    })
    const current = rows[0]
    if (!current) {
      res.status(404).json({ error: 'Work order not found' })
      return
    }
    const idx = flow.indexOf(current.status)
    if (idx < 0 || idx >= flow.length - 1) {
      res.json(mapWorkOrder(current))
      return
    }
    const next = flow[idx + 1]
    await query(`UPDATE field_service_work_orders SET status = :status WHERE id = :id`, {
      status: next,
      id: req.params.id,
    })
    const updated = await query(`SELECT * FROM field_service_work_orders WHERE id = :id`, {
      id: req.params.id,
    })
    res.json(mapWorkOrder(updated[0]))
  }),
)

router.get(
  '/technicians',
  asyncHandler(async (_req, res) => {
    const rows = await query(`SELECT id, full_name AS name, is_available FROM field_technicians`)
    res.json(rows)
  }),
)
