import { v4 as uuid } from 'uuid'
import {
  computeLineTax,
  loadOrganizationTaxProfile,
  resolveTaxRule,
  roundMoney,
  summarizeTaxes,
} from './tax.js'
import { allocateInvoiceNumber, ensureSequenceFloor } from './numbering.js'

function positiveNumber(value, label) {
  const n = Number(value)
  if (!Number.isFinite(n) || n <= 0) throw Object.assign(new Error(`${label} must be greater than zero`), { status: 400 })
  return n
}

export function customerAddressSnapshot(customer, kind = 'billing') {
  if (kind === 'shipping') {
    return {
      line1: customer.shipping_line1 || customer.billing_line1 || customer.city || '',
      line2: customer.shipping_line2 || customer.billing_line2 || '',
      city: customer.shipping_city || customer.city || '',
      state: customer.shipping_state || customer.state || '',
      postalCode: customer.shipping_postal_code || customer.billing_postal_code || '',
      country: customer.shipping_country || customer.billing_country || 'IN',
      gstin: customer.gstin || '',
    }
  }
  return {
    line1: customer.billing_line1 || customer.city || '',
    line2: customer.billing_line2 || '',
    city: customer.city || '',
    state: customer.state || '',
    postalCode: customer.billing_postal_code || '',
    country: customer.billing_country || 'IN',
    gstin: customer.gstin || '',
  }
}

export async function prepareInvoiceLines(connection, org, customer, rawLines, body = {}) {
  const regime = org.tax_regime || 'simple'
  const placeOfSupply = body.placeOfSupply || customer.place_of_supply || customer.state_code || org.state_code
  const reverseCharge = Boolean(body.reverseCharge)
  const companyState = org.state_code || ''
  const lines = []

  for (let index = 0; index < rawLines.length; index += 1) {
    const line = rawLines[index]
    const quantity = positiveNumber(line.quantity, 'Line quantity')
    const unitPrice = Number(line.unitPrice)
    const discountPct = Number(line.discountPct || 0)
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      throw Object.assign(new Error('Line price cannot be negative'), { status: 400 })
    }
    if (!Number.isFinite(discountPct) || discountPct < 0 || discountPct > 100) {
      throw Object.assign(new Error('Discount must be between 0 and 100 percent'), { status: 400 })
    }

    let product = null
    if (line.productId) {
      const [products] = await connection.execute(
        'SELECT * FROM products WHERE id=:id AND org_id=:org',
        { id: line.productId, org: org.id },
      )
      product = products[0] || null
    }

    const hsnSac = line.hsnSac || product?.hsn_sac || null
    const taxable = roundMoney(quantity * unitPrice * (1 - discountPct / 100))
    const rule = await resolveTaxRule(connection, org.id, {
      regime,
      productId: line.productId,
      hsnSac,
      gstRate: line.gstRate ?? product?.gst_rate,
      taxRuleId: line.taxRuleId,
    })
    const isExempt = Boolean(line.isTaxExempt || product?.is_tax_exempt || body.isExempt)
    const tax = computeLineTax({
      taxableAmount: taxable,
      rule,
      regime,
      companyStateCode: companyState,
      placeOfSupply,
      reverseCharge: reverseCharge || Boolean(rule.reverse_charge),
      isExempt,
    })
    const description = String(line.description || product?.name || 'Service').slice(0, 255)
    lines.push({
      id: uuid(),
      lineNo: index + 1,
      productId: line.productId || null,
      salesOrderLineId: line.salesOrderLineId || null,
      description: discountPct ? `${description} (Discount ${discountPct}%)` : description,
      quantity,
      unitPrice,
      discountPct,
      hsnSac,
      taxRuleId: rule.id || null,
      isTaxExempt: isExempt ? 1 : 0,
      ...tax,
    })
  }

  if (!lines.length) {
    const subtotal = roundMoney(Number(body.subtotal || body.totalAmount || 0))
    if (subtotal <= 0) throw Object.assign(new Error('Invoice amount must be greater than zero'), { status: 400 })
    const rule = await resolveTaxRule(connection, org.id, { regime, gstRate: body.gstRate })
    const tax = computeLineTax({
      taxableAmount: subtotal,
      rule,
      regime,
      companyStateCode: companyState,
      placeOfSupply,
      reverseCharge,
      isExempt: Boolean(body.isExempt),
    })
    lines.push({
      id: uuid(),
      lineNo: 1,
      productId: null,
      salesOrderLineId: null,
      description: String(body.description || 'Professional services').slice(0, 255),
      quantity: 1,
      unitPrice: subtotal,
      discountPct: 0,
      hsnSac: body.hsnSac || null,
      taxRuleId: rule.id || null,
      isTaxExempt: body.isExempt ? 1 : 0,
      ...tax,
    })
  }

  const summary = summarizeTaxes(lines)
  return {
    lines,
    summary,
    placeOfSupply,
    supplyType: lines[0]?.supplyType || (companyState === placeOfSupply ? 'intra' : 'inter'),
  }
}

