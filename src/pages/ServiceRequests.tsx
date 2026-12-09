import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Plus, Search } from 'lucide-react'
import { PageHeader } from '../components/ui/PageHeader'
import { StatCard } from '../components/ui/StatCard'
import { StatusBadge } from '../components/ui/StatusBadge'
import { Modal } from '../components/ui/Modal'
import { api } from '../api/client'
import { formatDateTime } from '../utils/format'
import type { Asset, Customer, ServiceRequest } from '../types'

type RequestAction = { status: ServiceRequest['status']; label: string }

const requestActions: Partial<Record<ServiceRequest['status'], RequestAction[]>> = {
  open: [{ status: 'assigned', label: 'Assign to me' }],
  assigned: [
    { status: 'in_progress', label: 'Start work' },
    { status: 'open', label: 'Return to queue' },
  ],
  in_progress: [
    { status: 'on_hold', label: 'Put on hold' },
    { status: 'resolved', label: 'Resolve request' },
  ],
  on_hold: [
    { status: 'in_progress', label: 'Resume work' },
    { status: 'cancelled', label: 'Cancel request' },
  ],
  resolved: [{ status: 'closed', label: 'Close request' }],
}

export function ServiceRequests() {
  const [rows, setRows] = useState<ServiceRequest[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [assets, setAssets] = useState<Asset[]>([])
  const [error, setError] = useState<string | null>(null)
  const [modalError, setModalError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('all')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const [transitioningTo, setTransitioningTo] = useState<ServiceRequest['status'] | null>(null)
  const [form, setForm] = useState({
    customerId: '',
    assetTag: '',
    priority: 'medium',
    requestType: 'break_fix',
    subject: '',
    description: '',
  })

  useEffect(() => {
    ;(async () => {
      try {
        const [requests, customerRows, assetRows] = await Promise.all([
          api.getServiceRequests(),
          api.getCustomers(),
          api.getAssets(),
        ])
        setRows(requests)
        setCustomers(customerRows)
        setAssets(assetRows)
        setSelectedId(requests[0]?.id ?? null)
        setForm((f) => ({ ...f, customerId: customerRows[0]?.id ?? '' }))
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load service requests')
      }
    })()
  }, [])

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      const q = query.toLowerCase()
      const matchesQuery =
        !q ||
        r.requestNo.toLowerCase().includes(q) ||
        r.customerName.toLowerCase().includes(q) ||
        r.subject.toLowerCase().includes(q)
      const matchesStatus = status === 'all' || r.status === status
      return matchesQuery && matchesStatus
    })
  }, [rows, query, status])

  useEffect(() => {
    if (!filtered.length) {
      setSelectedId(null)
      return
    }
    if (!selectedId || !filtered.some((request) => request.id === selectedId)) {
      setSelectedId(filtered[0].id)
    }
  }, [filtered, selectedId])

  const selected = filtered.find((r) => r.id === selectedId) ?? null

  async function createRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (creating) return
    setCreating(true)
    setModalError(null)
    try {
      const created = await api.createServiceRequest(form)
      setRows((prev) => [created, ...prev])
      setSelectedId(created.id)
      setOpen(false)
      setError(null)
      setForm((current) => ({ ...current, assetTag: '', subject: '', description: '' }))
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Failed to create request')
    } finally {
      setCreating(false)
    }
  }

  async function updateRequestStatus(request: ServiceRequest, nextStatus: ServiceRequest['status']) {
    if (transitioningTo) return
    if (nextStatus === 'cancelled' && !window.confirm(`Cancel service request ${request.requestNo}?`)) return
    setTransitioningTo(nextStatus)
    try {
      const updated = await api.updateServiceRequestStatus(request.id, nextStatus)
      setRows((current) => current.map((row) => row.id === updated.id ? updated : row))
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update request status')
    } finally {
      setTransitioningTo(null)
    }
  }

  return (
    <div>
      <PageHeader
        title="Service requests"
        subtitle="Capture customer issues and planned service needs in one queue."
        actions={
          <button className="btn btn-primary" type="button" onClick={() => { setModalError(null); setOpen(true) }}>
            <Plus size={16} />
            New request
          </button>
        }
      />

      {error ? <p style={{ color: 'var(--danger)' }}>{error}</p> : null}

      <div className="stats-grid">
        <StatCard label="Requests" value={rows.length} />
        <StatCard
          label="Open queue"
          value={rows.filter((r) => !['resolved', 'closed', 'cancelled'].includes(r.status)).length}
        />
        <StatCard label="Critical" value={rows.filter((r) => r.priority === 'critical').length} />
        <StatCard
          label="Break / fix"
          value={rows.filter((r) => r.requestType === 'break_fix').length}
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
                placeholder="Search requests"
              />
            </label>
            <label className="field">
              <select value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="all">All statuses</option>
                <option value="open">Open</option>
                <option value="assigned">Assigned</option>
                <option value="in_progress">In progress</option>
                <option value="on_hold">On hold</option>
                <option value="resolved">Resolved</option>
                <option value="closed">Closed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </label>
          </div>
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Request</th>
                  <th>Customer</th>
                  <th>Type</th>
                  <th>Priority</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() => setSelectedId(r.id)}
                    style={{
                      cursor: 'pointer',
                      background: selected?.id === r.id ? 'rgba(216,239,233,0.45)' : undefined,
                    }}
                  >
                    <td className="mono">{r.requestNo}</td>
                    <td>{r.customerName}</td>
                    <td>{r.requestType.replaceAll('_', ' ')}</td>
                    <td>
                      <StatusBadge value={r.priority} />
                    </td>
                    <td>
                      <StatusBadge value={r.status} />
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && <tr><td colSpan={5} className="muted">{rows.length ? 'No service requests match the current filters.' : 'No service requests yet.'}</td></tr>}
              </tbody>
            </table>
          </div>
        </section>

        <section className="panel">
          <div className="panel-header">
            <h2>{selected ? selected.requestNo : 'Request detail'}</h2>
            {selected ? <StatusBadge value={selected.status} /> : null}
            {selected && requestActions[selected.status]?.map((action) => (
              <button
                className="btn btn-secondary"
                type="button"
                key={action.status}
                disabled={transitioningTo !== null}
                onClick={() => void updateRequestStatus(selected, action.status)}
              >
                {transitioningTo === action.status ? 'Updating…' : action.label}
              </button>
            ))}
          </div>
          {selected ? (
            <div className="stack" style={{ padding: '1rem 1.05rem' }}>
              <div>
                <strong>{selected.subject}</strong>
                <p className="muted">{selected.description}</p>
              </div>
              <div className="form-grid">
                <div>
                  <div className="muted">Customer</div>
                  <div>{selected.customerName}</div>
                </div>
                <div>
                  <div className="muted">Asset</div>
                  <div className="mono">{selected.assetTag ?? '—'}</div>
                </div>
                <div>
                  <div className="muted">Contract</div>
                  <div className="mono">{selected.contractNo ?? '—'}</div>
                </div>
                <div>
                  <div className="muted">Assignee</div>
                  <div>{selected.assignee ?? 'Unassigned'}</div>
                </div>
                <div>
                  <div className="muted">Reported</div>
                  <div>{formatDateTime(selected.reportedAt)}</div>
                </div>
                <div>
                  <div className="muted">Due</div>
                  <div>{formatDateTime(selected.dueAt)}</div>
                </div>
              </div>
            </div>
          ) : (
            <div className="empty">Select a service request.</div>
          )}
        </section>
      </div>

      <Modal
        title="New service request"
        open={open}
        onClose={() => { if (!creating) setOpen(false) }}
        error={modalError}
        closeDisabled={creating}
        footer={
          <>
            <button className="btn btn-secondary" type="button" onClick={() => setOpen(false)} disabled={creating}>
              Cancel
            </button>
            <button className="btn btn-primary" type="submit" form="create-service-request" disabled={creating || !form.customerId || !form.subject.trim()}>
              {creating ? 'Creating…' : 'Create request'}
            </button>
          </>
        }
      >
        <form id="create-service-request" onSubmit={(event) => void createRequest(event)}>
          <div className="form-grid">
          <div className="form-row">
            <label>Customer</label>
            <select
              required
              value={form.customerId}
              onChange={(e) => setForm({ ...form, customerId: e.target.value, assetTag: '' })}
            >
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="form-row">
            <label>Asset (optional)</label>
            <select
              value={form.assetTag}
              onChange={(e) => setForm({ ...form, assetTag: e.target.value })}
            >
              <option value="">None</option>
              {assets
                .filter((a) => a.customerId === form.customerId)
                .map((a) => (
                  <option key={a.id} value={a.assetTag}>
                    {a.assetTag} — {a.name}
                  </option>
                ))}
            </select>
          </div>
          <div className="form-row">
            <label>Priority</label>
            <select
              value={form.priority}
              onChange={(e) => setForm({ ...form, priority: e.target.value })}
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </select>
          </div>
          <div className="form-row">
            <label>Type</label>
            <select
              value={form.requestType}
              onChange={(e) => setForm({ ...form, requestType: e.target.value })}
            >
              <option value="break_fix">Break / fix</option>
              <option value="preventive">Preventive</option>
              <option value="install">Install</option>
              <option value="inspection">Inspection</option>
              <option value="consulting">Consulting</option>
            </select>
          </div>
        </div>
        <div className="form-row">
          <label>Subject</label>
          <input
            required
            value={form.subject}
            onChange={(e) => setForm({ ...form, subject: e.target.value })}
          />
        </div>
        <div className="form-row">
          <label>Description</label>
          <textarea
            rows={3}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
        </div>
        </form>
      </Modal>
    </div>
  )
}
