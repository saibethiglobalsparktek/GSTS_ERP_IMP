import { useEffect, useMemo, useState } from 'react'
import { Plus, Search } from 'lucide-react'
import { PageHeader } from '../components/ui/PageHeader'
import { StatCard } from '../components/ui/StatCard'
import { StatusBadge } from '../components/ui/StatusBadge'
import { Modal } from '../components/ui/Modal'
import { api } from '../api/client'
import { formatCurrencyPrecise } from '../utils/format'
import type { Product } from '../types'

export function Inventory() {
  const [items, setItems] = useState<Product[]>([])
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState({
    sku: '',
    name: '',
    category: 'Controllers',
    listPrice: '',
    unitCost: '',
    qtyOnHand: '',
    reorderPoint: '',
    warehouse: 'WH-WEST',
  })

  async function load() {
    try {
      setError(null)
      setItems(await api.getProducts())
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
      return matchesQuery && matchesStatus
    })
  }, [items, query, statusFilter])

  const lowCount = items.filter((p) => p.status !== 'in_stock' && p.productType === 'stock').length
  const value = items.reduce((sum, p) => sum + p.unitCost * p.qtyOnHand, 0)

  async function addProduct() {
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
      setItems((prev) => [created, ...prev])
      setOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create product')
    }
  }

  return (
    <div>
      <PageHeader
        title="Inventory"
        subtitle="Stock positions from MySQL — reorder points and warehouse balances."
        actions={
          <button className="btn btn-primary" type="button" onClick={() => setOpen(true)}>
            <Plus size={16} />
            Add product
          </button>
        }
      />

      {error ? <p style={{ color: 'var(--danger)' }}>{error}</p> : null}

      <div className="stats-grid">
        <StatCard label="SKUs" value={items.length} />
        <StatCard label="Attention items" value={lowCount} meta="Low or out of stock" />
        <StatCard label="On-hand value" value={formatCurrencyPrecise(value)} />
        <StatCard label="Warehouses" value={2} meta="WH-WEST · WH-CENTRAL" />
      </div>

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

      <Modal
        title="Add product"
        open={open}
        onClose={() => setOpen(false)}
        footer={
          <>
            <button className="btn btn-secondary" type="button" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button className="btn btn-primary" type="button" onClick={() => void addProduct()}>
              Save product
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
              <option>WH-WEST</option>
              <option>WH-CENTRAL</option>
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
      </Modal>
    </div>
  )
}