export async function insertPreparedInvoice(connection, {
  org, customer, body, prepared, status, order = null, documentType = 'tax_invoice', relatedInvoiceId = null,
  serviceRequestId = null, billingSourceType = null, billingSourceId = null,
}) {
  await ensureSequenceFloor(connection, org.id)
  const id = uuid()
  const invoiceDate = body.invoiceDate || new Date().toISOString().slice(0, 10)
  const dueDate = body.dueDate || invoiceDate
  const paymentToken = uuid()
  const paymentBase = org.payment_link_base
    || process.env.PAYMENT_LINK_BASE
    || process.env.CLIENT_ORIGINS?.split(',')[0]
    || 'http://127.0.0.1:5173'
  const paymentLinkUrl = `${paymentBase.replace(/\/$/, '')}/invoices?payToken=${paymentToken}`

  let draftNo = null
  let invoiceNo
  let isFinal = 0
  let financialYear
  let branchCode = org.branch_code || 'HQ'

  if (status === 'draft') {
    const draft = await allocateInvoiceNumber(connection, org, {
      sequenceType: 'draft',
      invoiceDate,
      documentType,
    })
    draftNo = draft.number
    invoiceNo = draftNo
    financialYear = draft.financialYear
    branchCode = draft.branchCode
  } else {
    const finalNo = await allocateInvoiceNumber(connection, org, {
      sequenceType: 'final',
      invoiceDate,
      documentType,
    })
    invoiceNo = finalNo.number
    financialYear = finalNo.financialYear
    branchCode = finalNo.branchCode
    isFinal = 1
  }

  const billing = customerAddressSnapshot(customer, 'billing')
  const shipping = customerAddressSnapshot(customer, 'shipping')
  const billingContact = {
    name: customer.billing_contact_name || customer.name || '',
    email: customer.billing_contact_email || customer.email || '',
    phone: customer.billing_contact_phone || customer.phone || '',
  }
  const { summary, lines, placeOfSupply, supplyType } = prepared
  const docType = body.documentType || documentType || 'tax_invoice'

  await connection.execute(
    `INSERT INTO invoices
     (id, org_id, invoice_no, draft_no, customer_id, order_id, order_no, service_request_id,
      billing_source_type, billing_source_id, status, invoice_date, due_date,
      subtotal, tax_amount, total_amount, amount_paid, notes, document_type, branch_code, financial_year,
      is_final_number, company_gstin, customer_gstin, place_of_supply, supply_type, reverse_charge, is_export,
      po_number, po_date, billing_address_json, shipping_address_json, billing_contact_json,
      cgst_amount, sgst_amount, igst_amount, cess_amount,
      taxable_amount, payment_terms_text, payment_link_token, payment_link_url, related_invoice_id, locked_at)
     VALUES
     (:id,:org,:invoiceNo,:draftNo,:customer,:orderId,:orderNo,:serviceRequestId,
      :billingSourceType,:billingSourceId,:status,:invoiceDate,:dueDate,
      :subtotal,:taxAmount,:totalAmount,0,:notes,:docType,:branch,:fy,
      :isFinal,:companyGstin,:customerGstin,:pos,:supplyType,:reverseCharge,:isExport,
      :poNumber,:poDate,:billing,:shipping,:billingContact,
      :cgst,:sgst,:igst,:cess,
      :taxable,:terms,:token,:payUrl,:related,:lockedAt)`,
    {
      id, org: org.id, invoiceNo, draftNo, customer: customer.id,
      orderId: order?.id || null, orderNo: order?.order_no || null,
      serviceRequestId,
      billingSourceType,
      billingSourceId,
      status, invoiceDate, dueDate,
      subtotal: summary.taxableAmount,
      taxAmount: summary.taxAmount,
      totalAmount: summary.totalAmount,
      notes: body.notes != null ? String(body.notes).slice(0, 2000) : null,
      docType, branch: branchCode, fy: financialYear, isFinal,
      companyGstin: org.gstin || null,
      customerGstin: customer.gstin || null,
      pos: placeOfSupply,
      supplyType,
      reverseCharge: body.reverseCharge ? 1 : 0,
      isExport: body.isExport ? 1 : 0,
      poNumber: body.poNumber || null,
      poDate: body.poDate || null,
      billing: JSON.stringify(billing),
      shipping: JSON.stringify(shipping),
      billingContact: JSON.stringify(billingContact),
      cgst: summary.cgstAmount,
      sgst: summary.sgstAmount,
      igst: summary.igstAmount,
      cess: summary.cessAmount,
      taxable: summary.taxableAmount,
      terms: body.paymentTermsText || customer.payment_terms || 'Net 30',
      token: paymentToken,
      payUrl: paymentLinkUrl,
      related: relatedInvoiceId,
      lockedAt: status === 'sent' ? new Date() : null,
    },
  )

  for (const line of lines) {
    await connection.execute(
      `INSERT INTO invoice_lines
       (id, invoice_id, line_no, product_id, sales_order_line_id, description, quantity, unit_price, tax_rate, line_total,
        hsn_sac, discount_pct, taxable_amount, cgst_rate, sgst_rate, igst_rate, cess_rate,
        cgst_amount, sgst_amount, igst_amount, cess_amount, is_tax_exempt, tax_rule_id)
       VALUES
       (:id,:invoice,:lineNo,:product,:salesOrderLine,:description,:quantity,:price,:taxRate,:total,
        :hsn,:discount,:taxable,:cgstRate,:sgstRate,:igstRate,:cessRate,
        :cgst,:sgst,:igst,:cess,:exempt,:rule)`,
      {
        id: line.id, invoice: id, lineNo: line.lineNo, product: line.productId,
        salesOrderLine: line.salesOrderLineId,
        description: line.description, quantity: line.quantity, price: line.unitPrice,
        taxRate: line.taxRate, total: line.lineTotal, hsn: line.hsnSac,
        discount: line.discountPct, taxable: line.taxableAmount,
        cgstRate: line.cgstRate, sgstRate: line.sgstRate, igstRate: line.igstRate, cessRate: line.cessRate,
        cgst: line.cgstAmount, sgst: line.sgstAmount, igst: line.igstAmount, cess: line.cessAmount,
        exempt: line.isTaxExempt ? 1 : 0, rule: line.taxRuleId,
      },
    )
  }

  if (status === 'sent' && docType !== 'credit_note') {
    await connection.execute(
      'UPDATE customers SET lifetime_value=lifetime_value+:amount WHERE id=:id AND org_id=:org',
      { amount: summary.totalAmount, id: customer.id, org: org.id },
    )
  }

  return id
}

