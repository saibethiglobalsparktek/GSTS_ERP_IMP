import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { PageHeader } from '../components/ui/PageHeader'
import { StatCard } from '../components/ui/StatCard'
import { StatusBadge } from '../components/ui/StatusBadge'
import { api } from '../api/client'
import { canAccessRoute } from '../auth/roles'
import { useAuth } from '../auth/AuthGate'
import { formatCurrency, formatDateTime } from '../utils/format'
import type { DashboardStats, FieldWorkOrder, Invoice, ServiceRequest } from '../types'

const emptyStats: DashboardStats = {
  openOrders: 0,
  lowStockItems: 0,
  overdueInvoices: 0,
  openServiceRequests: 0,
  activeContracts: 0,
  todaysWorkOrders: 0,
  revenueMTD: 0,
  inventoryValue: 0,
}

export function Dashboard() {
  const { user } = useAuth()
  const canViewWorkOrders = canAccessRoute(user.role, '/field-services')
  const canViewServiceRequests = canAccessRoute(user.role, '/service-requests')
  const canViewInvoices = canAccessRoute(user.role, '/invoices')
  const [stats, setStats] = useState<DashboardStats>(emptyStats)
  const [workOrders, setWorkOrders] = useState<FieldWorkOrder[]>([])
  const [requests, setRequests] = useState<ServiceRequest[]>([])
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      setLoading(true)
      setError(null)
      try {
        const workOrdersRequest = canViewWorkOrders
          ? api.getWorkOrders()
          : Promise.resolve<FieldWorkOrder[]>([])
        const serviceRequestsRequest = canViewServiceRequests
          ? api.getServiceRequests()
          : Promise.resolve<ServiceRequest[]>([])
        const invoicesRequest = canViewInvoices
          ? api.getInvoices()
          : Promise.resolve<Invoice[]>([])
        const [dashboardResult, workOrdersResult, requestsResult, invoicesResult] = await Promise.allSettled([
          api.dashboard(),
          workOrdersRequest,
          serviceRequestsRequest,
          invoicesRequest,
        ])
        if (cancelled) return
        if (dashboardResult.status === 'fulfilled') setStats(dashboardResult.value)
        if (workOrdersResult.status === 'fulfilled') setWorkOrders(workOrdersResult.value)
        if (requestsResult.status === 'fulfilled') setRequests(requestsResult.value)
        if (invoicesResult.status === 'fulfilled') setInvoices(invoicesResult.value)
        const failures = [dashboardResult, workOrdersResult, requestsResult, invoicesResult]
          .filter((result) => result.status === 'rejected')
        if (failures.length) {
          const statsFailed = dashboardResult.status === 'rejected'
          setError(statsFailed
            ? 'Dashboard totals could not be loaded. Some panels may still be available.'
            : 'Some dashboard panels could not be loaded.')
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load dashboard')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [canViewInvoices, canViewServiceRequests, canViewWorkOrders])

  const todaysJobs = workOrders.filter((w) => w.status !== 'completed' && w.status !== 'cancelled')
  const attention = requests
    .filter((s) => ['open', 'assigned', 'in_progress'].includes(s.status))
    .slice(0, 3)
  const agingInvoices = invoices.filter((i) => i.status === 'overdue' || i.status === 'partial')

  return (
    <div>
      <PageHeader
        title="Operations dashboard"
        subtitle="Live view across inventory, orders, billing, and field service (MySQL)."
      />

      {error ? (
        <div className="panel" style={{ padding: '1rem', marginBottom: '1rem', color: 'var(--danger)' }}>
          {error}
        </div>
      ) : null}

      <div className="stats-grid">
        <StatCard label="Open orders" value={loading ? '…' : stats.openOrders} meta="Awaiting fulfillment" />
        <StatCard label="Low / out of stock" value={loading ? '…' : stats.lowStockItems} meta="Needs replenishment" />
        <StatCard label="Overdue invoices" value={loading ? '…' : stats.overdueInvoices} meta="Collections focus" />
        <StatCard label="Open service requests" value={loading ? '…' : stats.openServiceRequests} meta="CRM / field queue" />
      </div>

      <div className="stats-grid">
        <StatCard label="Active contracts" value={loading ? '…' : stats.activeContracts} meta="Installed-base coverage" />
        <StatCard label="Active work orders" value={loading ? '…' : stats.todaysWorkOrders} meta="Field technicians" />
        <StatCard label="Revenue MTD" value={loading ? '…' : formatCurrency(stats.revenueMTD)} meta="Invoiced this month" />
        <StatCard label="Inventory value" value={loading ? '…' : formatCurrency(stats.inventoryValue)} meta="On-hand at cost" />
      </div>

      {canViewWorkOrders || canViewServiceRequests ? <div className="grid-2">
        {canViewWorkOrders && <section className="panel">
          <div className="panel-header">
            <h2>Field service</h2>
            <Link to="/field-services" className="btn btn-secondary">
              View all
            </Link>
          </div>
          <ul className="list-plain">
            {todaysJobs.map((job) => (
              <li key={job.id}>
                <div>
                  <div className="mono">{job.workOrderNo}</div>
                  <div>{job.customerName}</div>
                  <div className="muted">
                    {job.site} · {job.technician}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <StatusBadge value={job.status} />
                  <div className="muted" style={{ marginTop: 6 }}>
                    {formatDateTime(job.scheduledStart)}
                  </div>
                </div>
              </li>
            ))}
            {!loading && todaysJobs.length === 0 && <li className="muted">No active field service jobs.</li>}
            {loading && <li className="muted">Loading field service jobs…</li>}
          </ul>
        </section>}

        {canViewServiceRequests && <section className="panel">
          <div className="panel-header">
            <h2>Service queue</h2>
            <Link to="/service-requests" className="btn btn-secondary">
              Manage
            </Link>
          </div>
          <ul className="list-plain">
            {attention.map((sr) => (
              <li key={sr.id}>
                <div>
                  <div className="mono">{sr.requestNo}</div>
                  <div>{sr.subject}</div>
                  <div className="muted">{sr.customerName}</div>
                </div>
                <div style={{ textAlign: 'right', display: 'grid', gap: 6, justifyItems: 'end' }}>
                  <StatusBadge value={sr.priority} />
                  <StatusBadge value={sr.status} />
                </div>
              </li>
            ))}
            {!loading && attention.length === 0 && <li className="muted">No service requests need attention.</li>}
            {loading && <li className="muted">Loading service queue…</li>}
          </ul>
        </section>}
      </div> : null}

      {canViewInvoices && <section className="panel" style={{ marginTop: '1rem' }}>
        <div className="panel-header">
          <h2>Collections spotlight</h2>
          <Link to="/invoices" className="btn btn-secondary">
            Invoices
          </Link>
        </div>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Invoice</th>
                <th>Customer</th>
                <th>Status</th>
                <th>Due</th>
                <th>Balance</th>
              </tr>
            </thead>
            <tbody>
              {agingInvoices.map((inv) => (
                <tr key={inv.id}>
                  <td className="mono">{inv.invoiceNo}</td>
                  <td>{inv.customerName}</td>
                  <td>
                    <StatusBadge value={inv.status} />
                  </td>
                  <td>{inv.dueDate}</td>
                  <td>{formatCurrency(inv.balanceDue)}</td>
                </tr>
              ))}
              {!loading && agingInvoices.length === 0 && <tr><td colSpan={5} className="muted">No invoices currently need collections attention.</td></tr>}
              {loading && <tr><td colSpan={5} className="muted">Loading collections…</td></tr>}
            </tbody>
          </table>
        </div>
      </section>}
    </div>
  )
}
