import PDFDocument from 'pdfkit'
import QRCode from 'qrcode'
import { roundMoney } from './tax.js'

function money(n) {
  return `INR ${roundMoney(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function addrLines(address) {
  if (!address) return []
  if (typeof address === 'string') {
    try { address = JSON.parse(address) } catch { return [address] }
  }
  return [
    address.line1,
    address.line2,
    [address.city, address.state, address.postalCode].filter(Boolean).join(', '),
    [address.country, address.gstin ? `GSTIN: ${address.gstin}` : null].filter(Boolean).join(' · '),
  ].filter(Boolean)
}

export async function buildInvoicePdfBuffer({ org, invoice, lines, customer }) {
  const doc = new PDFDocument({ size: 'A4', margin: 40 })
  const chunks = []
  doc.on('data', (c) => chunks.push(c))
  const done = new Promise((resolve) => doc.on('end', () => resolve(Buffer.concat(chunks))))

  const paymentUrl = invoice.payment_link_url || invoice.paymentLinkUrl || ''
  let qrDataUrl = null
  if (paymentUrl) {
    try { qrDataUrl = await QRCode.toDataURL(paymentUrl, { margin: 1, width: 120 }) } catch { /* optional */ }
  }

  // Header
  doc.fillColor('#1B3A4B').fontSize(18).text(org.name || 'Company', 40, 40, { width: 280 })
  doc.fontSize(9).fillColor('#444')
  const companyLines = [
    org.address_line1, org.address_line2,
    [org.city, org.state_name || org.state_code, org.postal_code].filter(Boolean).join(', '),
    org.country,
    org.gstin ? `GSTIN: ${org.gstin}` : (org.tax_id ? `Tax ID: ${org.tax_id}` : null),
    org.email, org.phone,
  ].filter(Boolean)
  companyLines.forEach((line) => doc.text(line, { width: 280 }))

  doc.fillColor('#1B3A4B').fontSize(16).text(
    invoice.document_type === 'credit_note' ? 'CREDIT NOTE'
      : invoice.document_type === 'debit_note' ? 'DEBIT NOTE'
        : invoice.document_type === 'bill_of_supply' ? 'BILL OF SUPPLY'
          : 'TAX INVOICE',
    320, 40, { align: 'right', width: 230 },
  )
  doc.fontSize(10).fillColor('#222')
  doc.text(`Invoice #: ${invoice.invoice_no || invoice.invoiceNo}`, { align: 'right', width: 230 })
  if (invoice.draft_no || invoice.draftNo) doc.text(`Draft #: ${invoice.draft_no || invoice.draftNo}`, { align: 'right', width: 230 })
  doc.text(`Date: ${String(invoice.invoice_date || invoice.invoiceDate).slice(0, 10)}`, { align: 'right', width: 230 })
  doc.text(`Due: ${String(invoice.due_date || invoice.dueDate).slice(0, 10)}`, { align: 'right', width: 230 })
  if (invoice.order_no || invoice.orderNo) doc.text(`Order #: ${invoice.order_no || invoice.orderNo}`, { align: 'right', width: 230 })
  if (invoice.po_number || invoice.poNumber) doc.text(`PO #: ${invoice.po_number || invoice.poNumber}`, { align: 'right', width: 230 })
  if (invoice.place_of_supply || invoice.placeOfSupply) {
    doc.text(`Place of supply: ${invoice.place_of_supply || invoice.placeOfSupply}`, { align: 'right', width: 230 })
  }

  let y = Math.max(doc.y, 150) + 10
  doc.moveTo(40, y).lineTo(555, y).strokeColor('#ccc').stroke()
  y += 14

  // Bill / Ship
  doc.fillColor('#1B3A4B').fontSize(11).text('Bill To', 40, y)
  doc.text('Ship To', 300, y)
  y += 16
  doc.fillColor('#222').fontSize(9)
  const bill = invoice.billing_address_json || {
    line1: customer?.billing_line1 || customer?.city,
    line2: customer?.billing_line2,
    city: customer?.city,
    state: customer?.state,
    postalCode: customer?.billing_postal_code,
    country: customer?.billing_country || 'IN',
    gstin: invoice.customer_gstin || customer?.gstin,
  }
  const ship = invoice.shipping_address_json || {
    line1: customer?.shipping_line1 || customer?.billing_line1 || customer?.city,
    line2: customer?.shipping_line2,
    city: customer?.shipping_city || customer?.city,
    state: customer?.shipping_state || customer?.state,
    postalCode: customer?.shipping_postal_code,
    country: customer?.shipping_country || 'IN',
  }
  const billY = y
  doc.font('Helvetica-Bold').text(customer?.name || invoice.customer_name || invoice.customerName || 'Customer', 40, billY, { width: 240 })
  doc.font('Helvetica')
  addrLines(bill).forEach((line) => doc.text(line, 40, doc.y, { width: 240 }))
  const afterBill = doc.y
  doc.font('Helvetica-Bold').text(customer?.name || invoice.customer_name || invoice.customerName || 'Customer', 300, billY, { width: 240 })
  doc.font('Helvetica')
  let shipY = doc.y
  addrLines(ship).forEach((line) => {
    doc.text(line, 300, shipY, { width: 240 })
    shipY = doc.y
  })
  y = Math.max(afterBill, shipY) + 16

  if (invoice.reverse_charge) {
    doc.fillColor('#8a1c1c').text('Reverse charge applicable: Yes', 40, y)
    y += 14
    doc.fillColor('#222')
  }

  // Table header
  doc.rect(40, y, 515, 20).fill('#1B3A4B')
  doc.fillColor('#fff').fontSize(8)
  doc.text('#', 45, y + 6, { width: 20 })
  doc.text('HSN/SAC', 65, y + 6, { width: 55 })
  doc.text('Description', 125, y + 6, { width: 180 })
  doc.text('Qty', 310, y + 6, { width: 35, align: 'right' })
  doc.text('Rate', 350, y + 6, { width: 55, align: 'right' })
  doc.text('Taxable', 410, y + 6, { width: 55, align: 'right' })
  doc.text('Tax', 470, y + 6, { width: 35, align: 'right' })
  doc.text('Total', 505, y + 6, { width: 45, align: 'right' })
  y += 24
  doc.fillColor('#222')

  for (const line of lines) {
    if (y > 700) {
      doc.addPage()
      y = 50
    }
    const taxable = Number(line.taxable_amount ?? line.taxableAmount ?? line.line_total ?? line.lineTotal ?? 0)
    const taxAmt = Number(line.cgst_amount || 0) + Number(line.sgst_amount || 0) + Number(line.igst_amount || 0) + Number(line.cess_amount || 0)
      || (Number(line.tax_rate || line.taxRate || 0) * taxable / 100)
    const total = Number(line.line_total ?? line.lineTotal ?? taxable + taxAmt)
    doc.fontSize(8)
    doc.text(String(line.line_no || line.lineNo || ''), 45, y, { width: 20 })
    doc.text(line.hsn_sac || line.hsnSac || '—', 65, y, { width: 55 })
    doc.text(line.description || line.product_name || '', 125, y, { width: 180 })
    doc.text(String(line.quantity ?? ''), 310, y, { width: 35, align: 'right' })
    doc.text(roundMoney(line.unit_price ?? line.unitPrice ?? 0).toFixed(2), 350, y, { width: 55, align: 'right' })
    doc.text(roundMoney(taxable).toFixed(2), 410, y, { width: 55, align: 'right' })
    doc.text(roundMoney(taxAmt).toFixed(2), 470, y, { width: 35, align: 'right' })
    doc.text(roundMoney(total).toFixed(2), 505, y, { width: 45, align: 'right' })
    y += 16
  }

  y += 8
  doc.moveTo(40, y).lineTo(555, y).strokeColor('#ddd').stroke()
  y += 12

  const boxX = 340
  const totals = [
    ['Taxable value', invoice.taxable_amount ?? invoice.taxableAmount ?? invoice.subtotal],
    ['CGST', invoice.cgst_amount ?? invoice.cgstAmount ?? 0],
    ['SGST', invoice.sgst_amount ?? invoice.sgstAmount ?? 0],
    ['IGST', invoice.igst_amount ?? invoice.igstAmount ?? 0],
    ['CESS', invoice.cess_amount ?? invoice.cessAmount ?? 0],
    ['Total tax', invoice.tax_amount ?? invoice.taxAmount ?? 0],
    ['Grand total', invoice.total_amount ?? invoice.totalAmount ?? 0],
    ['Amount paid', invoice.amount_paid ?? invoice.amountPaid ?? 0],
    ['Balance due', (invoice.total_amount ?? invoice.totalAmount ?? 0) - (invoice.amount_paid ?? invoice.amountPaid ?? 0)],
  ]
  for (const [label, value] of totals) {
    if (['CGST', 'SGST', 'IGST', 'CESS'].includes(label) && !Number(value)) continue
    doc.fontSize(9).fillColor('#444').text(label, boxX, y, { width: 100 })
    doc.fillColor('#111').text(money(value), boxX + 100, y, { width: 110, align: 'right' })
    y += 14
  }

  y += 10
  doc.fillColor('#1B3A4B').fontSize(10).text('Payment terms', 40, y)
  y += 14
  doc.fillColor('#222').fontSize(9).text(invoice.payment_terms_text || invoice.paymentTermsText || customer?.payment_terms || 'Net 30', 40, y, { width: 280 })
  y += 20
  doc.fillColor('#1B3A4B').fontSize(10).text('Bank details', 40, y)
  y += 14
  doc.fillColor('#222').fontSize(9)
  ;[
    org.bank_name && `Bank: ${org.bank_name}`,
    org.bank_account_name && `A/C name: ${org.bank_account_name}`,
    org.bank_account_no && `A/C no: ${org.bank_account_no}`,
    org.bank_ifsc && `IFSC: ${org.bank_ifsc}`,
    org.bank_branch && `Branch: ${org.bank_branch}`,
    org.payment_upi && `UPI: ${org.payment_upi}`,
  ].filter(Boolean).forEach((line) => {
    doc.text(line, 40, y, { width: 280 })
    y = doc.y
  })

  if (qrDataUrl) {
    const qr = qrDataUrl.replace(/^data:image\/png;base64,/, '')
    doc.image(Buffer.from(qr, 'base64'), 430, Math.min(y, 620), { width: 90, height: 90 })
    doc.fontSize(8).fillColor('#444').text('Scan to pay', 430, Math.min(y, 620) + 94, { width: 90, align: 'center' })
  }

  if (invoice.notes) {
    doc.fillColor('#1B3A4B').fontSize(10).text('Notes', 40, Math.max(y + 20, 700) > 750 ? 50 : y + 20)
    doc.fillColor('#222').fontSize(9).text(String(invoice.notes), { width: 360 })
  }

  doc.fontSize(8).fillColor('#888').text('Computer-generated invoice from FORGE Custom ERP', 40, 800, { align: 'center', width: 515 })
  doc.end()
  return done
}
