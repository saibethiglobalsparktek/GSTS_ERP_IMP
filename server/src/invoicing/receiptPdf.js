import PDFDocument from 'pdfkit'
import { roundMoney } from './tax.js'

function money(n) {
  return `INR ${roundMoney(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export async function buildPaymentReceiptPdf({ org, payment, customer, allocations }) {
  const doc = new PDFDocument({ size: 'A4', margin: 48 })
  const chunks = []
  doc.on('data', (c) => chunks.push(c))
  const done = new Promise((resolve) => doc.on('end', () => resolve(Buffer.concat(chunks))))

  doc.fillColor('#1B3A4B').fontSize(18).text(org?.name || 'Company', 48, 48)
  doc.fontSize(10).fillColor('#444')
  ;[org?.address_line1, org?.city, org?.gstin ? `GSTIN: ${org.gstin}` : null, org?.email, org?.phone]
    .filter(Boolean)
    .forEach((line) => doc.text(line))

  doc.fillColor('#1B3A4B').fontSize(16).text('PAYMENT RECEIPT', 320, 48, { width: 220, align: 'right' })
  doc.fontSize(10).fillColor('#222')
  doc.text(`Receipt #: ${payment.receipt_no || payment.receiptNo}`, { width: 220, align: 'right' })
  doc.text(`Payment #: ${payment.payment_no || payment.paymentNo}`, { width: 220, align: 'right' })
  doc.text(`Date: ${String(payment.payment_date || payment.paymentDate).slice(0, 10)}`, { width: 220, align: 'right' })

  let y = 150
  doc.fillColor('#1B3A4B').fontSize(11).text('Received from', 48, y)
  y += 16
  doc.fillColor('#222').fontSize(10)
  doc.text(customer?.name || 'Customer', 48, y)
  y = doc.y
  if (customer?.gstin) { doc.text(`GSTIN: ${customer.gstin}`); y = doc.y }
  if (customer?.email) { doc.text(customer.email); y = doc.y }

  y += 16
  doc.fillColor('#1B3A4B').fontSize(11).text('Payment details', 48, y)
  y += 14
  doc.fillColor('#222').fontSize(10)
  ;[
    `Amount received: ${money(payment.amount)}`,
    `Method: ${payment.method}`,
    payment.reference ? `Reference: ${payment.reference}` : null,
    payment.bank_reference ? `Bank ref: ${payment.bank_reference}` : null,
    `Status: ${payment.status}`,
    Number(payment.unallocated_amount) > 0 ? `Unallocated / advance: ${money(payment.unallocated_amount)}` : null,
  ].filter(Boolean).forEach((line) => {
    doc.text(line, 48, y)
    y = doc.y + 2
  })

  y += 12
  doc.fillColor('#1B3A4B').fontSize(11).text('Allocated to invoices', 48, y)
  y += 12
  doc.rect(48, y, 500, 18).fill('#1B3A4B')
  doc.fillColor('#fff').fontSize(9)
  doc.text('Invoice', 54, y + 5, { width: 160 })
  doc.text('Date', 220, y + 5, { width: 90 })
  doc.text('Allocated', 420, y + 5, { width: 110, align: 'right' })
  y += 22
  doc.fillColor('#222')
  if (!allocations?.length) {
    doc.text('No invoice allocations (advance payment).', 54, y)
    y += 16
  } else {
    for (const row of allocations) {
      doc.text(row.invoice_no || row.invoiceNo || row.invoice_id, 54, y, { width: 160 })
      doc.text(String(row.invoice_date || row.invoiceDate || '').slice(0, 10), 220, y, { width: 90 })
      doc.text(money(row.amount), 420, y, { width: 110, align: 'right' })
      y += 14
    }
  }

  y += 24
  doc.fontSize(9).fillColor('#666').text('This is a computer-generated payment receipt.', 48, y)
  doc.end()
  return done
}
