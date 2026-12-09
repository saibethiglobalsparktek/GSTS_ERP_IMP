import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  AlertTriangle,
  CircleDollarSign,
  FileText,
  Plus,
  Receipt,
  Search,
} from 'lucide-react'
import { PageHeader } from '../components/ui/PageHeader'
import { StatusBadge } from '../components/ui/StatusBadge'
import { Modal } from '../components/ui/Modal'
import { api } from '../api/client'
import { formatCurrencyPrecise, formatDate } from '../utils/format'
import type { Customer, Invoice, Product } from '../types'
import { dateInputValue } from '../utils/dateInput'

const STATUS_FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'draft', label: 'Draft' },
  { value: 'sent', label: 'Sent' },
  { value: 'partial', label: 'Partial' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'paid', label: 'Paid' },
] as const

function daysUntilDue(dueDate: string) {
  const due = new Date(`${dueDate.slice(0, 10)}T00:00:00`)
  if (Number.isNaN(due.getTime())) return null
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return Math.round((due.getTime() - today.getTime()) / 86400000)
}

function paidPercent(invoice: Invoice) {
  if (invoice.totalAmount <= 0) return 0
  return Math.max(0, Math.min(100, Math.round((invoice.amountPaid / invoice.totalAmount) * 100)))
}

export function Invoices() {
  const [rows, setRows] = useState<Invoice[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('all')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [paymentInvoice, setPaymentInvoice] = useState<Invoice | null>(null)
  const [paymentAmount, setPaymentAmount] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('bank_transfer')
  const [paymentReference, setPaymentReference] = useState('')
  const [creating, setCreating] = useState(false)
  const [paying, setPaying] = useState(false)
  const [issuingId, setIssuingId] = useState<string | null>(null)
  const [createError, setCreateError] = useState<string | null>(null)
  const [paymentError, setPaymentError] = useState<string | null>(null)
  const [form, setForm] = useState({
    customerId: '',
    dueDate: dateInputValue(30),
    totalAmount: '',
    description: 'Professional services',
    productId: '',
    quantity: '1',
  })

  useEffect(() => {
    ;(async () => {
      try {
        const [invoiceRows, customerRows, productRows] = await Promise.all([
          api.getInvoices(),
          api.getCustomers(),
          api.getProducts(),
        ])
        setRows(invoiceRows)
        setCustomers(customerRows)
        setProducts(productRows.filter((product) => product.productType === 'stock' || product.productType === 'service'))
        const paymentTerms = customerRows[0]?.paymentTerms || 'Net 30'
        const days = Number(paymentTerms.match(/\d+/)?.[0] || 0)
        setForm((f) => ({ ...f, customerId: customerRows[0]?.id ?? '', dueDate: dateInputValue(days) }))
        setSelectedId(invoiceRows[0]?.id ?? null)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load invoices')
      }
    })()
  }, [])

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

  useEffect(() => {
    if (!filtered.length) {
      setSelectedId(null)
      return
    }
    if (!selectedId || !filtered.some((invoice) => invoice.id === selectedId)) {
      setSelectedId(filtered[0].id)
    }
  }, [filtered, selectedId])

  const selected = filtered.find((invoice) => invoice.id === selectedId) ?? null
  const selectedCustomer = customers.find((customer) => customer.id === (selected?.customerId ?? form.customerId))
  const formCustomer = customers.find((customer) => customer.id === form.customerId)
  const selectedProduct = products.find((product) => product.id === form.productId)
  const computedSubtotal = selectedProduct
    ? (selectedProduct.listPrice ?? 0) * Number(form.quantity || 0)
    : Number(form.totalAmount || 0)

  const outstanding = rows.reduce((sum, invoice) => sum + invoice.balanceDue, 0)
  const overdue = rows.filter((invoice) => invoice.status === 'overdue')
  const paidCount = rows.filter((invoice) => invoice.status === 'paid').length
  const collections = useMemo(
    () => rows
      .filter((invoice) => ['overdue', 'partial', 'sent'].includes(invoice.status) && invoice.balanceDue > 0)
      .slice()
      .sort((a, b) => {
        if (a.status === 'overdue' && b.status !== 'overdue') return -1
        if (b.status === 'overdue' && a.status !== 'overdue') return 1
        return a.dueDate.localeCompare(b.dueDate)
      })
      .slice(0, 5),
    [rows],
  )

  async function createInvoice(event: FormEvent) {
    event.preventDefault()
    if (creating) return
    setCreating(true)
    setCreateError(null)
    try {
      const created = await api.createInvoice({
        customerId: form.customerId,
        dueDate: form.dueDate,
        subtotal: computedSubtotal,
        description: form.description,
        lines: selectedProduct ? [{ productId: selectedProduct.id, quantity: Number(form.quantity) }] : undefined,
      })
      setRows((prev) => [created, ...prev])
      setSelectedId(created.id)
      setOpen(false)
      setForm((current) => ({
        ...current,
        totalAmount: '',
        description: 'Professional services',
        productId: '',
        quantity: '1',
      }))
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Failed to create invoice')
    } finally {
      setCreating(false)
    }
  }

  async function recordPayment(event: FormEvent) {
    event.preventDefault()
    if (!paymentInvoice || paying) return
    setPaying(true)
    setPaymentError(null)
    try {
      const updated = await api.payInvoice(paymentInvoice.id, {
        amount: Number(paymentAmount),
        method: paymentMethod,
        reference: paymentReference,
      })
      setRows((prev) => prev.map((invoice) => (invoice.id === paymentInvoice.id ? updated : invoice)))
      setSelectedId(updated.id)
      setPaymentInvoice(null)
      setPaymentAmount('')
      setPaymentReference('')
    } catch (err) {
      setPaymentError(err instanceof Error ? err.message : 'Failed to record payment')
    } finally {
      setPaying(false)
    }
  }

  async function issueInvoice(invoice: Invoice) {
    if (issuingId) return
    setIssuingId(invoice.id)
    try {
      const updated = await api.issueInvoice(invoice.id)
      setRows((current) => current.map((row) => (row.id === updated.id ? updated : row)))
      setSelectedId(updated.id)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to issue invoice')
    } finally {
      setIssuingId(null)
    }
  }

  function openPayment(invoice: Invoice) {
    setPaymentError(null)
    setPaymentInvoice(invoice)
    setPaymentAmount(String(invoice.balanceDue))
    setPaymentMethod('bank_transfer')
    setPaymentReference('')
  }

  return (
    <div className="invoices-page">
      <PageHeader
        title="Invoices"
        subtitle="Create customer invoices, track balances, and record collections."
        actions={
          <button className="btn btn-primary" type="button" onClick={() => { setCreateError(null); setOpen(true) }}>
            <Plus size={16} />
            New invoice
          </button>
        }
      />

      {error ? <p className="invoices-banner invoices-banner-error" role="alert">{error}</p> : null}

      <div className="invoices-stats">
        <article className="invoices-stat">
          <div className="invoices-stat-icon"><FileText size={18} /></div>
          <div>
            <div className="label">Invoices</div>
            <div className="value">{rows.length}</div>
            <div className="meta">{paidCount} fully paid</div>
          </div>
        </article>
        <article className="invoices-stat">
          <div className="invoices-stat-icon"><CircleDollarSign size={18} /></div>
          <div>
            <div className="label">Outstanding</div>
            <div className="value">{formatCurrencyPrecise(outstanding)}</div>
            <div className="meta">Open customer balances</div>
          </div>
        </article>
        <article className={`invoices-stat ${overdue.length ? 'is-danger' : ''}`}>
          <div className="invoices-stat-icon"><AlertTriangle size={18} /></div>
          <div>
            <div className="label">Overdue</div>
            <div className="value">{overdue.length}</div>
            <div className="meta">
              {overdue.length
                ? formatCurrencyPrecise(overdue.reduce((sum, invoice) => sum + invoice.balanceDue, 0))
                : 'None past due'}
            </div>
          </div>
        </article>
        <article className="invoices-stat">
          <div className="invoices-stat-icon"><Receipt size={18} /></div>
          <div>
            <div className="label">Collections queue</div>
            <div className="value">{collections.length}</div>
            <div className="meta">Sent, partial, or overdue</div>
          </div>
        </article>
      </div>

      <div className="invoices-layout">
        <section className="panel invoices-catalog">
          <div className="invoices-toolbar">
            <label className="field invoices-search">
              <Search size={15} />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search invoice, customer, or order"
                aria-label="Search invoices"
              />
            </label>
            <div className="invoices-chips" role="tablist" aria-label="Invoice status filter">
              {STATUS_FILTERS.map((filter) => (
                <button
                  key={filter.value}
                  type="button"
                  role="tab"
                  aria-selected={status === filter.value}
                  className={`invoices-chip ${status === filter.value ? 'is-active' : ''} ${filter.value === 'overdue' ? 'tone-danger' : ''}`}
                  onClick={() => setStatus(filter.value)}
                >
                  {filter.label}
                  <span>
                    {filter.value === 'all'
                      ? rows.length
                      : rows.filter((invoice) => invoice.status === filter.value).length}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="table-wrap">
            <table className="data invoices-table">
              <thead>
                <tr>
                  <th>Invoice</th>
                  <th>Customer</th>
                  <th>Dates</th>
                  <th>Total</th>
                  <th>Collected</th>
                  <th>Balance</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((invoice) => {
                  const dueIn = daysUntilDue(invoice.dueDate)
                  const progress = paidPercent(invoice)
                  return (
                    <tr
                      key={invoice.id}
                      className={selected?.id === invoice.id ? 'is-selected' : undefined}
                      onClick={() => setSelectedId(invoice.id)}
                    >
                      <td>
                        <div className="invoices-primary-cell">
                          <strong className="mono">{invoice.invoiceNo}</strong>
                          <span className="muted">{invoice.orderNo ? `Order ${invoice.orderNo}` : 'Standalone invoice'}</span>
                        </div>
                      </td>
                      <td>{invoice.customerName}</td>
                      <td>
                        <div className="invoices-primary-cell">
                          <span>Issued {formatDate(invoice.invoiceDate)}</span>
                          <span className={`muted ${invoice.status === 'overdue' ? 'is-danger-text' : ''}`}>
                            Due {formatDate(invoice.dueDate)}
                            {dueIn !== null && invoice.balanceDue > 0
                              ? dueIn < 0
                                ? ` · ${Math.abs(dueIn)}d late`
                                : dueIn === 0
                                  ? ' · due today'
                                  : ` · ${dueIn}d left`
                              : ''}
                          </span>
                        </div>
                      </td>
                      <td>{formatCurrencyPrecise(invoice.totalAmount)}</td>
                      <td>
                        <div className="invoices-progress-cell">
                          <div className="invoices-progress" aria-hidden="true">
                            <div className="invoices-progress-fill" style={{ width: `${progress}%` }} />
                          </div>
                          <span>{formatCurrencyPrecise(invoice.amountPaid)}</span>
                        </div>
                      </td>
                      <td>
                        <strong className={invoice.balanceDue > 0 ? undefined : 'muted'}>
                          {formatCurrencyPrecise(invoice.balanceDue)}
                        </strong>
                      </td>
                      <td><StatusBadge value={invoice.status} /></td>
                    </tr>
                  )
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={7}>
                      <div className="invoices-empty">
                        <FileText size={28} />
                        <strong>{rows.length ? 'No invoices match these filters' : 'No invoices yet'}</strong>
                        <p>{rows.length ? 'Try another status chip or clear the search.' : 'Create an invoice to start billing customers.'}</p>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <aside className="invoices-side">
          <section className="panel invoices-detail">
            {selected ? (
              <>
                <div className="panel-header">
                  <div>
                    <h2 className="mono">{selected.invoiceNo}</h2>
                    <p className="muted">{selected.customerName}</p>
                  </div>
                  <StatusBadge value={selected.status} />
                </div>
                <div className="invoices-detail-body">
                  <div className="invoices-balance-card">
                    <span className="muted">Balance due</span>
                    <strong>{formatCurrencyPrecise(selected.balanceDue)}</strong>
                    <div className="invoices-progress large" aria-hidden="true">
                      <div className="invoices-progress-fill" style={{ width: `${paidPercent(selected)}%` }} />
                    </div>
                    <span className="muted">
                      {formatCurrencyPrecise(selected.amountPaid)} of {formatCurrencyPrecise(selected.totalAmount)} collected
                    </span>
                  </div>

                  <div className="invoices-detail-facts">
                    <div><span className="muted">Invoice date</span><span>{formatDate(selected.invoiceDate)}</span></div>
                    <div><span className="muted">Due date</span><span>{formatDate(selected.dueDate)}</span></div>
                    <div><span className="muted">Linked order</span><span className="mono">{selected.orderNo ?? '—'}</span></div>
                    <div><span className="muted">Subtotal</span><span>{formatCurrencyPrecise(selected.subtotal)}</span></div>
                    <div><span className="muted">Tax</span><span>{formatCurrencyPrecise(selected.taxAmount)}</span></div>
                    <div><span className="muted">Total</span><span>{formatCurrencyPrecise(selected.totalAmount)}</span></div>
                  </div>

                  {selectedCustomer ? (
                    <div className="invoices-customer-card">
                      <strong>Billing contact</strong>
                      <span>{selectedCustomer.email || 'No billing email'}</span>
                      <span>{selectedCustomer.phone || 'No phone'}</span>
                      <span>{selectedCustomer.billingAddress || 'No billing address on file'}</span>
                      <span className="muted">{selectedCustomer.paymentTerms}</span>
                    </div>
                  ) : null}

                  <div className="invoices-detail-actions">
                    {selected.status === 'draft' ? (
                      <button
                        className="btn btn-secondary"
                        type="button"
                        disabled={issuingId !== null}
                        onClick={() => void issueInvoice(selected)}
                      >
                        {issuingId === selected.id ? 'Issuing…' : 'Issue invoice'}
                      </button>
                    ) : null}
                    {['sent', 'partial', 'overdue'].includes(selected.status) ? (
                      <button className="btn btn-primary" type="button" onClick={() => openPayment(selected)}>
                        <CircleDollarSign size={15} />
                        Record payment
                      </button>
                    ) : null}
                    {selected.status === 'paid' ? (
                      <p className="muted invoices-settled">This invoice is fully settled.</p>
                    ) : null}
                  </div>
                </div>
              </>
            ) : (
              <div className="invoices-empty">
                <FileText size={28} />
                <strong>Select an invoice</strong>
                <p>Choose a row to review balances, due dates, and payment actions.</p>
              </div>
            )}
          </section>

          <section className="panel invoices-collections">
            <div className="panel-header">
              <div>
                <h2>Collections focus</h2>
                <p className="muted">Highest-priority open balances</p>
              </div>
            </div>
            {collections.length === 0 ? (
              <div className="invoices-empty compact">
                <strong>All clear</strong>
                <p>No sent, partial, or overdue invoices need attention.</p>
              </div>
            ) : (
              <ul className="invoices-collection-list">
                {collections.map((invoice) => (
                  <li key={invoice.id}>
                    <button type="button" onClick={() => setSelectedId(invoice.id)}>
                      <div>
                        <strong className="mono">{invoice.invoiceNo}</strong>
                        <span className="muted">{invoice.customerName}</span>
                      </div>
                      <div className="invoices-collection-meta">
                        <StatusBadge value={invoice.status} />
                        <strong>{formatCurrencyPrecise(invoice.balanceDue)}</strong>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>

      <Modal
        title="Create invoice"
        open={open}
        onClose={() => { if (!creating) setOpen(false) }}
        error={createError}
        closeDisabled={creating}
        className="invoice-create-modal"
        footer={
          <>
            <button className="btn btn-secondary" type="button" onClick={() => setOpen(false)} disabled={creating}>
              Cancel
            </button>
            <button
              className="btn btn-primary"
              type="submit"
              form="invoice-create-form"
              disabled={creating || !form.customerId || computedSubtotal <= 0 || (!!form.productId && Number(form.quantity) <= 0)}
            >
              {creating ? 'Creating…' : 'Create invoice'}
            </button>
          </>
        }
      >
        <form id="invoice-create-form" className="form-grid invoice-create-form" onSubmit={(event) => void createInvoice(event)}>
          <div className="form-row" style={{ gridColumn: '1 / -1' }}>
            <label htmlFor="invoice-customer">Customer</label>
            <select
              id="invoice-customer"
              required
              value={form.customerId}
              onChange={(event) => {
                const customerId = event.target.value
                const terms = customers.find((customer) => customer.id === customerId)?.paymentTerms || 'Net 30'
                const days = Number(terms.match(/\d+/)?.[0] || 0)
                setForm({ ...form, customerId, dueDate: dateInputValue(days) })
              }}
            >
              {customers.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.name} · {customer.paymentTerms}
                </option>
              ))}
            </select>
            {formCustomer ? (
              <small className="muted">
                {formCustomer.email || 'No email'} · {formCustomer.billingAddress || 'No billing address on file'}
              </small>
            ) : null}
          </div>
          <div className="form-row">
            <label htmlFor="invoice-due">Due date</label>
            <input
              id="invoice-due"
              type="date"
              required
              value={form.dueDate}
              onChange={(event) => setForm({ ...form, dueDate: event.target.value })}
            />
          </div>
          <div className="form-row">
            <label htmlFor="invoice-description">Description</label>
            <input
              id="invoice-description"
              required
              value={form.description}
              onChange={(event) => setForm({ ...form, description: event.target.value })}
            />
          </div>
          <div className="form-row">
            <label htmlFor="invoice-product">Product / service</label>
            <select
              id="invoice-product"
              value={form.productId}
              onChange={(event) => setForm({ ...form, productId: event.target.value })}
            >
              <option value="">Use description only</option>
              {products.map((product) => (
                <option key={product.id} value={product.id}>
                  {product.sku} — {product.name}
                </option>
              ))}
            </select>
          </div>
          <div className="form-row">
            <label htmlFor="invoice-qty">Quantity</label>
            <input
              id="invoice-qty"
              type="number"
              min="1"
              step="1"
              value={form.quantity}
              onChange={(event) => setForm({ ...form, quantity: event.target.value })}
              disabled={!form.productId}
            />
          </div>
          {selectedProduct ? (
            <p className="muted" style={{ gridColumn: '1 / -1', margin: 0 }}>
              Unit price {formatCurrencyPrecise(selectedProduct.listPrice)} · Tax {selectedProduct.taxRate ?? 0}%
            </p>
          ) : null}
          <div className="form-row">
            <label htmlFor="invoice-subtotal">Subtotal</label>
            <input
              id="invoice-subtotal"
              type="number"
              min="0.01"
              step="0.01"
              required
              value={form.productId ? String(computedSubtotal) : form.totalAmount}
              onChange={(event) => setForm({ ...form, totalAmount: event.target.value })}
              readOnly={Boolean(form.productId)}
            />
          </div>
          <div className="invoice-total-preview" aria-live="polite">
            <div>
              <span>Subtotal</span>
              <strong>{formatCurrencyPrecise(computedSubtotal)}</strong>
            </div>
            <div>
              <span>Tax</span>
              <strong>{formatCurrencyPrecise(computedSubtotal * (selectedProduct?.taxRate ?? 8) / 100)}</strong>
            </div>
            <div className="invoice-total-preview-main">
              <span>Invoice total</span>
              <strong>{formatCurrencyPrecise(computedSubtotal * (1 + (selectedProduct?.taxRate ?? 8) / 100))}</strong>
            </div>
          </div>
        </form>
      </Modal>

      <Modal
        title={`Record payment${paymentInvoice ? ` · ${paymentInvoice.invoiceNo}` : ''}`}
        open={Boolean(paymentInvoice)}
        onClose={() => { if (!paying) setPaymentInvoice(null) }}
        error={paymentError}
        closeDisabled={paying}
        footer={
          <>
            <button className="btn btn-secondary" type="button" onClick={() => setPaymentInvoice(null)} disabled={paying}>
              Cancel
            </button>
            <button
              className="btn btn-primary"
              type="submit"
              form="invoice-payment-form"
              disabled={paying || Number(paymentAmount) <= 0 || Number(paymentAmount) > (paymentInvoice?.balanceDue ?? 0)}
            >
              {paying ? 'Saving…' : 'Save payment'}
            </button>
          </>
        }
      >
        <form id="invoice-payment-form" className="form-grid" onSubmit={(event) => void recordPayment(event)}>
          <div className="form-row">
            <label>Remaining balance</label>
            <div className="invoices-payment-balance">
              {paymentInvoice ? formatCurrencyPrecise(paymentInvoice.balanceDue) : ''}
            </div>
          </div>
          <div className="form-row">
            <label htmlFor="invoice-payment-amount">Amount received</label>
            <input
              id="invoice-payment-amount"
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
            <label htmlFor="invoice-payment-method">Method</label>
            <select
              id="invoice-payment-method"
              value={paymentMethod}
              onChange={(event) => setPaymentMethod(event.target.value)}
            >
              <option value="bank_transfer">Bank transfer</option>
              <option value="check">Check</option>
              <option value="card">Card</option>
              <option value="cash">Cash</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div className="form-row">
            <label htmlFor="invoice-payment-reference">Reference</label>
            <input
              id="invoice-payment-reference"
              value={paymentReference}
              onChange={(event) => setPaymentReference(event.target.value)}
              placeholder="Transaction or check number"
            />
          </div>
        </form>
      </Modal>
    </div>
  )
}
