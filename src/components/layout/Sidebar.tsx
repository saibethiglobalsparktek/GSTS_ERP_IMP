import { NavLink } from 'react-router-dom'
import { useAuth } from '../../auth/AuthGate'
import { canAccessRoute, roleLabels } from '../../auth/roles'
import {
  Boxes,
  ClipboardList,
  FileText,
  Handshake,
  HardDrive,
  LayoutDashboard,
  PackageSearch,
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
    label: 'Overview',
    items: [{ to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true }],
  },
  {
    label: 'Operations',
    items: [
      { to: '/inventory', label: 'Inventory', icon: Boxes },
      { to: '/purchasing', label: 'Purchasing', icon: ShoppingCart },
      { to: '/orders', label: 'Orders', icon: ClipboardList },
      { to: '/invoices', label: 'Invoices', icon: FileText },
    ],
  },
  {
    label: 'CRM & Service',
    items: [
      { to: '/customers', label: 'Customers', icon: Users },
      { to: '/field-services', label: 'Field Services', icon: Wrench },
      { to: '/service-requests', label: 'Service Requests', icon: PackageSearch },
      { to: '/assets', label: 'Assets / Installed Base', icon: HardDrive },
      { to: '/contracts', label: 'Service Contracts', icon: Handshake },
    ],
  },
]

export function Sidebar() {
  const { user } = useAuth()
  const visibleSections = sections.map((section) => ({
    ...section,
    items: section.items.filter((item) => canAccessRoute(user.role, item.to)),
  })).filter((section) => section.items.length > 0)

  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-mark">F</div>
        <div className="brand-text">
          <strong>ForgeERP</strong>
          <span>{roleLabels[user.role]}</span>
        </div>
      </div>

      {visibleSections.map((section) => (
        <nav className="nav-section" key={section.label} aria-label={section.label}>
          <div className="nav-label">{section.label}</div>
          {section.items.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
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
        <NavLink to="/users" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}><UserCog size={18} /><span>Users & access</span></NavLink>
      </nav>}

      <div className="sidebar-footer">
        Org: Forge Industrial Systems
        <br />
        Environment: Demo
      </div>
    </aside>
  )
}
