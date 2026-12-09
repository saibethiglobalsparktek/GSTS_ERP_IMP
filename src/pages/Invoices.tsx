import { useEffect, useMemo, useState } from 'react'
import { Plus, Search } from 'lucide-react'
import { PageHeader } from '../components/ui/PageHeader'
import { StatCard } from '../components/ui/StatCard'
import { StatusBadge } from '../components/ui/StatusBadge'
import { Modal } from '../components/ui/Modal'
import { api } from '../api/client'
import { formatCurrencyPrecise, formatDate } from '../utils/format'
import type { Customer, Invoice, InvoiceLine, InvoicePayment, SalesOrder } from '../types'
import { dateInputValue } from '../utils/dateInput'
import { useAuth } from '../auth/AuthGate'

type CreateMode = 'standalone' | 'from_order'

export function Invoices() {
  const { user } = useAuth()
  const canManageInvoices = user.role === 'admin' || user.role === 'finance'
  const [rows, setRows] = useState<Invoice[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [orders, setOrders] = useState<SalesOrder[]>([])
  const [lines, setLines] = useState<InvoiceLine[]>([])
  const [payments, setPayments] = useState<InvoicePayment[]>([])
  const [linesLoading, setLinesLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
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

  async function reload() {
    const [invoiceRows, customerRows, orderRows] = await Promise.all([
      api.getInvoices(),
      api.getCustomers(),
      api.getOrders(),
    ])
    setRows(invoiceRows)
    setCustomers(customerRows)
    setOrders(orderRows)
    setSelectedId((current) => current ?? invoiceRows[0]?.id ?? null)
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
      }
    })()
  }, [])

  useEffect(() => {
    if (!selectedId) {
      setLines([])
      setPayments([])
      setLinesLoading(false)
      return
    }
    setLinesLoading(true)
    ;(async () => {
      try {
        const [lineRows, paymentRows] = await Promise.all([
          api.getInvoiceLines(selectedId),
          api.getInvoicePayments(selectedId),
        ])
        setLines(lineRows)
        setPayments(paymentRows)
      } catch {
        setLines([])
        setPayments([])
      } finally {
        setLinesLoading(false)
      }
    })()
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
  const outstanding = rows.reduce((s, i) => s + i.balanceDue, 0)
  const overdue = rows.filter((i) => i.status === 'overdue').length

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
  }

  function openCreate() {
    resetCreateForm()
    setOpen(true)
  }

  function openEdit(invoice: Invoice) {
    setEditing(true)
    setCreateMode('standalone')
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
    setSaving(true)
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
    setSaving(true)
    try {
      const updated = await api.payInvoice(paymentInvoice.id, {
        amount: Number(paymentAmount),
        method: paymentMethod,
        reference: paymentReference,
        paymentDate,
      })
      setRows((prev) => prev.map((inv) => (inv.id === paymentInvoice.id ? updated : inv)))
      if (selectedId === paymentInvoice.id) {
        setPayments(await api.getInvoicePayments(paymentInvoice.id))
      }
      setPaymentInvoice(null)
      setPaymentAmount('')
      setPaymentReference('')
      setPaymentDate(dateInputValue(0))
      setError(null)
      setNotice(`Payment recorded on ${updated.invoiceNo}.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record payment')
    } finally {
      setSaving(false)
    }
  }

  async function issueInvoice(invoice: Invoice) {
    try {
      const updated = await api.issueInvoice(invoice.id)
      setRows((current) => current.map((row) => (row.id === updated.id ? updated : row)))
      setError(null)
      setNotice(`Invoice ${updated.invoiceNo} issued.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to issue invoice')
    }
  }

  async function voidInvoice(invoice: Invoice) {
    if (!window.confirm(`Void invoice ${invoice.invoiceNo}? This cannot be undone.`)) return
    try {
      const updated = await api.voidInvoice(invoice.id)
      setRows((current) => current.map((row) => (row.id === updated.id ? updated : row)))
      setError(null)
      setNotice(`Invoice ${updated.invoiceNo} voided.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to void invoice')
    }
  }

  return (
    <div>
      <PageHeader
        title="Invoices"
        subtitle="Issue invoices, record payments, and follow outstanding balances."
        actions={
          canManageInvoices ? (
            <button className="btn btn-primary" type="button" onClick={openCreate}>
              <Plus size={16} />
              New invoice
            </button>
          ) : undefined
        }
      />

      {error ? <p style={{ color: 'var(--danger)' }}>{error}</p> : null}
      {notice ? <p style={{ color: 'var(--ok)' }}>{notice}</p> : null}

      <div className="stats-grid">
        <StatCard label="Invoices" value={rows.length} />
        <StatCard label="Outstanding" value={formatCurrencyPrecise(outstanding)} />
        <StatCard label="Overdue" value={overdue} />
        <StatCard label="Paid" value={rows.filter((i) => i.status === 'paid').length} />
      </div>

      <div className="grid-2">
        <section className="panel">
          <div className="toolbar">
            <label className="field">
              <Search size={15} />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search invoices, customers, or orders"
              />
            </label>
            <label className="field">
              <select value={status} onChange={(e) => setStatus(e.target.value)}>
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
                  <th>Order</th>
                  <th>Due date</th>
                  <th>Balance</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((inv) => (
                  <tr
                    key={inv.id}
                    onClick={() => setSelectedId(inv.id)}
                    style={{
                      cursor: 'pointer',
                      background: selected?.id === inv.id ? 'rgba(216,239,233,0.45)' : undefined,
                    }}
                  >
                    <td className="mono">{inv.invoiceNo}</td>
                    <td>{inv.customerName}</td>
                    <td className="mono">{inv.orderNo ?? '—'}</td>
                    <td>{formatDate(inv.dueDate)}</td>
                    <td>{formatCurrencyPrecise(inv.balanceDue)}</td>
                    <td>
                      <StatusBadge value={inv.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!filtered.length && <div className="empty">No invoices match this view.</div>}
          </div>
        </section>

        <section className="panel">
          <div className="panel-header">
            <h2>{selected ? selected.invoiceNo : 'Invoice detail'}</h2>
            {selected ? <StatusBadge value={selected.status} /> : null}
            {canManageInvoices && selected?.status === 'draft' ? (
              <button className="btn btn-secondary" type="button" onClick={() => openEdit(selected)}>
                Edit draft
              </button>
            ) : null}
            {canManageInvoices && selected?.status === 'draft' ? (
              <button className="btn btn-primary" type="button" onClick={() => void issueInvoice(selected)}>
                Issue invoice
              </button>
            ) : null}
            {canManageInvoices && selected && ['sent', 'partial', 'overdue'].includes(selected.status) ? (
              <button
                className="btn btn-secondary"
                type="button"
                onClick={() => {
                  setPaymentInvoice(selected)
                  setPaymentAmount(String(selected.balanceDue))
                  setPaymentDate(dateInputValue(0))
                }}
              >
                Add payment
              </button>
            ) : null}
            {canManageInvoices && selected && ['draft', 'sent', 'overdue'].includes(selected.status) && selected.amountPaid === 0 ? (
              <button className="btn btn-secondary" type="button" onClick={() => void voidInvoice(selected)}>
                Void invoice
              </button>
            ) : null}
          </div>
          {selected ? (
            <div className="stack" style={{ padding: '1rem 1.05rem' }}>
              <div>
                <div className="muted">Customer</div>
                <strong>{selected.customerName}</strong>
              </div>
              <div className="form-grid">
                <div>
                  <div className="muted">Invoice date</div>
                  <div>{formatDate(selected.invoiceDate)}</div>
                </div>
                <div>
                  <div className="muted">Due date</div>
                  <div>{formatDate(selected.dueDate)}</div>
                </div>
                <div>
                  <div className="muted">Order</div>
                  <div className="mono">{selected.orderNo ?? '—'}</div>
                </div>
                <div>
                  <div className="muted">Paid</div>
                  <div>{formatCurrencyPrecise(selected.amountPaid)}</div>
                </div>
                <div>
                  <div className="muted">Subtotal</div>
                  <div>{formatCurrencyPrecise(selected.subtotal)}</div>
                </div>
                <div>
                  <div className="muted">Tax</div>
                  <div>{formatCurrencyPrecise(selected.taxAmount)}</div>
                </div>
                <div>
                  <div className="muted">Total</div>
                  <div>{formatCurrencyPrecise(selected.totalAmount)}</div>
                </div>
                <div>
                  <div className="muted">Balance due</div>
                  <div>{formatCurrencyPrecise(selected.balanceDue)}</div>
                </div>
              </div>
              {selected.notes ? (
                <div>
                  <div className="muted">Notes</div>
                  <div>{selected.notes}</div>
                </div>
              ) : null}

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
                        <td colSpan={6}>No line items.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div>
                <div className="muted" style={{ marginBottom: '0.5rem' }}>Payments</div>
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
                      {payments.length ? (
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
            <div className="empty">Select an invoice to view details.</div>
          )}
        </section>
      </div>

      {canManageInvoices && (
        <Modal
          title={editing ? 'Edit draft invoice' : 'Create invoice'}
          open={open}
          onClose={() => {
            setOpen(false)
            setEditing(false)
          }}
          footer={
            <>
              <button className="btn btn-secondary" type="button" onClick={() => { setOpen(false); setEditing(false) }}>
                Cancel
              </button>
              {!editing && createMode === 'standalone' ? (
                <button
                  className="btn btn-secondary"
                  type="button"
                  disabled={saving || !form.customerId || Number(form.totalAmount) <= 0}
                  onClick={() => void createInvoice(true)}
                >
                  {saving ? 'Saving…' : 'Save as draft'}
                </button>
              ) : null}
              <button
                className="btn btn-primary"
                type="button"
                disabled={
                  saving
                  || (createMode === 'from_order' ? !orderId : !form.customerId || Number(form.totalAmount) <= 0)
                }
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
                <option value="from_order">Shipped sales order</option>
              </select>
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
                  value={form.customerId}
                  onChange={(e) => {
                    const customerId = e.target.value
                    const terms = customers.find((customer) => customer.id === customerId)?.paymentTerms || 'Net 30'
                    const days = Number(terms.match(/\d+/)?.[0] || 0)
                    setForm({ ...form, customerId, dueDate: dateInputValue(days) })
                  }}
                >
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
                  value={form.invoiceDate}
                  onChange={(e) => setForm({ ...form, invoiceDate: e.target.value })}
                />
              </div>
              <div className="form-row">
                <label>Due date</label>
                <input
                  type="date"
                  value={form.dueDate}
                  onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                />
              </div>
              <div className="form-row">
                <label>Description</label>
                <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              </div>
              <div className="form-row">
                <label>Subtotal</label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={form.totalAmount}
                  onChange={(e) => setForm({ ...form, totalAmount: e.target.value })}
                />
              </div>
              <div className="form-row">
                <label>Notes</label>
                <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Optional notes" />
              </div>
            </div>
          )}
        </Modal>
      )}

      <Modal
        title={`Record payment${paymentInvoice ? ` · ${paymentInvoice.invoiceNo}` : ''}`}
        open={Boolean(paymentInvoice)}
        onClose={() => setPaymentInvoice(null)}
        footer={
          <>
            <button className="btn btn-secondary" type="button" onClick={() => setPaymentInvoice(null)}>
              Cancel
            </button>
            <button
              className="btn btn-primary"
              type="button"
              disabled={saving || Number(paymentAmount) <= 0}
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
              value={paymentAmount}
              onChange={(event) => setPaymentAmount(event.target.value)}
            />
          </div>
          <div className="form-row">
            <label>Payment date</label>
            <input type="date" value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} />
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
