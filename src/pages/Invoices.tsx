import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, CircleDollarSign, FileText, Plus, Search } from 'lucide-react'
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
import { InvoiceProfessionalTools } from '../components/invoices/InvoiceProfessionalTools'
import { AdvancedPaymentsPanel } from '../components/invoices/AdvancedPaymentsPanel'

type CreateMode = 'standalone' | 'from_order'

export function Invoices() {
  const { user } = useAuth()
  const canManageInvoices = user.role === 'admin' || user.role === 'finance'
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
  const billableOrders = useMemo(
    () => orders.filter((order) => ['picking', 'shipped', 'delivered', 'cancelled'].includes(order.status) && (order.billableQuantity || 0) > 0),
    [orders],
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
  const [gstPreviewRate, setGstPreviewRate] = useState(18)
  useEffect(() => {
    void api.getInvoicingSettings().then((settings) => {
      const gstRule = settings.taxRules.find((rule) => rule.regime === 'gst_in' && rule.gstRate === 18)
        || settings.taxRules.find((rule) => rule.regime === 'gst_in')
        || settings.taxRules.find((rule) => rule.regime === 'simple')
      if (gstRule) setGstPreviewRate(gstRule.regime === 'simple' ? gstRule.simpleRate : gstRule.gstRate)
    }).catch(() => undefined)
  }, [])
  const draftTax = draftSubtotal * (gstPreviewRate / 100)
  const canSubmitInvoice = createMode === 'from_order'
    ? Boolean(orderId)
    : editing
      ? Boolean(form.customerId && validInvoiceDates && Number.isFinite(Number(form.totalAmount)) && Number(form.totalAmount) > 0)
      : Boolean(form.customerId && validInvoiceDates && draftSubtotal > 0 && !hasInvalidInvoiceLines)
  const paymentExceedsBalance = Boolean(paymentInvoice && Number(paymentAmount) > paymentInvoice.balanceDue)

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
        setOrders(await api.getOrders())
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
          lines: invoiceLines.filter((line) => line.productId || line.description.trim()).map((line) => {
            const product = products.find((p) => p.id === line.productId)
            return {
              ...line,
              quantity: Number(line.quantity),
              unitPrice: Number(line.unitPrice || 0),
              discountPct: Number(line.discountPct || 0),
              hsnSac: product?.hsnSac,
              gstRate: product?.gstRate,
              isTaxExempt: product?.isTaxExempt,
            }
          }),
          placeOfSupply: selectedCustomer?.placeOfSupply || selectedCustomer?.stateCode,
          poNumber: undefined,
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
        subtitle="Professional GST invoicing with PDF, email, configurable tax rules, and FY numbering."
        actions={
          canManageInvoices ? (
            <button className="btn btn-primary" type="button" onClick={openCreate}>
              <Plus size={16} />
              Create invoice
            </button>
          ) : undefined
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
              {canManageInvoices && selected.status === 'draft' ? (
                <>
                  <button className="btn btn-secondary" type="button" disabled={saving} onClick={() => openEdit(selected)}>Edit draft</button>
                  <button className="btn btn-primary" type="button" disabled={saving} onClick={() => void issueInvoice(selected)}>{saving ? 'Issuing…' : 'Issue invoice'}</button>
                </>
              ) : null}
              {canManageInvoices && ['sent', 'partial', 'overdue'].includes(selected.status) ? (
                <button className="btn btn-primary" type="button" disabled={saving} onClick={() => {
                  setError(null)
                  setPaymentInvoice(selected)
                  setPaymentAmount(String(selected.balanceDue))
                  setPaymentDate(dateInputValue(0))
                }}>
                  <CircleDollarSign size={15} /> Record payment
                </button>
              ) : null}
              {canManageInvoices && ['draft', 'sent', 'overdue'].includes(selected.status) && selected.amountPaid === 0 ? (
                <button className="btn btn-secondary" type="button" disabled={saving} onClick={() => void voidInvoice(selected)}>{saving ? 'Updating…' : 'Void'}</button>
              ) : null}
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
                {selected.billingSourceType ? <div><small>Billing source</small><span>{selected.billingSourceType.replace(/_/g, ' ')} · {selected.billingSourceId}</span></div> : null}
                <div><small>Payment status</small><span><StatusBadge value={selected.status} /></span></div>
                <div><small>PO number / date</small><span>{selected.poNumber || '—'}{selected.poDate ? ` · ${formatDate(selected.poDate)}` : ''}</span></div>
                <div><small>Payment terms</small><span>{selected.paymentTermsText || '—'}</span></div>
                <div><small>Billing GSTIN</small><span className="mono">{selected.customerGstin || '—'}</span></div>
                <div><small>Billing contact</small><span>{selected.billingContact?.name || '—'}{selected.billingContact?.email ? ` · ${selected.billingContact.email}` : ''}</span></div>
                <div><small>Bill-to address</small><span>{selected.billingAddress?.line1 || selected.billingAddress?.city || 'Snapshot on issue'}</span></div>
                <div><small>Ship-to address</small><span>{selected.shippingAddress?.line1 || selected.shippingAddress?.city || 'Snapshot on issue'}</span></div>
                {selected.documentType === 'credit_note' ? <div><small>CN approval</small><span>{selected.approvalStatus || '—'}{selected.creditReason ? ` · ${selected.creditReason}` : ''}</span></div> : null}
                {selected.lockedAt ? <div><small>Locked</small><span>Issued documents cannot be edited or deleted</span></div> : null}
              </div>
              <div className="invoice-amount-summary">
                <div><small>Taxable</small><strong>{formatCurrencyPrecise(selected.taxableAmount ?? selected.subtotal)}</strong></div>
                <div><small>Tax</small><strong>{formatCurrencyPrecise(selected.taxAmount)}</strong></div>
                <div><small>Total</small><strong>{formatCurrencyPrecise(selected.totalAmount)}</strong></div>
                <div><small>Paid</small><strong>{formatCurrencyPrecise(selected.amountPaid)}</strong></div>
                <div className="invoice-balance"><small>Balance due</small><strong>{formatCurrencyPrecise(selected.balanceDue)}</strong></div>
              </div>
              <InvoiceProfessionalTools
                invoice={selected}
                canManage={canManageInvoices}
                onNotice={setNotice}
                onError={setError}
                onInvoiceCreated={(created) => {
                  setRows((prev) => [created, ...prev])
                  setSelectedId(created.id)
                }}
              />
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
                      <th>HSN/SAC</th>
                      <th>Description</th>
                      <th>Qty</th>
                      <th>Taxable</th>
                      <th>Tax</th>
                      <th>Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {linesLoading ? (
                      <tr>
                        <td colSpan={7}>Loading lines…</td>
                      </tr>
                    ) : lines.length ? (
                      lines.map((line) => (
                        <tr key={line.id}>
                          <td>{line.lineNo}</td>
                          <td className="mono">{line.hsnSac || line.sku || '—'}</td>
                          <td>{line.description || line.productName || '—'}</td>
                          <td>{line.quantity}</td>
                          <td>{formatCurrencyPrecise(line.taxableAmount ?? line.lineTotal)}</td>
                          <td>{formatCurrencyPrecise((line.cgstAmount || 0) + (line.sgstAmount || 0) + (line.igstAmount || 0) + (line.cessAmount || 0))}</td>
                          <td>{formatCurrencyPrecise(line.lineTotal)}</td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={7}>No line items recorded.</td>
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
                <option value="from_order" disabled={!billableOrders.length}>Sales order with shipped quantities{billableOrders.length ? '' : ' (none available)'}</option>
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
                    <span>Tax ({gstPreviewRate}%) <strong>{formatCurrencyPrecise(draftTax)}</strong></span>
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

      <AdvancedPaymentsPanel
        customers={customers}
        invoices={rows}
        canManage={canManageInvoices}
        onNotice={setNotice}
        onError={setError}
        onPaymentsChanged={() => { void reload() }}
      />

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
