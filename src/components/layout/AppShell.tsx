import { useState } from 'react'
import { Menu, X } from 'lucide-react'
import { Outlet } from 'react-router-dom'
import { Sidebar } from './Sidebar'
import { TopBar } from './TopBar'
import { ModuleAssistant } from '../ui/ModuleAssistant'

export function AppShell() {
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  return (
    <div className={`app-shell${mobileNavOpen ? ' mobile-nav-open' : ''}`}>
      <Sidebar onNavigate={() => setMobileNavOpen(false)} />
      <div className="main">
        <button className="mobile-nav-toggle" type="button" aria-expanded={mobileNavOpen} aria-label={mobileNavOpen ? 'Close navigation menu' : 'Open navigation menu'} onClick={() => setMobileNavOpen((open) => !open)}>
          {mobileNavOpen ? <X size={18} /> : <Menu size={18} />}
          <span>{mobileNavOpen ? 'Close menu' : 'Menu'}</span>
        </button>
        <TopBar />
        <main className="content">
          <Outlet />
          <ModuleAssistant />
        </main>
      </div>
    </div>
  )
}
