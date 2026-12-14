export function mapCustomer(row) {
  if (!row) return null
  return {
    id: row.id,
    customerNo: row.customer_no,
    name: row.name,
    type: row.type,
    industry: row.industry ?? '',
    status: row.status,
    email: row.email ?? '',
    phone: row.phone ?? '',
    city: row.city ?? '',
    state: row.state ?? '',
    accountManager: row.account_manager_name ?? row.account_manager ?? '',
    creditLimit: Number(row.credit_limit ?? 0),
    accountsReceivable: Number(row.accounts_receivable ?? 0),
    unbilledOrderValue: Number(row.unbilled_order_value ?? 0),
    availableCredit: Number(row.credit_limit ?? 0) - Number(row.accounts_receivable ?? 0) - Number(row.unbilled_order_value ?? 0),
    paymentTerms: row.payment_terms ?? 'Net 30',
    openOrders: Number(row.open_orders ?? 0),
    lifetimeValue: Number(row.lifetime_value ?? 0),
  }
}

export function mapProduct(row) {
  if (!row) return null
  const qtyOnHand = Number(row.qty_on_hand ?? 0)
  const qtyReserved = Number(row.qty_reserved ?? 0)
  const qtyAvailable = qtyOnHand - qtyReserved
  const reorderPoint = Number(row.reorder_point ?? 0)
  let status = 'in_stock'
  if (row.product_type === 'stock') {
    if (qtyOnHand <= 0) status = 'out_of_stock'
    else if (qtyAvailable <= reorderPoint) status = 'low_stock'
  }
  return {
    id: row.id,
    sku: row.sku,
    name: row.name,
    category: row.category_name ?? '',
    productType: row.product_type,
    uom: row.uom,
    unitCost: Number(row.unit_cost ?? 0),
    listPrice: Number(row.list_price ?? 0),
    qtyOnHand,
    qtyReserved,
    qtyAvailable,
    reorderPoint,
    warehouse: row.warehouse_code ?? '—',
    isSerialized: Boolean(row.is_serialized),
    status,
  }
}

export function mapWarehouse(row) {
  if (!row) return null
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    isActive: Boolean(row.is_active),
    line1: row.line1 ?? '',
    line2: row.line2 ?? '',
    city: row.city ?? '',
    state: row.state ?? '',
    postalCode: row.postal_code ?? '',
    country: row.country ?? 'US',
  }
}

export function mapProductCategory(row) {
  if (!row) return null
  return {
    id: row.id,
    name: row.name,
    code: row.code,
    parentId: row.parent_id ?? null,
    parentName: row.parent_name ?? null,
  }
}

export function mapOrder(row) {
  if (!row) return null
  return {
    id: row.id,
    orderNo: row.order_no,
    customerId: row.customer_id,
    customerName: row.customer_name ?? '',
    status: row.status,
    orderDate: row.order_date,
    requestedDate: row.requested_date,
    warehouse: row.warehouse_code ?? '',
    subtotal: Number(row.subtotal ?? 0),
    taxAmount: Number(row.tax_amount ?? 0),
    shippingAmount: Number(row.shipping_amount ?? 0),
    totalAmount: Number(row.total_amount ?? 0),
    salesRep: row.sales_rep ?? '',
    lineCount: Number(row.line_count ?? 0),
  }
}

export function mapOrderLine(row) {
  if (!row) return null
  return {
    id: row.id,
    orderId: row.order_id,
    lineNo: row.line_no,
    sku: row.sku ?? '',
    productName: row.product_name ?? '',
    quantity: Number(row.quantity ?? 0),
    qtyShipped: Number(row.qty_shipped ?? 0),
    unitPrice: Number(row.unit_price ?? 0),
    lineTotal: Number(row.line_total ?? 0),
  }
}

