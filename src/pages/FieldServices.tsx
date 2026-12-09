import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Plus, Search } from 'lucide-react'
import { PageHeader } from '../components/ui/PageHeader'
import { StatCard } from '../components/ui/StatCard'
import { StatusBadge } from '../components/ui/StatusBadge'
import { Modal } from '../components/ui/Modal'
import { api } from '../api/client'
import { formatDateTime } from '../utils/format'
import type { FieldWorkOrder, Product, ServiceRequest } from '../types'
import { dateTimeInputValue } from '../utils/dateInput'
import { useAuth } from '../auth/AuthGate'

type Technician = { id: string; name: string; is_available: number }

export function FieldServices() {
  const { user } = useAuth()
  const canDispatch = user.role === 'admin' || user.role === 'service_manager'
  const [rows, setRows] = useState<FieldWorkOrder[]>([])
  const [requests, setRequests] = useState<ServiceRequest[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [technicians, setTechnicians] = useState<Technician[]>([])
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('all')
  const [open, setOpen] = useState(false)
  const [scheduling, setScheduling] = useState(false)
  const [scheduleError, setScheduleError] = useState<string | null>(null)
  const [advancingId, setAdvancingId] = useState<string | null>(null)
  const [partOrder, setPartOrder] = useState<FieldWorkOrder | null>(null)
  const [partError, setPartError] = useState<string | null>(null)
  const [recordingPart, setRecordingPart] = useState(false)
  const [partForm, setPartForm] = useState({ productId: '', quantity: '1' })
  const [form, setForm] = useState({
    requestNo: '',
    technicianId: '',
    site: '',
    scheduledStart: dateTimeInputValue(0, 9),
    scheduledEnd: dateTimeInputValue(0, 12),
  })

  async function load() {
    try {
      const [workOrders, serviceRequests, techRows, productRows] = await Promise.all([
        api.getWorkOrders(),
        api.getServiceRequests(),
        api.getTechnicians(),
        api.getProducts(),
      ])
      setRows(workOrders)
      setRequests(serviceRequests)
      setProducts(productRows.filter((product) => product.productType !== 'service'))
      setPartForm((current) => ({ ...current, productId: current.productId || productRows.find((product) => product.productType !== 'service')?.id || '' }))
      const orderedTechnicians = [...techRows].sort((a, b) => Number(b.is_available) - Number(a.is_available))
      setTechnicians(orderedTechnicians)
      const schedulableRequests = serviceRequests.filter((request) =>
        ['open', 'assigned', 'in_progress', 'on_hold'].includes(request.status)
        && !workOrders.some((order) => order.requestNo === request.requestNo && ['scheduled', 'en_route', 'on_site'].includes(order.status)),
      )
      setForm((current) => ({
        ...current,
        technicianId: orderedTechnicians.some((technician) => technician.id === current.technicianId && technician.is_available)
          ? current.technicianId
          : orderedTechnicians.find((technician) => technician.is_available)?.id || '',
        requestNo: schedulableRequests.some((request) => request.requestNo === current.requestNo)
          ? current.requestNo
          : schedulableRequests[0]?.requestNo || '',
      }))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load field services')
    }
  }

  useEffect(() => {
    void load()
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

  const schedulableRequests = useMemo(() => requests.filter((request) =>
    ['open', 'assigned', 'in_progress', 'on_hold'].includes(request.status)
    && !rows.some((order) => order.requestNo === request.requestNo && ['scheduled', 'en_route', 'on_site'].includes(order.status)),
  ), [requests, rows])
  const availableTechnicians = technicians.filter((technician) => technician.is_available)

  async function advanceStatus(id: string) {
    if (advancingId) return
    setAdvancingId(id)
    try {
      const updated = await api.advanceWorkOrder(id)
      setRows((prev) => prev.map((w) => (w.id === id ? updated : w)))
      const requestStatus: ServiceRequest['status'] | undefined = updated.status === 'on_site' ? 'in_progress' : updated.status === 'completed' ? 'resolved' : undefined
      if (requestStatus) setRequests((current) => current.map((request) => request.requestNo === updated.requestNo ? { ...request, status: requestStatus } : request))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to advance work order')
    } finally {
      setAdvancingId(null)
    }
  }

  async function createWorkOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setScheduleError(null)
    if (new Date(form.scheduledEnd) <= new Date(form.scheduledStart)) {
      setScheduleError('The end time must be after the start time.')
      return
    }

    setScheduling(true)
    try {
      const created = await api.createWorkOrder({
        requestNo: form.requestNo,
        technicianId: form.technicianId,
        site: form.site,
        scheduledStart: form.scheduledStart,
        scheduledEnd: form.scheduledEnd,
      })
      setRows((prev) => [created, ...prev])
      setRequests((current) => current.map((request) => request.requestNo === created.requestNo ? { ...request, status: 'assigned' } : request))
      setOpen(false)
    } catch (err) {
      setScheduleError(err instanceof Error ? err.message : 'Failed to schedule work order')
    } finally {
      setScheduling(false)
    }
  }

  async function recordPart() {
    if (!partOrder || recordingPart) return
    setRecordingPart(true)
    setPartError(null)
    try {
      await api.recordWorkOrderPart(partOrder.id, { productId: partForm.productId, quantity: Number(partForm.quantity) })
      setPartOrder(null)
      await load()
    } catch (err) {
      setPartError(err instanceof Error ? err.message : 'Could not record part usage')
    } finally {
      setRecordingPart(false)
    }
  }

  return (
    <div>
      <PageHeader
        title="Field services"
        subtitle="Assign technicians, coordinate schedules, and track work through completion."
        actions={canDispatch ?
          <button className="btn btn-primary" type="button" onClick={() => { setScheduleError(null); setOpen(true) }}>
            <Plus size={16} />
            Schedule work order
          </button>
        : undefined}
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
            (w) => w.technician === tech.name && w.status !== 'completed' && w.status !== 'cancelled',
          )
          return (
            <div className="panel" key={tech.id}>
              <div className="panel-header">
                <h2>{tech.name}</h2>
                <StatusBadge value={!tech.is_available ? 'unavailable' : assigned.length ? 'in_service' : 'active'} />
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
            {filtered.filter((w) => w.status !== 'completed').length === 0 && <div className="muted">No active dispatches.</div>}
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
              <option value="cancelled">Cancelled</option>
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
                      <div style={{ display: 'flex', gap: '.4rem' }}>
                        {w.status === 'on_site' && <button className="btn btn-secondary" type="button" onClick={() => { setPartError(null); setPartOrder(w) }}>Use part</button>}
                        <button className="btn btn-secondary" type="button" disabled={advancingId !== null} onClick={() => void advanceStatus(w.id)}>{advancingId === w.id ? 'Advancing…' : 'Advance'}</button>
                      </div>
                    ) : null}
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && <tr><td colSpan={9} className="muted">{rows.length ? 'No work orders match the current filters.' : 'No work orders yet.'}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      {canDispatch && <Modal
        title="Schedule work order"
        open={open}
        onClose={() => { if (!scheduling) setOpen(false) }}
        footer={
          <>
            <button className="btn btn-secondary" type="button" onClick={() => setOpen(false)} disabled={scheduling}>
              Cancel
            </button>
            <button
              className="btn btn-primary"
              type="submit"
              form="schedule-work-order"
              disabled={scheduling || schedulableRequests.length === 0 || availableTechnicians.length === 0}
            >
              {scheduling ? 'Scheduling…' : 'Schedule work order'}
            </button>
          </>
        }
      >
        <form id="schedule-work-order" className="schedule-work-order-form" onSubmit={(event) => void createWorkOrder(event)}>
          <p className="schedule-intro">Assign a service request, technician, and visit window. The work order number is generated automatically.</p>
          {scheduleError && <p className="schedule-error" role="alert">{scheduleError}</p>}
          {schedulableRequests.length === 0 && <p className="schedule-error" role="status">There are no service requests available to schedule.</p>}
          {availableTechnicians.length === 0 && <p className="schedule-error" role="status">There are no technicians available to assign.</p>}
          <div className="form-grid">
            <div className="form-row schedule-full">
              <label htmlFor="schedule-request">Service request</label>
              <select
                id="schedule-request"
                required
                value={form.requestNo}
                onChange={(event) => setForm((current) => ({ ...current, requestNo: event.target.value }))}
              >
                <option value="" disabled>Select a service request</option>
                {schedulableRequests.map((request) => (
                  <option key={request.id} value={request.requestNo}>
                    {request.requestNo} — {request.subject}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-row">
              <label htmlFor="schedule-technician">Technician</label>
              <select
                id="schedule-technician"
                required
                value={form.technicianId}
                onChange={(event) => setForm((current) => ({ ...current, technicianId: event.target.value }))}
              >
                <option value="" disabled>Select a technician</option>
                {technicians.map((technician) => <option key={technician.id} value={technician.id} disabled={!technician.is_available}>{technician.name}{technician.is_available ? '' : ' (unavailable)'}</option>)}
              </select>
            </div>
            <div className="form-row schedule-full">
              <label htmlFor="schedule-site">Service site</label>
              <input
                id="schedule-site"
                required
                maxLength={150}
                placeholder="Enter the customer site or location"
                value={form.site}
                onChange={(event) => setForm((current) => ({ ...current, site: event.target.value }))}
              />
            </div>
            <div className="form-row">
              <label htmlFor="schedule-start">Start time</label>
              <input
                id="schedule-start"
                type="datetime-local"
                required
                value={form.scheduledStart}
                onChange={(event) => setForm((current) => ({ ...current, scheduledStart: event.target.value }))}
              />
            </div>
            <div className="form-row">
              <label htmlFor="schedule-end">End time</label>
              <input
                id="schedule-end"
                type="datetime-local"
                required
                min={form.scheduledStart}
                value={form.scheduledEnd}
                onChange={(event) => setForm((current) => ({ ...current, scheduledEnd: event.target.value }))}
              />
            </div>
          </div>
        </form>
      </Modal>}
      <Modal title={`Record part usage${partOrder ? ` · ${partOrder.workOrderNo}` : ''}`} open={Boolean(partOrder)} onClose={() => { if (!recordingPart) setPartOrder(null) }} error={partError} closeDisabled={recordingPart} footer={<>
        <button className="btn btn-secondary" type="button" onClick={() => setPartOrder(null)} disabled={recordingPart}>Cancel</button>
        <button className="btn btn-primary" type="button" onClick={() => void recordPart()} disabled={recordingPart || !partForm.productId}>{recordingPart ? 'Recording…' : 'Record usage'}</button>
      </>}>
        <div className="form-grid">
          <div className="form-row"><label>Part</label><select value={partForm.productId} onChange={(event) => setPartForm({ ...partForm, productId: event.target.value })}>{products.map((product) => <option key={product.id} value={product.id}>{product.sku} — {product.name} ({product.qtyAvailable} available)</option>)}</select></div>
          <div className="form-row"><label>Quantity used</label><input type="number" min="0.001" step="0.001" value={partForm.quantity} onChange={(event) => setPartForm({ ...partForm, quantity: event.target.value })} /></div>
        </div>
      </Modal>
    </div>
  )
}
