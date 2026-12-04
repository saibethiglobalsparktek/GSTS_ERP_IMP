import { Bell, Search } from 'lucide-react'
import { useAuth } from '../../auth/AuthGate'

export function TopBar() {
  const { user, logout } = useAuth()
  return (
    <header className="topbar">
      <div className="topbar-search">
        <Search size={16} />
        <input placeholder="Search customers, orders, assets…" aria-label="Search" />
      </div>
      <div className="topbar-actions">
        <button className="btn btn-secondary" type="button" aria-label="Notifications">
          <Bell size={16} />
          Alerts
        </button>
        <div className="avatar" title={user.name}>{user.name.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase()}</div>
        <button className="btn btn-secondary" type="button" onClick={logout}>Sign out</button>
      </div>
    </header>
  )
}
