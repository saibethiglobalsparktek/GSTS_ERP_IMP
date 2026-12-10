import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, CreditCard, FileText, Plus, Search } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { PageHeader } from '../components/ui/PageHeader'
import { StatCard } from '../components/ui/StatCard'
import { StatusBadge } from '../components/ui/StatusBadge'
import { Modal } from '../components/ui/Modal'
import { api } from '../api/client'
import { formatCurrencyPrecise } from '../utils/format'
import type { InventoryTransaction, Product, Warehouse } from '../types'
import { useAuth } from '../auth/AuthGate'

export function Inventory() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const canManageStock = user.role === 'admin' || user.role === 'inventory'
  const canManageBilling = user.role === 'admin' || user.role === 'finance'
  const [items, setItems] = useState<Product[]>([])
  const [transactions, setTransactions] = useState<InventoryTransaction[]>([])
  const [warehouses, setWarehouses] = useState<Warehouse[]>([])
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [open, setOpen] = useState(false)
  const [alertMessage, setAlertMessage] = useState<string | null>(null)
  const [adjustmentOpen, setAdjustmentOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [adjustment, setAdjustment] = useState({ productId: '', direction: 'increase', quantity: '1', reason: '' })
  const [form, setForm] = useState({
    sku: '',
    name: '',
    category: 'Controllers',
    listPrice: '',
    unitCost: '',
    qtyOnHand: '',
    reorderPoint: '',
    warehouse: '',
  })

  async function load() {
    try {
      setError(null)
      const [products, movements, warehouseRows] = await Promise.all([api.getProducts(), api.getInventoryTransactions(), api.getWarehouses()])
      setItems(products)
      setTransactions(movements)
      setWarehouses(warehouseRows)
      setForm((current) => ({ ...current, warehouse: current.warehouse || warehouseRows[0]?.code || '' }))
      setAdjustment((current) => ({ ...current, productId: current.productId || products[0]?.id || '' }))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load inventory')
    }
  }

  useEffect(() => {
    void load()
  }, [])

  useEffect(() => {
    if (!alertMessage) return
    const timer = window.setTimeout(() => setAlertMessage(null), 4000)
    return () => window.clearTimeout(timer)
  }, [alertMessage])

  const filtered = useMemo(() => {
    return items.filter((p) => {
      const q = query.toLowerCase()
      const matchesQuery =
        !q ||
        p.sku.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      const matchesStatus = statusFilter === 'all' || p.status === statusFilter
      return matchesQuery && matchesStatus
    })
  }, [items, query, statusFilter])

  const lowCount = items.filter((p) => p.status !== 'in_stock' && p.productType === 'stock').length
  const value = items.reduce((sum, p) => sum + p.unitCost * p.qtyOnHand, 0)

  async function addProduct() {
    const sku = form.sku.trim()
    const name = form.name.trim()
    if (!sku || !name) {
      setAlertMessage('SKU and name are required')
      return
    }
    if (items.some((item) => item.sku.trim().toLowerCase() === sku.toLowerCase())) {
      setAlertMessage(`SKU ${sku} already exists. Choose a different SKU.`)
      return
    }
    if (saving) return
    setSaving(true)
    try {
      const created = await api.createProduct({
        sku,
        name,
        category: form.category,
        listPrice: Number(form.listPrice || 0),
        unitCost: Number(form.unitCost || 0),
        qtyOnHand: Number(form.qtyOnHand || 0),
        reorderPoint: Number(form.reorderPoint || 0),
        warehouse: form.warehouse,
      })
      setItems((prev) => [created, ...prev])
      setOpen(false)
    } catch (err) {
      setAlertMessage(err instanceof Error ? err.message : 'Failed to create product')
    } finally {
      setSaving(false)
    }
  }

  async function adjustStock() {
    try {
      await api.adjustInventory(adjustment)
      setAdjustmentOpen(false)
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record stock adjustment')
    }
  }

  return (
    <div>
      <PageHeader
        title="Inventory"
        subtitle="Monitor stock levels, warehouse balances, and replenishment needs."
        actions={canManageStock ?
          <>
            <button className="btn btn-secondary" type="button" onClick={() => setAdjustmentOpen(true)}>Adjust stock</button>
            <button className="btn btn-primary" type="button" onClick={() => setOpen(true)}><Plus size={16} /> Add product</button>
          </>
        : undefined}
      />

      {error ? <p style={{ color: 'var(--danger)' }}>{error}</p> : null}

      <div className="stats-grid">
        <StatCard label="SKUs" value={items.length} />
        <StatCard label="Attention items" value={lowCount} meta="Low or out of stock" />
        <StatCard label="On-hand value" value={formatCurrencyPrecise(value)} />
        <StatCard label="Warehouses" value={warehouses.length} />
      </div>

      <section className="panel" style={{ marginBottom: '1rem' }}>
        <div className="panel-header">
          <div>
            <h2>Invoice & payment workspace</h2>
            <span className="muted">Move inventory products and services through billing, collection, and reconciliation.</span>
          </div>
          {canManageBilling ? (
            <button className="btn btn-primary" type="button" onClick={() => navigate('/invoices')}>
              Open invoice management <ArrowRight size={16} />
            </button>
          ) : null}
        </div>
        <div className="form-grid" style={{ padding: '1rem 1.05rem' }}>
          <div className="panel" style={{ margin: 0, background: 'var(--surface-muted)' }}>
            <div style={{ display: 'flex', gap: '0.65rem', alignItems: 'flex-start' }}>
              <FileText size={20} />
              <div>
                <strong>Invoice creation & management</strong>
                <p className="muted" style={{ margin: '0.35rem 0 0' }}>Select a customer, bill products or services, set dates, review totals and tax, then issue or edit drafts.</p>
              </div>
            </div>
          </div>
          <div className="panel" style={{ margin: 0, background: 'var(--surface-muted)' }}>
            <div style={{ display: 'flex', gap: '0.65rem', alignItems: 'flex-start' }}>
              <CreditCard size={20} />
              <div>
                <strong>Payment management & tracking</strong>
                <p className="muted" style={{ margin: '0.35rem 0 0' }}>Record full or partial payments, payment date and method, and monitor paid, unpaid, and outstanding balances.</p>
              </div>
            </div>
          </div>
        </div>
        {!canManageBilling ? <small className="muted" style={{ display: 'block', padding: '0 1.05rem 1rem' }}>Finance access is required to create invoices or record customer payments.</small> : null}
      </section>

      <section className="panel">
        <div className="toolbar">
          <label className="field">
            <Search size={15} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search SKU or name"
            />
          </label>
          <label className="field">
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="all">All statuses</option>
              <option value="in_stock">In stock</option>
              <option value="low_stock">Low stock</option>
              <option value="out_of_stock">Out of stock</option>
            </select>
          </label>
        </div>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>SKU</th>
                <th>Product</th>
                <th>Category</th>
                <th>Type</th>
                <th>On hand</th>
                <th>Reserved</th>
                <th>Available</th>
                <th>Reorder</th>
                <th>List price</th>
                <th>Warehouse</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => (
                <tr key={p.id}>
                  <td className="mono">{p.sku}</td>
                  <td>{p.name}</td>
                  <td>{p.category}</td>
                  <td>{p.productType}</td>
                  <td>{p.qtyOnHand}</td>
                  <td>{p.qtyReserved}</td>
                  <td>{p.qtyAvailable}</td>
                  <td>{p.reorderPoint}</td>
                  <td>{formatCurrencyPrecise(p.listPrice)}</td>
                  <td className="mono">{p.warehouse}</td>
                  <td>
                    <StatusBadge value={p.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel" style={{ marginTop: '1rem' }}>
        <div className="panel-header"><h2>Recent stock movements</h2><span className="muted">Latest 100 posted transactions</span></div>
        <div className="table-wrap"><table className="data"><thead><tr><th>Date</th><th>SKU</th><th>Product</th><th>Warehouse</th><th>Movement</th><th>Quantity</th><th>Reference</th></tr></thead>
          <tbody>{transactions.map((row) => <tr key={row.id}><td>{row.createdAt}</td><td className="mono">{row.sku}</td><td>{row.productName}</td><td>{row.warehouse}</td><td>{row.type}</td><td>{row.quantity > 0 ? '+' : ''}{row.quantity}</td><td>{row.notes || row.referenceType || '—'}</td></tr>)}</tbody>
        </table></div>
      </section>

      {canManageStock && <Modal
        title="Add product"
        open={open}
        onClose={() => setOpen(false)}
        footer={
          <>
            <button className="btn btn-secondary" type="button" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button className="btn btn-primary" type="button" disabled={saving} onClick={() => void addProduct()}>
              {saving ? 'Saving…' : 'Save product'}
            </button>
          </>
        }
      >
        <div className="form-grid">
          <div className="form-row">
            <label>SKU</label>
            <input value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} />
          </div>
          <div className="form-row">
            <label>Name</label>
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div className="form-row">
            <label>Category</label>
            <select
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
            >
              <option>Controllers</option>
              <option>Sensors</option>
              <option>Spare Parts</option>
              <option>Services</option>
            </select>
          </div>
          <div className="form-row">
            <label>Warehouse</label>
            <select
              value={form.warehouse}
              onChange={(e) => setForm({ ...form, warehouse: e.target.value })}
            >
              {warehouses.map((warehouse) => <option key={warehouse.code} value={warehouse.code}>{warehouse.code} — {warehouse.name}</option>)}
            </select>
          </div>
          <div className="form-row">
            <label>Unit cost</label>
            <input
              type="number"
              value={form.unitCost}
              onChange={(e) => setForm({ ...form, unitCost: e.target.value })}
            />
          </div>
          <div className="form-row">
            <label>List price</label>
            <input
              type="number"
              value={form.listPrice}
              onChange={(e) => setForm({ ...form, listPrice: e.target.value })}
            />
          </div>
          <div className="form-row">
            <label>Qty on hand</label>
            <input
              type="number"
              value={form.qtyOnHand}
              onChange={(e) => setForm({ ...form, qtyOnHand: e.target.value })}
            />
          </div>
          <div className="form-row">
            <label>Reorder point</label>
            <input
              type="number"
              value={form.reorderPoint}
              onChange={(e) => setForm({ ...form, reorderPoint: e.target.value })}
            />
          </div>
        </div>
      </Modal>}
      {alertMessage ? <div className="toast-alert" role="alert">
        <span>{alertMessage}</span>
        <button type="button" aria-label="Dismiss alert" onClick={() => setAlertMessage(null)}>×</button>
      </div> : null}
      {canManageStock && <Modal title="Stock adjustment" open={adjustmentOpen} onClose={() => setAdjustmentOpen(false)} footer={<>
        <button className="btn btn-secondary" type="button" onClick={() => setAdjustmentOpen(false)}>Cancel</button>
        <button className="btn btn-primary" type="button" onClick={() => void adjustStock()}>Post adjustment</button>
      </>}>
        <div className="form-grid">
          <div className="form-row"><label>Product</label><select value={adjustment.productId} onChange={(event) => setAdjustment({ ...adjustment, productId: event.target.value })}>{items.filter((item) => item.productType !== 'service').map((item) => <option key={item.id} value={item.id}>{item.sku} — {item.name}</option>)}</select></div>
          <div className="form-row"><label>Movement</label><select value={adjustment.direction} onChange={(event) => setAdjustment({ ...adjustment, direction: event.target.value })}><option value="increase">Increase</option><option value="decrease">Decrease</option></select></div>
          <div className="form-row"><label>Quantity</label><input type="number" min="0.001" step="0.001" value={adjustment.quantity} onChange={(event) => setAdjustment({ ...adjustment, quantity: event.target.value })} /></div>
          <div className="form-row"><label>Reason</label><input value={adjustment.reason} onChange={(event) => setAdjustment({ ...adjustment, reason: event.target.value })} placeholder="Count correction, damage, etc." /></div>
        </div>
      </Modal>}
    </div>
  )
}
