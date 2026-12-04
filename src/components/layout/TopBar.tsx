import { Bell, Search } from 'lucide-react'

export function TopBar() {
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
        <div className="avatar" title="Alex Morgan">
          AM
        </div>
      </div>
    </header>
  )
}
