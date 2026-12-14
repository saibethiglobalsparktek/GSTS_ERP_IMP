import { useEffect, useMemo, useState } from 'react'
import { Plus, Search } from 'lucide-react'
import { PageHeader } from '../components/ui/PageHeader'
import { StatCard } from '../components/ui/StatCard'
import { StatusBadge } from '../components/ui/StatusBadge'
import { Modal } from '../components/ui/Modal'
import { api } from '../api/client'
import { formatCurrency } from '../utils/format'
import type { Customer } from '../types'
import { useAuth } from '../auth/AuthGate'
import { useToastMessage } from '../components/ui/ToastProvider'

export function Customers() {
  const { user } = useAuth()
  const canManageCustomers = user.role === 'admin' || user.role === 'sales'
  const [rows, setRows] = useState<Customer[]>([])
  const setError = useToastMessage('error')
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('all')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState({
    name: '',
    industry: '',
    email: '',
    phone: '',
    city: '',
    state: '',
    status: 'prospect' as Customer['status'],
    creditLimit: '50000',
    paymentTerms: 'Net 30',
    gstin: '',
    pan: '',
    stateCode: '',
    placeOfSupply: '',
    billingLine1: '',
    billingLine2: '',
    billingPostalCode: '',
    shippingLine1: '',
    shippingCity: '',
    shippingState: '',
    shippingPostalCode: '',
    billingContactName: '',
    billingContactEmail: '',
    billingContactPhone: '',
  })
  const emptyForm = () => ({
    name: '', industry: '', email: '', phone: '', city: '', state: '',
    status: 'prospect' as Customer['status'], creditLimit: '50000', paymentTerms: 'Net 30',
    gstin: '', pan: '', stateCode: '', placeOfSupply: '',
    billingLine1: '', billingLine2: '', billingPostalCode: '',
    shippingLine1: '', shippingCity: '', shippingState: '', shippingPostalCode: '',
    billingContactName: '', billingContactEmail: '', billingContactPhone: '',
  })

  useEffect(() => {
    ;(async () => {
      try {
        const data = await api.getCustomers()
        setRows(data)
        setSelectedId(data[0]?.id ?? null)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load customers')
      }
    })()
  }, [])

  const filtered = useMemo(() => {
    return rows.filter((c) => {
      const q = query.toLowerCase()
      const matchesQuery =
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.customerNo.toLowerCase().includes(q) ||
        c.industry.toLowerCase().includes(q)
      const matchesStatus = status === 'all' || c.status === status
      return matchesQuery && matchesStatus
    })
  }, [rows, query, status])

  const selected = rows.find((c) => c.id === selectedId) ?? filtered[0]

  async function addCustomer() {
    try {
      if (editing && selected) {
        const updated = await api.updateCustomer(selected.id, { ...form, creditLimit: Number(form.creditLimit) })
        setRows((prev) => prev.map((row) => row.id === updated.id ? updated : row))
      } else {
        const created = await api.createCustomer({ ...form, creditLimit: Number(form.creditLimit) })
        setRows((prev) => [created, ...prev])
        setSelectedId(created.id)
      }
      setOpen(false)
      setEditing(false)
      setForm(emptyForm())
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create customer')
    }
  }

  return (
    <div>
      <PageHeader
        title="Customers"
        subtitle="Manage customer profiles, account status, and commercial relationships."
        actions={canManageCustomers ?
          <button className="btn btn-primary" type="button" onClick={() => { setEditing(false); setForm(emptyForm()); setError(null); setOpen(true) }}>
            <Plus size={16} />
            Add customer
          </button>
        : undefined}
      />

      <div className="stats-grid">
        <StatCard label="Accounts" value={rows.length} />
        <StatCard label="Active" value={rows.filter((c) => c.status === 'active').length} />
        <StatCard label="Prospects" value={rows.filter((c) => c.status === 'prospect').length} />
        <StatCard
          label="Portfolio LTV"
          value={formatCurrency(rows.reduce((s, c) => s + c.lifetimeValue, 0))}
        />
      </div>

      <div className="grid-2">
        <section className="panel">
          <div className="toolbar">
            <label className="field">
              <Search size={15} />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search customers"
              />
            </label>
            <label className="field">
              <select value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="all">All statuses</option>
                <option value="active">Active</option>
                <option value="prospect">Prospect</option>
                <option value="inactive">Inactive</option>
              </select>
            </label>
          </div>
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Customer #</th>
                  <th>Name</th>
                  <th>Industry</th>
                  <th>Location</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((c) => (
                  <tr
                    key={c.id}
                    onClick={() => setSelectedId(c.id)}
                    style={{
                      cursor: 'pointer',
                      background: selected?.id === c.id ? 'rgba(216,239,233,0.45)' : undefined,
                    }}
                  >
                    <td className="mono">{c.customerNo}</td>
                    <td>{c.name}</td>
                    <td>{c.industry}</td>
                    <td>
                      {c.city}, {c.state}
                    </td>
                    <td>
                      <StatusBadge value={c.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="panel">
          <div className="panel-header">
            <h2>Account profile</h2>
            {selected ? <StatusBadge value={selected.status} /> : null}
            {canManageCustomers && selected && <button className="btn btn-secondary" type="button" onClick={() => {
              setForm({
                name: selected.name, industry: selected.industry, email: selected.email, phone: selected.phone,
                city: selected.city, state: selected.state, status: selected.status,
                creditLimit: String(selected.creditLimit), paymentTerms: selected.paymentTerms,
                gstin: selected.gstin || '', pan: selected.pan || '', stateCode: selected.stateCode || '',
                placeOfSupply: selected.placeOfSupply || '', billingLine1: selected.billingLine1 || '',
                billingLine2: selected.billingLine2 || '', billingPostalCode: selected.billingPostalCode || '',
                shippingLine1: selected.shippingLine1 || '', shippingCity: selected.shippingCity || '',
                shippingState: selected.shippingState || '', shippingPostalCode: selected.shippingPostalCode || '',
                billingContactName: selected.billingContactName || '', billingContactEmail: selected.billingContactEmail || '',
                billingContactPhone: selected.billingContactPhone || '',
              })
              setEditing(true); setOpen(true)
            }}>Edit account</button>}
          </div>
          {selected ? (
            <div className="stack" style={{ padding: '1rem 1.05rem' }}>
              <div>
                <div className="mono muted">{selected.customerNo}</div>
                <strong style={{ fontSize: '1.15rem' }}>{selected.name}</strong>
              </div>
              <div className="form-grid">
                <div><div className="muted">Industry</div><div>{selected.industry}</div></div>
                <div><div className="muted">Account manager</div><div>{selected.accountManager || '—'}</div></div>
                <div><div className="muted">Email</div><div>{selected.email}</div></div>
                <div><div className="muted">Phone</div><div>{selected.phone}</div></div>
                <div><div className="muted">GSTIN</div><div className="mono">{selected.gstin || '—'}</div></div>
                <div><div className="muted">PAN</div><div className="mono">{selected.pan || '—'}</div></div>
                <div><div className="muted">Place of supply</div><div>{selected.placeOfSupply || selected.stateCode || '—'}</div></div>
                <div><div className="muted">Billing contact</div><div>{selected.billingContactName || '—'}{selected.billingContactEmail ? ` · ${selected.billingContactEmail}` : ''}</div></div>
                <div><div className="muted">Bill-to</div><div>{selected.billingLine1 || selected.city || '—'}{selected.billingPostalCode ? `, ${selected.billingPostalCode}` : ''}</div></div>
                <div><div className="muted">Ship-to</div><div>{selected.shippingLine1 || selected.shippingCity || selected.city || '—'}</div></div>
                <div><div className="muted">Credit limit</div><div>{formatCurrency(selected.creditLimit)}</div></div>
                <div><div className="muted">Customer credit balance</div><div>{formatCurrency(selected.creditBalance || 0)}</div></div>
                <div><div className="muted">Accounts receivable</div><div>{formatCurrency(selected.accountsReceivable)}</div></div>
                <div><div className="muted">Unbilled open orders</div><div>{formatCurrency(selected.unbilledOrderValue)}</div></div>
                <div><div className="muted">Available credit</div><div>{formatCurrency(selected.availableCredit)}</div></div>
                <div><div className="muted">Payment terms</div><div>{selected.paymentTerms}</div></div>
                <div><div className="muted">Open orders</div><div>{selected.openOrders}</div></div>
                <div><div className="muted">Lifetime value</div><div>{formatCurrency(selected.lifetimeValue)}</div></div>
              </div>
            </div>
          ) : (
            <div className="empty">Select a customer.</div>
          )}
        </section>
      </div>

      {canManageCustomers && <Modal
        title={editing ? 'Edit customer' : 'Add customer'}
        open={open}
        onClose={() => setOpen(false)}
        footer={
          <>
            <button className="btn btn-secondary" type="button" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button className="btn btn-primary" type="button" onClick={() => void addCustomer()}>
              {editing ? 'Save changes' : 'Save customer'}
            </button>
          </>
        }
      >
        <div className="form-grid">
          <div className="form-row">
            <label>Name</label>
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div className="form-row">
            <label>Industry</label>
            <input
              value={form.industry}
              onChange={(e) => setForm({ ...form, industry: e.target.value })}
            />
          </div>
          <div className="form-row">
            <label>Email</label>
            <input
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </div>
          <div className="form-row">
            <label>Phone</label>
            <input
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
          </div>
          <div className="form-row">
            <label>City</label>
            <input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
          </div>
          <div className="form-row">
            <label>State</label>
            <input
              value={form.state}
              onChange={(e) => setForm({ ...form, state: e.target.value })}
            />
          </div>
          <div className="form-row"><label>Status</label><select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as Customer['status'] })}><option value="prospect">Prospect</option><option value="active">Active</option><option value="inactive">Inactive</option></select></div>
          <div className="form-row"><label>Credit limit</label><input type="number" min="0" value={form.creditLimit} onChange={(e) => setForm({ ...form, creditLimit: e.target.value })} /></div>
          <div className="form-row"><label>Payment terms</label><select value={form.paymentTerms} onChange={(e) => setForm({ ...form, paymentTerms: e.target.value })}><option>Due on receipt</option><option>Net 15</option><option>Net 30</option><option>Net 45</option><option>Net 60</option></select></div>
          <div className="form-row"><label>GSTIN</label><input value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value })} /></div>
          <div className="form-row"><label>PAN</label><input value={form.pan} onChange={(e) => setForm({ ...form, pan: e.target.value })} /></div>
          <div className="form-row"><label>State code</label><input value={form.stateCode} onChange={(e) => setForm({ ...form, stateCode: e.target.value, placeOfSupply: e.target.value || form.placeOfSupply })} placeholder="29" /></div>
          <div className="form-row"><label>Place of supply</label><input value={form.placeOfSupply} onChange={(e) => setForm({ ...form, placeOfSupply: e.target.value })} /></div>
          <div className="form-row"><label>Billing contact</label><input value={form.billingContactName} onChange={(e) => setForm({ ...form, billingContactName: e.target.value })} /></div>
          <div className="form-row"><label>Billing email</label><input value={form.billingContactEmail} onChange={(e) => setForm({ ...form, billingContactEmail: e.target.value })} /></div>
          <div className="form-row"><label>Billing phone</label><input value={form.billingContactPhone} onChange={(e) => setForm({ ...form, billingContactPhone: e.target.value })} /></div>
          <div className="form-row"><label>Billing address</label><input value={form.billingLine1} onChange={(e) => setForm({ ...form, billingLine1: e.target.value })} /></div>
          <div className="form-row"><label>Billing line 2</label><input value={form.billingLine2} onChange={(e) => setForm({ ...form, billingLine2: e.target.value })} /></div>
          <div className="form-row"><label>Billing postal code</label><input value={form.billingPostalCode} onChange={(e) => setForm({ ...form, billingPostalCode: e.target.value })} /></div>
          <div className="form-row"><label>Shipping address</label><input value={form.shippingLine1} onChange={(e) => setForm({ ...form, shippingLine1: e.target.value })} /></div>
          <div className="form-row"><label>Shipping city / state</label><input value={form.shippingCity} onChange={(e) => setForm({ ...form, shippingCity: e.target.value })} placeholder="City" /><input value={form.shippingState} onChange={(e) => setForm({ ...form, shippingState: e.target.value })} placeholder="State" /></div>
          <div className="form-row"><label>Shipping postal code</label><input value={form.shippingPostalCode} onChange={(e) => setForm({ ...form, shippingPostalCode: e.target.value })} /></div>
        </div>
      </Modal>}
    </div>
  )
}
