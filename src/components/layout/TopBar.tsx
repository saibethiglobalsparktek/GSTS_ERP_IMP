import { Bell, LogOut, Menu, Search, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../auth/AuthGate'
import { canAccessRoute } from '../../auth/roles'
import { api } from '../../api/client'
import { Modal } from '../ui/Modal'

const pageNames: Record<string, string> = {
  '/': 'Home dashboard', '/inventory': 'Inventory', '/purchasing': 'Purchasing',
  '/orders': 'Order management', '/invoices': 'Receivables', '/payables': 'Accounts Payable', '/customers': 'Customers',
  '/leads': 'Lead management',
  '/field-services': 'Field service', '/service-requests': 'Service requests',
  '/assets': 'Installed base', '/contracts': 'Service contracts', '/users': 'Users & access',
}

type SearchResult = { title: string; detail: string; to: string; type: string }
type AlertItem = { label: string; detail: string; to: string; count: number }

export function TopBar({ onMenuClick }: { onMenuClick?: () => void }) {
  const { user, logout } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [results, setResults] = useState<SearchResult[]>([])
  const [searching, setSearching] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [alertsOpen, setAlertsOpen] = useState(false)
  const [signOutOpen, setSignOutOpen] = useState(false)
  const [alerts, setAlerts] = useState<AlertItem[]>([])
  const searchRef = useRef<HTMLDivElement>(null)
  const alertsRef = useRef<HTMLDivElement>(null)
  const pageName = pageNames[location.pathname] ?? 'Workspace'

  const alertCount = useMemo(() => alerts.reduce((sum, item) => sum + item.count, 0), [alerts])

  useEffect(() => {
    let active = true
    const query = search.trim().toLocaleLowerCase()
    if (query.length < 2) { setResults([]); setSearching(false); return }
    setSearching(true)
    const sources: { route: string; type: string; load: () => Promise<unknown[]>; fields: string[]; to: (row: Record<string, unknown>) => SearchResult }[] = [
      { route: '/customers', type: 'Customer', load: api.getCustomers, fields: ['customerNo', 'name', 'industry', 'email', 'city', 'state'], to: (r) => ({ title: String(r.name ?? ''), detail: `${r.customerNo ?? ''} · ${r.city ?? ''}${r.state ? `, ${r.state}` : ''}`, to: '/customers', type: 'Customer' }) },
      { route: '/leads', type: 'Lead', load: api.getLeads, fields: ['leadNo', 'name', 'company', 'email', 'status'], to: (r) => ({ title: String(r.name ?? ''), detail: `${r.leadNo ?? ''} · ${r.company ?? r.status ?? ''}`, to: '/leads', type: 'Lead' }) },
      { route: '/orders', type: 'Order', load: api.getOrders, fields: ['orderNo', 'customerName', 'status', 'salesRep'], to: (r) => ({ title: String(r.orderNo ?? ''), detail: `${r.customerName ?? ''} · ${r.status ?? ''}`, to: '/orders', type: 'Order' }) },
      { route: '/invoices', type: 'Invoice', load: api.getInvoices, fields: ['invoiceNo', 'customerName', 'status', 'orderNo'], to: (r) => ({ title: String(r.invoiceNo ?? ''), detail: `${r.customerName ?? ''} · ${r.status ?? ''}`, to: '/invoices', type: 'Invoice' }) },
      { route: '/payables', type: 'Vendor invoice', load: api.getVendorInvoices, fields: ['vendorInvoiceNo', 'vendorName', 'poNo', 'status'], to: (r) => ({ title: String(r.vendorInvoiceNo ?? ''), detail: `${r.vendorName ?? ''} · ${r.poNo ?? ''}`, to: '/payables', type: 'Vendor invoice' }) },
      { route: '/inventory', type: 'Item', load: api.getProducts, fields: ['sku', 'name', 'category', 'warehouse'], to: (r) => ({ title: String(r.name ?? ''), detail: `${r.sku ?? ''} · ${r.warehouse ?? ''}`, to: '/inventory', type: 'Item' }) },
      { route: '/assets', type: 'Asset', load: api.getAssets, fields: ['assetTag', 'serialNumber', 'name', 'productName', 'customerName'], to: (r) => ({ title: String(r.name ?? r.assetTag ?? ''), detail: `${r.assetTag ?? ''} · ${r.customerName ?? ''}`, to: '/assets', type: 'Asset' }) },
      { route: '/service-requests', type: 'Service request', load: api.getServiceRequests, fields: ['requestNo', 'subject', 'customerName', 'status'], to: (r) => ({ title: String(r.subject ?? ''), detail: `${r.requestNo ?? ''} · ${r.status ?? ''}`, to: '/service-requests', type: 'Service request' }) },
      { route: '/contracts', type: 'Contract', load: api.getContracts, fields: ['contractNo', 'name', 'customerName', 'status'], to: (r) => ({ title: String(r.name ?? ''), detail: `${r.contractNo ?? ''} · ${r.customerName ?? ''}`, to: '/contracts', type: 'Contract' }) },
    ]
    const timer = window.setTimeout(async () => {
      const loaded = await Promise.all(sources.filter((source) => canAccessRoute(user.role, source.route)).map(async (source) => {
        try {
          const rows = await source.load() as Record<string, unknown>[]
          return rows.filter((row) => source.fields.some((field) => String(row[field] ?? '').toLocaleLowerCase().includes(query))).slice(0, 5).map(source.to)
        } catch { return [] }
      }))
      if (active) { setResults(loaded.flat().slice(0, 12)); setSearching(false) }
    }, 220)
    return () => { active = false; window.clearTimeout(timer) }
  }, [search, user.role])

  useEffect(() => {
    let active = true
    void Promise.all([
      api.dashboard(),
      canAccessRoute(user.role, '/purchasing') ? api.getPurchaseOrders().catch(() => []) : Promise.resolve([]),
      canAccessRoute(user.role, '/payables') ? api.getVendorInvoices().catch(() => []) : Promise.resolve([]),
    ]).then(([stats, purchaseOrders, vendorInvoices]) => {
      if (!active) return
      const today = new Date().toISOString().slice(0, 10)
      const next: AlertItem[] = [
        { label: 'Overdue invoices', detail: 'Review receivables and follow up', to: '/invoices', count: canAccessRoute(user.role, '/invoices') ? stats.overdueInvoices : 0 },
        { label: 'Low or out of stock', detail: 'Review replenishment needs', to: '/inventory', count: canAccessRoute(user.role, '/inventory') ? stats.lowStockItems : 0 },
        { label: 'Open service requests', detail: 'Review the service queue', to: '/service-requests', count: canAccessRoute(user.role, '/service-requests') ? stats.openServiceRequests : 0 },
        { label: 'Purchase orders awaiting approval', detail: 'Review submitted procurement requests', to: '/purchasing', count: user.role === 'admin' ? purchaseOrders.filter((order) => order.status === 'awaiting_approval').length : 0 },
        { label: 'Overdue vendor invoices', detail: 'Review supplier payments in Accounts Payable', to: '/payables', count: vendorInvoices.filter((invoice) => invoice.balanceDue > 0 && invoice.dueDate < today).length },
      ].filter((item) => item.count > 0)
      setAlerts(next)
    }).catch(() => setAlerts([]))
    return () => { active = false }
  }, [user.role, location.pathname])

  useEffect(() => {
    const closeOnOutside = (event: MouseEvent) => {
      if (!searchRef.current?.contains(event.target as Node)) setSearchOpen(false)
      if (!alertsRef.current?.contains(event.target as Node)) setAlertsOpen(false)
    }
    document.addEventListener('mousedown', closeOnOutside)
    return () => document.removeEventListener('mousedown', closeOnOutside)
  }, [])

  const openResult = (result: SearchResult) => {
    navigate(result.to)
    setSearch('')
    setSearchOpen(false)
  }

  return (
    <header className="topbar">
      <button className="mobile-menu-button" type="button" aria-label="Open navigation" aria-controls="primary-navigation" onClick={onMenuClick}>
        <Menu size={19} />
      </button>
      <div className="topbar-context"><span>GSTS CUSTOM ERP</span><strong>{pageName}</strong></div>
      <div className="topbar-search-wrap" ref={searchRef}>
        <div className="topbar-search">
          <Search size={16} />
          <input value={search} onFocus={() => setSearchOpen(true)} onChange={(event) => { setSearch(event.target.value); setSearchOpen(true) }} placeholder="Search leads, customers, orders..." aria-label="Search records" />
          {search && <button type="button" className="search-clear" onClick={() => { setSearch(''); setSearchOpen(false) }} aria-label="Clear search"><X size={14} /></button>}
        </div>
        {searchOpen && search.trim().length >= 2 && <div className="search-results" role="listbox">
          {searching ? <div className="search-empty">Searching your records...</div> : results.length ? results.map((result, index) => <button className="search-result" key={`${result.type}-${result.title}-${index}`} type="button" onClick={() => openResult(result)}><span className="search-result-type">{result.type}</span><strong>{result.title}</strong><small>{result.detail}</small></button>) : <div className="search-empty">No matching records found.</div>}
        </div>}
      </div>
      <div className="topbar-actions">
        <div className="alert-wrap" ref={alertsRef}>
          <button className="icon-button" type="button" aria-label={`Alerts${alertCount ? `, ${alertCount} items` : ''}`} title="Operational alerts" onClick={() => setAlertsOpen((open) => !open)}>
            <Bell size={18} />{alertCount > 0 && <span className="alert-count">{alertCount > 99 ? '99+' : alertCount}</span>}
          </button>
          {alertsOpen && <div className="alerts-popover"><div className="alerts-heading"><strong>Operational alerts</strong><span>{alertCount} open</span></div>{alerts.length ? alerts.map((item) => <button className="alert-item" key={item.label} type="button" onClick={() => { navigate(item.to); setAlertsOpen(false) }}><span className="alert-number">{item.count}</span><span><strong>{item.label}</strong><small>{item.detail}</small></span></button>) : <div className="search-empty">No open operational alerts.</div>}</div>}
        </div>
        <div className="user-context"><strong>{user.name}</strong><span>{user.role.replace('_', ' ')}</span></div>
        <button className="avatar" type="button" title="Account options" onClick={() => setSignOutOpen(true)} aria-label={`Account options for ${user.name}`}>{user.name.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase()}</button>
      </div>
      <Modal
        title="Sign out of GSTS Custom ERP?"
        open={signOutOpen}
        onClose={() => setSignOutOpen(false)}
        footer={<>
          <button className="btn btn-secondary" type="button" onClick={() => setSignOutOpen(false)}>Stay signed in</button>
          <button className="btn btn-primary" type="button" onClick={logout}><LogOut size={16} /> Sign out</button>
        </>}
      >
        <p className="signout-confirm-copy">Signed in as <strong>{user.name}</strong> ({user.role.replace('_', ' ')}).</p>
      </Modal>
    </header>
  )
}
