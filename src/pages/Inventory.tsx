import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Boxes,
  PackagePlus,
  Plus,
  Search,
  SlidersHorizontal,
  Warehouse as WarehouseIcon,
} from 'lucide-react'
import { PageHeader } from '../components/ui/PageHeader'
import { StatusBadge } from '../components/ui/StatusBadge'
import { Modal } from '../components/ui/Modal'
import { api } from '../api/client'
import { formatCurrencyPrecise, formatDateTime } from '../utils/format'
import type { InventoryTransaction, Product, Warehouse } from '../types'
import { useAuth } from '../auth/AuthGate'

const STATUS_FILTERS = [
  { value: 'all', label: 'All items' },
  { value: 'in_stock', label: 'In stock' },
  { value: 'low_stock', label: 'Low stock' },
  { value: 'out_of_stock', label: 'Out of stock' },
] as const

function stockFillPercent(product: Product) {
  if (product.productType === 'service') return 100
  const target = Math.max(product.reorderPoint * 2, product.qtyOnHand, 1)
  return Math.max(0, Math.min(100, Math.round((product.qtyAvailable / target) * 100)))
}

function movementLabel(type: string) {
  return type.replaceAll('_', ' ')
}

export function Inventory() {
  const { user } = useAuth()
  const canManageStock = user.role === 'admin' || user.role === 'inventory'
  const [items, setItems] = useState<Product[]>([])
  const [transactions, setTransactions] = useState<InventoryTransaction[]>([])
  const [warehouses, setWarehouses] = useState<Warehouse[]>([])
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [adjustmentOpen, setAdjustmentOpen] = useState(false)
  const [savingProduct, setSavingProduct] = useState(false)
  const [savingAdjustment, setSavingAdjustment] = useState(false)
  const [productError, setProductError] = useState<string | null>(null)
  const [adjustmentError, setAdjustmentError] = useState<string | null>(null)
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
      const [products, movements, warehouseRows] = await Promise.all([
        api.getProducts(),
        api.getInventoryTransactions(),
        api.getWarehouses(),
      ])
      setItems(products)
      setTransactions(movements)
      setWarehouses(warehouseRows)
      setForm((current) => ({ ...current, warehouse: current.warehouse || warehouseRows[0]?.code || '' }))
      setAdjustment((current) => ({
        ...current,
        productId: current.productId || products.find((product) => product.productType !== 'service')?.id || '',
      }))
      setSelectedId((current) => current && products.some((product) => product.id === current)
        ? current
        : products[0]?.id ?? null)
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
        p.category.toLowerCase().includes(q) ||
        p.warehouse.toLowerCase().includes(q)
      const matchesStatus = statusFilter === 'all' || p.status === statusFilter
      return matchesQuery && matchesStatus
    })
  }, [items, query, statusFilter])

  useEffect(() => {
    if (!filtered.length) {
      setSelectedId(null)
      return
    }
    if (!selectedId || !filtered.some((item) => item.id === selectedId)) {
      setSelectedId(filtered[0].id)
    }
  }, [filtered, selectedId])

  const selected = filtered.find((item) => item.id === selectedId) ?? null
  const selectedMovements = useMemo(
    () => transactions.filter((row) => !selected || row.sku === selected.sku).slice(0, 8),
    [transactions, selected],
  )
  const lowCount = items.filter((p) => p.status !== 'in_stock' && p.productType === 'stock').length
  const value = items.reduce((sum, p) => sum + p.unitCost * p.qtyOnHand, 0)
  const stockItems = items.filter((item) => item.productType !== 'service')

  async function addProduct(event: FormEvent) {
    event.preventDefault()
    if (savingProduct) return
    setSavingProduct(true)
    setProductError(null)
    try {
      const created = await api.createProduct({
        sku: form.sku,
        name: form.name,
        category: form.category,
        listPrice: Number(form.listPrice || 0),
        unitCost: Number(form.unitCost || 0),
        qtyOnHand: Number(form.qtyOnHand || 0),
        reorderPoint: Number(form.reorderPoint || 0),
        warehouse: form.warehouse,
      })
      setOpen(false)
      setForm((current) => ({
        ...current,
        sku: '',
        name: '',
        listPrice: '',
        unitCost: '',
        qtyOnHand: '',
        reorderPoint: '',
      }))
      await load()
      setSelectedId(created.id)
    } catch (err) {
      setProductError(err instanceof Error ? err.message : 'Failed to create product')
    } finally {
      setSavingProduct(false)
    }
  }

  async function adjustStock(event: FormEvent) {
    event.preventDefault()
    if (savingAdjustment) return
    setSavingAdjustment(true)
    setAdjustmentError(null)
    try {
      await api.adjustInventory(adjustment)
      setAdjustmentOpen(false)
      setAdjustment((current) => ({ ...current, quantity: '1', reason: '' }))
      await load()
    } catch (err) {
      setAdjustmentError(err instanceof Error ? err.message : 'Failed to record stock adjustment')
    } finally {
      setSavingAdjustment(false)
    }
  }

  function openAdjustment(productId?: string) {
    setAdjustmentError(null)
    setAdjustment((current) => ({
      ...current,
      productId: productId || current.productId || stockItems[0]?.id || '',
      quantity: '1',
      reason: '',
      direction: 'increase',
    }))
    setAdjustmentOpen(true)
  }

  return (
    <div className="inventory-page">
      <PageHeader
        title="Inventory"
        subtitle="Track on-hand balances, replenishment risk, and recent warehouse movements."
        actions={canManageStock ? (
          <>
            <button className="btn btn-secondary" type="button" onClick={() => openAdjustment()}>
              <SlidersHorizontal size={16} />
              Adjust stock
            </button>
            <button className="btn btn-primary" type="button" onClick={() => { setProductError(null); setOpen(true) }}>
              <Plus size={16} />
              Add product
            </button>
          </>
        ) : undefined}
      />

      {error ? <p className="inventory-banner inventory-banner-error" role="alert">{error}</p> : null}

      <div className="inventory-stats">
        <article className="inventory-stat">
          <div className="inventory-stat-icon"><Boxes size={18} /></div>
          <div>
            <div className="label">SKUs</div>
            <div className="value">{items.length}</div>
            <div className="meta">{stockItems.length} stocked · {items.length - stockItems.length} service</div>
          </div>
        </article>
        <article className={`inventory-stat ${lowCount ? 'is-warn' : ''}`}>
          <div className="inventory-stat-icon"><AlertTriangle size={18} /></div>
          <div>
            <div className="label">Needs attention</div>
            <div className="value">{lowCount}</div>
            <div className="meta">Low or out of stock</div>
          </div>
        </article>
        <article className="inventory-stat">
          <div className="inventory-stat-icon"><PackagePlus size={18} /></div>
          <div>
            <div className="label">On-hand value</div>
            <div className="value">{formatCurrencyPrecise(value)}</div>
            <div className="meta">At unit cost</div>
          </div>
        </article>
        <article className="inventory-stat">
          <div className="inventory-stat-icon"><WarehouseIcon size={18} /></div>
          <div>
            <div className="label">Warehouses</div>
            <div className="value">{warehouses.length}</div>
            <div className="meta">{warehouses.map((warehouse) => warehouse.code).join(' · ') || 'None configured'}</div>
          </div>
        </article>
      </div>

      <div className="inventory-layout">
        <section className="panel inventory-catalog">
          <div className="inventory-toolbar">
            <label className="field inventory-search">
              <Search size={15} />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search SKU, name, category, warehouse"
                aria-label="Search inventory"
              />
            </label>
            <div className="inventory-chips" role="tablist" aria-label="Stock status filter">
              {STATUS_FILTERS.map((filter) => (
                <button
                  key={filter.value}
                  type="button"
                  role="tab"
                  aria-selected={statusFilter === filter.value}
                  className={`inventory-chip ${statusFilter === filter.value ? 'is-active' : ''}`}
                  onClick={() => setStatusFilter(filter.value)}
                >
                  {filter.label}
                  <span>
                    {filter.value === 'all'
                      ? items.length
                      : items.filter((item) => item.status === filter.value).length}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="table-wrap">
            <table className="data inventory-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Availability</th>
                  <th>On hand</th>
                  <th>Reserved</th>
                  <th>Available</th>
                  <th>Reorder</th>
                  <th>Price</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((product) => {
                  const fill = stockFillPercent(product)
                  const tone = product.status === 'out_of_stock'
                    ? 'danger'
                    : product.status === 'low_stock'
                      ? 'warn'
                      : 'ok'
                  return (
                    <tr
                      key={product.id}
                      className={selected?.id === product.id ? 'is-selected' : undefined}
                      onClick={() => setSelectedId(product.id)}
                    >
                      <td>
                        <div className="inventory-product-cell">
                          <strong>{product.name}</strong>
                          <span className="mono">{product.sku}</span>
                          <span className="inventory-product-meta">
                            {product.category} · {product.productType} · {product.warehouse}
                          </span>
                        </div>
                      </td>
                      <td>
                        <div className="inventory-meter" aria-hidden="true">
                          <div className={`inventory-meter-fill tone-${tone}`} style={{ width: `${fill}%` }} />
                        </div>
                      </td>
                      <td>{product.qtyOnHand}</td>
                      <td>{product.qtyReserved}</td>
                      <td><strong>{product.qtyAvailable}</strong></td>
                      <td>{product.reorderPoint}</td>
                      <td>{formatCurrencyPrecise(product.listPrice)}</td>
                      <td><StatusBadge value={product.status} /></td>
                    </tr>
                  )
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={8}>
                      <div className="inventory-empty">
                        <Boxes size={28} />
                        <strong>{items.length ? 'No products match these filters' : 'No products yet'}</strong>
                        <p>{items.length ? 'Try another status chip or clear the search.' : 'Add your first SKU to start tracking stock.'}</p>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <aside className="inventory-side">
          <section className="panel inventory-detail">
            {selected ? (
              <>
                <div className="panel-header">
                  <div>
                    <h2>{selected.name}</h2>
                    <p className="muted mono">{selected.sku}</p>
                  </div>
                  <StatusBadge value={selected.status} />
                </div>
                <div className="inventory-detail-body">
                  <div className="inventory-detail-grid">
                    <div>
                      <span className="muted">Available</span>
                      <strong>{selected.qtyAvailable}</strong>
                    </div>
                    <div>
                      <span className="muted">On hand</span>
                      <strong>{selected.qtyOnHand}</strong>
                    </div>
                    <div>
                      <span className="muted">Reserved</span>
                      <strong>{selected.qtyReserved}</strong>
                    </div>
                    <div>
                      <span className="muted">Reorder at</span>
                      <strong>{selected.reorderPoint}</strong>
                    </div>
                  </div>
                  <div className="inventory-detail-facts">
                    <div><span className="muted">Warehouse</span><span className="mono">{selected.warehouse}</span></div>
                    <div><span className="muted">Category</span><span>{selected.category}</span></div>
                    <div><span className="muted">Type</span><span>{selected.productType}</span></div>
                    <div><span className="muted">Unit cost</span><span>{formatCurrencyPrecise(selected.unitCost)}</span></div>
                    <div><span className="muted">List price</span><span>{formatCurrencyPrecise(selected.listPrice)}</span></div>
                    <div><span className="muted">Line value</span><span>{formatCurrencyPrecise(selected.unitCost * selected.qtyOnHand)}</span></div>
                  </div>
                  {canManageStock && selected.productType !== 'service' ? (
                    <button className="btn btn-secondary" type="button" onClick={() => openAdjustment(selected.id)}>
                      <SlidersHorizontal size={15} />
                      Adjust this SKU
                    </button>
                  ) : null}
                </div>
              </>
            ) : (
              <div className="inventory-empty">
                <Boxes size={28} />
                <strong>Select a product</strong>
                <p>Choose a row to review balances and recent movements.</p>
              </div>
            )}
          </section>

          <section className="panel inventory-movements">
            <div className="panel-header">
              <div>
                <h2>Recent movements</h2>
                <p className="muted">{selected ? `Filtered to ${selected.sku}` : 'Latest warehouse activity'}</p>
              </div>
            </div>
            {selectedMovements.length === 0 ? (
              <div className="inventory-empty compact">
                <strong>No movements yet</strong>
                <p>Receipts, adjustments, and issues will appear here.</p>
              </div>
            ) : (
              <ul className="inventory-movement-list">
                {selectedMovements.map((row) => {
                  const inbound = row.quantity > 0
                  return (
                    <li key={row.id}>
                      <div className={`inventory-movement-icon ${inbound ? 'in' : 'out'}`}>
                        {inbound ? <ArrowDownLeft size={15} /> : <ArrowUpRight size={15} />}
                      </div>
                      <div className="inventory-movement-copy">
                        <strong>{row.productName}</strong>
                        <span className="muted">
                          {formatDateTime(row.createdAt)} · {row.warehouse} · {movementLabel(row.type)}
                        </span>
                        <span className="muted">{row.notes || row.referenceType || 'Manual / system posting'}</span>
                      </div>
                      <div className={`inventory-movement-qty ${inbound ? 'in' : 'out'}`}>
                        {inbound ? '+' : ''}{row.quantity}
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </aside>
      </div>

      {canManageStock && (
        <Modal
          title="Add product"
          open={open}
          onClose={() => { if (!savingProduct) setOpen(false) }}
          error={productError}
          closeDisabled={savingProduct}
          footer={
            <>
              <button className="btn btn-secondary" type="button" onClick={() => setOpen(false)} disabled={savingProduct}>
                Cancel
              </button>
              <button
                className="btn btn-primary"
                type="submit"
                form="inventory-add-product"
                disabled={savingProduct || !form.sku.trim() || !form.name.trim() || !form.warehouse}
              >
                {savingProduct ? 'Saving…' : 'Save product'}
              </button>
            </>
          }
        >
          <form id="inventory-add-product" className="form-grid" onSubmit={(event) => void addProduct(event)}>
            <div className="form-row">
              <label htmlFor="inventory-sku">SKU</label>
              <input id="inventory-sku" required value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} placeholder="e.g. CTRL-500" />
            </div>
            <div className="form-row">
              <label htmlFor="inventory-name">Name</label>
              <input id="inventory-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Product display name" />
            </div>
            <div className="form-row">
              <label htmlFor="inventory-category">Category</label>
              <select id="inventory-category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                <option>Controllers</option>
                <option>Sensors</option>
                <option>Spare Parts</option>
                <option>Services</option>
              </select>
            </div>
            <div className="form-row">
              <label htmlFor="inventory-warehouse">Warehouse</label>
              <select id="inventory-warehouse" required value={form.warehouse} onChange={(e) => setForm({ ...form, warehouse: e.target.value })}>
                {warehouses.map((warehouse) => (
                  <option key={warehouse.code} value={warehouse.code}>
                    {warehouse.code} — {warehouse.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-row">
              <label htmlFor="inventory-cost">Unit cost</label>
              <input id="inventory-cost" type="number" min="0" step="0.01" value={form.unitCost} onChange={(e) => setForm({ ...form, unitCost: e.target.value })} />
            </div>
            <div className="form-row">
              <label htmlFor="inventory-price">List price</label>
              <input id="inventory-price" type="number" min="0" step="0.01" value={form.listPrice} onChange={(e) => setForm({ ...form, listPrice: e.target.value })} />
            </div>
            <div className="form-row">
              <label htmlFor="inventory-qty">Opening qty</label>
              <input id="inventory-qty" type="number" min="0" step="0.001" value={form.qtyOnHand} onChange={(e) => setForm({ ...form, qtyOnHand: e.target.value })} />
            </div>
            <div className="form-row">
              <label htmlFor="inventory-reorder">Reorder point</label>
              <input id="inventory-reorder" type="number" min="0" step="0.001" value={form.reorderPoint} onChange={(e) => setForm({ ...form, reorderPoint: e.target.value })} />
            </div>
          </form>
        </Modal>
      )}

      {canManageStock && (
        <Modal
          title="Stock adjustment"
          open={adjustmentOpen}
          onClose={() => { if (!savingAdjustment) setAdjustmentOpen(false) }}
          error={adjustmentError}
          closeDisabled={savingAdjustment}
          footer={
            <>
              <button className="btn btn-secondary" type="button" onClick={() => setAdjustmentOpen(false)} disabled={savingAdjustment}>
                Cancel
              </button>
              <button
                className="btn btn-primary"
                type="submit"
                form="inventory-adjust-stock"
                disabled={savingAdjustment || !adjustment.productId || Number(adjustment.quantity) <= 0}
              >
                {savingAdjustment ? 'Posting…' : 'Post adjustment'}
              </button>
            </>
          }
        >
          <form id="inventory-adjust-stock" className="form-grid" onSubmit={(event) => void adjustStock(event)}>
            <div className="form-row" style={{ gridColumn: '1 / -1' }}>
              <label htmlFor="inventory-adjust-product">Product</label>
              <select
                id="inventory-adjust-product"
                required
                value={adjustment.productId}
                onChange={(event) => setAdjustment({ ...adjustment, productId: event.target.value })}
              >
                {stockItems.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.sku} — {item.name} ({item.qtyAvailable} available)
                  </option>
                ))}
              </select>
            </div>
            <div className="form-row">
              <label htmlFor="inventory-adjust-direction">Movement</label>
              <select
                id="inventory-adjust-direction"
                value={adjustment.direction}
                onChange={(event) => setAdjustment({ ...adjustment, direction: event.target.value })}
              >
                <option value="increase">Increase</option>
                <option value="decrease">Decrease</option>
              </select>
            </div>
            <div className="form-row">
              <label htmlFor="inventory-adjust-qty">Quantity</label>
              <input
                id="inventory-adjust-qty"
                type="number"
                min="0.001"
                step="0.001"
                required
                value={adjustment.quantity}
                onChange={(event) => setAdjustment({ ...adjustment, quantity: event.target.value })}
              />
            </div>
            <div className="form-row" style={{ gridColumn: '1 / -1' }}>
              <label htmlFor="inventory-adjust-reason">Reason</label>
              <input
                id="inventory-adjust-reason"
                value={adjustment.reason}
                onChange={(event) => setAdjustment({ ...adjustment, reason: event.target.value })}
                placeholder="Count correction, damage, transfer, etc."
              />
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