/** Promote draft to final issued number (never reuses voided/issued numbers). */
export async function issueDraftInvoice(connection, org, invoice) {
  if (invoice.status !== 'draft') {
    throw Object.assign(new Error('Only draft invoices can be issued'), { status: 409 })
  }
  const invoiceDate = invoice.invoice_date instanceof Date
    ? invoice.invoice_date.toISOString().slice(0, 10)
    : String(invoice.invoice_date).slice(0, 10)
  const allocated = await allocateInvoiceNumber(connection, org, {
    sequenceType: 'final',
    invoiceDate,
    documentType: invoice.document_type || 'tax_invoice',
  })
  await connection.execute(
    `UPDATE invoices
     SET status='sent', invoice_no=:invoiceNo, is_final_number=1,
         financial_year=:fy, branch_code=:branch, locked_at=COALESCE(locked_at, CURRENT_TIMESTAMP(3))
     WHERE id=:id`,
    {
      invoiceNo: allocated.number,
      fy: allocated.financialYear,
      branch: allocated.branchCode,
      id: invoice.id,
    },
  )
  if (invoice.document_type !== 'credit_note') {
    await connection.execute(
      'UPDATE customers SET lifetime_value=lifetime_value+:amount WHERE id=:id AND org_id=:org',
      { amount: Number(invoice.total_amount), id: invoice.customer_id, org: org.id },
    )
  }
  return allocated.number
}
