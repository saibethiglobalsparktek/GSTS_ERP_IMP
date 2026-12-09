import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Plus, Search } from 'lucide-react'
import { PageHeader } from '../components/ui/PageHeader'
import { StatCard } from '../components/ui/StatCard'
import { StatusBadge } from '../components/ui/StatusBadge'
import { Modal } from '../components/ui/Modal'
import { api } from '../api/client'
import { formatCurrencyPrecise, formatDate } from '../utils/format'
import type { Customer, ServiceContract } from '../types'
import { dateInputValue } from '../utils/dateInput'
import { useAuth } from '../auth/AuthGate'

export function Contracts() {
  const { user } = useAuth()
  const canManage = user.role === 'admin' || user.role === 'service_manager'
  const [rows, setRows] = useState<ServiceContract[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('all')
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [modalError, setModalError] = useState<string | null>(null)
  const [actionId, setActionId] = useState<string | null>(null)
  const [form, setForm] = useState({
    customerId: '',
    name: '',
    contractType: 'maintenance',
    coverage: '8x5',
    startDate: dateInputValue(),
    endDate: dateInputValue(365),
    annualValue: '',
    slaResponseHours: '8',
    slaResolveHours: '48',
  })

  useEffect(() => {
    ;(async () => {
      try {
        const [contractRows, customerRows] = await Promise.all([
          api.getContracts(),
          api.getCustomers(),
        ])
        setRows(contractRows)
        setCustomers(customerRows)
        setForm((f) => ({ ...f, customerId: customerRows[0]?.id ?? '' }))
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load contracts')
      }
    })()
  }, [])

  const filtered = useMemo(() => {
    return rows.filter((c) => {
      const q = query.toLowerCase()
      const matchesQuery =
        !q ||
        c.contractNo.toLowerCase().includes(q) ||
        c.customerName.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q)
      const matchesStatus = status === 'all' || c.status === status
      return matchesQuery && matchesStatus
    })
  }, [rows, query, status])

  const activeValue = rows
    .filter((c) => c.status === 'active')
    .reduce((s, c) => s + c.annualValue, 0)

  async function createContract(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setModalError(null)
    try {
      const created = await api.createContract({
        ...form,
        annualValue: Number(form.annualValue || 0),
        slaResponseHours: Number(form.slaResponseHours || 8),
        slaResolveHours: Number(form.slaResolveHours || 48),
      })
      setRows((prev) => [created, ...prev])
      setOpen(false)
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Failed to create contract')
    } finally {
      setSaving(false)
    }
  }

  async function updateStatus(contract: ServiceContract, action: 'activate' | 'cancel') {
    setActionId(contract.id)
    setError(null)
    try {
      const updated = action === 'activate'
        ? await api.activateContract(contract.id)
        : await api.cancelContract(contract.id)
      setRows((current) => current.map((row) => row.id === updated.id ? updated : row))
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to ${action} contract`)
    } finally {
      setActionId(null)
    }
  }

  return (
    <div>
      <PageHeader
        title="Service contracts"
        subtitle="Manage customer coverage, service commitments, and renewal dates."
        actions={canManage ?
          <button className="btn btn-primary" type="button" onClick={() => { setModalError(null); setOpen(true) }}>
            <Plus size={16} />
            New contract
          </button>
        : undefined}
      />

      {error ? <p style={{ color: 'var(--danger)' }}>{error}</p> : null}

      <div className="stats-grid">
        <StatCard label="Contracts" value={rows.length} />
        <StatCard label="Active" value={rows.filter((c) => c.status === 'active').length} />
        <StatCard label="Active ARR" value={formatCurrencyPrecise(activeValue)} />
        <StatCard
          label="Expiring / expired"
          value={rows.filter((c) => c.status === 'expired' || new Date(`${c.endDate}T00:00:00`) < new Date(new Date().setHours(0, 0, 0, 0))).length}
        />
      </div>

      <section className="panel">
        <div className="toolbar">
          <label className="field">
            <Search size={15} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search contracts"
            />
          </label>
          <label className="field">
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="all">All statuses</option>
              <option value="draft">Draft</option>
              <option value="active">Active</option>
              <option value="expired">Expired</option>
              <option value="cancelled">Cancelled</option>
              <option value="renewed">Renewed</option>
            </select>
          </label>
        </div>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Contract</th>
                <th>Name</th>
                <th>Customer</th>
                <th>Type</th>
                <th>Coverage</th>
                <th>SLA (resp / resolve)</th>
                <th>Term</th>
                <th>Assets</th>
                <th>Annual value</th>
                <th>Status</th>
                {canManage && <th />}
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => (
                <tr key={c.id}>
                  <td className="mono">{c.contractNo}</td>
                  <td>{c.name}</td>
                  <td>{c.customerName}</td>
                  <td>{c.contractType}</td>
                  <td>{c.coverage}</td>
                  <td>
                    {c.slaResponseHours}h / {c.slaResolveHours}h
                  </td>
                  <td>
                    {formatDate(c.startDate)} → {formatDate(c.endDate)}
                  </td>
                  <td>{c.assetCount}</td>
                  <td>{formatCurrencyPrecise(c.annualValue)}</td>
                  <td>
                    <StatusBadge value={c.status} />
                  </td>
                  {canManage && <td>
                    {c.status === 'draft' && <button className="btn btn-secondary" type="button" disabled={actionId === c.id} onClick={() => void updateStatus(c, 'activate')}>{actionId === c.id ? 'Activating…' : 'Activate'}</button>}
                    {c.status === 'active' && <button className="btn btn-secondary" type="button" disabled={actionId === c.id} onClick={() => void updateStatus(c, 'cancel')}>{actionId === c.id ? 'Cancelling…' : 'Cancel'}</button>}
                  </td>}
                </tr>
              ))}
              {filtered.length === 0 && <tr><td colSpan={canManage ? 11 : 10} className="muted">{rows.length ? 'No contracts match the current filters.' : 'No service contracts yet.'}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      {canManage && <Modal
        title="New service contract"
        open={open}
        onClose={() => { if (!saving) setOpen(false) }}
        error={modalError}
        closeDisabled={saving}
        footer={
          <>
            <button className="btn btn-secondary" type="button" onClick={() => setOpen(false)} disabled={saving}>
              Cancel
            </button>
            <button className="btn btn-primary" type="submit" form="create-contract" disabled={saving || !form.customerId || !form.name.trim()}>
              {saving ? 'Saving…' : 'Save draft'}
            </button>
          </>
        }
      >
        <form id="create-contract" className="form-grid" onSubmit={(event) => void createContract(event)}>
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
            <label>Contract name</label>
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div className="form-row">
            <label>Type</label>
            <select
              value={form.contractType}
              onChange={(e) => setForm({ ...form, contractType: e.target.value })}
            >
              <option value="warranty">Warranty</option>
              <option value="maintenance">Maintenance</option>
              <option value="support">Support</option>
              <option value="sla">SLA</option>
            </select>
          </div>
          <div className="form-row">
            <label>Coverage</label>
            <select
              value={form.coverage}
              onChange={(e) => setForm({ ...form, coverage: e.target.value })}
            >
              <option value="8x5">8x5</option>
              <option value="24x7">24x7</option>
              <option value="next_business_day">Next business day</option>
            </select>
          </div>
          <div className="form-row">
            <label>Start date</label>
            <input
              type="date"
              value={form.startDate}
              onChange={(e) => setForm({ ...form, startDate: e.target.value })}
            />
          </div>
          <div className="form-row">
            <label>End date</label>
            <input
              type="date"
              value={form.endDate}
              onChange={(e) => setForm({ ...form, endDate: e.target.value })}
            />
          </div>
          <div className="form-row">
            <label>SLA response (hours)</label>
            <input
              type="number"
              value={form.slaResponseHours}
              onChange={(e) => setForm({ ...form, slaResponseHours: e.target.value })}
            />
          </div>
          <div className="form-row">
            <label>SLA resolve (hours)</label>
            <input
              type="number"
              value={form.slaResolveHours}
              onChange={(e) => setForm({ ...form, slaResolveHours: e.target.value })}
            />
          </div>
          <div className="form-row">
            <label>Annual value</label>
            <input
              type="number"
              value={form.annualValue}
              onChange={(e) => setForm({ ...form, annualValue: e.target.value })}
            />
          </div>
        </form>
      </Modal>}
    </div>
  )
}
