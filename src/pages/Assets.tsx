import { useEffect, useMemo, useState } from 'react'
import { Plus, Search } from 'lucide-react'
import { PageHeader } from '../components/ui/PageHeader'
import { StatCard } from '../components/ui/StatCard'
import { StatusBadge } from '../components/ui/StatusBadge'
import { Modal } from '../components/ui/Modal'
import { api } from '../api/client'
import { formatDate } from '../utils/format'
import type { Asset, Customer, Product } from '../types'
import { useAuth } from '../auth/AuthGate'
import { useToastMessage } from '../components/ui/ToastProvider'
import { useAgentCreateRequest } from '../hooks/useAgentCreateRequest'

export function Assets() {
  const { user } = useAuth()
  const canManage = user.role === 'admin' || user.role === 'field_tech'
  const [rows, setRows] = useState<Asset[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const setError = useToastMessage('error')
  const [query, setQuery] = useState('')
  const [health, setHealth] = useState('all')
  const [open, setOpen] = useState(false)
  useAgentCreateRequest('assets', () => setOpen(true))
  const [form, setForm] = useState({
    customerId: '',
    productId: '',
    name: '',
    serialNumber: '',
    location: '',
  })

  useEffect(() => {
    ;(async () => {
      try {
        const [assetRows, customerRows, productRows] = await Promise.all([
          api.getAssets(),
          api.getCustomers(),
          api.getProducts(),
        ])
        const assetProducts = productRows.filter((product) => product.productType !== 'service')
        setRows(assetRows)
        setCustomers(customerRows)
        setProducts(assetProducts)
        setForm((f) => ({
          ...f,
          customerId: customerRows[0]?.id ?? '',
          productId: assetProducts[0]?.id ?? '',
        }))
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load assets')
      }
    })()
  }, [])

  const filtered = useMemo(() => {
    return rows.filter((a) => {
      const q = query.toLowerCase()
      const matchesQuery =
        !q ||
        a.assetTag.toLowerCase().includes(q) ||
        a.name.toLowerCase().includes(q) ||
        a.customerName.toLowerCase().includes(q) ||
        a.serialNumber.toLowerCase().includes(q)
      const matchesHealth = health === 'all' || a.healthStatus === health
      return matchesQuery && matchesHealth
    })
  }, [rows, query, health])

  async function addAsset() {
    try {
      const selectedProduct = products.find((product) => product.id === form.productId)
      if (!selectedProduct || !form.customerId) {
        setError('Customer and product are required')
        return
      }
      const created = await api.createAsset({
        ...form,
        productName: selectedProduct.name,
      })
      setRows((prev) => [created, ...prev])
      setOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to register asset')
    }
  }

  return (
    <div>
      <PageHeader
        title="Assets & installed base"
        subtitle="Track serialized equipment installed at customer sites."
        actions={canManage ?
          <button className="btn btn-primary" type="button" onClick={() => setOpen(true)}>
            <Plus size={16} />
            Register asset
          </button>
        : undefined}
      />

      <div className="stats-grid">
        <StatCard label="Installed assets" value={rows.length} />
        <StatCard label="Healthy" value={rows.filter((a) => a.healthStatus === 'healthy').length} />
        <StatCard label="Warning" value={rows.filter((a) => a.healthStatus === 'warning').length} />
        <StatCard
          label="Critical / repair"
          value={
            rows.filter((a) => a.healthStatus === 'critical' || a.status === 'under_repair').length
          }
        />
      </div>

      <section className="panel">
        <div className="toolbar">
          <label className="field">
            <Search size={15} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search asset tag, serial, customer"
            />
          </label>
          <label className="field">
            <select value={health} onChange={(e) => setHealth(e.target.value)}>
              <option value="all">All health</option>
              <option value="healthy">Healthy</option>
              <option value="warning">Warning</option>
              <option value="critical">Critical</option>
            </select>
          </label>
        </div>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Asset tag</th>
                <th>Name</th>
                <th>Serial</th>
                <th>Product</th>
                <th>Customer</th>
                <th>Location</th>
                <th>Installed</th>
                <th>Warranty end</th>
                <th>Contract</th>
                <th>Status</th>
                <th>Health</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((a) => (
                <tr key={a.id}>
                  <td className="mono">{a.assetTag}</td>
                  <td>{a.name}</td>
                  <td className="mono">{a.serialNumber}</td>
                  <td>{a.productName}</td>
                  <td>{a.customerName}</td>
                  <td>{a.location}</td>
                  <td>{formatDate(a.installDate)}</td>
                  <td>{formatDate(a.warrantyEnd)}</td>
                  <td className="mono">{a.contractNo ?? '—'}</td>
                  <td>
                    <StatusBadge value={a.status} />
                  </td>
                  <td>
                    <StatusBadge value={a.healthStatus} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {canManage && <Modal
        title="Register installed asset"
        open={open}
        onClose={() => setOpen(false)}
        footer={
          <>
            <button className="btn btn-secondary" type="button" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button className="btn btn-primary" type="button" disabled={!products.length} onClick={() => void addAsset()}>
              Save asset
            </button>
          </>
        }
      >
        <div className="form-grid">
          <div className="form-row">
            <label>Customer</label>
            <select
              value={form.customerId}
              onChange={(e) => setForm({ ...form, customerId: e.target.value })}
            >
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="form-row">
            <label>Product</label>
            <select
              value={form.productId}
              onChange={(e) => setForm({ ...form, productId: e.target.value })}
            >
              <option value="" disabled>Select a product</option>
              {products.map((product) => (
                <option key={product.id} value={product.id}>
                  {product.sku} — {product.name}
                </option>
              ))}
            </select>
            {!products.length && <small className="muted">Create a product in Inventory before registering an asset.</small>}
          </div>
          <div className="form-row">
            <label>Asset name</label>
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div className="form-row">
            <label>Serial number</label>
            <input
              value={form.serialNumber}
              onChange={(e) => setForm({ ...form, serialNumber: e.target.value })}
            />
          </div>
          <div className="form-row">
            <label>Location</label>
            <input
              value={form.location}
              onChange={(e) => setForm({ ...form, location: e.target.value })}
            />
          </div>
        </div>
      </Modal>}
    </div>
  )
}
