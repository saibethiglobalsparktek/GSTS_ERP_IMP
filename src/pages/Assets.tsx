import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Plus, Search } from 'lucide-react'
import { PageHeader } from '../components/ui/PageHeader'
import { StatCard } from '../components/ui/StatCard'
import { StatusBadge } from '../components/ui/StatusBadge'
import { Modal } from '../components/ui/Modal'
import { api } from '../api/client'
import { formatDate } from '../utils/format'
import type { Asset, Customer, Product } from '../types'
import { useAuth } from '../auth/AuthGate'

export function Assets() {
  const { user } = useAuth()
  const canManage = user.role === 'admin' || user.role === 'service_manager'
  const [rows, setRows] = useState<Asset[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [error, setError] = useState<string | null>(null)
  const [modalError, setModalError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [health, setHealth] = useState('all')
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({
    customerId: '',
    name: '',
    productName: '',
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
        const stockProducts = productRows.filter((product) => product.productType !== 'service')
        setRows(assetRows)
        setCustomers(customerRows)
        setProducts(stockProducts)
        setForm((f) => ({
          ...f,
          customerId: customerRows[0]?.id ?? '',
          productName: stockProducts[0]?.name ?? '',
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

  async function addAsset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    setSaving(true)
    setModalError(null)
    try {
      const created = await api.createAsset(form)
      setRows((prev) => [created, ...prev])
      setOpen(false)
      setError(null)
      setForm((current) => ({ ...current, name: '', serialNumber: '', location: '' }))
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Failed to register asset')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div>
      <PageHeader
        title="Assets & installed base"
        subtitle="Track serialized equipment installed at customer sites."
        actions={canManage ?
          <button className="btn btn-primary" type="button" onClick={() => { setModalError(null); setOpen(true) }}>
            <Plus size={16} />
            Register asset
          </button>
        : undefined}
      />

      {error ? <p style={{ color: 'var(--danger)' }}>{error}</p> : null}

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
              {filtered.length === 0 && <tr><td colSpan={11} className="muted">{rows.length ? 'No assets match the current filters.' : 'No installed assets yet.'}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      {canManage && <Modal
        title="Register installed asset"
        open={open}
        onClose={() => { if (!saving) setOpen(false) }}
        error={modalError}
        closeDisabled={saving}
        footer={
          <>
            <button className="btn btn-secondary" type="button" onClick={() => setOpen(false)} disabled={saving}>
              Cancel
            </button>
            <button className="btn btn-primary" type="submit" form="register-asset" disabled={saving || !form.customerId || !form.productName || !form.name.trim() || !form.serialNumber.trim()}>
              {saving ? 'Saving…' : 'Save asset'}
            </button>
          </>
        }
      >
        <form id="register-asset" className="form-grid" onSubmit={(event) => void addAsset(event)}>
          <div className="form-row">
            <label>Customer</label>
            <select
              required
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
              required
              value={form.productName}
              onChange={(e) => setForm({ ...form, productName: e.target.value })}
            >
              <option value="" disabled>Select product</option>
              {products.map((product) => <option key={product.id} value={product.name}>{product.sku} — {product.name}</option>)}
            </select>
            {products.length === 0 && <small>No stock products are available.</small>}
          </div>
          <div className="form-row">
            <label>Asset name</label>
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div className="form-row">
            <label>Serial number</label>
            <input
              required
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
        </form>
      </Modal>}
    </div>
  )
}