export function mapInvoice(row) {
  if (!row) return null
  const totalAmount = Number(row.total_amount ?? 0)
  const amountPaid = Number(row.amount_paid ?? 0)
  const balanceDue = totalAmount - amountPaid
  const dueDate = row.due_date instanceof Date
    ? row.due_date.toISOString().slice(0, 10)
    : String(row.due_date ?? '').slice(0, 10)
  const today = new Date().toISOString().slice(0, 10)
  const status = balanceDue > 0 &&
    ['sent', 'partial', 'overdue'].includes(row.status) &&
    Boolean(dueDate) &&
    dueDate < today
    ? 'overdue'
    : row.status
  return {
    id: row.id,
    invoiceNo: row.invoice_no,
    customerId: row.customer_id,
    customerName: row.customer_name ?? '',
    orderNo: row.order_no ?? undefined,
    status,
    invoiceDate: row.invoice_date,
    dueDate: row.due_date,
    subtotal: Number(row.subtotal ?? 0),
    taxAmount: Number(row.tax_amount ?? 0),
    totalAmount,
    amountPaid,
    balanceDue,
    notes: row.notes ?? undefined,
  }
}

export function mapInvoiceLine(row) {
  if (!row) return null
  return {
    id: row.id,
    invoiceId: row.invoice_id,
    lineNo: row.line_no,
    productId: row.product_id ?? undefined,
    sku: row.sku ?? '',
    productName: row.product_name ?? '',
    description: row.description ?? '',
    quantity: Number(row.quantity ?? 0),
    unitPrice: Number(row.unit_price ?? 0),
    taxRate: Number(row.tax_rate ?? 0),
    lineTotal: Number(row.line_total ?? 0),
  }
}

export function mapPayment(row) {
  if (!row) return null
  return {
    id: row.id,
    invoiceId: row.invoice_id,
    paymentNo: row.payment_no,
    paymentDate: row.payment_date,
    amount: Number(row.amount ?? 0),
    method: row.method,
    reference: row.reference ?? '',
  }
}

export function mapAsset(row) {
  if (!row) return null
  return {
    id: row.id,
    assetTag: row.asset_tag,
    serialNumber: row.serial_number ?? '',
    name: row.name,
    productName: row.product_name ?? '',
    customerId: row.customer_id,
    customerName: row.customer_name ?? '',
    status: row.status,
    installDate: row.install_date,
    warrantyEnd: row.warranty_end,
    location: row.location_name ?? '',
    healthStatus: row.health_status,
    contractNo: row.contract_no ?? undefined,
  }
}

export function mapContract(row) {
  if (!row) return null
  return {
    id: row.id,
    contractNo: row.contract_no,
    customerId: row.customer_id,
    customerName: row.customer_name ?? '',
    name: row.name,
    contractType: row.contract_type,
    status: row.status,
    startDate: row.start_date,
    endDate: row.end_date,
    slaResponseHours: Number(row.sla_response_hours ?? 0),
    slaResolveHours: Number(row.sla_resolve_hours ?? 0),
    coverage: row.coverage ?? '',
    annualValue: Number(row.annual_value ?? 0),
    assetCount: Number(row.asset_count ?? 0),
  }
}

export function mapServiceRequest(row) {
  if (!row) return null
  return {
    id: row.id,
    requestNo: row.request_no,
    customerId: row.customer_id,
    customerName: row.customer_name ?? '',
    assetTag: row.asset_tag ?? undefined,
    contractNo: row.contract_no ?? undefined,
    priority: row.priority,
    status: row.status,
    requestType: row.request_type,
    subject: row.subject,
    description: row.description ?? '',
    reportedAt: row.reported_at,
    dueAt: row.due_at,
    assignee: row.assignee ?? undefined,
  }
}

export function mapWorkOrder(row) {
  if (!row) return null
  return {
    id: row.id,
    workOrderNo: row.work_order_no,
    requestNo: row.request_no ?? '',
    customerName: row.customer_name ?? '',
    technician: row.technician_name ?? '',
    status: row.status,
    scheduledStart: row.scheduled_start,
    scheduledEnd: row.scheduled_end,
    site: row.site_name ?? '',
    priority: row.priority,
  }
}

export const ORG_ID = '11111111-1111-1111-1111-111111111111'
