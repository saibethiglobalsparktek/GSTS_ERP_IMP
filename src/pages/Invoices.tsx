import { useEffect, useMemo, useState } from 'react'
import { Plus, Search } from 'lucide-react'
import { PageHeader } from '../components/ui/PageHeader'
import { StatCard } from '../components/ui/StatCard'
import { StatusBadge } from '../components/ui/StatusBadge'
import { Modal } from '../components/ui/Modal'
import { api } from '../api/client'
import { formatCurrencyPrecise, formatDate } from '../utils/format'
import type { Customer, Invoice } from '../types'
import { dateInputValue } from '../utils/dateInput'

export function Invoices() {
  const [rows, setRows] = useState<Invoice[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('all')
  const [open, setOpen] = useState(false)
  const [paymentInvoice, setPaymentInvoice] = useState<Invoice | null>(null)
  const [paymentAmount, setPaymentAmount] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('bank_transfer')
  const [paymentReference, setPaymentReference] = useState('')
  const [form, setForm] = useState({
    customerId: '',
    dueDate: dateInputValue(30),
    totalAmount: '',
    description: 'Professional services',
  })

  useEffect(() => {
    ;(async () => {
      try {
        const [invoiceRows, customerRows] = await Promise.all([
          api.getInvoices(),
          api.getCustomers(),
        ])
        setRows(invoiceRows)
        setCustomers(customerRows)
        const paymentTerms = customerRows[0]?.paymentTerms || 'Net 30'
        const days = Number(paymentTerms.match(/\d+/)?.[0] || 0)
        setForm((f) => ({ ...f, customerId: customerRows[0]?.id ?? '', dueDate: dateInputValue(days) }))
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
        inv.customerName.toLowerCase().includes(q)
      const matchesStatus = status === 'all' || inv.status === status
      return matchesQuery && matchesStatus
    })
  }, [rows, query, status])

  const outstanding = rows.reduce((s, i) => s + i.balanceDue, 0)
  const overdue = rows.filter((i) => i.status === 'overdue').length

  async function createInvoice() {
    try {
      const created = await api.createInvoice({
        customerId: form.customerId,
        dueDate: form.dueDate,
        subtotal: Number(form.totalAmount || 0),
        description: form.description,
      })
      setRows((prev) => [created, ...prev])
      setOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create invoice')
    }
  }

  async function recordPayment() {
    if (!paymentInvoice) return
    try {
      const updated = await api.payInvoice(paymentInvoice.id, {
        amount: Number(paymentAmount), method: paymentMethod, reference: paymentReference,
      })
      setRows((prev) => prev.map((inv) => (inv.id === paymentInvoice.id ? updated : inv)))
      setPaymentInvoice(null); setPaymentAmount(''); setPaymentReference(''); setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record payment')
    }
  }

  async function issueInvoice(invoice: Invoice) {
    try {
      const updated = await api.issueInvoice(invoice.id)
      setRows((current) => current.map((row) => row.id === updated.id ? updated : row))
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to issue invoice')
    }
  }

  return (
    <div>
      <PageHeader
        title="Invoices"
        subtitle="Issue invoices, record payments, and follow outstanding balances."
        actions={
          <button className="btn btn-primary" type="button" onClick={() => setOpen(true)}>
            <Plus size={16} />
            New invoice
          </button>
        }
      />

      {error ? <p style={{ color: 'var(--danger)' }}>{error}</p> : null}

      <div className="stats-grid">
        <StatCard label="Invoices" value={rows.length} />
        <StatCard label="Outstanding" value={formatCurrencyPrecise(outstanding)} />
        <StatCard label="Overdue" value={overdue} />
        <StatCard label="Paid" value={rows.filter((i) => i.status === 'paid').length} />
      </div>

      <section className="panel">
        <div className="toolbar">
          <label className="field">
            <Search size={15} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search invoices"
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
                <th>Invoice date</th>
                <th>Due date</th>
                <th>Total</th>
                <th>Paid</th>
                <th>Balance</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {filtered.map((inv) => (
                <tr key={inv.id}>
                  <td className="mono">{inv.invoiceNo}</td>
                  <td>{inv.customerName}</td>
                  <td className="mono">{inv.orderNo ?? '—'}</td>
                  <td>{formatDate(inv.invoiceDate)}</td>
                  <td>{formatDate(inv.dueDate)}</td>
                  <td>{formatCurrencyPrecise(inv.totalAmount)}</td>
                  <td>{formatCurrencyPrecise(inv.amountPaid)}</td>
                  <td>{formatCurrencyPrecise(inv.balanceDue)}</td>
                  <td>
                    <StatusBadge value={inv.status} />
                  </td>
                  <td>
                    {inv.status === 'draft' ? <button className="btn btn-secondary" type="button" onClick={() => void issueInvoice(inv)}>Issue invoice</button> : null}
                    {['sent', 'partial', 'overdue'].includes(inv.status) ? (
                      <button
                        className="btn btn-secondary"
                        type="button"
                        onClick={() => { setPaymentInvoice(inv); setPaymentAmount(String(inv.balanceDue)) }}
                      >
                        Add payment
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <Modal
        title="Create invoice"
        open={open}
        onClose={() => setOpen(false)}
        footer={
          <>
            <button className="btn btn-secondary" type="button" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button className="btn btn-primary" type="button" onClick={() => void createInvoice()}>
              Create invoice
            </button>
          </>
        }
      >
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
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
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
              value={form.totalAmount}
              onChange={(e) => setForm({ ...form, totalAmount: e.target.value })}
            />
          </div>
        </div>
      </Modal>
      <Modal title={`Record payment${paymentInvoice ? ` · ${paymentInvoice.invoiceNo}` : ''}`} open={Boolean(paymentInvoice)} onClose={() => setPaymentInvoice(null)} footer={<>
        <button className="btn btn-secondary" type="button" onClick={() => setPaymentInvoice(null)}>Cancel</button>
        <button className="btn btn-primary" type="button" onClick={() => void recordPayment()}>Save payment</button>
      </>}>
        <div className="form-grid">
          <div className="form-row"><label>Remaining balance</label><div>{paymentInvoice ? formatCurrencyPrecise(paymentInvoice.balanceDue) : ''}</div></div>
          <div className="form-row"><label>Amount received</label><input type="number" min="0.01" step="0.01" max={paymentInvoice?.balanceDue} value={paymentAmount} onChange={(event) => setPaymentAmount(event.target.value)} /></div>
          <div className="form-row"><label>Method</label><select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}><option value="bank_transfer">Bank transfer</option><option value="check">Check</option><option value="card">Card</option><option value="cash">Cash</option><option value="other">Other</option></select></div>
          <div className="form-row"><label>Reference</label><input value={paymentReference} onChange={(event) => setPaymentReference(event.target.value)} placeholder="Transaction or check number" /></div>
        </div>
      </Modal>
    </div>
  )
}
