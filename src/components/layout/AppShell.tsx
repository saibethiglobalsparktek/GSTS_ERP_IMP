import { Outlet } from 'react-router-dom'
import { useState } from 'react'
import { Sidebar } from './Sidebar'
import { TopBar } from './TopBar'

export function AppShell() {
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <div className={`app-shell${menuOpen ? ' menu-open' : ''}`}>
      <Sidebar open={menuOpen} onClose={() => setMenuOpen(false)} />
      {menuOpen ? <button className="sidebar-overlay" type="button" aria-label="Close navigation" onClick={() => setMenuOpen(false)} /> : null}
      <div className="main">
        <TopBar onMenuClick={() => setMenuOpen((open) => !open)} />
        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
