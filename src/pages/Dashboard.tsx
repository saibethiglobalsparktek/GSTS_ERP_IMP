import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Handshake, UsersRound } from 'lucide-react'
import { PageHeader } from '../components/ui/PageHeader'
import { StatCard } from '../components/ui/StatCard'
import { StatusBadge } from '../components/ui/StatusBadge'
import { api } from '../api/client'
import { formatCurrency, formatDateTime } from '../utils/format'
import type { DashboardStats, FieldWorkOrder, Invoice, ServiceRequest } from '../types'
import type { LeadDashboard } from '../types'
import { useAuth } from '../auth/AuthGate'
import { formatIndiaDateTime } from '../utils/format'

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
  const canViewLeads = user.role === 'admin' || user.role === 'sales'
  const canViewService = ['admin', 'service_manager', 'field_tech'].includes(user.role)
  const canViewInvoices = ['admin', 'finance', 'sales'].includes(user.role)
  const [stats, setStats] = useState<DashboardStats>(emptyStats)
  const [leadStats, setLeadStats] = useState<LeadDashboard | null>(null)
  const [workOrders, setWorkOrders] = useState<FieldWorkOrder[]>([])
  const [requests, setRequests] = useState<ServiceRequest[]>([])
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const [dashboard, wos, srs, invs, leadSummary] = await Promise.all([
          api.dashboard(),
          canViewService ? api.getWorkOrders() : Promise.resolve([]),
          canViewService ? api.getServiceRequests() : Promise.resolve([]),
          canViewInvoices ? api.getInvoices() : Promise.resolve([]),
          canViewLeads ? api.getLeadDashboard() : Promise.resolve(null),
        ])
        if (cancelled) return
        setStats(dashboard)
        setWorkOrders(wos)
        setRequests(srs)
        setInvoices(invs)
        setLeadStats(leadSummary)
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load dashboard')
      }
    })()
    return () => {
      cancelled = true
    }
  }, [canViewInvoices, canViewLeads, canViewService])

  const todaysJobs = workOrders.filter((w) => w.status !== 'completed' && w.status !== 'cancelled')
  const attention = requests
    .filter((s) => ['open', 'assigned', 'in_progress'].includes(s.status))
    .slice(0, 3)
  const agingInvoices = invoices.filter((i) => i.status === 'overdue' || i.status === 'partial')

  return (
    <div>
      <PageHeader
        title="Operations dashboard"
        subtitle="A live view of inventory, orders, billing, and service operations."
      />

      {error ? (
        <div className="panel" style={{ padding: '1rem', marginBottom: '1rem', color: 'var(--danger)' }}>
          Dashboard information is temporarily unavailable. Refresh the page or contact your administrator if the issue continues.
        </div>
      ) : null}

      <div className="stats-grid">
        <StatCard label="Open orders" value={stats.openOrders} meta="Awaiting fulfillment" />
        <StatCard label="Low / out of stock" value={stats.lowStockItems} meta="Needs replenishment" />
        <StatCard label="Overdue invoices" value={stats.overdueInvoices} meta="Collections focus" />
        <StatCard label="Open service requests" value={stats.openServiceRequests} meta="CRM / field queue" />
      </div>

      {leadStats && <>
        <section className="dashboard-crm-banner" aria-label="Customer relationship management">
          <div className="dashboard-crm-heading"><span className="crm-banner-icon"><UsersRound size={19} /></span><span><strong>Customer relationship management</strong><small>Connect prospect follow-ups, customer accounts, and ongoing service coverage.</small></span></div>
          <nav className="dashboard-crm-links" aria-label="CRM pages">
            <Link to="/leads">Leads <ArrowRight size={14} /></Link>
            <Link to="/customers">Customers <ArrowRight size={14} /></Link>
            <Link to="/contracts"><Handshake size={15} /> Contracts <ArrowRight size={14} /></Link>
          </nav>
        </section>
        <div className="panel-header" style={{ marginTop: '1rem' }}><h2>CRM overview</h2><Link to="/leads" className="btn btn-secondary">Manage leads</Link></div>
        <div className="stats-grid">
          <StatCard label="Total leads" value={leadStats.totalLeads} />
          <StatCard label="Total customers" value={leadStats.totalCustomers} />
          <StatCard label="Open leads" value={leadStats.openLeads} />
          <StatCard label="Pending follow-ups" value={leadStats.pendingFollowUps} />
        </div>
        <section className="panel" style={{ marginBottom: '1rem' }}><div className="panel-header"><h2>Recent lead activities</h2></div>
          {leadStats.recentActivities.length ? <ul className="list-plain">{leadStats.recentActivities.map((activity) => <li key={activity.id}><div><strong>{activity.leadName}</strong><div className="muted">{activity.details} · {activity.userName}</div></div><span className="muted">{formatIndiaDateTime(activity.createdAt)}</span></li>)}</ul> : <p className="muted">No lead activity yet.</p>}
        </section>
      </>}

      <div className="stats-grid">
        <StatCard label="Active contracts" value={stats.activeContracts} meta="Installed-base coverage" />
        <StatCard label="Active work orders" value={stats.todaysWorkOrders} meta="Field technicians" />
        <StatCard label="Revenue MTD" value={formatCurrency(stats.revenueMTD)} meta="Invoiced this month" />
        <StatCard label="Inventory value" value={formatCurrency(stats.inventoryValue)} meta="On-hand at cost" />
      </div>

      {canViewService && <div className="grid-2">
        <section className="panel">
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
          </ul>
        </section>

        <section className="panel">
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
          </ul>
        </section>
      </div>}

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
            </tbody>
          </table>
        </div>
      </section>}
    </div>
  )
}
