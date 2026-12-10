import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, ArrowRight, Boxes, Handshake, PackageOpen, UsersRound } from 'lucide-react'
import { PageHeader } from '../components/ui/PageHeader'
import { StatCard } from '../components/ui/StatCard'
import { StatusBadge } from '../components/ui/StatusBadge'
import { api } from '../api/client'
import { formatCurrency, formatDateTime } from '../utils/format'
import type { DashboardStats, FieldWorkOrder, Invoice, Product, ServiceRequest } from '../types'
import type { LeadDashboard } from '../types'
import { useAuth } from '../auth/AuthGate'
import { formatIndiaDateTime } from '../utils/format'
import { canAccessRoute } from '../auth/roles'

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
  const canViewService = canAccessRoute(user.role, '/field-services')
  const canViewServiceRequests = canAccessRoute(user.role, '/service-requests')
  const canViewInvoices = canAccessRoute(user.role, '/invoices')
  const canViewOrders = canAccessRoute(user.role, '/orders')
  const canViewInventory = canAccessRoute(user.role, '/inventory')
  const canViewContracts = canAccessRoute(user.role, '/contracts')
  const [stats, setStats] = useState<DashboardStats>(emptyStats)
  const [leadStats, setLeadStats] = useState<LeadDashboard | null>(null)
  const [workOrders, setWorkOrders] = useState<FieldWorkOrder[]>([])
  const [requests, setRequests] = useState<ServiceRequest[]>([])
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const [dashboard, wos, srs, invs, leadSummary, productRows] = await Promise.all([
          api.dashboard(),
          canViewService ? api.getWorkOrders() : Promise.resolve([]),
          canViewServiceRequests ? api.getServiceRequests() : Promise.resolve([]),
          canViewInvoices ? api.getInvoices() : Promise.resolve([]),
          canViewLeads ? api.getLeadDashboard() : Promise.resolve(null),
          canViewInventory ? api.getProducts().catch(() => []) : Promise.resolve([]),
        ])
        if (cancelled) return
        setStats(dashboard)
        setWorkOrders(wos)
        setRequests(srs)
        setInvoices(invs)
        setLeadStats(leadSummary)
        setProducts(productRows)
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load dashboard')
      }
    })()
    return () => {
      cancelled = true
    }
  }, [canViewInvoices, canViewLeads, canViewService, canViewServiceRequests, canViewInventory])

  const todaysJobs = workOrders.filter((w) => w.status !== 'completed' && w.status !== 'cancelled')
  const attention = requests
    .filter((s) => ['open', 'assigned', 'in_progress'].includes(s.status))
    .slice(0, 3)
  const agingInvoices = invoices.filter((i) => i.status === 'overdue' || i.status === 'partial')
  const stockProducts = products.filter((product) => product.productType === 'stock')
  const healthyStockCount = stockProducts.filter((product) => product.status === 'in_stock').length
  const lowStockCount = stockProducts.filter((product) => product.status === 'low_stock').length
  const outOfStockCount = stockProducts.filter((product) => product.status === 'out_of_stock').length
  const availableUnits = stockProducts.reduce((sum, product) => sum + product.qtyAvailable, 0)
  const overviewStats = [
    ...(canViewOrders ? [{ label: 'Open orders', value: stats.openOrders, meta: 'Awaiting fulfillment' }] : []),
    ...(canViewInventory ? [{ label: 'Low / out of stock', value: stats.lowStockItems, meta: 'Needs replenishment' }] : []),
    ...(canViewInvoices ? [{ label: 'Overdue invoices', value: stats.overdueInvoices, meta: 'Collections focus' }] : []),
    ...(canViewServiceRequests ? [{ label: 'Open service requests', value: stats.openServiceRequests, meta: 'Service queue' }] : []),
  ]
  const secondaryStats = [
    ...(canViewContracts ? [{ label: 'Active contracts', value: stats.activeContracts, meta: 'Installed-base coverage' }] : []),
    ...(canViewService ? [{ label: 'Active work orders', value: stats.todaysWorkOrders, meta: 'Field operations' }] : []),
    ...(canViewInvoices ? [{ label: 'Revenue MTD', value: formatCurrency(stats.revenueMTD), meta: 'Invoiced this month' }] : []),
  ]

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

      {overviewStats.length > 0 && <div className={`stats-grid dashboard-role-stats dashboard-stat-count-${overviewStats.length}`}>
        {overviewStats.map((stat) => <StatCard key={stat.label} label={stat.label} value={stat.value} meta={stat.meta} />)}
      </div>}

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

      {secondaryStats.length > 0 && <div className={`stats-grid dashboard-secondary-stats dashboard-stat-count-${secondaryStats.length}`}>
        {secondaryStats.map((stat) => <StatCard key={stat.label} label={stat.label} value={stat.value} meta={stat.meta} />)}
      </div>}

      {canViewInventory && <section className="dashboard-inventory" aria-label="Inventory snapshot">
        <div className="dashboard-inventory-main">
          <div className="dashboard-inventory-heading"><span className="dashboard-inventory-icon"><Boxes size={20} /></span><span><small>INVENTORY SNAPSHOT</small><strong>Stock at a glance</strong></span><Link to="/inventory" className="dashboard-inventory-link">Open inventory <ArrowRight size={15} /></Link></div>
          <div className="dashboard-inventory-value-row"><div><span className="dashboard-inventory-label">Inventory value</span><strong className="dashboard-inventory-value">{formatCurrency(stats.inventoryValue)}</strong><span className="dashboard-inventory-caption">Current on-hand value at cost</span></div><div className="dashboard-inventory-quantity"><PackageOpen size={19} /><span><strong>{availableUnits.toLocaleString()}</strong><small>available units</small></span></div></div>
          <div className="dashboard-stock-bar" role="img" aria-label={`${healthyStockCount} stock items in stock, ${lowStockCount} low, ${outOfStockCount} out of stock`}>
            <span className="dashboard-stock-healthy" style={{ width: stockProducts.length ? `${healthyStockCount / stockProducts.length * 100}%` : '0%' }} />
            <span className="dashboard-stock-low" style={{ width: stockProducts.length ? `${lowStockCount / stockProducts.length * 100}%` : '0%' }} />
            <span className="dashboard-stock-out" style={{ width: stockProducts.length ? `${outOfStockCount / stockProducts.length * 100}%` : '0%' }} />
          </div>
          <div className="dashboard-stock-legend"><span><i className="healthy-dot" />In stock <strong>{healthyStockCount}</strong></span><span><i className="low-dot" />Low stock <strong>{lowStockCount}</strong></span><span><i className="out-dot" />Out of stock <strong>{outOfStockCount}</strong></span></div>
        </div>
        <Link to="/inventory" className="dashboard-inventory-alert"><span className="dashboard-alert-icon"><AlertTriangle size={18} /></span><span><small>REPLENISHMENT</small><strong>{stats.lowStockItems} items need attention</strong><span>Review stock levels and reorder needs.</span></span><ArrowRight size={17} /></Link>
      </section>}

      {canViewService && <div className={`grid-2${canViewServiceRequests ? '' : ' dashboard-service-single'}`}>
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
            {!todaysJobs.length && <li className="dashboard-empty-state"><span>No active work orders</span><small>Scheduled field work will appear here.</small></li>}
          </ul>
        </section>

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
            {!attention.length && <li className="dashboard-empty-state"><span>Service queue is clear</span><small>New service requests will appear here.</small></li>}
          </ul>
        </section>}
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
              {!agingInvoices.length && <tr><td colSpan={5} className="empty">No overdue or partially paid invoices need attention.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>}
    </div>
  )
}
