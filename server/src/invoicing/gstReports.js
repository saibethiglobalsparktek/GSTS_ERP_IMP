function dateOnly(value) {
  if (!value) return ''
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  return String(value).slice(0, 10)
}

function csvEscape(value) {
  const text = value == null ? '' : String(value)
  if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`
  return text
}

export function toCsv(headers, rows) {
  const lines = [headers.join(',')]
  for (const row of rows) {
    lines.push(headers.map((h) => csvEscape(row[h])).join(','))
  }
  return `${lines.join('\n')}\n`
}

export function buildGstInvoiceRegister(invoices) {
  return invoices
    .filter((inv) => inv.document_type !== 'credit_note' && inv.status !== 'draft')
    .map((inv) => ({
      invoiceNo: inv.invoice_no,
      invoiceDate: dateOnly(inv.invoice_date),
      customerName: inv.customer_name,
      customerGstin: inv.customer_gstin || '',
      placeOfSupply: inv.place_of_supply || '',
      documentType: inv.document_type,
      supplyType: inv.supply_type || '',
      taxableAmount: Number(inv.taxable_amount || inv.subtotal || 0),
      cgst: Number(inv.cgst_amount || 0),
      sgst: Number(inv.sgst_amount || 0),
      igst: Number(inv.igst_amount || 0),
      cess: Number(inv.cess_amount || 0),
      totalAmount: Number(inv.total_amount || 0),
      status: inv.status,
      reverseCharge: inv.reverse_charge ? 'Y' : 'N',
    }))
}

export function buildCreditNoteRegister(invoices) {
  return invoices
    .filter((inv) => inv.document_type === 'credit_note')
    .map((inv) => ({
      creditNoteNo: inv.invoice_no,
      creditNoteDate: dateOnly(inv.invoice_date),
      againstInvoice: inv.related_invoice_no || '',
      customerName: inv.customer_name,
      customerGstin: inv.customer_gstin || '',
      taxableAmount: Number(inv.taxable_amount || inv.subtotal || 0),
      cgst: Number(inv.cgst_amount || 0),
      sgst: Number(inv.sgst_amount || 0),
      igst: Number(inv.igst_amount || 0),
      cess: Number(inv.cess_amount || 0),
      totalAmount: Number(inv.total_amount || 0),
      status: inv.status,
    }))
}

/** Simplified GSTR-1 B2B / B2C style export rows */
export function buildGstr1(invoices) {
  return invoices
    .filter((inv) => !['draft', 'void'].includes(inv.status))
    .map((inv) => ({
      gstin: inv.customer_gstin || 'URP',
      receiverName: inv.customer_name,
      invoiceNo: inv.invoice_no,
      invoiceDate: dateOnly(inv.invoice_date),
      invoiceValue: Number(inv.total_amount || 0),
      placeOfSupply: inv.place_of_supply || '',
      reverseCharge: inv.reverse_charge ? 'Y' : 'N',
      invoiceType: inv.document_type === 'credit_note' ? 'Credit Note' : 'Regular',
      taxableValue: Number(inv.taxable_amount || inv.subtotal || 0),
      integratedTax: Number(inv.igst_amount || 0),
      centralTax: Number(inv.cgst_amount || 0),
      stateTax: Number(inv.sgst_amount || 0),
      cess: Number(inv.cess_amount || 0),
    }))
}

/** Simplified GSTR-3B outward supplies summary */
export function buildGstr3b(invoices) {
  const issued = invoices.filter((inv) => !['draft', 'void'].includes(inv.status))
  const taxable = issued.reduce((s, i) => s + Number(i.taxable_amount || i.subtotal || 0), 0)
  const igst = issued.reduce((s, i) => s + Number(i.igst_amount || 0), 0)
  const cgst = issued.reduce((s, i) => s + Number(i.cgst_amount || 0), 0)
  const sgst = issued.reduce((s, i) => s + Number(i.sgst_amount || 0), 0)
  const cess = issued.reduce((s, i) => s + Number(i.cess_amount || 0), 0)
  const creditNotes = issued.filter((i) => i.document_type === 'credit_note')
  const cnTaxable = creditNotes.reduce((s, i) => s + Number(i.taxable_amount || i.subtotal || 0), 0)
  return [{
    nature: 'Outward taxable supplies (other than zero rated, nil rated and exempted)',
    taxableValue: Number((taxable - cnTaxable).toFixed(2)),
    integratedTax: Number(igst.toFixed(2)),
    centralTax: Number(cgst.toFixed(2)),
    stateTax: Number(sgst.toFixed(2)),
    cess: Number(cess.toFixed(2)),
    invoiceCount: issued.filter((i) => i.document_type !== 'credit_note').length,
    creditNoteCount: creditNotes.length,
  }]
}
