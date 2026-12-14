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
    availableCredit: Number(row.credit_limit ?? 0) - Number(row.accounts_receivable ?? 0)
      - Number(row.unbilled_order_value ?? 0) + Number(row.credit_balance ?? 0),
    paymentTerms: row.payment_terms ?? 'Net 30',
    openOrders: Number(row.open_orders ?? 0),
    lifetimeValue: Number(row.lifetime_value ?? 0),
    gstin: row.gstin ?? '',
    pan: row.pan ?? '',
    stateCode: row.state_code ?? '',
    placeOfSupply: row.place_of_supply ?? row.state_code ?? '',
    gstTreatment: row.gst_treatment ?? 'regular',
    billingLine1: row.billing_line1 ?? '',
    billingLine2: row.billing_line2 ?? '',
    billingPostalCode: row.billing_postal_code ?? '',
    billingCountry: row.billing_country ?? '',
    shippingLine1: row.shipping_line1 ?? '',
    shippingLine2: row.shipping_line2 ?? '',
    shippingCity: row.shipping_city ?? '',
    shippingState: row.shipping_state ?? '',
    shippingPostalCode: row.shipping_postal_code ?? '',
    shippingCountry: row.shipping_country ?? '',
    creditBalance: Number(row.credit_balance ?? 0),
    billingContactName: row.billing_contact_name ?? '',
    billingContactEmail: row.billing_contact_email ?? '',
    billingContactPhone: row.billing_contact_phone ?? '',
    collectionOwnerId: row.collection_owner_id ?? '',
    collectionOwner: row.collection_owner_name ?? '',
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
    hsnSac: row.hsn_sac ?? '',
    gstRate: row.gst_rate != null ? Number(row.gst_rate) : undefined,
    cessRate: Number(row.cess_rate ?? 0),
    isTaxExempt: Boolean(row.is_tax_exempt),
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
    billableQuantity: Number(row.billable_quantity ?? 0),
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
    qtyInvoiced: Number(row.qty_invoiced ?? 0),
    qtyRemainingToShip: Math.max(Number(row.quantity ?? 0) - Number(row.qty_shipped ?? 0), 0),
    qtyRemainingToInvoice: Math.max(Number(row.qty_shipped ?? 0) - Number(row.qty_invoiced ?? 0), 0),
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
    draftNo: row.draft_no ?? undefined,
    customerId: row.customer_id,
    customerName: row.customer_name ?? '',
    customerEmail: row.customer_email ?? undefined,
    orderNo: row.order_no ?? undefined,
    serviceRequestId: row.service_request_id ?? undefined,
    billingSourceType: row.billing_source_type ?? undefined,
    billingSourceId: row.billing_source_id ?? undefined,
    status,
    invoiceDate: row.invoice_date,
    dueDate: row.due_date,
    subtotal: Number(row.subtotal ?? 0),
    taxAmount: Number(row.tax_amount ?? 0),
    totalAmount,
    amountPaid,
    balanceDue,
    notes: row.notes ?? undefined,
    documentType: row.document_type ?? 'tax_invoice',
    branchCode: row.branch_code ?? undefined,
    financialYear: row.financial_year ?? undefined,
    isFinalNumber: Boolean(row.is_final_number),
    companyGstin: row.company_gstin ?? undefined,
    customerGstin: row.customer_gstin ?? undefined,
    placeOfSupply: row.place_of_supply ?? undefined,
    supplyType: row.supply_type ?? undefined,
    reverseCharge: Boolean(row.reverse_charge),
    isExport: Boolean(row.is_export),
    poNumber: row.po_number ?? undefined,
    cgstAmount: Number(row.cgst_amount ?? 0),
    sgstAmount: Number(row.sgst_amount ?? 0),
    igstAmount: Number(row.igst_amount ?? 0),
    cessAmount: Number(row.cess_amount ?? 0),
    taxableAmount: Number(row.taxable_amount ?? row.subtotal ?? 0),
    paymentTermsText: row.payment_terms_text ?? undefined,
    paymentLinkUrl: row.payment_link_url ?? undefined,
    paymentLinkToken: row.payment_link_token ?? undefined,
    relatedInvoiceId: row.related_invoice_id ?? undefined,
    emailLastSentAt: row.email_last_sent_at ?? undefined,
    emailOpenCount: Number(row.email_open_count ?? 0),
    emailClickCount: Number(row.email_click_count ?? 0),
    approvalStatus: row.approval_status ?? undefined,
    creditReason: row.credit_reason ?? undefined,
    creditReasonCode: row.credit_reason_code ?? undefined,
    isSalesReturn: Boolean(row.is_sales_return),
    poDate: row.po_date ?? undefined,
    lockedAt: row.locked_at ?? undefined,
    billingContact: row.billing_contact_json
      ? (typeof row.billing_contact_json === 'string' ? JSON.parse(row.billing_contact_json) : row.billing_contact_json)
      : undefined,
    billingAddress: row.billing_address_json
      ? (typeof row.billing_address_json === 'string' ? JSON.parse(row.billing_address_json) : row.billing_address_json)
      : undefined,
    shippingAddress: row.shipping_address_json
      ? (typeof row.shipping_address_json === 'string' ? JSON.parse(row.shipping_address_json) : row.shipping_address_json)
      : undefined,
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
    hsnSac: row.hsn_sac ?? '',
    discountPct: Number(row.discount_pct ?? 0),
    taxableAmount: Number(row.taxable_amount ?? row.line_total ?? 0),
    cgstRate: Number(row.cgst_rate ?? 0),
    sgstRate: Number(row.sgst_rate ?? 0),
    igstRate: Number(row.igst_rate ?? 0),
    cessRate: Number(row.cess_rate ?? 0),
    cgstAmount: Number(row.cgst_amount ?? 0),
    sgstAmount: Number(row.sgst_amount ?? 0),
    igstAmount: Number(row.igst_amount ?? 0),
    cessAmount: Number(row.cess_amount ?? 0),
    isTaxExempt: Boolean(row.is_tax_exempt),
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
