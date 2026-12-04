import { useEffect, useState } from 'react'
import { Plus, Truck } from 'lucide-react'
import { api } from '../api/client'
import { PageHeader } from '../components/ui/PageHeader'
import { StatCard } from '../components/ui/StatCard'
import { Modal } from '../components/ui/Modal'
import { formatCurrencyPrecise, formatDate } from '../utils/format'
import type { Product, PurchaseOrder, PurchaseOrderLine, Vendor, Warehouse } from '../types'
import { useAuth } from '../auth/AuthGate'

export function Purchasing() {
  const { user } = useAuth()
  const canBuy = user.role === 'admin' || user.role === 'procurement'
  const canReceive = canBuy || user.role === 'inventory'
  const [orders, setOrders] = useState<PurchaseOrder[]>([])
  const [vendors, setVendors] = useState<Vendor[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [warehouses, setWarehouses] = useState<Warehouse[]>([])
  const [lines, setLines] = useState<PurchaseOrderLine[]>([])
  const [selectedId, setSelectedId] = useState('')
  const [open, setOpen] = useState(false)
  const [vendorOpen, setVendorOpen] = useState(false)
  const [error, setError] = useState('')
  const [form, setForm] = useState({ vendorId: '', productId: '', quantity: '1', expectedDate: '', warehouse: '' })
  const [vendorName, setVendorName] = useState('')

  async function load() {
    try {
      const [orderRows, vendorRows, productRows, warehouseRows] = await Promise.all([
        api.getPurchaseOrders(), api.getVendors(), api.getProducts(), api.getWarehouses(),
      ])
      setOrders(orderRows)
      setVendors(vendorRows)
      setProducts(productRows.filter((product) => product.productType !== 'service'))
      setWarehouses(warehouseRows)
      setSelectedId((current) => current || orderRows[0]?.id || '')
      setForm((current) => ({ ...current, vendorId: current.vendorId || vendorRows[0]?.id || '', productId: current.productId || productRows[0]?.id || '', warehouse: current.warehouse || warehouseRows[0]?.code || '' }))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load purchasing records')
    }
  }

  useEffect(() => { void load() }, [])
  useEffect(() => {
    if (!selectedId) { setLines([]); return }
    void api.getPurchaseOrderLines(selectedId).then(setLines).catch((err) => setError(err.message))
  }, [selectedId])

  async function saveOrder() {
    try {
      const created = await api.createPurchaseOrder({
        vendorId: form.vendorId, warehouse: form.warehouse, expectedDate: form.expectedDate,
        lines: [{ productId: form.productId, quantity: Number(form.quantity) }],
      })
      setOrders((rows) => [created, ...rows]); setSelectedId(created.id); setOpen(false); setError('')
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not create purchase order') }
  }

  async function addVendor() {
    try {
      const vendor = await api.createVendor({ name: vendorName })
      setVendors((rows) => [...rows, vendor]); setForm((current) => ({ ...current, vendorId: vendor.id }))
      setVendorName(''); setVendorOpen(false); setError('')
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not create vendor') }
  }

  async function receive(order: PurchaseOrder) {
    try {
      await api.receivePurchaseOrder(order.id)
      await load()
      setError('')
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not receive purchase order') }
  }

  const selected = orders.find((order) => order.id === selectedId)
  return <div>
    <PageHeader title="Purchasing" subtitle="Purchase orders and stock receipts" actions={canBuy ?
      <button className="btn btn-primary" type="button" onClick={() => setOpen(true)}><Plus size={16} /> New purchase order</button>
    : undefined} />
    {error && <p style={{ color: 'var(--danger)' }}>{error}</p>}
    <div className="stats-grid">
      <StatCard label="Purchase orders" value={orders.length} />
      <StatCard label="Awaiting receipt" value={orders.filter((order) => ['ordered', 'partially_received'].includes(order.status)).length} />
      <StatCard label="Vendors" value={vendors.length} />
      <StatCard label="Received" value={orders.filter((order) => order.status === 'received').length} />
    </div>
    <div className="grid-2">
      <section className="panel"><div className="table-wrap"><table className="data">
        <thead><tr><th>PO</th><th>Vendor</th><th>Expected</th><th>Total</th><th>Status</th></tr></thead>
        <tbody>{orders.map((order) => <tr key={order.id} onClick={() => setSelectedId(order.id)} style={{ cursor: 'pointer', background: selectedId === order.id ? 'rgba(216,239,233,0.45)' : undefined }}>
          <td className="mono">{order.poNo}</td><td>{order.vendorName}</td><td>{order.expectedDate ? formatDate(order.expectedDate) : '—'}</td><td>{formatCurrencyPrecise(order.subtotal)}</td><td>{order.status.replaceAll('_', ' ')}</td>
        </tr>)}</tbody>
      </table></div></section>
      <section className="panel">
        <div className="panel-header"><h2>{selected?.poNo || 'Purchase order details'}</h2>
          {canReceive && selected && ['ordered', 'partially_received'].includes(selected.status) && <button className="btn btn-secondary" type="button" onClick={() => void receive(selected)}><Truck size={15} /> Receive remaining</button>}
        </div>
        {selected ? <div className="table-wrap"><table className="data"><thead><tr><th>SKU</th><th>Product</th><th>Ordered</th><th>Received</th><th>Cost</th></tr></thead>
          <tbody>{lines.map((line) => <tr key={line.id}><td className="mono">{line.sku}</td><td>{line.productName}</td><td>{line.quantity}</td><td>{line.qtyReceived}</td><td>{formatCurrencyPrecise(line.unitCost)}</td></tr>)}</tbody>
        </table></div> : <div className="empty">Select a purchase order to see its lines.</div>}
      </section>
    </div>
    {canBuy && <Modal title="New purchase order" open={open} onClose={() => setOpen(false)} footer={<>
      <button className="btn btn-secondary" type="button" onClick={() => setVendorOpen(true)}>Add vendor</button>
      <button className="btn btn-secondary" type="button" onClick={() => setOpen(false)}>Cancel</button>
      <button className="btn btn-primary" type="button" onClick={() => void saveOrder()} disabled={!form.vendorId || !form.productId}>Create PO</button>
    </>}>
      <div className="form-grid">
        <div className="form-row"><label>Vendor</label><select value={form.vendorId} onChange={(event) => setForm({ ...form, vendorId: event.target.value })}><option value="">Select vendor</option>{vendors.map((vendor) => <option key={vendor.id} value={vendor.id}>{vendor.name}</option>)}</select></div>
        <div className="form-row"><label>Product</label><select value={form.productId} onChange={(event) => setForm({ ...form, productId: event.target.value })}><option value="">Select product</option>{products.map((product) => <option key={product.id} value={product.id}>{product.sku} — {product.name}</option>)}</select></div>
        <div className="form-row"><label>Quantity</label><input type="number" min="0.001" step="0.001" value={form.quantity} onChange={(event) => setForm({ ...form, quantity: event.target.value })} /></div>
        <div className="form-row"><label>Receiving warehouse</label><select value={form.warehouse} onChange={(event) => setForm({ ...form, warehouse: event.target.value })}>{warehouses.map((warehouse) => <option key={warehouse.code} value={warehouse.code}>{warehouse.code} — {warehouse.name}</option>)}</select></div>
        <div className="form-row"><label>Expected date</label><input type="date" value={form.expectedDate} onChange={(event) => setForm({ ...form, expectedDate: event.target.value })} /></div>
      </div>
    </Modal>}
    {canBuy && <Modal title="Add vendor" open={vendorOpen} onClose={() => setVendorOpen(false)} footer={<>
      <button className="btn btn-secondary" type="button" onClick={() => setVendorOpen(false)}>Cancel</button>
      <button className="btn btn-primary" type="button" onClick={() => void addVendor()}>Save vendor</button>
    </>}>
      <div className="form-row"><label>Vendor name</label><input value={vendorName} onChange={(event) => setVendorName(event.target.value)} /></div>
    </Modal>}
  </div>
}
