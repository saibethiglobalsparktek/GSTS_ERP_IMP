import { NavLink } from 'react-router-dom'
import { useAuth } from '../../auth/AuthGate'
import { canAccessRoute, roleLabels } from '../../auth/roles'
import {
  Boxes,
  ClipboardList,
  CalendarClock,
  FileText,
  Handshake,
  HardDrive,
  LayoutDashboard,
  ContactRound,
  PackageSearch,
  Target,
  Receipt,
  ShoppingCart,
  Users,
  UserCog,
  Wrench,
} from 'lucide-react'

type NavItem = {
  to: string
  label: string
  icon: typeof LayoutDashboard
  end?: boolean
}

const sections: { label: string; items: NavItem[] }[] = [
  {
    label: 'Work area',
    items: [{ to: '/', label: 'Home dashboard', icon: LayoutDashboard, end: true }],
  },
  {
    label: 'Supply chain & finance',
    items: [
      { to: '/inventory', label: 'Inventory', icon: Boxes },
      { to: '/purchasing', label: 'Purchasing', icon: ShoppingCart },
      { to: '/orders', label: 'Orders', icon: ClipboardList },
      { to: '/invoices', label: 'Invoices', icon: FileText },
      { to: '/payables', label: 'Accounts Payable', icon: Receipt },
    ],
  },
  {
    label: 'CRM',
    items: [
      { to: '/customers', label: 'Customers', icon: Users },
      { to: '/leads', label: 'Lead Management', icon: ContactRound },
      { to: '/opportunities', label: 'Opportunities', icon: Target },
      { to: '/activities', label: 'Activities', icon: CalendarClock },
      { to: '/contracts', label: 'Service Contracts', icon: Handshake },
    ],
  },
  {
    label: 'Service operations',
    items: [
      { to: '/field-services', label: 'Field Services', icon: Wrench },
      { to: '/service-requests', label: 'Service Requests', icon: PackageSearch },
      { to: '/assets', label: 'Assets / Installed Base', icon: HardDrive },
    ],
  },
]

export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { user } = useAuth()
  const visibleSections = sections.map((section) => ({
    ...section,
    items: section.items.filter((item) => canAccessRoute(user.role, item.to)),
  })).filter((section) => section.items.length > 0)

  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-mark">S</div>
        <div className="brand-text">
          <strong>SPARKSUITE</strong>
          <span>ERP</span>
        </div>
      </div>

      <div className="workspace-switcher">
        <span className="workspace-icon"><Boxes size={17} /></span>
        <span><small>WORKSPACE</small><strong>Operations</strong></span>
        <span className="workspace-chevron" aria-hidden="true" />
      </div>

      {visibleSections.map((section) => (
        <nav className="nav-section" key={section.label} aria-label={section.label}>
          <div className="nav-label">{section.label}</div>
          {section.items.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={onNavigate}
              className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
            >
              <Icon size={18} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
      ))}

      {user.role === 'admin' && <nav className="nav-section" aria-label="Administration">
        <div className="nav-label">Administration</div>
        <NavLink to="/users" onClick={onNavigate} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}><UserCog size={18} /><span>Users & access</span></NavLink>
      </nav>}

      <div className="sidebar-footer">
        <strong>SPARKSUITE</strong>
        <span className="sidebar-role">{roleLabels[user.role]}</span>
      </div>
    </aside>
  )
}
