import { useEffect, useState } from 'react'
import { Check, Plus, Truck, X } from 'lucide-react'
import { api } from '../api/client'
import { PageHeader } from '../components/ui/PageHeader'
import { StatCard } from '../components/ui/StatCard'
import { Modal } from '../components/ui/Modal'
import { formatCurrencyPrecise, formatDate, formatDateTime } from '../utils/format'
import type { Product, PurchaseOrder, PurchaseOrderLine, Vendor, Warehouse } from '../types'
import { useAuth } from '../auth/AuthGate'
import { StatusBadge } from '../components/ui/StatusBadge'

export function Purchasing() {
  const { user } = useAuth()
  const canBuy = user.role === 'admin' || user.role === 'procurement'
  const canReceive = canBuy || user.role === 'inventory'
  const canApprove = user.role === 'admin'
  const [orders, setOrders] = useState<PurchaseOrder[]>([])
  const [vendors, setVendors] = useState<Vendor[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [warehouses, setWarehouses] = useState<Warehouse[]>([])
  const [lines, setLines] = useState<PurchaseOrderLine[]>([])
  const [receiptQuantities, setReceiptQuantities] = useState<Record<string, string>>({})
  const [selectedId, setSelectedId] = useState('')
  const [open, setOpen] = useState(false)
  const [vendorOpen, setVendorOpen] = useState(false)
  const [error, setError] = useState('')
  const [form, setForm] = useState({ vendorId: '', productId: '', quantity: '1', expectedDate: '', warehouse: '' })
  const [vendorName, setVendorName] = useState('')
  const [rejectOpen, setRejectOpen] = useState(false)
  const [rejectReason, setRejectReason] = useState('')
  const [reviewing, setReviewing] = useState(false)
  const [savingOrder, setSavingOrder] = useState(false)
  const [savingVendor, setSavingVendor] = useState(false)
  const [receivingId, setReceivingId] = useState<string | null>(null)
  const [orderError, setOrderError] = useState<string | null>(null)
  const [vendorError, setVendorError] = useState<string | null>(null)
  const [rejectError, setRejectError] = useState<string | null>(null)

  async function load() {
    try {
      const [orderRows, vendorRows, productRows, warehouseRows] = await Promise.all([
        api.getPurchaseOrders(), api.getVendors(), api.getProducts(), api.getWarehouses(),
      ])
      setOrders(orderRows)
      setVendors(vendorRows)
      const stockProducts = productRows.filter((product) => product.productType !== 'service')
      setProducts(stockProducts)
      setWarehouses(warehouseRows)
      setSelectedId((current) => current || orderRows[0]?.id || '')
      setForm((current) => ({ ...current, vendorId: current.vendorId || vendorRows[0]?.id || '', productId: current.productId || stockProducts[0]?.id || '', warehouse: current.warehouse || warehouseRows[0]?.code || '' }))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load purchasing records')
    }
  }

  useEffect(() => { void load() }, [])
  useEffect(() => {
    if (!selectedId) { setLines([]); return }
    void api.getPurchaseOrderLines(selectedId).then((rows) => {
      setLines(rows)
      setReceiptQuantities(Object.fromEntries(rows.map((line) => [line.id, String(Math.max(0, line.quantity - line.qtyReceived))])))
    }).catch((err) => setError(err.message))
  }, [selectedId])

  async function saveOrder() {
    if (savingOrder) return
    setSavingOrder(true)
    setOrderError(null)
    try {
      const created = await api.createPurchaseOrder({
        vendorId: form.vendorId, warehouse: form.warehouse, expectedDate: form.expectedDate,
        lines: [{ productId: form.productId, quantity: Number(form.quantity) }],
      })
      setOrders((rows) => [{ ...created, createdBy: created.createdBy || user.name, createdById: created.createdById || user.id }, ...rows]); setSelectedId(created.id); setOpen(false)
    } catch (err) { setOrderError(err instanceof Error ? err.message : 'Could not create purchase order') }
    finally { setSavingOrder(false) }
  }

  async function addVendor() {
    if (savingVendor) return
    setSavingVendor(true)
    setVendorError(null)
    try {
      const vendor = await api.createVendor({ name: vendorName })
      setVendors((rows) => [...rows, vendor]); setForm((current) => ({ ...current, vendorId: vendor.id }))
      setVendorName(''); setVendorOpen(false)
    } catch (err) { setVendorError(err instanceof Error ? err.message : 'Could not create vendor') }
    finally { setSavingVendor(false) }
  }

  async function receive(order: PurchaseOrder) {
    if (receivingId) return
    const receivedLines = lines.map((line) => ({ lineId: line.id, quantity: Number(receiptQuantities[line.id]) }))
      .filter((line) => Number.isFinite(line.quantity) && line.quantity > 0)
    if (receivedLines.length === 0) { setError('Enter a receipt quantity on at least one line'); return }
    setReceivingId(order.id)
    try {
      await api.receivePurchaseOrder(order.id, receivedLines)
      const [updatedLines] = await Promise.all([api.getPurchaseOrderLines(order.id), load()])
      setLines(updatedLines)
      setReceiptQuantities(Object.fromEntries(updatedLines.map((line) => [line.id, String(Math.max(0, line.quantity - line.qtyReceived))])))
      setError('')
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not receive purchase order') }
    finally { setReceivingId(null) }
  }

  async function review(order: PurchaseOrder, decision: 'approve' | 'reject', note = '') {
    setReviewing(true)
    try {
      const updated = await api.reviewPurchaseOrder(order.id, decision, note)
      setOrders((rows) => rows.map((row) => row.id === updated.id ? updated : row))
      setRejectOpen(false); setRejectReason(''); setError('')
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not review purchase order'
      if (decision === 'reject') setRejectError(message)
      else setError(message)
    }
    finally { setReviewing(false) }
  }

  const selected = orders.find((order) => order.id === selectedId)
  const submittedByCurrentUser = (order: PurchaseOrder) =>
    order.createdById ? order.createdById === user.id : order.createdBy === user.name
  return <div>
    <PageHeader title="Purchasing" subtitle="Purchase requests, approval control, vendors, and stock receipts" actions={canBuy ?
      <button className="btn btn-primary" type="button" onClick={() => { setOrderError(null); setOpen(true) }}><Plus size={16} /> New purchase order</button>
    : undefined} />
    {error && <p style={{ color: 'var(--danger)' }}>{error}</p>}
    <div className="stats-grid">
      <StatCard label="Purchase orders" value={orders.length} />
      <StatCard label="Awaiting approval" value={orders.filter((order) => order.status === 'awaiting_approval').length} />
      <StatCard label="Awaiting receipt" value={orders.filter((order) => ['ordered', 'partially_received'].includes(order.status)).length} />
      <StatCard label="Vendors" value={vendors.length} />
    </div>
    <div className="grid-2">
      <section className="panel"><div className="table-wrap"><table className="data">
        <thead><tr><th>PO</th><th>Vendor</th><th>Expected</th><th>Total</th><th>Status</th></tr></thead>
        <tbody>{orders.map((order) => <tr key={order.id} onClick={() => setSelectedId(order.id)} style={{ cursor: 'pointer', background: selectedId === order.id ? 'rgba(216,239,233,0.45)' : undefined }}>
          <td className="mono">{order.poNo}</td><td>{order.vendorName}</td><td>{order.expectedDate ? formatDate(order.expectedDate) : '—'}</td><td>{formatCurrencyPrecise(order.subtotal)}</td><td><StatusBadge value={order.status} /></td>
        </tr>)}{orders.length === 0 && <tr><td colSpan={5} className="muted">No purchase orders yet.</td></tr>}</tbody>
      </table></div></section>
      <section className="panel">
        <div className="panel-header"><h2>{selected?.poNo || 'Purchase order details'}</h2>
          {canApprove && selected?.status === 'awaiting_approval' && <div className="header-actions">
            <button className="btn btn-secondary" type="button" disabled={reviewing || submittedByCurrentUser(selected)} onClick={() => void review(selected, 'approve')}><Check size={15} /> Approve</button>
            <button className="btn btn-secondary" type="button" disabled={reviewing || submittedByCurrentUser(selected)} onClick={() => { setRejectError(null); setRejectOpen(true) }}><X size={15} /> Reject</button>
          </div>}
          {canReceive && selected && ['ordered', 'partially_received'].includes(selected.status) && <button className="btn btn-secondary" type="button" disabled={receivingId === selected.id} onClick={() => void receive(selected)}><Truck size={15} /> {receivingId === selected.id ? 'Receiving…' : 'Receive quantities'}</button>}
        </div>
        {selected && <div className="approval-summary">
          <span>Status <StatusBadge value={selected.status} /></span>
          {selected.createdBy && <span>Submitted by <strong>{selected.createdBy}</strong></span>}
          {selected.approvedBy && <span>Approved by <strong>{selected.approvedBy}</strong>{selected.approvedAt && <> · {formatDateTime(selected.approvedAt)}</>}</span>}
          {selected.rejectedBy && <span>Rejected by <strong>{selected.rejectedBy}</strong>{selected.rejectedAt && <> · {formatDateTime(selected.rejectedAt)}</>}</span>}
          {selected.approvalNote && <span>Review note <strong>{selected.approvalNote}</strong></span>}
          {canApprove && selected.status === 'awaiting_approval' && submittedByCurrentUser(selected) && <span className="muted">You submitted this PO. A different administrator must review it.</span>}
        </div>}
        {selected ? <div className="table-wrap"><table className="data"><thead><tr><th>SKU</th><th>Product</th><th>Ordered</th><th>Received</th>{canReceive && ['ordered', 'partially_received'].includes(selected.status) && <th>Receive now</th>}<th>Cost</th></tr></thead>
          <tbody>{lines.map((line) => <tr key={line.id}><td className="mono">{line.sku}</td><td>{line.productName}</td><td>{line.quantity}</td><td>{line.qtyReceived}</td>{canReceive && ['ordered', 'partially_received'].includes(selected.status) && <td><input className="receipt-quantity" aria-label={`Receive quantity for ${line.sku}`} type="number" min="0" max={line.quantity - line.qtyReceived} step="0.001" disabled={line.quantity <= line.qtyReceived || receivingId === selected.id} value={receiptQuantities[line.id] ?? '0'} onChange={(event) => setReceiptQuantities((current) => ({ ...current, [line.id]: event.target.value }))} /></td>}<td>{formatCurrencyPrecise(line.unitCost)}</td></tr>)}{lines.length === 0 && <tr><td colSpan={canReceive && ['ordered', 'partially_received'].includes(selected.status) ? 6 : 5} className="muted">No line items found for this purchase order.</td></tr>}</tbody>
        </table></div> : <div className="empty">Select a purchase order to see its lines.</div>}
      </section>
    </div>
    {canBuy && <Modal title="New purchase order" open={open} onClose={() => { if (!savingOrder) setOpen(false) }} error={orderError} closeDisabled={savingOrder} footer={<>
      <button className="btn btn-secondary" type="button" onClick={() => { setVendorError(null); setVendorOpen(true) }} disabled={savingOrder}>Add vendor</button>
      <button className="btn btn-secondary" type="button" onClick={() => setOpen(false)} disabled={savingOrder}>Cancel</button>
      <button className="btn btn-primary" type="button" onClick={() => void saveOrder()} disabled={savingOrder || !form.vendorId || !form.productId}>{savingOrder ? 'Creating…' : 'Create PO'}</button>
    </>}>
      <div className="form-grid">
        <div className="form-row"><label>Vendor</label><select value={form.vendorId} onChange={(event) => setForm({ ...form, vendorId: event.target.value })}><option value="">Select vendor</option>{vendors.map((vendor) => <option key={vendor.id} value={vendor.id}>{vendor.name}</option>)}</select></div>
        <div className="form-row"><label>Product</label><select value={form.productId} onChange={(event) => setForm({ ...form, productId: event.target.value })}><option value="">Select product</option>{products.map((product) => <option key={product.id} value={product.id}>{product.sku} — {product.name}</option>)}</select></div>
        <div className="form-row"><label>Quantity</label><input type="number" min="0.001" step="0.001" value={form.quantity} onChange={(event) => setForm({ ...form, quantity: event.target.value })} /></div>
        <div className="form-row"><label>Receiving warehouse</label><select value={form.warehouse} onChange={(event) => setForm({ ...form, warehouse: event.target.value })}>{warehouses.map((warehouse) => <option key={warehouse.code} value={warehouse.code}>{warehouse.code} — {warehouse.name}</option>)}</select></div>
        <div className="form-row"><label>Expected date</label><input type="date" value={form.expectedDate} onChange={(event) => setForm({ ...form, expectedDate: event.target.value })} /></div>
      </div>
    </Modal>}
    {canBuy && <Modal title="Add vendor" open={vendorOpen} onClose={() => { if (!savingVendor) setVendorOpen(false) }} error={vendorError} closeDisabled={savingVendor} footer={<>
      <button className="btn btn-secondary" type="button" onClick={() => setVendorOpen(false)} disabled={savingVendor}>Cancel</button>
      <button className="btn btn-primary" type="button" onClick={() => void addVendor()} disabled={savingVendor || !vendorName.trim()}>{savingVendor ? 'Saving…' : 'Save vendor'}</button>
    </>}>
      <div className="form-row"><label>Vendor name</label><input value={vendorName} onChange={(event) => setVendorName(event.target.value)} /></div>
    </Modal>}
    <Modal title="Reject purchase order" open={rejectOpen} onClose={() => { if (!reviewing) { setRejectOpen(false); setRejectReason('') } }} error={rejectError} closeDisabled={reviewing} footer={<>
      <button className="btn btn-secondary" type="button" onClick={() => setRejectOpen(false)} disabled={reviewing}>Cancel</button>
      <button className="btn btn-primary" type="button" disabled={reviewing || rejectReason.trim().length < 5 || !selected} onClick={() => selected && void review(selected, 'reject', rejectReason)}>Reject PO</button>
    </>}>
      <p className="muted">Add a reason so procurement can understand what needs to change.</p>
      <div className="form-row"><label>Rejection reason</label><textarea rows={4} maxLength={1000} value={rejectReason} onChange={(event) => setRejectReason(event.target.value)} /></div>
    </Modal>
  </div>
}
