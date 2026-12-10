import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, FileText, Plus, Search } from 'lucide-react'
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
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [busyAction, setBusyAction] = useState<{ id: string; action: 'activate' | 'cancel' } | null>(null)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('all')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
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
        setSelectedId((current) => current && contractRows.some((contract) => contract.id === current)
          ? current
          : contractRows[0]?.id ?? null)
        setForm((f) => ({ ...f, customerId: customerRows[0]?.id ?? '' }))
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load contracts')
      } finally {
        setLoading(false)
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

  const selected = rows.find((contract) => contract.id === selectedId) ?? filtered[0]
  const selectedCustomer = customers.find((customer) => customer.id === selected?.customerId)
  const activeValue = rows
    .filter((c) => c.status === 'active')
    .reduce((s, c) => s + c.annualValue, 0)

  async function createContract() {
    if (saving) return
    if (!form.customerId || !form.name.trim()) {
      setError('Choose a customer and enter a contract name.')
      return
    }
    if (form.endDate < form.startDate) {
      setError('The end date must be on or after the start date.')
      return
    }
    setSaving(true)
    setError(null)
    setNotice('')
    try {
      const created = await api.createContract({
        ...form,
        name: form.name.trim(),
        annualValue: Number(form.annualValue || 0),
        slaResponseHours: Number(form.slaResponseHours || 8),
        slaResolveHours: Number(form.slaResolveHours || 48),
      })
      setRows((prev) => [created, ...prev])
      setSelectedId(created.id)
      setOpen(false)
      setNotice(`Draft ${created.contractNo} created.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create contract')
    } finally {
      setSaving(false)
    }
  }

  async function changeContractStatus(contract: ServiceContract, action: 'activate' | 'cancel') {
    setBusyAction({ id: contract.id, action })
    setError(null)
    setNotice('')
    try {
      const updated = action === 'activate'
        ? await api.activateContract(contract.id)
        : await api.cancelContract(contract.id)
      setRows((prev) => prev.map((row) => row.id === updated.id ? updated : row))
      setNotice(`Contract ${updated.contractNo} ${action === 'activate' ? 'activated' : 'cancelled'}.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to ${action} contract`)
    } finally {
      setBusyAction(null)
    }
  }

  return (
    <div>
      <PageHeader
        title="Service contracts"
        subtitle="Manage customer coverage, service commitments, and renewal dates."
        actions={canManage ? (
          <button className="btn btn-primary" type="button" onClick={() => { setError(null); setOpen(true) }}>
            <Plus size={16} />
            New contract
          </button>
        ) : undefined}
      />

      <section className="crm-pipeline-banner" aria-label="Service contract lifecycle">
        <div className="crm-banner-intro">
          <span className="crm-banner-icon"><FileText size={18} /></span>
          <span><strong>Customer coverage · Service contracts</strong><small>Track commitments from draft through active coverage and renewal.</small></span>
        </div>
        <div className="crm-pipeline" aria-label="Draft, active coverage, renewal or expiry">
          <span>Draft</span><ArrowRight size={14} /><span>Active coverage</span><ArrowRight size={14} /><span className="crm-outcomes">Renew / expire</span>
        </div>
      </section>

      {error && !open ? <div className="workflow-error" role="alert">{error}</div> : null}
      {notice ? <div className="workflow-notice" role="status">{notice}</div> : null}

      <div className="stats-grid">
        <StatCard label="Contracts" value={rows.length} />
        <StatCard label="Active" value={rows.filter((c) => c.status === 'active').length} />
        <StatCard label="Active ARR" value={formatCurrencyPrecise(activeValue)} />
        <StatCard
          label="Expiring / expired"
          value={rows.filter((c) => c.status === 'expired' || new Date(`${c.endDate}T00:00:00`) < new Date(new Date().setHours(0, 0, 0, 0))).length}
        />
      </div>

      <div className="grid-2 contract-workspace">
        <section className="panel">
          <div className="toolbar lead-toolbar">
            <label className="field">
              <Search size={15} />
              <input aria-label="Search contracts" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search contracts or customers" />
            </label>
            <select aria-label="Filter contracts by status" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="all">All statuses</option>
              <option value="draft">Draft</option>
              <option value="active">Active</option>
              <option value="expired">Expired</option>
              <option value="renewed">Renewed</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>Contract</th><th>Customer</th><th>Term end</th><th>Annual value</th><th>Status</th></tr></thead>
              <tbody>
                {filtered.map((contract) => (
                  <tr
                    key={contract.id}
                    onClick={() => setSelectedId(contract.id)}
                    aria-selected={selected?.id === contract.id}
                    style={{ cursor: 'pointer', background: selected?.id === contract.id ? 'rgba(216,239,233,0.45)' : undefined }}
                  >
                    <td><strong>{contract.name}</strong><div className="muted mono">{contract.contractNo}</div></td>
                    <td>{contract.customerName}</td>
                    <td>{formatDate(contract.endDate)}</td>
                    <td>{formatCurrencyPrecise(contract.annualValue)}</td>
                    <td><StatusBadge value={contract.status} /></td>
                  </tr>
                ))}
                {!filtered.length && (
                  <tr><td colSpan={5} className="empty">{loading ? 'Loading contracts…' : rows.length ? 'No contracts match these filters.' : 'No contracts yet. Create a draft to start tracking customer coverage.'}</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="panel contract-detail">
          <div className="panel-header">
            <h2>{selected?.name || 'Contract details'}</h2>
            {selected ? <StatusBadge value={selected.status} /> : null}
            {canManage && selected?.status === 'draft' ? (
              <button className="btn btn-primary" type="button" disabled={busyAction !== null} onClick={() => void changeContractStatus(selected, 'activate')}>
                {busyAction?.id === selected.id && busyAction.action === 'activate' ? 'Activating…' : 'Activate contract'}
              </button>
            ) : null}
            {canManage && selected && ['draft', 'active'].includes(selected.status) ? (
              <button className="btn btn-secondary" type="button" disabled={busyAction !== null} onClick={() => void changeContractStatus(selected, 'cancel')}>
                {busyAction?.id === selected.id && busyAction.action === 'cancel' ? 'Cancelling…' : 'Cancel'}
              </button>
            ) : null}
          </div>
          {selected ? (
            <div className="stack contract-detail-body">
              <div className="lead-profile-intro">
                <span className="lead-avatar"><FileText size={20} /></span>
                <div><strong>{selected.customerName}</strong><span>{selected.contractNo} · {selected.contractType}</span></div>
              </div>
              <div className="lead-contact-grid">
                <div><small>Coverage</small><span>{selected.coverage.replaceAll('_', ' ')}</span></div>
                <div><small>Term</small><span>{formatDate(selected.startDate)} – {formatDate(selected.endDate)}</span></div>
                <div><small>Customer email</small><span>{selectedCustomer?.email || 'Not provided'}</span></div>
                <div><small>Customer phone</small><span>{selectedCustomer?.phone || 'Not provided'}</span></div>
              </div>
              <div className="contract-metric-grid">
                <div><small>Annual value</small><strong>{formatCurrencyPrecise(selected.annualValue)}</strong></div>
                <div><small>Covered assets</small><strong>{selected.assetCount}</strong></div>
                <div><small>Response SLA</small><strong>{selected.slaResponseHours} hours</strong></div>
                <div><small>Resolution SLA</small><strong>{selected.slaResolveHours} hours</strong></div>
              </div>
            </div>
          ) : (
            <div className="empty">{loading ? 'Loading contract details…' : 'Select a contract to view customer coverage and service commitments.'}</div>
          )}
        </section>
      </div>

      {canManage && <Modal
        title="New service contract"
        description="Create a draft commitment for a customer."
        open={open}
        onClose={() => { if (!saving) setOpen(false) }}
        footer={
          <>
            <button className="btn btn-secondary" type="button" disabled={saving} onClick={() => setOpen(false)}>Cancel</button>
            <button className="btn btn-primary" type="button" disabled={saving || !customers.length} onClick={() => void createContract()}>
              {saving ? 'Saving…' : 'Save draft'}
            </button>
          </>
        }
      >
        {error && open ? <div className="workflow-error" role="alert">{error}</div> : null}
        <div className="form-grid">
          <div className="form-row">
            <label htmlFor="contract-customer">Customer</label>
            <select id="contract-customer" value={form.customerId} onChange={(e) => setForm({ ...form, customerId: e.target.value })}>
              <option value="">Select a customer</option>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div className="form-row">
            <label htmlFor="contract-name">Contract name</label>
            <input id="contract-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div className="form-row">
            <label htmlFor="contract-type">Type</label>
            <select id="contract-type" value={form.contractType} onChange={(e) => setForm({ ...form, contractType: e.target.value })}>
              <option value="warranty">Warranty</option><option value="maintenance">Maintenance</option><option value="support">Support</option><option value="sla">SLA</option>
            </select>
          </div>
          <div className="form-row">
            <label htmlFor="contract-coverage">Coverage</label>
            <select id="contract-coverage" value={form.coverage} onChange={(e) => setForm({ ...form, coverage: e.target.value })}>
              <option value="8x5">8x5</option><option value="24x7">24x7</option><option value="next_business_day">Next business day</option>
            </select>
          </div>
          <div className="form-row">
            <label htmlFor="contract-start">Start date</label>
            <input id="contract-start" type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
          </div>
          <div className="form-row">
            <label htmlFor="contract-end">End date</label>
            <input id="contract-end" type="date" min={form.startDate} value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
          </div>
          <div className="form-row">
            <label htmlFor="contract-response">SLA response (hours)</label>
            <input id="contract-response" type="number" min="1" value={form.slaResponseHours} onChange={(e) => setForm({ ...form, slaResponseHours: e.target.value })} />
          </div>
          <div className="form-row">
            <label htmlFor="contract-resolve">SLA resolve (hours)</label>
            <input id="contract-resolve" type="number" min="1" value={form.slaResolveHours} onChange={(e) => setForm({ ...form, slaResolveHours: e.target.value })} />
          </div>
          <div className="form-row">
            <label htmlFor="contract-value">Annual value</label>
            <input id="contract-value" type="number" min="0" step="0.01" value={form.annualValue} onChange={(e) => setForm({ ...form, annualValue: e.target.value })} />
          </div>
        </div>
      </Modal>}
    </div>
  )
}
