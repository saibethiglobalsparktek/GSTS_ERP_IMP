import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, Ban, CircleDollarSign, Download, Eye, FileText, Mail, Plus, Printer, Search, Send } from 'lucide-react'
import { PageHeader } from '../components/ui/PageHeader'
import { StatCard } from '../components/ui/StatCard'
import { StatusBadge } from '../components/ui/StatusBadge'
import { Modal } from '../components/ui/Modal'
import { api } from '../api/client'
import { formatCurrencyPrecise, formatDate } from '../utils/format'
import type { Customer, Invoice, InvoiceLine, InvoicePayment, Product, SalesOrder } from '../types'
import { dateInputValue } from '../utils/dateInput'
import { useAuth } from '../auth/AuthGate'
import { useToastMessage } from '../components/ui/ToastProvider'

type CreateMode = 'standalone' | 'from_order'

async function blobToBase64(blob: Blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let binary = ''
  const chunkSize = 0x8000
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize))
  }
  return btoa(binary)
}

export function Invoices() {
  const { user } = useAuth()
  const canManageInvoices = user.role === 'admin' || user.role === 'finance'
  const [taxOpen, setTaxOpen] = useState(false)
  const [taxConfig, setTaxConfig] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('forge-tax-config') || '') as {
        scheme: 'GST' | 'CGST + SGST' | 'IGST' | 'None'
        rate: number
        effectiveDate: string
        exemptDescription: string
      }
    } catch {
      return { scheme: 'GST' as const, rate: 8, effectiveDate: dateInputValue(0), exemptDescription: '' }
    }
  })
  const [rows, setRows] = useState<Invoice[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [orders, setOrders] = useState<SalesOrder[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [lines, setLines] = useState<InvoiceLine[]>([])
  const [payments, setPayments] = useState<InvoicePayment[]>([])
  const [loading, setLoading] = useState(true)
  const [linesLoading, setLinesLoading] = useState(false)
  const setError = useToastMessage('error')
  const setNotice = useToastMessage('success')
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('all')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [pdfOpen, setPdfOpen] = useState(false)
  const [emailOpen, setEmailOpen] = useState(false)
  const [emailSending, setEmailSending] = useState(false)
  const [emailForm, setEmailForm] = useState({ to: '', subject: '', message: '' })
  const [adjustmentOpen, setAdjustmentOpen] = useState(false)
  const [adjustments, setAdjustments] = useState<{ id: string; invoiceId: string; type: 'credit' | 'debit'; amount: number; reason: string; date: string }[]>(() => {
    try { return JSON.parse(localStorage.getItem('forge-invoice-adjustments') || '[]') } catch { return [] }
  })
  const [adjustmentForm, setAdjustmentForm] = useState({ type: 'credit' as 'credit' | 'debit', amount: '', reason: '', date: dateInputValue(0) })
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [createMode, setCreateMode] = useState<CreateMode>('standalone')
  const [orderId, setOrderId] = useState('')
  const [paymentInvoice, setPaymentInvoice] = useState<Invoice | null>(null)
  const [paymentAmount, setPaymentAmount] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('bank_transfer')
  const [paymentReference, setPaymentReference] = useState('')
  const [paymentDate, setPaymentDate] = useState(dateInputValue(0))
  const [form, setForm] = useState({
    customerId: '',
    invoiceDate: dateInputValue(0),
    dueDate: dateInputValue(30),
    totalAmount: '',
    description: 'Professional services',
    notes: '',
  })
  const [invoiceLines, setInvoiceLines] = useState([{ productId: '', description: 'Professional services', quantity: '1', unitPrice: '', discountPct: '0' }])

  async function reload() {
    const [invoiceRows, customerRows, orderRows, productRows] = await Promise.all([
      api.getInvoices(),
      api.getCustomers(),
      api.getOrders(),
      api.getProducts(),
    ])
    setRows(invoiceRows)
    setCustomers(customerRows)
    setOrders(orderRows)
    setProducts(productRows)
    setSelectedId((current) => current && invoiceRows.some((invoice) => invoice.id === current)
      ? current
      : invoiceRows[0]?.id ?? null)
    const active = customerRows.find((customer) => customer.status === 'active') ?? customerRows[0]
    const paymentTerms = active?.paymentTerms || 'Net 30'
    const days = Number(paymentTerms.match(/\d+/)?.[0] || 0)
    setForm((f) => ({
      ...f,
      customerId: f.customerId || active?.id || '',
      dueDate: f.dueDate || dateInputValue(days),
    }))
  }

  useEffect(() => {
    ;(async () => {
      try {
        await reload()
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load invoices')
      } finally {
        setLoading(false)
      }
    })()
  }, [])

  useEffect(() => {
    let active = true
    if (!selectedId) {
      setLines([])
      setPayments([])
      setLinesLoading(false)
      return () => { active = false }
    }
    setLines([])
    setPayments([])
    setLinesLoading(true)
    ;(async () => {
      try {
        const [lineRows, paymentRows] = await Promise.all([
          api.getInvoiceLines(selectedId),
          api.getInvoicePayments(selectedId),
        ])
        if (!active) return
        setLines(lineRows)
        setPayments(paymentRows)
        setError(null)
      } catch (err) {
        if (!active) return
        setLines([])
        setPayments([])
        setError(err instanceof Error ? err.message : 'Could not load invoice details')
      } finally {
        if (active) setLinesLoading(false)
      }
    })()
    return () => { active = false }
  }, [selectedId])

  const activeCustomers = customers.filter((customer) => customer.status === 'active')
  const selectedCustomer = activeCustomers.find((customer) => customer.id === form.customerId)
  const invoicedOrderNos = useMemo(
    () => new Set(rows.map((invoice) => invoice.orderNo).filter((orderNo): orderNo is string => Boolean(orderNo))),
    [rows],
  )
  const billableOrders = useMemo(
    () => orders.filter((order) => ['shipped', 'delivered'].includes(order.status) && !invoicedOrderNos.has(order.orderNo)),
    [orders, invoicedOrderNos],
  )

  const filtered = useMemo(() => {
    return rows.filter((inv) => {
      const q = query.toLowerCase()
      const matchesQuery =
        !q ||
        inv.invoiceNo.toLowerCase().includes(q) ||
        inv.customerName.toLowerCase().includes(q) ||
        (inv.orderNo ?? '').toLowerCase().includes(q)
      const matchesStatus = status === 'all' || inv.status === status
      return matchesQuery && matchesStatus
    })
  }, [rows, query, status])

  const selected = rows.find((invoice) => invoice.id === selectedId) ?? filtered[0]
  const hasInvoiceWorkflowActions = Boolean(selected && canManageInvoices && (
    selected.status === 'draft'
    || ['sent', 'partial', 'overdue'].includes(selected.status)
    || (['draft', 'sent', 'overdue'].includes(selected.status) && selected.amountPaid === 0)
  ))
  useEffect(() => {
    if (!filtered.some((invoice) => invoice.id === selectedId)) {
      setSelectedId(filtered[0]?.id ?? null)
    }
  }, [filtered, selectedId])
  const outstanding = rows.reduce((s, i) => s + i.balanceDue, 0)
  const overdue = rows.filter((i) => i.status === 'overdue').length
  const draftSubtotal = invoiceLines.reduce((sum, line) => {
    const lineTotal = Number(line.quantity || 0) * Number(line.unitPrice || 0) * (1 - Number(line.discountPct || 0) / 100)
    return sum + (Number.isFinite(lineTotal) ? lineTotal : 0)
  }, 0)
  const hasInvalidInvoiceLines = invoiceLines.some((line) => {
    if (!line.productId && !line.description.trim()) return false
    const quantity = Number(line.quantity)
    const unitPrice = Number(line.unitPrice)
    const discount = Number(line.discountPct)
    return !Number.isFinite(quantity) || quantity <= 0
      || !Number.isFinite(unitPrice) || unitPrice < 0
      || !Number.isFinite(discount) || discount < 0 || discount > 100
  })
  const validInvoiceDates = Boolean(form.invoiceDate && form.dueDate && form.dueDate >= form.invoiceDate)
  const draftTax = taxConfig.scheme === 'None' ? 0 : draftSubtotal * Number(taxConfig.rate || 0) / 100
  const canSubmitInvoice = createMode === 'from_order'
    ? Boolean(orderId)
    : editing
      ? Boolean(form.customerId && validInvoiceDates && Number.isFinite(Number(form.totalAmount)) && Number(form.totalAmount) > 0)
      : Boolean(form.customerId && validInvoiceDates && draftSubtotal > 0 && !hasInvalidInvoiceLines)
  const paymentExceedsBalance = Boolean(paymentInvoice && Number(paymentAmount) > paymentInvoice.balanceDue)
  const emailRecipientValid = /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(emailForm.to.trim())
  const emailSubjectValid = Boolean(emailForm.subject.trim() && emailForm.subject.length <= 200 && !/[\r\n]/.test(emailForm.subject))

  function pdfText(value: string) {
    return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7E]/g, '?').replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')
  }

  function escapeHtml(value: string) {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }
    return value.replace(/[&<>"']/g, (character) => entities[character])
  }

  function createInvoicePdf(invoice: Invoice) {
    const pageWidth = 595
    const pageHeight = 842
    const textAt = (text: string, x: number, top: number, size = 10, font = 'F1', color = '0.11 0.24 0.27', align: 'left' | 'center' | 'right' = 'left') => {
      const cleanText = text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7E]/g, '?')
      const estimatedWidth = cleanText.length * size * (font === 'F2' ? 0.54 : 0.5)
      const alignedX = align === 'right' ? x - estimatedWidth : align === 'center' ? x - estimatedWidth / 2 : x
      return `BT /${font} ${size} Tf ${color} rg 1 0 0 1 ${alignedX.toFixed(2)} ${(pageHeight - top - size).toFixed(2)} Tm (${pdfText(text)}) Tj ET`
    }
    const rectangle = (x: number, top: number, width: number, height: number, color: string) =>
      `${color} rg ${x} ${(pageHeight - top - height).toFixed(2)} ${width} ${height} re f`
    const rule = (x: number, top: number, width: number, color = '0.87 0.92 0.91') =>
      `${color} RG 0.7 w ${x} ${(pageHeight - top).toFixed(2)} m ${x + width} ${(pageHeight - top).toFixed(2)} l S`
    const wrapText = (value: string, maxCharacters: number, maxLines: number) => {
      const words = value.trim().split(/\s+/).filter(Boolean)
      const wrapped: string[] = []
      let current = ''
      words.forEach((word) => {
        const next = current ? `${current} ${word}` : word
        if (next.length <= maxCharacters) {
          current = next
        } else {
          if (current) wrapped.push(current)
          current = word.length > maxCharacters ? `${word.slice(0, maxCharacters - 3)}...` : word
        }
      })
      if (current) wrapped.push(current)
      if (!wrapped.length) return ['Item']
      if (wrapped.length > maxLines) {
        wrapped.length = maxLines
        wrapped[maxLines - 1] = `${wrapped[maxLines - 1].slice(0, maxCharacters - 3)}...`
      }
      return wrapped
    }
    const invoiceRows = lines.map((line) => {
      const description = wrapText(line.description || line.productName || 'Item', 54, 2)
      return { line, description, height: description.length > 1 ? 39 : 28 }
    })
    const firstBodyTop = 294
    const continuationBodyTop = 144
    const finalRowsBottom = 648
    const regularRowsBottom = 790
    const firstRegularCapacity = regularRowsBottom - firstBodyTop
    const continuationRegularCapacity = regularRowsBottom - continuationBodyTop
    const firstFinalCapacity = finalRowsBottom - firstBodyTop
    const continuationFinalCapacity = finalRowsBottom - continuationBodyTop
    const totalRowsHeight = invoiceRows.reduce((total, row) => total + row.height, 0)
    let pageCount = 1
    while (totalRowsHeight > (pageCount === 1
      ? firstFinalCapacity
      : firstRegularCapacity + continuationFinalCapacity + (pageCount - 2) * continuationRegularCapacity)) {
      pageCount += 1
    }

    const pages: typeof invoiceRows[] = []
    let rowIndex = 0
    let remainingHeight = totalRowsHeight
    for (let pageIndex = 0; pageIndex < pageCount; pageIndex += 1) {
      const isFirstPage = pageIndex === 0
      const isLastPage = pageIndex === pageCount - 1
      const bodyTop = isFirstPage ? firstBodyTop : continuationBodyTop
      const rowCapacity = (isLastPage ? finalRowsBottom : regularRowsBottom) - bodyTop
      let futureCapacity = 0
      for (let futureIndex = pageIndex + 1; futureIndex < pageCount; futureIndex += 1) {
        futureCapacity += futureIndex === pageCount - 1
          ? continuationFinalCapacity
          : continuationRegularCapacity
      }
      const targetHeight = remainingHeight / (pageCount - pageIndex)
      const pageRows: typeof invoiceRows = []
      let pageRowsHeight = 0
      while (rowIndex < invoiceRows.length && pageRowsHeight + invoiceRows[rowIndex].height <= rowCapacity) {
        const row = invoiceRows[rowIndex]
        const remainingAfterRow = remainingHeight - pageRowsHeight - row.height
        const mustMakeRoomForFollowingPages = remainingAfterRow > futureCapacity
        if (pageRows.length && !mustMakeRoomForFollowingPages && pageRowsHeight >= targetHeight) break
        pageRows.push(row)
        pageRowsHeight += row.height
        rowIndex += 1
      }
      if (!pageRows.length && rowIndex < invoiceRows.length) {
        throw new Error('Invoice item could not fit on a PDF page.')
      }
      pages.push(pageRows)
      remainingHeight -= pageRowsHeight
    }

    const pageStreams = pages.map((pageRows, pageIndex) => {
      const commands: string[] = []
      const isFirstPage = pageIndex === 0
      const isLastPage = pageIndex === pages.length - 1
      const headerHeight = isFirstPage ? 122 : 86
      const tableTop = isFirstPage ? 264 : 114
      const bodyTop = isFirstPage ? firstBodyTop : continuationBodyTop
      const columns = { description: 58, quantity: 325, unit: 437, amount: 540 }

      commands.push(
        '1 1 1 rg 0 0 595 842 re f',
        rectangle(0, 0, pageWidth, headerHeight, '0.09 0.42 0.41'),
        rectangle(0, headerHeight - 4, pageWidth, 4, '0.31 0.68 0.61'),
        textAt(isFirstPage ? 'CUSTOMER INVOICE' : 'CUSTOMER INVOICE - CONTINUED', 44, 20, 8, 'F2', '0.75 0.91 0.87'),
        textAt(isFirstPage ? 'INVOICE' : 'INVOICE DETAILS', 44, isFirstPage ? 39 : 38, isFirstPage ? 27 : 18, 'F2', '1 1 1'),
        textAt(invoice.invoiceNo, 44, isFirstPage ? 82 : 63, 10, 'F1', '0.85 0.96 0.93'),
      )
      const statusWidth = Math.max(82, invoice.status.length * 6 + 24)
      commands.push(
        rectangle(pageWidth - 44 - statusWidth, 38, statusWidth, 27, '0.14 0.51 0.49'),
        textAt(invoice.status.toUpperCase(), pageWidth - 44 - statusWidth / 2, 46, 8, 'F2', '1 1 1', 'center'),
      )
      if (isFirstPage) {
        const customerNameLines = wrapText(invoice.customerName, 34, 2)
        commands.push(
          rectangle(44, 148, 507, 86, '0.95 0.98 0.97'),
          '0.87 0.92 0.91 RG 0.8 w 44 608 m 551 608 l S',
          textAt('BILL TO', 60, 163, 7, 'F2', '0.40 0.52 0.52'),
          textAt('INVOICE DATE', 335, 163, 7, 'F2', '0.40 0.52 0.52'),
          textAt(formatDate(invoice.invoiceDate), 335, 181, 9, 'F2'),
          textAt('DUE DATE', 448, 163, 7, 'F2', '0.40 0.52 0.52'),
          textAt(formatDate(invoice.dueDate), 448, 181, 9, 'F2'),
        )
        customerNameLines.forEach((name, lineIndex) => {
          commands.push(textAt(name, 60, 181 + lineIndex * 13, 11, 'F2'))
        })
      }
      commands.push(
        rectangle(44, tableTop, 507, 30, '0.09 0.42 0.41'),
        textAt('DESCRIPTION', columns.description, tableTop + 10, 7, 'F2', '1 1 1'),
        textAt('QTY', columns.quantity, tableTop + 10, 7, 'F2', '1 1 1', 'center'),
        textAt('UNIT PRICE', columns.unit, tableTop + 10, 7, 'F2', '1 1 1', 'right'),
        textAt('TOTAL', columns.amount, tableTop + 10, 7, 'F2', '1 1 1', 'right'),
      )
      let rowTop = bodyTop
      pageRows.forEach((row, rowOffset) => {
        const fill = rowOffset % 2 === 0 ? '0.97 0.99 0.98' : '1 1 1'
        commands.push(rectangle(44, rowTop, 507, row.height, fill))
        row.description.forEach((description, lineIndex) => {
          commands.push(textAt(description, columns.description, rowTop + 8 + lineIndex * 12, 8.5, 'F1'))
        })
        commands.push(
          textAt(String(row.line.quantity), columns.quantity, rowTop + 9, 8.5, 'F1', '0.16 0.28 0.30', 'center'),
          textAt(formatCurrencyPrecise(row.line.unitPrice), columns.unit, rowTop + 9, 8.5, 'F1', '0.16 0.28 0.30', 'right'),
          textAt(formatCurrencyPrecise(row.line.lineTotal), columns.amount, rowTop + 9, 8.5, 'F2', '0.16 0.28 0.30', 'right'),
          rule(44, rowTop + row.height, 507),
        )
        rowTop += row.height
      })
      if (isLastPage) {
        const totalsTop = Math.max(rowTop + 20, 650)
        commands.push(
          rectangle(326, totalsTop, 225, 130, '0.95 0.98 0.97'),
          textAt('Subtotal', 341, totalsTop + 12, 8.5, 'F1', '0.38 0.49 0.50'),
          textAt(formatCurrencyPrecise(invoice.subtotal), 536, totalsTop + 12, 8.5, 'F1', '0.16 0.28 0.30', 'right'),
          textAt('Tax', 341, totalsTop + 32, 8.5, 'F1', '0.38 0.49 0.50'),
          textAt(formatCurrencyPrecise(invoice.taxAmount), 536, totalsTop + 32, 8.5, 'F1', '0.16 0.28 0.30', 'right'),
          textAt('Invoice total', 341, totalsTop + 52, 8.5, 'F1', '0.38 0.49 0.50'),
          textAt(formatCurrencyPrecise(invoice.totalAmount), 536, totalsTop + 52, 8.5, 'F1', '0.16 0.28 0.30', 'right'),
          textAt('Amount paid', 341, totalsTop + 72, 8.5, 'F1', '0.38 0.49 0.50'),
          textAt(formatCurrencyPrecise(invoice.amountPaid), 536, totalsTop + 72, 8.5, 'F1', '0.16 0.28 0.30', 'right'),
          rectangle(326, totalsTop + 96, 225, 34, '0.09 0.42 0.41'),
          textAt('BALANCE DUE', 339, totalsTop + 108, 8, 'F2', '1 1 1'),
          textAt(formatCurrencyPrecise(invoice.balanceDue), 537, totalsTop + 106, 10, 'F2', '1 1 1', 'right'),
        )
      }
      commands.push(
        rule(44, 810, 507, '0.85 0.90 0.89'),
        textAt('Thank you for your business.', 44, 817, 7.5, 'F1', '0.45 0.55 0.56'),
        textAt(`Page ${pageIndex + 1} of ${pages.length}`, 551, 817, 7.5, 'F1', '0.45 0.55 0.56', 'right'),
      )
      return commands.join('\n')
    })
    const pageObjectStart = 3
    const fontRegularObject = pageObjectStart + pages.length * 2
    const fontBoldObject = fontRegularObject + 1
    const objects = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      `<< /Type /Pages /Kids [${pages.map((_, index) => `${pageObjectStart + index * 2} 0 R`).join(' ')}] /Count ${pages.length} >>`,
    ]
    pageStreams.forEach((stream, index) => {
      const pageObject = pageObjectStart + index * 2
      const streamObject = pageObject + 1
      objects.push(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 ${fontRegularObject} 0 R /F2 ${fontBoldObject} 0 R >> >> /Contents ${streamObject} 0 R >>`,
        `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
      )
    })
    objects.push(
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
    )
    let pdf = '%PDF-1.4\n'
    const offsets = [0]
    objects.forEach((object, index) => { offsets[index + 1] = pdf.length; pdf += `${index + 1} 0 obj\n${object}\nendobj\n` })
    const xref = pdf.length
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.slice(1).map((offset) => `${String(offset).padStart(10, '0')} 00000 n `).join('\n')}\ntrailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`
    return new Blob([pdf], { type: 'application/pdf' })
  }

  function downloadInvoicePdf(invoice: Invoice = selected!) {
    if (!invoice) return
    const url = URL.createObjectURL(createInvoicePdf(invoice))
    const link = document.createElement('a')
    link.href = url
    link.download = `${invoice.invoiceNo}.pdf`
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 30000)
  }

  function openEmailInvoice(invoice: Invoice) {
    const customer = customers.find((row) => row.id === invoice.customerId)
    setEmailForm({
      to: customer?.email || '',
      subject: `Invoice ${invoice.invoiceNo}`,
      message: `Dear ${invoice.customerName},\n\nPlease find invoice ${invoice.invoiceNo} attached.\n\nPayment link: \n\nThank you.`,
    })
    setEmailOpen(true)
  }

  function printInvoice(invoice: Invoice) {
    const rowsHtml = lines.map((line) => `<tr><td>${escapeHtml(line.description || line.productName || 'Item')}</td><td>${line.quantity}</td><td>${formatCurrencyPrecise(line.unitPrice)}</td><td>${formatCurrencyPrecise(line.lineTotal)}</td></tr>`).join('')
    const frame = document.createElement('iframe')
    frame.setAttribute('title', `Print ${invoice.invoiceNo}`)
    frame.style.position = 'fixed'
    frame.style.right = '0'
    frame.style.bottom = '0'
    frame.style.width = '0'
    frame.style.height = '0'
    frame.style.border = '0'
    frame.srcdoc = `<!doctype html><html><head><title>${escapeHtml(invoice.invoiceNo)}</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>
      *{box-sizing:border-box}body{margin:0;background:#f2f6f5;color:#18343b;font:14px/1.5 Arial,sans-serif}.sheet{max-width:900px;margin:32px auto;padding:52px;background:#fff;border:1px solid #dce8e6;border-radius:12px;box-shadow:0 12px 36px rgba(24,52,59,.1)}
      .brand{display:flex;align-items:flex-start;justify-content:space-between;gap:24px;padding-bottom:24px;border-bottom:3px solid #176b68}.brand h1{margin:0;color:#176b68;font-size:30px;letter-spacing:.12em}.brand p{margin:6px 0 0;color:#71868a;font-family:monospace}.status{padding:7px 12px;border-radius:999px;background:#edf6f4;color:#176b68;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase}
      .meta{display:grid;grid-template-columns:1.5fr 1fr 1fr;gap:18px;margin:26px 0;padding:18px;border:1px solid #e1eceb;border-radius:8px;background:#f5faf9}.meta div{min-width:0}.meta small{display:block;margin-bottom:5px;color:#71868a;font-size:10px;font-weight:700;letter-spacing:.1em;text-transform:uppercase}.meta strong{overflow-wrap:anywhere}
      table{width:100%;border-collapse:collapse}th,td{padding:13px 12px;border-bottom:1px solid #e1eceb;text-align:left}th{background:#edf6f4;color:#31585d;font-size:10px;letter-spacing:.07em;text-transform:uppercase}td:not(:first-child),th:not(:first-child){text-align:right}.totals{width:min(340px,100%);margin:26px 0 0 auto}.totals div{display:flex;justify-content:space-between;gap:20px;padding:7px 0;color:#60777a}.totals .grand{margin-top:7px;padding:13px 14px;border-radius:7px;background:#176b68;color:#fff;font-size:15px;font-weight:700}.thanks{margin-top:42px;padding-top:18px;border-top:1px solid #e1eceb;color:#71868a;font-size:12px}
      @media(max-width:600px){body{background:#fff}.sheet{margin:0;padding:24px 16px;border:0;border-radius:0;box-shadow:none}.brand h1{font-size:24px}.meta{grid-template-columns:1fr 1fr;padding:13px}.meta div:first-child{grid-column:1/-1}th,td{padding:9px 5px;font-size:11px}}
      @media print{body{background:#fff}.sheet{max-width:none;margin:0;padding:0;border:0;border-radius:0;box-shadow:none}.thanks{margin-top:30px}}
      </style></head><body><main class="sheet"><header class="brand"><div><h1>INVOICE</h1><p>${escapeHtml(invoice.invoiceNo)}</p></div><span class="status">${escapeHtml(invoice.status)}</span></header>
      <section class="meta"><div><small>Bill to</small><strong>${escapeHtml(invoice.customerName)}</strong></div><div><small>Invoice date</small><strong>${escapeHtml(formatDate(invoice.invoiceDate))}</strong></div><div><small>Due date</small><strong>${escapeHtml(formatDate(invoice.dueDate))}</strong></div></section>
      <table><thead><tr><th>Description</th><th>Qty</th><th>Unit price</th><th>Total</th></tr></thead><tbody>${rowsHtml}</tbody></table>
      <section class="totals"><div><span>Subtotal</span><strong>${formatCurrencyPrecise(invoice.subtotal)}</strong></div><div><span>Tax</span><strong>${formatCurrencyPrecise(invoice.taxAmount)}</strong></div><div><span>Total</span><strong>${formatCurrencyPrecise(invoice.totalAmount)}</strong></div><div class="grand"><span>Balance due</span><span>${formatCurrencyPrecise(invoice.balanceDue)}</span></div></section>
      <footer class="thanks">Thank you for your business.</footer></main></body></html>`
    document.body.appendChild(frame)
    let printed = false
    const printFrame = () => {
      if (printed) return
      printed = true
      frame.contentWindow?.focus()
      frame.contentWindow?.print()
      window.setTimeout(() => frame.remove(), 1000)
    }
    frame.onload = printFrame
    // srcdoc may already be loaded before the handler is attached in some browsers.
    window.setTimeout(() => {
      if (document.body.contains(frame)) printFrame()
    }, 250)
  }

  function openInvoiceEmailDraft() {
    if (!selected || !emailRecipientValid || !emailSubjectValid) return
    downloadInvoicePdf(selected)
    window.location.href = `mailto:${encodeURIComponent(emailForm.to.trim())}?subject=${encodeURIComponent(emailForm.subject)}&body=${encodeURIComponent(emailForm.message)}`
    setEmailOpen(false)
    setNotice('Email draft opened. Attach the downloaded invoice PDF before sending.')
  }

  async function sendInvoiceEmail() {
    if (!selected || !emailRecipientValid || !emailSubjectValid || linesLoading || emailSending) return
    const invoice = selected
    setEmailSending(true)
    try {
      const pdf = createInvoicePdf(invoice)
      if (pdf.size > 5 * 1024 * 1024) throw new Error('Invoice PDF is larger than the 5 MB email attachment limit.')
      await api.sendInvoiceEmail(invoice.id, {
        to: emailForm.to.trim(),
        subject: emailForm.subject.trim(),
        message: emailForm.message,
        pdfBase64: await blobToBase64(pdf),
      })
      setEmailOpen(false)
      setNotice(`Invoice ${invoice.invoiceNo} emailed to ${emailForm.to.trim()}.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send invoice email')
    } finally {
      setEmailSending(false)
    }
  }

  useEffect(() => {
    if (hasInvalidInvoiceLines) {
      setError('Check each line: quantity must be positive, price cannot be negative, and discount must be 0–100%.')
    }
  }, [hasInvalidInvoiceLines, setError])

  useEffect(() => {
    if (paymentExceedsBalance) setError('Payment cannot exceed the remaining balance.')
  }, [paymentExceedsBalance, setError])

  function resetCreateForm() {
    const active = activeCustomers[0] ?? customers[0]
    const days = Number((active?.paymentTerms || 'Net 30').match(/\d+/)?.[0] || 0)
    setCreateMode('standalone')
    setOrderId(billableOrders[0]?.id ?? '')
    setEditing(false)
    setForm({
      customerId: active?.id ?? '',
      invoiceDate: dateInputValue(0),
      dueDate: dateInputValue(days),
      totalAmount: '',
      description: 'Professional services',
      notes: '',
    })
    setInvoiceLines([{ productId: '', description: 'Professional services', quantity: '1', unitPrice: '', discountPct: '0' }])
  }

  function openCreate() {
    resetCreateForm()
    setError(null)
    setNotice('')
    setOpen(true)
  }

  function openEdit(invoice: Invoice) {
    setEditing(true)
    setCreateMode('standalone')
    setError(null)
    setNotice('')
    setForm({
      customerId: invoice.customerId,
      invoiceDate: String(invoice.invoiceDate).slice(0, 10),
      dueDate: String(invoice.dueDate).slice(0, 10),
      totalAmount: String(invoice.subtotal),
      description: lines[0]?.invoiceId === invoice.id
        ? (lines[0]?.description || 'Professional services')
        : 'Professional services',
      notes: invoice.notes || '',
    })
    setOpen(true)
  }

  async function createInvoice(asDraft: boolean) {
    if (saving) return
    if (!canSubmitInvoice) {
      setError(createMode === 'from_order'
        ? 'Select a shipped order to bill.'
        : 'Choose a customer, enter valid invoice dates, and check the amount and line items.')
      return
    }
    setSaving(true)
    setError(null)
    setNotice('')
    try {
      if (createMode === 'from_order') {
        if (!orderId) throw new Error('Select a shipped order to bill')
        const created = await api.invoiceOrder(orderId)
        setRows((prev) => [created, ...prev])
        setSelectedId(created.id)
        setNotice(`Invoice ${created.invoiceNo} created from order.`)
      } else if (editing && selected) {
        const updated = await api.updateInvoice(selected.id, {
          customerId: form.customerId,
          invoiceDate: form.invoiceDate,
          dueDate: form.dueDate,
          subtotal: Number(form.totalAmount || 0),
          description: form.description,
          notes: form.notes,
          taxRate: taxConfig.scheme === 'None' ? 0 : Number(taxConfig.rate || 0),
        })
        setRows((prev) => prev.map((invoice) => (invoice.id === updated.id ? updated : invoice)))
        setSelectedId(updated.id)
        setNotice(`Draft ${updated.invoiceNo} updated.`)
        setLines(await api.getInvoiceLines(updated.id))
      } else {
        const created = await api.createInvoice({
          customerId: form.customerId,
          invoiceDate: form.invoiceDate,
          dueDate: form.dueDate,
          subtotal: Number(form.totalAmount || 0),
          description: form.description,
          notes: form.notes,
          asDraft,
          taxRate: taxConfig.scheme === 'None' ? 0 : Number(taxConfig.rate || 0),
          lines: invoiceLines.filter((line) => line.productId || line.description.trim()).map((line) => ({ ...line, quantity: Number(line.quantity), unitPrice: Number(line.unitPrice || 0), discountPct: Number(line.discountPct || 0) })),
        })
        setRows((prev) => [created, ...prev])
        setSelectedId(created.id)
        setNotice(asDraft ? `Draft ${created.invoiceNo} saved.` : `Invoice ${created.invoiceNo} created.`)
      }
      setOpen(false)
      setEditing(false)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save invoice')
    } finally {
      setSaving(false)
    }
  }

  async function recordPayment() {
    if (!paymentInvoice || saving) return
    const amount = Number(paymentAmount)
    if (!Number.isFinite(amount) || amount <= 0 || amount > paymentInvoice.balanceDue || !paymentDate) {
      setError('Enter a valid payment amount and date. The amount cannot exceed the remaining balance.')
      return
    }
    setSaving(true)
    setError(null)
    setNotice('')
    try {
      const updated = await api.payInvoice(paymentInvoice.id, {
        amount,
        method: paymentMethod,
        reference: paymentReference,
        paymentDate,
      })
      setRows((prev) => prev.map((inv) => (inv.id === paymentInvoice.id ? updated : inv)))
      setPaymentInvoice(null)
      setPaymentAmount('')
      setPaymentReference('')
      setPaymentDate(dateInputValue(0))
      setError(null)
      setNotice(`Payment recorded on ${updated.invoiceNo}.`)
      if (selectedId === paymentInvoice.id) {
        try {
          setPayments(await api.getInvoicePayments(paymentInvoice.id))
        } catch (err) {
          setError(`Payment recorded, but payment history could not be refreshed: ${err instanceof Error ? err.message : 'Unknown error'}`)
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record payment')
    } finally {
      setSaving(false)
    }
  }

  async function issueInvoice(invoice: Invoice) {
    if (saving) return
    setSaving(true)
    setError(null)
    setNotice('')
    try {
      const updated = await api.issueInvoice(invoice.id)
      setRows((current) => current.map((row) => (row.id === updated.id ? updated : row)))
      setError(null)
      setNotice(`Invoice ${updated.invoiceNo} issued.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to issue invoice')
    } finally {
      setSaving(false)
    }
  }

  async function voidInvoice(invoice: Invoice) {
    if (!window.confirm(`Void invoice ${invoice.invoiceNo}? This cannot be undone.`)) return
    if (saving) return
    setSaving(true)
    setError(null)
    setNotice('')
    try {
      const updated = await api.voidInvoice(invoice.id)
      setRows((current) => current.map((row) => (row.id === updated.id ? updated : row)))
      setError(null)
      setNotice(`Invoice ${updated.invoiceNo} voided.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to void invoice')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div>
      <PageHeader
        title="Invoices"
        subtitle="Issue invoices, record payments, and follow outstanding balances."
        actions={
          canManageInvoices ? <>
            <button className="btn btn-secondary" type="button" onClick={() => setTaxOpen(true)}>Tax settings</button>
            <button className="btn btn-primary" type="button" onClick={openCreate}>
              <Plus size={16} />
              Create invoice
            </button>
          </> : undefined
        }
      />

      <section className="crm-pipeline-banner" aria-label="Invoice workflow">
        <div className="crm-banner-intro">
          <span className="crm-banner-icon"><FileText size={18} /></span>
          <span><strong>Accounts receivable · Invoice workflow</strong><small>Bill shipped orders or create an invoice, issue it, then track payments to closure.</small></span>
        </div>
        <div className="crm-pipeline" aria-label="Draft, issued, payment, paid or overdue">
          <span>Draft</span><ArrowRight size={14} /><span>Issue</span><ArrowRight size={14} /><span>Collect payment</span><ArrowRight size={14} /><span className="crm-outcomes">Paid / overdue</span>
        </div>
      </section>

      <div className="stats-grid invoice-stat-grid">
        <StatCard label="Invoices" value={rows.length} />
        <StatCard label="Outstanding" value={formatCurrencyPrecise(outstanding)} />
        <StatCard label="Overdue" value={overdue} />
        <StatCard label="Paid" value={rows.filter((i) => i.status === 'paid').length} />
      </div>

      <div className="grid-2 invoice-workspace">
        <section className="panel">
          <div className="toolbar lead-toolbar invoice-toolbar">
            <label className="field">
              <Search size={15} />
              <input
                aria-label="Search invoices"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search invoices, customers, or orders"
              />
            </label>
            <label className="field">
              <select aria-label="Filter invoices by status" value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="all">All statuses</option>
                <option value="draft">Draft</option>
                <option value="sent">Sent</option>
                <option value="partial">Partial</option>
                <option value="paid">Paid</option>
                <option value="overdue">Overdue</option>
                <option value="void">Void</option>
              </select>
            </label>
          </div>
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Invoice</th>
                  <th>Customer</th>
                  <th>Due</th>
                  <th>Balance due</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((inv) => (
                  <tr
                    key={inv.id}
                    onClick={() => setSelectedId(inv.id)}
                    aria-selected={selected?.id === inv.id}
                    style={{
                      cursor: 'pointer',
                      background: selected?.id === inv.id ? 'rgba(216,239,233,0.45)' : undefined,
                    }}
                  >
                    <td><strong className="mono">{inv.invoiceNo}</strong>{inv.orderNo ? <div className="muted">Order {inv.orderNo}</div> : null}</td>
                    <td>{inv.customerName}</td>
                    <td>{formatDate(inv.dueDate)}</td>
                    <td>{formatCurrencyPrecise(inv.balanceDue)}</td>
                    <td>
                      <StatusBadge value={inv.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!filtered.length && <div className="empty">{loading ? 'Loading invoices…' : rows.length ? 'No invoices match these filters.' : 'No invoices yet. Create one or bill a shipped sales order.'}</div>}
          </div>
        </section>

        <section className="panel invoice-detail">
          <div className="panel-header">
            <h2>{selected ? selected.invoiceNo : 'Invoice detail'}</h2>
            {selected ? <StatusBadge value={selected.status} /> : null}
            {selected ? <div className="invoice-actions">
              <div className="invoice-document-actions" role="group" aria-label="Invoice document actions">
                <button className="invoice-toolbar-button invoice-toolbar-button--view" type="button" onClick={() => setPdfOpen(true)}><Eye size={16} /> View PDF</button>
                <button className="invoice-toolbar-button" type="button" disabled={linesLoading} onClick={() => downloadInvoicePdf()}><Download size={16} /> Download PDF</button>
                <button className="invoice-toolbar-button" type="button" disabled={linesLoading} onClick={() => printInvoice(selected)}><Printer size={16} /> Print</button>
                <button className="invoice-toolbar-button" type="button" disabled={linesLoading} onClick={() => openEmailInvoice(selected)}><Mail size={16} /> Email invoice</button>
                {canManageInvoices ? <button className="invoice-toolbar-button" type="button" onClick={() => { setAdjustmentForm({ type: 'credit', amount: '', reason: '', date: dateInputValue(0) }); setAdjustmentOpen(true) }}>Credit / debit note</button> : null}
              </div>
              {hasInvoiceWorkflowActions ? <div className="invoice-workflow-section">
                <span className="invoice-workflow-label">Invoice actions</span>
                <div className="invoice-workflow-actions" role="group" aria-label="Invoice status actions">
                  {canManageInvoices && selected.status === 'draft' ? (
                    <>
                      <button className="invoice-workflow-button" type="button" disabled={saving} onClick={() => openEdit(selected)}><FileText size={16} /> Edit draft</button>
                      <button className="invoice-workflow-button invoice-workflow-button--primary" type="button" disabled={saving} onClick={() => void issueInvoice(selected)}><ArrowRight size={16} /> {saving ? 'Issuing…' : 'Issue invoice'}</button>
                    </>
                  ) : null}
                  {canManageInvoices && ['sent', 'partial', 'overdue'].includes(selected.status) ? (
                    <button className="invoice-workflow-button invoice-workflow-button--primary" type="button" disabled={saving} onClick={() => {
                      setError(null)
                      setPaymentInvoice(selected)
                      setPaymentAmount(String(selected.balanceDue))
                      setPaymentDate(dateInputValue(0))
                    }}>
                      <CircleDollarSign size={16} /> Record payment
                    </button>
                  ) : null}
                  {canManageInvoices && ['draft', 'sent', 'overdue'].includes(selected.status) && selected.amountPaid === 0 ? (
                    <button className="invoice-workflow-button invoice-workflow-button--danger" type="button" disabled={saving} onClick={() => void voidInvoice(selected)}><Ban size={16} /> {saving ? 'Updating…' : 'Void invoice'}</button>
                  ) : null}
                </div>
              </div> : null}
            </div> : null}
          </div>
          {selected ? (
            <div className="stack invoice-detail-body">
              <div className="lead-profile-intro">
                <span className="lead-avatar"><FileText size={20} /></span>
                <div><strong>{selected.customerName}</strong><span>{selected.invoiceNo}{selected.orderNo ? ` · Order ${selected.orderNo}` : ' · Standalone invoice'}</span></div>
              </div>
              <div className="lead-contact-grid">
                <div><small>Invoice date</small><span>{formatDate(selected.invoiceDate)}</span></div>
                <div><small>Due date</small><span>{formatDate(selected.dueDate)}</span></div>
                <div><small>Linked sales order</small><span className="mono">{selected.orderNo || 'Standalone'}</span></div>
                <div><small>Payment status</small><span><StatusBadge value={selected.status} /></span></div>
              </div>
              <div className="invoice-amount-summary">
                <div><small>Subtotal</small><strong>{formatCurrencyPrecise(selected.subtotal)}</strong></div>
                <div><small>Tax</small><strong>{formatCurrencyPrecise(selected.taxAmount)}</strong></div>
                <div><small>Total</small><strong>{formatCurrencyPrecise(selected.totalAmount)}</strong></div>
                <div><small>Paid</small><strong>{formatCurrencyPrecise(selected.amountPaid)}</strong></div>
                <div className="invoice-balance"><small>Balance due</small><strong>{formatCurrencyPrecise(selected.balanceDue)}</strong></div>
              </div>
              {adjustments.filter((note) => note.invoiceId === selected.id).length > 0 ? (
                <div className="invoice-detail-section">
                  <h3>Credit &amp; debit notes</h3>
                  <div className="table-wrap"><table className="data"><thead><tr><th>Type</th><th>Date</th><th>Reason</th><th>Amount</th></tr></thead><tbody>
                    {adjustments.filter((note) => note.invoiceId === selected.id).map((note) => <tr key={note.id}><td>{note.type === 'credit' ? 'Credit note' : 'Debit note'}</td><td>{formatDate(note.date)}</td><td>{note.reason}</td><td>{formatCurrencyPrecise(note.amount)}</td></tr>)}
                  </tbody></table></div>
                </div>
              ) : null}
              {selected.notes ? (
                <div className="invoice-note"><small>Notes</small><div>{selected.notes}</div></div>
              ) : null}

              <div className="invoice-detail-section">
                <h3>Line items</h3>
                <div className="table-wrap">
                <table className="data">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>SKU</th>
                      <th>Description</th>
                      <th>Qty</th>
                      <th>Price</th>
                      <th>Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {linesLoading ? (
                      <tr>
                        <td colSpan={6}>Loading lines…</td>
                      </tr>
                    ) : lines.length ? (
                      lines.map((line) => (
                        <tr key={line.id}>
                          <td>{line.lineNo}</td>
                          <td className="mono">{line.sku || '—'}</td>
                          <td>{line.description || line.productName || '—'}</td>
                          <td>{line.quantity}</td>
                          <td>{formatCurrencyPrecise(line.unitPrice)}</td>
                          <td>{formatCurrencyPrecise(line.lineTotal)}</td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={6}>No line items recorded.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
                </div>
              </div>

              <div className="invoice-detail-section">
                <h3>Payment history</h3>
                <div className="table-wrap">
                  <table className="data">
                    <thead>
                      <tr>
                        <th>Payment</th>
                        <th>Date</th>
                        <th>Method</th>
                        <th>Reference</th>
                        <th>Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {linesLoading ? (
                        <tr><td colSpan={5}>Loading payments…</td></tr>
                      ) : payments.length ? (
                        payments.map((payment) => (
                          <tr key={payment.id}>
                            <td className="mono">{payment.paymentNo}</td>
                            <td>{formatDate(payment.paymentDate)}</td>
                            <td>{payment.method.replace('_', ' ')}</td>
                            <td>{payment.reference || '—'}</td>
                            <td>{formatCurrencyPrecise(payment.amount)}</td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={5}>No payments recorded yet.</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : (
            <div className="empty">{loading ? 'Loading invoices…' : 'Select an invoice to view its balance and payment history.'}</div>
          )}
        </section>
      </div>

      {canManageInvoices && (
        <Modal
          title={editing ? 'Edit draft invoice' : 'Create invoice'}
          description={editing ? 'Update the draft total and terms before issuing it.' : 'Bill a shipped order or build a standalone invoice.'}
          open={open}
          onClose={() => {
            if (!saving) {
              setOpen(false)
              setEditing(false)
            }
          }}
          footer={
            <>
              <button className="btn btn-secondary" type="button" disabled={saving} onClick={() => { setOpen(false); setEditing(false) }}>
                Cancel
              </button>
              {!editing && createMode === 'standalone' ? (
                <button
                  className="btn btn-secondary"
                  type="button"
                  disabled={saving || !canSubmitInvoice}
                  onClick={() => void createInvoice(true)}
                >
                  {saving ? 'Saving…' : 'Save as draft'}
                </button>
              ) : null}
              <button
                className="btn btn-primary"
                type="button"
                disabled={saving || !canSubmitInvoice}
                onClick={() => void createInvoice(false)}
              >
                {saving
                  ? 'Saving…'
                  : editing
                    ? 'Save changes'
                    : createMode === 'from_order'
                      ? 'Create from order'
                      : 'Create invoice'}
              </button>
            </>
          }
        >
          {!editing ? (
            <div className="form-row" style={{ marginBottom: '0.75rem' }}>
              <label>Create from</label>
              <select
                value={createMode}
                onChange={(event) => {
                  const mode = event.target.value as CreateMode
                  setCreateMode(mode)
                  if (mode === 'from_order') setOrderId(billableOrders[0]?.id ?? '')
                }}
              >
                <option value="standalone">Standalone invoice</option>
                <option value="from_order" disabled={!billableOrders.length}>Shipped sales order{billableOrders.length ? '' : ' (none available)'}</option>
              </select>
              <small className="muted">
                {createMode === 'standalone'
                  ? 'Use this to create a new invoice directly. Choose a customer, add products or services, quantity, price, and discount.'
                  : billableOrders.length
                    ? 'Use this to invoice an order that has already shipped or been delivered.'
                    : 'There are no shipped or delivered orders waiting to be invoiced. Choose Standalone invoice.'}
              </small>
            </div>
          ) : null}

          {createMode === 'from_order' && !editing ? (
            <div className="form-grid">
              <div className="form-row">
                <label>Sales order</label>
                <select value={orderId} onChange={(event) => setOrderId(event.target.value)}>
                  <option value="">Select shipped order</option>
                  {billableOrders.map((order) => (
                    <option key={order.id} value={order.id}>
                      {order.orderNo} · {order.customerName} · {formatCurrencyPrecise(order.totalAmount)}
                    </option>
                  ))}
                </select>
                {!billableOrders.length && (
                  <small>No shipped/delivered orders are waiting to be billed.</small>
                )}
              </div>
            </div>
          ) : (
            <div className="form-grid">
              <div className="form-row">
                <label>Customer</label>
                <select
                  required
                  value={form.customerId}
                  onChange={(e) => {
                    const customerId = e.target.value
                    const terms = customers.find((customer) => customer.id === customerId)?.paymentTerms || 'Net 30'
                    const days = Number(terms.match(/\d+/)?.[0] || 0)
                    setForm({ ...form, customerId, dueDate: dateInputValue(days) })
                  }}
                >
                  <option value="">Select an active customer</option>
                  {activeCustomers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} · available credit {formatCurrencyPrecise(c.availableCredit)}
                    </option>
                  ))}
                </select>
                {activeCustomers.length === 0 && <small>Activate a customer account before creating an invoice.</small>}
              </div>
              {selectedCustomer && (
                <div className="form-row">
                  <label>Credit / terms</label>
                  <span>
                    {formatCurrencyPrecise(selectedCustomer.availableCredit)} available of{' '}
                    {formatCurrencyPrecise(selectedCustomer.creditLimit)} · {selectedCustomer.paymentTerms}
                  </span>
                </div>
              )}
              <div className="form-row">
                <label>Invoice date</label>
                <input
                  type="date"
                  required
                  value={form.invoiceDate}
                  onChange={(e) => setForm({ ...form, invoiceDate: e.target.value })}
                />
              </div>
              <div className="form-row">
                <label>Due date</label>
                <input
                  type="date"
                  min={form.invoiceDate}
                  value={form.dueDate}
                  onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                />
              </div>
              {editing ? (
                <>
                  <div className="form-row">
                    <label>Subtotal before tax</label>
                    <input type="number" min="0.01" step="0.01" required value={form.totalAmount} onChange={(e) => setForm({ ...form, totalAmount: e.target.value })} />
                  </div>
                  <div className="form-row">
                    <label>Invoice description</label>
                    <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
                  </div>
                </>
              ) : (
                <div className="invoice-line-editor">
                  <div className="invoice-line-heading"><h3>Products and services</h3><button className="btn btn-secondary" type="button" onClick={() => setInvoiceLines([...invoiceLines, { productId: '', description: 'Service', quantity: '1', unitPrice: '', discountPct: '0' }])}>Add line</button></div>
                  {invoiceLines.map((line, index) => <div className="invoice-line-row" key={index}>
                    <div className="form-row"><label>Product or service</label><select value={line.productId} onChange={(e) => { const product = products.find((p) => p.id === e.target.value); const next = [...invoiceLines]; next[index] = { ...line, productId: e.target.value, description: product?.name || line.description, unitPrice: product ? String(product.listPrice) : line.unitPrice }; setInvoiceLines(next) }}><option value="">Custom service</option>{products.map((p) => <option key={p.id} value={p.id}>{p.sku} — {p.name}</option>)}</select></div>
                    <div className="form-row"><label>Description</label><input value={line.description} onChange={(e) => { const next = [...invoiceLines]; next[index] = { ...line, description: e.target.value }; setInvoiceLines(next) }} /></div>
                    <div className="form-row"><label>Quantity</label><input type="number" min="0.001" step="0.001" value={line.quantity} onChange={(e) => { const next = [...invoiceLines]; next[index] = { ...line, quantity: e.target.value }; setInvoiceLines(next) }} /></div>
                    <div className="form-row"><label>Unit price</label><input type="number" min="0" step="0.01" value={line.unitPrice} onChange={(e) => { const next = [...invoiceLines]; next[index] = { ...line, unitPrice: e.target.value }; setInvoiceLines(next) }} /></div>
                    <div className="form-row"><label>Discount %</label><input type="number" min="0" max="100" step="0.01" value={line.discountPct} onChange={(e) => { const next = [...invoiceLines]; next[index] = { ...line, discountPct: e.target.value }; setInvoiceLines(next) }} /></div>
                    {invoiceLines.length > 1 ? <button className="btn btn-secondary invoice-remove-line" type="button" onClick={() => setInvoiceLines(invoiceLines.filter((_, i) => i !== index))}>Remove</button> : null}
                  </div>)}
                  <div className="invoice-totals-preview">
                    <span>Subtotal <strong>{formatCurrencyPrecise(draftSubtotal)}</strong></span>
                    <span>{taxConfig.scheme === 'None' ? 'Tax exempt' : `${taxConfig.scheme} (${taxConfig.rate}%)`} <strong>{formatCurrencyPrecise(draftTax)}</strong></span>
                    <span>Total <strong>{formatCurrencyPrecise(draftSubtotal + draftTax)}</strong></span>
                  </div>
                </div>
              )}
              <div className="form-row">
                <label>Notes</label>
                <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Optional notes" />
              </div>
            </div>
          )}
        </Modal>
      )}

      <Modal
        title={`Invoice PDF · ${selected?.invoiceNo ?? ''}`}
        open={pdfOpen && Boolean(selected)}
        onClose={() => setPdfOpen(false)}
        className="invoice-pdf-modal"
        footer={<>
          <button className="btn btn-secondary" type="button" onClick={() => setPdfOpen(false)}>Close</button>
          <button className="btn btn-secondary" type="button" disabled={linesLoading} onClick={() => selected && printInvoice(selected)}><Printer size={15} /> Print</button>
          <button className="btn btn-primary" type="button" disabled={linesLoading} onClick={() => selected && downloadInvoicePdf(selected)}><Download size={15} /> Download PDF</button>
        </>}
      >
        {selected ? <div className="invoice-pdf-preview">
          <div className="invoice-pdf-heading"><div><strong>INVOICE</strong><span>{selected.invoiceNo}</span></div><StatusBadge value={selected.status} /></div>
          <div className="invoice-pdf-meta"><div><small>Bill to</small><strong>{selected.customerName}</strong></div><div><small>Invoice date</small><strong>{formatDate(selected.invoiceDate)}</strong></div><div><small>Due date</small><strong>{formatDate(selected.dueDate)}</strong></div></div>
          <div className="invoice-pdf-table-wrap"><table className="data"><thead><tr><th>Description</th><th>Qty</th><th>Unit price</th><th>Total</th></tr></thead><tbody>{linesLoading ? <tr><td colSpan={4}>Loading invoice items…</td></tr> : lines.length ? lines.map((line) => <tr key={line.id}><td>{line.description || line.productName}</td><td>{line.quantity}</td><td>{formatCurrencyPrecise(line.unitPrice)}</td><td>{formatCurrencyPrecise(line.lineTotal)}</td></tr>) : <tr><td colSpan={4}>No invoice items.</td></tr>}</tbody></table></div>
          <div className="invoice-pdf-totals"><span>Subtotal <strong>{formatCurrencyPrecise(selected.subtotal)}</strong></span><span>Tax <strong>{formatCurrencyPrecise(selected.taxAmount)}</strong></span><span>Total <strong>{formatCurrencyPrecise(selected.totalAmount)}</strong></span><span>Balance due <strong>{formatCurrencyPrecise(selected.balanceDue)}</strong></span></div>
        </div> : null}
      </Modal>

      <Modal
        title="Advanced tax management"
        open={taxOpen}
        onClose={() => setTaxOpen(false)}
        description="Configure GST, CGST/SGST, IGST, tax exemptions, and the effective tax rate."
        footer={<>
          <button className="btn btn-secondary" type="button" onClick={() => setTaxOpen(false)}>Cancel</button>
          <button className="btn btn-primary" type="button" onClick={() => {
            localStorage.setItem('forge-tax-config', JSON.stringify(taxConfig))
            setTaxOpen(false)
            setNotice('Tax configuration saved.')
          }}>Save tax settings</button>
        </>}
      >
        <div className="form-grid">
          <div className="form-row"><label>Tax scheme</label><select value={taxConfig.scheme} onChange={(event) => setTaxConfig({ ...taxConfig, scheme: event.target.value as typeof taxConfig.scheme })}><option>GST</option><option>CGST + SGST</option><option>IGST</option><option>None</option></select></div>
          <div className="form-row"><label>Tax rate %</label><input type="number" min="0" max="100" step="0.01" disabled={taxConfig.scheme === 'None'} value={taxConfig.rate} onChange={(event) => setTaxConfig({ ...taxConfig, rate: Number(event.target.value) })} /></div>
          <div className="form-row"><label>Effective date</label><input type="date" value={taxConfig.effectiveDate} onChange={(event) => setTaxConfig({ ...taxConfig, effectiveDate: event.target.value })} /></div>
          <div className="form-row"><label>Tax exemption / reason</label><input value={taxConfig.exemptDescription} onChange={(event) => setTaxConfig({ ...taxConfig, exemptDescription: event.target.value })} placeholder="For example: Export of services" /></div>
        </div>
      </Modal>

      <Modal
        title={`Email invoice${selected ? ` · ${selected.invoiceNo}` : ''}`}
        open={emailOpen && Boolean(selected)}
        onClose={() => { if (!emailSending) setEmailOpen(false) }}
        description="Send with the attached PDF or open a draft in your email app."
        className="invoice-email-modal"
        footer={<>
          <button className="btn btn-secondary" type="button" disabled={emailSending} onClick={() => setEmailOpen(false)}>Cancel</button>
          <button className="btn btn-secondary" type="button" disabled={!emailRecipientValid || !emailSubjectValid || linesLoading || emailSending} onClick={openInvoiceEmailDraft}><Mail size={15} /> Open email draft</button>
          <button className="btn btn-primary" type="button" disabled={!emailRecipientValid || !emailSubjectValid || linesLoading || emailSending} onClick={() => void sendInvoiceEmail()}><Send size={15} /> {emailSending ? 'Sending…' : 'Send email'}</button>
        </>}
      >
        <div className="invoice-email-compose">
          <div className="invoice-email-note"><span className="invoice-email-note-icon"><Mail size={19} /></span><div><strong>Invoice PDF attached when sending</strong><span>Send email uses your configured Gmail account. Open email draft downloads the PDF for you to attach manually.</span></div></div>
          <div className="form-grid invoice-email-form">
            <div className="form-row"><label htmlFor="invoice-email-to">To</label><input id="invoice-email-to" type="email" required value={emailForm.to} onChange={(event) => setEmailForm({ ...emailForm, to: event.target.value })} placeholder="customer@example.com" /></div>
            <div className="form-row"><label htmlFor="invoice-email-subject">Subject</label><input id="invoice-email-subject" value={emailForm.subject} onChange={(event) => setEmailForm({ ...emailForm, subject: event.target.value })} /></div>
            <div className="form-row"><label htmlFor="invoice-email-message">Message</label><textarea id="invoice-email-message" rows={7} value={emailForm.message} onChange={(event) => setEmailForm({ ...emailForm, message: event.target.value })} /></div>
          </div>
        </div>
      </Modal>

      <Modal
        title={`Credit / debit note${selected ? ` · ${selected.invoiceNo}` : ''}`}
        open={adjustmentOpen && Boolean(selected)}
        onClose={() => setAdjustmentOpen(false)}
        footer={<>
          <button className="btn btn-secondary" type="button" onClick={() => setAdjustmentOpen(false)}>Cancel</button>
          <button className="btn btn-primary" type="button" disabled={!selected || Number(adjustmentForm.amount) <= 0 || !adjustmentForm.reason.trim()} onClick={() => {
            if (!selected) return
            const next = [...adjustments, { id: `ADJ-${Date.now()}`, invoiceId: selected.id, type: adjustmentForm.type, amount: Number(adjustmentForm.amount), reason: adjustmentForm.reason.trim(), date: adjustmentForm.date }]
            setAdjustments(next)
            localStorage.setItem('forge-invoice-adjustments', JSON.stringify(next))
            setAdjustmentOpen(false)
            setNotice(`${adjustmentForm.type === 'credit' ? 'Credit' : 'Debit'} note recorded.`)
          }}>Record adjustment</button>
        </>}
      >
        <div className="form-grid">
          <div className="form-row"><label>Adjustment type</label><select value={adjustmentForm.type} onChange={(event) => setAdjustmentForm({ ...adjustmentForm, type: event.target.value as 'credit' | 'debit' })}><option value="credit">Credit note</option><option value="debit">Debit note</option></select></div>
          <div className="form-row"><label>Amount</label><input type="number" min="0.01" step="0.01" value={adjustmentForm.amount} onChange={(event) => setAdjustmentForm({ ...adjustmentForm, amount: event.target.value })} /></div>
          <div className="form-row"><label>Adjustment date</label><input type="date" value={adjustmentForm.date} onChange={(event) => setAdjustmentForm({ ...adjustmentForm, date: event.target.value })} /></div>
          <div className="form-row"><label>Reason</label><input value={adjustmentForm.reason} onChange={(event) => setAdjustmentForm({ ...adjustmentForm, reason: event.target.value })} placeholder="Returns, discount, correction, or additional charge" /></div>
        </div>
      </Modal>

      <Modal
        title={`Record payment${paymentInvoice ? ` · ${paymentInvoice.invoiceNo}` : ''}`}
        open={Boolean(paymentInvoice)}
        onClose={() => { if (!saving) setPaymentInvoice(null) }}
        footer={
          <>
            <button className="btn btn-secondary" type="button" disabled={saving} onClick={() => setPaymentInvoice(null)}>
              Cancel
            </button>
            <button
              className="btn btn-primary"
              type="button"
              disabled={saving || !paymentInvoice || !Number.isFinite(Number(paymentAmount)) || Number(paymentAmount) <= 0 || Number(paymentAmount) > paymentInvoice.balanceDue || !paymentDate}
              onClick={() => void recordPayment()}
            >
              {saving ? 'Saving…' : 'Save payment'}
            </button>
          </>
        }
      >
        <div className="form-grid">
          <div className="form-row">
            <label>Remaining balance</label>
            <div>{paymentInvoice ? formatCurrencyPrecise(paymentInvoice.balanceDue) : ''}</div>
          </div>
          <div className="form-row">
            <label>Amount received</label>
            <input
              type="number"
              min="0.01"
              step="0.01"
              max={paymentInvoice?.balanceDue}
              required
              value={paymentAmount}
              onChange={(event) => setPaymentAmount(event.target.value)}
            />
          </div>
          <div className="form-row">
            <label>Payment date</label>
            <input type="date" required value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} />
          </div>
          <div className="form-row">
            <label>Method</label>
            <select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}>
              <option value="bank_transfer">Bank transfer</option>
              <option value="check">Check</option>
              <option value="card">Card</option>
              <option value="cash">Cash</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div className="form-row">
            <label>Reference</label>
            <input
              value={paymentReference}
              onChange={(event) => setPaymentReference(event.target.value)}
              placeholder="Transaction or check number"
            />
          </div>
        </div>
      </Modal>
    </div>
  )
}
