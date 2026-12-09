import { useEffect, useMemo, useState } from 'react'
import { CircleDollarSign, Plus, Search } from 'lucide-react'
import { api } from '../api/client'
import { Modal } from '../components/ui/Modal'
import { PageHeader } from '../components/ui/PageHeader'
import { StatCard } from '../components/ui/StatCard'
import { StatusBadge } from '../components/ui/StatusBadge'
import type { PurchaseOrder, PurchaseOrderLine, VendorInvoice } from '../types'
import { formatCurrencyPrecise, formatDate } from '../utils/format'
import { dateInputValue } from '../utils/dateInput'

export function Payables() {
  const [invoices, setInvoices] = useState<VendorInvoice[]>([])
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([])
  const [lines, setLines] = useState<PurchaseOrderLine[]>([])
  const [lineQuantities, setLineQuantities] = useState<Record<string, string>>({})
  const [loadingLines, setLoadingLines] = useState(false)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [createOpen, setCreateOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)
  const [paymentError, setPaymentError] = useState<string | null>(null)
  const [paymentInvoice, setPaymentInvoice] = useState<VendorInvoice | null>(null)
  const [paymentAmount, setPaymentAmount] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('bank_transfer')
  const [paymentReference, setPaymentReference] = useState('')
  const [form, setForm] = useState({ vendorInvoiceNo: '', purchaseOrderId: '', invoiceDate: dateInputValue(0), dueDate: dateInputValue(30) })

  async function getReadyPurchaseOrders() {
    const poRows = await api.getPurchaseOrders()
    const candidates = poRows.filter((po) => ['partially_received', 'received'].includes(po.status))
    const lineResults = await Promise.all(candidates.map(async (po) => ({
      po,
      lines: await api.getPurchaseOrderLines(po.id),
    })))
    return lineResults
      .filter(({ lines: poLines }) => poLines.some((line) => (line.qtyAvailableToInvoice ?? 0) > 0))
      .map(({ po }) => po)
  }

  useEffect(() => {
    void Promise.all([api.getVendorInvoices(), getReadyPurchaseOrders()]).then(([invoiceRows, poRows]) => {
      setInvoices(invoiceRows)
      setPurchaseOrders(poRows)
    }).catch((err) => setError(err instanceof Error ? err.message : 'Could not load Accounts Payable'))
  }, [])

  useEffect(() => {
    if (!form.purchaseOrderId) { setLines([]); setLineQuantities({}); return }
    let active = true
    setLoadingLines(true)
    void api.getPurchaseOrderLines(form.purchaseOrderId).then((rows) => {
      if (!active) return
      const available = rows.filter((line) => (line.qtyAvailableToInvoice ?? 0) > 0)
      setLines(available)
      setLineQuantities(Object.fromEntries(available.map((line) => [line.id, String(line.qtyAvailableToInvoice)])))
    }).catch((err) => { if (active) setCreateError(err instanceof Error ? err.message : 'Could not load received PO lines') })
      .finally(() => { if (active) setLoadingLines(false) })
    return () => { active = false }
  }, [form.purchaseOrderId])

  const selectedPo = purchaseOrders.find((po) => po.id === form.purchaseOrderId)
  const selectedLines = lines.map((line) => ({
    poLineId: line.id,
    quantity: Number(lineQuantities[line.id] ?? 0),
    unitCost: line.unitCost,
  })).filter((line) => Number.isFinite(line.quantity) && line.quantity > 0)
  const invoiceTotal = selectedLines.reduce((sum, line) => sum + line.quantity * line.unitCost, 0)
  const outstanding = invoices.reduce((sum, invoice) => sum + invoice.balanceDue, 0)
  const overdue = invoices.filter((invoice) => invoice.balanceDue > 0 && invoice.dueDate < new Date().toISOString().slice(0, 10)).length
  const filteredInvoices = useMemo(() => invoices.filter((invoice) => {
    const search = query.trim().toLocaleLowerCase()
    const matchesSearch = !search || [invoice.vendorInvoiceNo, invoice.vendorName, invoice.poNo].some((value) => value.toLocaleLowerCase().includes(search))
    const displayStatus = invoice.balanceDue > 0 && invoice.dueDate < new Date().toISOString().slice(0, 10) ? 'overdue' : invoice.status
    const matchesStatus = statusFilter === 'all' || displayStatus === statusFilter
    return matchesSearch && matchesStatus
  }), [invoices, query, statusFilter])

  async function createInvoice() {
    if (!selectedLines.length || !form.purchaseOrderId) return
    setSaving(true)
    setCreateError(null)
    try {
      const created = await api.createVendorInvoice({ ...form, lines: selectedLines })
      setInvoices((rows) => [created, ...rows])
      setCreateOpen(false)
      setForm({ vendorInvoiceNo: '', purchaseOrderId: '', invoiceDate: dateInputValue(0), dueDate: dateInputValue(30) })
      try {
        const readyPurchaseOrders = await getReadyPurchaseOrders()
        setPurchaseOrders(readyPurchaseOrders)
      } catch (refreshError) {
        setError(refreshError instanceof Error ? `Invoice recorded, but purchase orders could not be refreshed: ${refreshError.message}` : 'Invoice recorded, but purchase orders could not be refreshed')
      }
    } catch (err) { setCreateError(err instanceof Error ? err.message : 'Could not match vendor invoice') }
    finally { setSaving(false) }
  }

  async function recordPayment() {
    if (!paymentInvoice) return
    setSaving(true)
    setPaymentError(null)
    try {
      const updated = await api.payVendorInvoice(paymentInvoice.id, { amount: Number(paymentAmount), method: paymentMethod, reference: paymentReference })
      setInvoices((rows) => rows.map((invoice) => invoice.id === updated.id ? updated : invoice))
      setPaymentInvoice(null); setPaymentAmount(''); setPaymentReference('')
    } catch (err) { setPaymentError(err instanceof Error ? err.message : 'Could not record supplier payment') }
    finally { setSaving(false) }
  }

  return <div>
    <PageHeader title="Accounts Payable" subtitle="Match supplier invoices to approved purchase orders and warehouse receipts, then track payments."
      actions={<button className="btn btn-primary" type="button" disabled={!purchaseOrders.length} onClick={() => { setCreateError(null); setCreateOpen(true) }}><Plus size={16} /> Enter supplier invoice</button>} />
    {error && <div className="workflow-error" role="alert">{error}</div>}
    <div className="stats-grid">
      <StatCard label="Supplier invoices" value={invoices.length} />
      <StatCard label="Open payables" value={formatCurrencyPrecise(outstanding)} />
      <StatCard label="Overdue" value={overdue} meta="Unpaid invoices past due" />
      <StatCard label="Ready to invoice" value={purchaseOrders.length} meta="Received purchase orders" />
    </div>
    <section className="panel">
      <div className="toolbar">
        <label className="field"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search supplier invoices" /></label>
        <label className="field"><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">All statuses</option><option value="matched">Matched</option><option value="partial_paid">Partially paid</option><option value="overdue">Overdue</option><option value="paid">Paid</option></select></label>
      </div>
      <div className="table-wrap"><table className="data">
        <thead><tr><th>Supplier invoice</th><th>Vendor</th><th>Purchase order</th><th>Invoice date</th><th>Due date</th><th>Invoice total</th><th>Paid</th><th>Balance</th><th>Match / payment</th><th /></tr></thead>
        <tbody>{filteredInvoices.map((invoice) => <tr key={invoice.id}>
          <td className="mono">{invoice.vendorInvoiceNo}</td><td>{invoice.vendorName}</td><td className="mono">{invoice.poNo}</td>
          <td>{formatDate(invoice.invoiceDate)}</td><td>{formatDate(invoice.dueDate)}</td><td>{formatCurrencyPrecise(invoice.subtotal)}</td>
          <td>{formatCurrencyPrecise(invoice.amountPaid)}</td><td>{formatCurrencyPrecise(invoice.balanceDue)}</td>
          <td><StatusBadge value={invoice.balanceDue > 0 && invoice.dueDate < new Date().toISOString().slice(0, 10) ? 'overdue' : invoice.status} /></td><td>{invoice.balanceDue > 0 && <button className="btn btn-secondary" type="button" onClick={() => { setPaymentError(null); setPaymentInvoice(invoice); setPaymentAmount(String(invoice.balanceDue)) }}><CircleDollarSign size={15} /> Pay</button>}</td>
        </tr>)}</tbody>
      </table>{!filteredInvoices.length && <div className="empty">No supplier invoices match this view.</div>}</div>
    </section>

    <Modal title="Enter supplier invoice" open={createOpen} onClose={() => { if (!saving) setCreateOpen(false) }} error={createError} closeDisabled={saving} footer={<>
      <button className="btn btn-secondary" type="button" onClick={() => setCreateOpen(false)} disabled={saving}>Cancel</button>
      <button className="btn btn-primary" type="button" disabled={saving || loadingLines || !form.vendorInvoiceNo.trim() || !selectedLines.length} onClick={() => void createInvoice()}>{saving ? 'Recording…' : 'Match and record'}</button>
    </>}>
      <div className="form-grid">
        <div className="form-row"><label>Supplier invoice number</label><input required value={form.vendorInvoiceNo} onChange={(event) => setForm((current) => ({ ...current, vendorInvoiceNo: event.target.value }))} /></div>
        <div className="form-row"><label>Purchase order / vendor</label><select required value={form.purchaseOrderId} onChange={(event) => setForm((current) => ({ ...current, purchaseOrderId: event.target.value }))}><option value="">Select received PO</option>{purchaseOrders.map((po) => <option key={po.id} value={po.id}>{po.poNo} - {po.vendorName}</option>)}</select></div>
        <div className="form-row"><label>Invoice date</label><input type="date" value={form.invoiceDate} onChange={(event) => setForm((current) => ({ ...current, invoiceDate: event.target.value }))} /></div>
        <div className="form-row"><label>Due date</label><input type="date" value={form.dueDate} onChange={(event) => setForm((current) => ({ ...current, dueDate: event.target.value }))} /></div>
      </div>
      {selectedPo && <p className="muted">Selected PO: {selectedPo.poNo} for {selectedPo.vendorName}. Invoice lines must match its approved unit cost and quantities already received.</p>}
      {lines.length > 0 && <div className="table-wrap"><table className="data"><thead><tr><th>Item</th><th>Received, not billed</th><th>Invoice quantity</th><th>PO unit cost</th><th>Line total</th></tr></thead>
        <tbody>{lines.map((line) => { const quantity = Number(lineQuantities[line.id] ?? 0); return <tr key={line.id}><td><span className="mono">{line.sku}</span><br />{line.productName}</td><td>{line.qtyAvailableToInvoice}</td><td><input className="receipt-quantity" aria-label={`Invoice quantity for ${line.sku}`} type="number" min="0" max={line.qtyAvailableToInvoice} step="0.001" value={lineQuantities[line.id] ?? '0'} onChange={(event) => setLineQuantities((current) => ({ ...current, [line.id]: event.target.value }))} /></td><td>{formatCurrencyPrecise(line.unitCost)}</td><td>{formatCurrencyPrecise(Math.max(0, quantity) * line.unitCost)}</td></tr> })}</tbody>
        <tfoot><tr><th colSpan={4} style={{ textAlign: 'right' }}>Matched invoice total</th><th>{formatCurrencyPrecise(invoiceTotal)}</th></tr></tfoot>
      </table></div>}
      {loadingLines && <div className="empty">Loading PO receipt details...</div>}
      {!loadingLines && form.purchaseOrderId && lines.length === 0 && <div className="empty">All received quantities for this PO have already been invoiced.</div>}
    </Modal>

    <Modal title={`Pay supplier invoice${paymentInvoice ? ` - ${paymentInvoice.vendorInvoiceNo}` : ''}`} open={Boolean(paymentInvoice)} onClose={() => { if (!saving) setPaymentInvoice(null) }} error={paymentError} closeDisabled={saving} footer={<>
      <button className="btn btn-secondary" type="button" onClick={() => setPaymentInvoice(null)} disabled={saving}>Cancel</button>
      <button className="btn btn-primary" type="button" disabled={saving || Number(paymentAmount) <= 0 || Number(paymentAmount) > (paymentInvoice?.balanceDue ?? 0)} onClick={() => void recordPayment()}>{saving ? 'Recording…' : 'Record payment'}</button>
    </>}>
      <div className="form-grid">
        <div className="form-row"><label>Remaining balance</label><div>{paymentInvoice ? formatCurrencyPrecise(paymentInvoice.balanceDue) : ''}</div></div>
        <div className="form-row"><label>Payment amount</label><input type="number" min="0.01" step="0.01" max={paymentInvoice?.balanceDue} value={paymentAmount} onChange={(event) => setPaymentAmount(event.target.value)} /></div>
        <div className="form-row"><label>Method</label><select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}><option value="bank_transfer">Bank transfer</option><option value="check">Check</option><option value="card">Card</option><option value="cash">Cash</option><option value="other">Other</option></select></div>
        <div className="form-row"><label>Payment reference</label><input value={paymentReference} onChange={(event) => setPaymentReference(event.target.value)} placeholder="Bank reference or check number" /></div>
      </div>
    </Modal>
  </div>
}
