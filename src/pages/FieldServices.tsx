import { useEffect, useMemo, useState } from 'react'
import { Plus, Search } from 'lucide-react'
import { PageHeader } from '../components/ui/PageHeader'
import { StatCard } from '../components/ui/StatCard'
import { StatusBadge } from '../components/ui/StatusBadge'
import { Modal } from '../components/ui/Modal'
import { api } from '../api/client'
import { formatDateTime } from '../utils/format'
import type { FieldWorkOrder, ServiceRequest } from '../types'

export function FieldServices() {
  const [rows, setRows] = useState<FieldWorkOrder[]>([])
  const [requests, setRequests] = useState<ServiceRequest[]>([])
  const [technicians, setTechnicians] = useState<string[]>(['Jordan Lee', 'Casey Nguyen'])
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('all')
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState({
    requestNo: '',
    technician: 'Jordan Lee',
    site: '',
    scheduledStart: '2026-04-04T09:00',
    scheduledEnd: '2026-04-04T12:00',
  })

  useEffect(() => {
    ;(async () => {
      try {
        const [workOrders, serviceRequests, techRows] = await Promise.all([
          api.getWorkOrders(),
          api.getServiceRequests(),
          api.getTechnicians(),
        ])
        setRows(workOrders)
        setRequests(serviceRequests)
        if (techRows.length) {
          setTechnicians(techRows.map((t) => t.name))
          setForm((f) => ({
            ...f,
            technician: techRows[0].name,
            requestNo: serviceRequests[0]?.requestNo ?? '',
          }))
        } else {
          setForm((f) => ({ ...f, requestNo: serviceRequests[0]?.requestNo ?? '' }))
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load field services')
      }
    })()
  }, [])

  const filtered = useMemo(() => {
    return rows.filter((w) => {
      const q = query.toLowerCase()
      const matchesQuery =
        !q ||
        w.workOrderNo.toLowerCase().includes(q) ||
        w.customerName.toLowerCase().includes(q) ||
        w.technician.toLowerCase().includes(q)
      const matchesStatus = status === 'all' || w.status === status
      return matchesQuery && matchesStatus
    })
  }, [rows, query, status])

  async function advanceStatus(id: string) {
    try {
      const updated = await api.advanceWorkOrder(id)
      setRows((prev) => prev.map((w) => (w.id === id ? updated : w)))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to advance work order')
    }
  }

  async function createWorkOrder() {
    try {
      const created = await api.createWorkOrder({
        requestNo: form.requestNo,
        technician: form.technician,
        site: form.site,
        scheduledStart: form.scheduledStart,
        scheduledEnd: form.scheduledEnd,
      })
      setRows((prev) => [created, ...prev])
      setOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to schedule work order')
    }
  }

  return (
    <div>
      <PageHeader
        title="Field services"
        subtitle="Dispatch and work orders backed by MySQL."
        actions={
          <button className="btn btn-primary" type="button" onClick={() => setOpen(true)}>
            <Plus size={16} />
            Schedule work order
          </button>
        }
      />

      {error ? <p style={{ color: 'var(--danger)' }}>{error}</p> : null}

      <div className="stats-grid">
        <StatCard label="Work orders" value={rows.length} />
        <StatCard
          label="Active"
          value={rows.filter((w) => ['en_route', 'on_site', 'scheduled'].includes(w.status)).length}
        />
        <StatCard label="On site" value={rows.filter((w) => w.status === 'on_site').length} />
        <StatCard label="Completed" value={rows.filter((w) => w.status === 'completed').length} />
      </div>

      <div className="grid-3" style={{ marginBottom: '1rem' }}>
        {technicians.map((tech) => {
          const assigned = rows.filter(
            (w) => w.technician === tech && w.status !== 'completed' && w.status !== 'cancelled',
          )
          return (
            <div className="panel" key={tech}>
              <div className="panel-header">
                <h2>{tech}</h2>
                <StatusBadge value={assigned.length ? 'in_service' : 'active'} />
              </div>
              <ul className="list-plain">
                {assigned.length === 0 ? (
                  <li className="muted">No open assignments</li>
                ) : (
                  assigned.map((w) => (
                    <li key={w.id}>
                      <div>
                        <div className="mono">{w.workOrderNo}</div>
                        <div>{w.site}</div>
                      </div>
                      <StatusBadge value={w.status} />
                    </li>
                  ))
                )}
              </ul>
            </div>
          )
        })}
        <div className="panel">
          <div className="panel-header">
            <h2>Dispatch board</h2>
          </div>
          <div className="timeline">
            {filtered
              .filter((w) => w.status !== 'completed')
              .slice(0, 4)
              .map((w) => (
                <div className="timeline-item" key={w.id}>
                  <div className="dot" />
                  <div>
                    <strong>
                      {w.workOrderNo} · {w.customerName}
                    </strong>
                    <div className="muted">
                      {formatDateTime(w.scheduledStart)} — {w.technician}
                    </div>
                  </div>
                </div>
              ))}
          </div>
        </div>
      </div>

      <section className="panel">
        <div className="toolbar">
          <label className="field">
            <Search size={15} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search work orders"
            />
          </label>
          <label className="field">
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="all">All statuses</option>
              <option value="scheduled">Scheduled</option>
              <option value="en_route">En route</option>
              <option value="on_site">On site</option>
              <option value="completed">Completed</option>
            </select>
          </label>
        </div>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Work order</th>
                <th>Request</th>
                <th>Customer</th>
                <th>Technician</th>
                <th>Site</th>
                <th>Window</th>
                <th>Priority</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {filtered.map((w) => (
                <tr key={w.id}>
                  <td className="mono">{w.workOrderNo}</td>
                  <td className="mono">{w.requestNo}</td>
                  <td>{w.customerName}</td>
                  <td>{w.technician}</td>
                  <td>{w.site}</td>
                  <td>
                    {formatDateTime(w.scheduledStart)} → {formatDateTime(w.scheduledEnd)}
                  </td>
                  <td>
                    <StatusBadge value={w.priority} />
                  </td>
                  <td>
                    <StatusBadge value={w.status} />
                  </td>
                  <td>
                    {w.status !== 'completed' && w.status !== 'cancelled' ? (
                      <button
                        className="btn btn-secondary"
                        type="button"
                        onClick={() => void advanceStatus(w.id)}
                      >
                        Advance
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <Modal
        title="Schedule work order"
        open={open}
        onClose={() => setOpen(false)}
        footer={
          <>
            <button className="btn btn-secondary" type="button" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button className="btn btn-primary" type="button" onClick={() => void createWorkOrder()}>
              Schedule
            </button>
          </>
        }
      >
        <div className="form-grid">
          <div className="form-row">
            <label>Service request</label>
            <select
              value={form.requestNo}
              onChange={(e) => setForm({ ...form, requestNo: e.target.value })}
            >
              {requests.map((r) => (
                <option key={r.id} value={r.requestNo}>
                  {r.requestNo} — {r.subject}
                </option>
              ))}
            </select>
          </div>
          <div className="form-row">
            <label>Technician</label>
            <select
              value={form.technician}
              onChange={(e) => setForm({ ...form, technician: e.target.value })}
            >
              {technicians.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </div>
          <div className="form-row">
            <label>Site</label>
            <input value={form.site} onChange={(e) => setForm({ ...form, site: e.target.value })} />
          </div>
          <div className="form-row">
            <label>Start</label>
            <input
              type="datetime-local"
              value={form.scheduledStart}
              onChange={(e) => setForm({ ...form, scheduledStart: e.target.value })}
            />
          </div>
          <div className="form-row">
            <label>End</label>
            <input
              type="datetime-local"
              value={form.scheduledEnd}
              onChange={(e) => setForm({ ...form, scheduledEnd: e.target.value })}
            />
          </div>
        </div>
      </Modal>
    </div>
  )
}
