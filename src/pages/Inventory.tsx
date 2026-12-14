import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, AlertTriangle, CircleX, CreditCard, FileText, PackageOpen, Plus, Search } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { PageHeader } from '../components/ui/PageHeader'
import { StatCard } from '../components/ui/StatCard'
import { StatusBadge } from '../components/ui/StatusBadge'
import { Modal } from '../components/ui/Modal'
import { api } from '../api/client'
import { formatIndiaDateTime } from '../utils/format'
import { formatCurrencyPrecise } from '../utils/format'
import type { InventoryTransaction, Product, ProductCategory, Warehouse } from '../types'
import { useAuth } from '../auth/AuthGate'
import { useToastMessage } from '../components/ui/ToastProvider'

export function Inventory() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const canManageStock = user.role === 'admin' || user.role === 'inventory'
  const canManageBilling = user.role === 'admin' || user.role === 'finance'
  const [items, setItems] = useState<Product[]>([])
  const [transactions, setTransactions] = useState<InventoryTransaction[]>([])
  const [warehouses, setWarehouses] = useState<Warehouse[]>([])
  const [categories, setCategories] = useState<ProductCategory[]>([])
  const setError = useToastMessage('error')
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [warehouseFilter, setWarehouseFilter] = useState('all')
  const [open, setOpen] = useState(false)
  const setAlertMessage = useToastMessage('error')
  const [adjustmentOpen, setAdjustmentOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [adjustment, setAdjustment] = useState({ productId: '', direction: 'increase', quantity: '1', reason: '' })
  const [form, setForm] = useState({
    sku: '',
    name: '',
    categoryId: '',
    listPrice: '',
    unitCost: '',
    qtyOnHand: '',
    reorderPoint: '',
    warehouse: '',
  })

  async function load() {
    try {
      setError(null)
      const [products, movements, warehouseRows, categoryRows] = await Promise.all([
        api.getProducts(),
        api.getInventoryTransactions(),
        api.getWarehouses(),
        api.getProductCategories(),
      ])
      setItems(products)
      setTransactions(movements)
      setWarehouses(warehouseRows)
      setCategories(categoryRows)
      setForm((current) => ({
        ...current,
        warehouse: current.warehouse || warehouseRows[0]?.code || '',
        categoryId: current.categoryId || categoryRows[0]?.id || '',
      }))
      setAdjustment((current) => ({ ...current, productId: current.productId || products[0]?.id || '' }))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load inventory')
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const filtered = useMemo(() => {
    return items.filter((p) => {
      const q = query.toLowerCase()
      const matchesQuery =
        !q ||
        p.sku.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      const matchesStatus = statusFilter === 'all' || p.status === statusFilter
      const matchesWarehouse = warehouseFilter === 'all' || p.warehouse === warehouseFilter
      return matchesQuery && matchesStatus && matchesWarehouse
    })
  }, [items, query, statusFilter, warehouseFilter])

  const stockItems = items.filter((p) => p.productType === 'stock')
  const lowCount = stockItems.filter((p) => p.status !== 'in_stock').length
  const lowStockCount = stockItems.filter((p) => p.status === 'low_stock').length
  const outOfStockCount = stockItems.filter((p) => p.status === 'out_of_stock').length
  const inStockCount = stockItems.length - lowCount
  const availableUnits = stockItems.reduce((sum, p) => sum + p.qtyAvailable, 0)
  const stockHealthPercent = (count: number) => stockItems.length ? `${(count / stockItems.length) * 100}%` : '0%'
  const categorySummary = Array.from(new Set(items.map((item) => item.category))).map((category) => ({
    category,
    count: items.filter((item) => item.category === category).length,
  })).sort((a, b) => b.count - a.count).slice(0, 5)
  const warehouseSummary = warehouses.map((warehouse) => {
    const products = stockItems.filter((item) => item.warehouse === warehouse.code)
    return { ...warehouse, skuCount: products.length, available: products.reduce((sum, item) => sum + item.qtyAvailable, 0), attention: products.filter((item) => item.status !== 'in_stock').length }
  })
  const value = items.reduce((sum, p) => sum + p.unitCost * p.qtyOnHand, 0)

  async function addProduct() {
    const sku = form.sku.trim()
    const name = form.name.trim()
    if (!sku || !name) {
      setAlertMessage('SKU and name are required')
      return
    }
    if (!form.categoryId) {
      setAlertMessage('Select a category')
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
        categoryId: form.categoryId,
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

      <div className="stats-grid">
        <StatCard label="SKUs" value={items.length} />
        <StatCard label="Attention items" value={lowCount} meta="Low or out of stock" />
        <StatCard label="On-hand value" value={formatCurrencyPrecise(value)} />
        <StatCard label="Warehouses" value={warehouses.length} />
      </div>

      <section className="inventory-insights" aria-label="Inventory stock health">
        <button className={`inventory-insight inventory-insight-all${statusFilter === 'all' ? ' active' : ''}`} type="button" onClick={() => setStatusFilter('all')} aria-pressed={statusFilter === 'all'}>
          <span className="inventory-insight-icon"><PackageOpen size={19} /></span>
          <span className="inventory-insight-copy"><small>STOCK OVERVIEW</small><strong>All products</strong><span>Browse the complete catalog</span></span>
          <span className="inventory-insight-value">{items.length}<ArrowRight size={16} /></span>
        </button>
        <button className={`inventory-insight inventory-insight-low${statusFilter === 'low_stock' ? ' active' : ''}`} type="button" onClick={() => setStatusFilter('low_stock')} aria-pressed={statusFilter === 'low_stock'}>
          <span className="inventory-insight-icon"><AlertTriangle size={19} /></span>
          <span className="inventory-insight-copy"><small>REPLENISHMENT</small><strong>Low stock</strong><span>Items at or below reorder level</span></span>
          <span className="inventory-insight-value">{lowStockCount}<ArrowRight size={16} /></span>
        </button>
        <button className={`inventory-insight inventory-insight-out${statusFilter === 'out_of_stock' ? ' active' : ''}`} type="button" onClick={() => setStatusFilter('out_of_stock')} aria-pressed={statusFilter === 'out_of_stock'}>
          <span className="inventory-insight-icon"><CircleX size={19} /></span>
          <span className="inventory-insight-copy"><small>STOCK ALERT</small><strong>Out of stock</strong><span>Review items with no available stock</span></span>
          <span className="inventory-insight-value">{outOfStockCount}<ArrowRight size={16} /></span>
        </button>
      </section>

      <section className="inventory-overview" aria-label="Inventory overview">
        <div className="inventory-health-panel">
          <div className="inventory-overview-title"><div><span className="inventory-section-kicker">STOCK POSITION</span><h2>Inventory health</h2></div><span className="inventory-unit-total">{availableUnits.toLocaleString()} <small>available units</small></span></div>
          <div className="inventory-health-bar" aria-label={`${inStockCount} in stock, ${lowStockCount} low stock, ${outOfStockCount} out of stock`}>
            <span className="health-in-stock" style={{ width: stockHealthPercent(inStockCount) }} />
            <span className="health-low-stock" style={{ width: stockHealthPercent(lowStockCount) }} />
            <span className="health-out-stock" style={{ width: stockHealthPercent(outOfStockCount) }} />
          </div>
          <div className="inventory-health-legend">
            <span><i className="legend-in-stock" /> In stock <strong>{inStockCount}</strong></span>
            <span><i className="legend-low-stock" /> Low stock <strong>{lowStockCount}</strong></span>
            <span><i className="legend-out-stock" /> Out of stock <strong>{outOfStockCount}</strong></span>
          </div>
          <div className="inventory-category-list"><div className="inventory-subheading">Top product categories</div>
            {categorySummary.length ? categorySummary.map(({ category, count }) => <button type="button" key={category} onClick={() => { setQuery(category); setWarehouseFilter('all'); setStatusFilter('all') }}><span>{category}</span><span className="category-meter"><i style={{ width: `${(count / Math.max(...categorySummary.map((row) => row.count))) * 100}%` }} /></span><strong>{count}</strong></button>) : <p className="muted">Categories will appear when products are added.</p>}
          </div>
        </div>
        <div className="inventory-warehouse-panel">
          <div className="inventory-overview-title"><div><span className="inventory-section-kicker">STORAGE LOCATIONS</span><h2>Warehouse balances</h2></div><span className="inventory-warehouse-total">{warehouses.length} <small>locations</small></span></div>
          <div className="inventory-warehouse-list">
            {warehouseSummary.length ? warehouseSummary.map((warehouse) => <button type="button" key={warehouse.code} className={warehouseFilter === warehouse.code ? 'active' : ''} onClick={() => { setWarehouseFilter(warehouseFilter === warehouse.code ? 'all' : warehouse.code); setQuery('') }}><span className="warehouse-symbol"><PackageOpen size={17} /></span><span className="warehouse-name"><strong>{warehouse.name}</strong><small>{warehouse.code} · {warehouse.skuCount} SKUs</small></span><span className="warehouse-units"><strong>{warehouse.available.toLocaleString()}</strong><small>available</small></span></button>) : <p className="muted">No warehouses configured yet.</p>}
          </div>
        </div>
      </section>

      <section className="panel" style={{ marginBottom: '1rem' }}>
        <div className="inventory-billing-banner">
          <div className="inventory-billing-heading">
            <span className="inventory-billing-kicker">ACCOUNTS RECEIVABLE</span>
            <h2>Invoice & payments</h2>
            <p>Bill shipped orders and track customer balances from one workspace.</p>
          </div>
          {canManageBilling ? <button className="btn btn-primary" type="button" onClick={() => navigate('/invoices')}>Open billing <ArrowRight size={16} /></button> : <span className="inventory-billing-access">Finance access required</span>}
        </div>
        <div className="inventory-billing-features">
          <div><span className="inventory-billing-icon"><FileText size={18} /></span><span><strong>Create invoices</strong><small>Bill products and services to customers.</small></span></div>
          <div><span className="inventory-billing-icon"><CreditCard size={18} /></span><span><strong>Track payments</strong><small>Record payments and review open balances.</small></span></div>
        </div>
      </section>

      <section className="panel">
        <div className="inventory-catalog-heading"><div><h2>Product catalog</h2><span className="muted">Showing {filtered.length} of {items.length} products{warehouseFilter !== 'all' ? ` · ${warehouseFilter}` : ''}</span></div>{(statusFilter !== 'all' || warehouseFilter !== 'all' || query) && <button className="btn btn-secondary" type="button" onClick={() => { setStatusFilter('all'); setWarehouseFilter('all'); setQuery('') }}>Clear filters</button>}</div>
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
          <label className="field"><select aria-label="Filter by warehouse" value={warehouseFilter} onChange={(event) => setWarehouseFilter(event.target.value)}><option value="all">All warehouses</option>{warehouses.map((warehouse) => <option key={warehouse.code} value={warehouse.code}>{warehouse.name}</option>)}</select></label>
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
              {!filtered.length && <tr><td className="empty" colSpan={11}>{items.length ? 'No products match your search and stock filter.' : 'No products are available yet.'}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel" style={{ marginTop: '1rem' }}>
        <div className="panel-header"><h2>Recent stock movements</h2><span className="muted">Latest 100 posted transactions</span></div>
        <div className="table-wrap"><table className="data"><thead><tr><th>Date</th><th>SKU</th><th>Product</th><th>Warehouse</th><th>Movement</th><th>Quantity</th><th>Reference</th></tr></thead>
          <tbody>{transactions.map((row) => <tr key={row.id}><td>{formatIndiaDateTime(row.createdAt)}</td><td className="mono">{row.sku}</td><td>{row.productName}</td><td>{row.warehouse}</td><td>{row.type}</td><td>{row.quantity > 0 ? '+' : ''}{row.quantity}</td><td>{row.notes || row.referenceType || '—'}</td></tr>)}</tbody>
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
              value={form.categoryId}
              onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
            >
              <option value="">Select category</option>
              {categories.map((category) => <option key={category.id} value={category.id}>{category.name} ({category.code})</option>)}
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
