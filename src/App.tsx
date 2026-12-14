import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AppShell } from './components/layout/AppShell'
import { Dashboard } from './pages/Dashboard'
import { Inventory } from './pages/Inventory'
import { InventoryCategories } from './pages/InventoryCategories'
import { Warehouses } from './pages/Warehouses'
import { Orders } from './pages/Orders'
import { Invoices } from './pages/Invoices'
import { Payables } from './pages/Payables'
import { Customers } from './pages/Customers'
import { FieldServices } from './pages/FieldServices'
import { ServiceRequests } from './pages/ServiceRequests'
import { Assets } from './pages/Assets'
import { Contracts } from './pages/Contracts'
import { Purchasing } from './pages/Purchasing'
import { AuthGate } from './auth/AuthGate'
import { Users } from './pages/Users'
import { Leads } from './pages/Leads'
import { useAuth } from './auth/AuthGate'
import { canAccessRoute, homeRoute } from './auth/roles'
import type { ErpRole } from './types'
import type { ReactNode } from 'react'

function ModuleRoute({ path, roles, children }: { path: string; roles: ErpRole[]; children: ReactNode }) {
  const { user } = useAuth()
  const location = useLocation()
  return roles.includes(user.role) && canAccessRoute(user.role, path)
    ? <>{children}</>
    : <Navigate to={homeRoute(user.role)} replace state={{ deniedPath: location.pathname }} />
}

export default function App() {
  return <AuthGate><Routes>
      <Route element={<AppShell />}>
        <Route index element={<Dashboard />} />
        <Route path="inventory" element={<ModuleRoute path="/inventory" roles={['admin', 'inventory', 'procurement', 'service_manager', 'field_tech']}><Inventory /></ModuleRoute>} />
        <Route path="inventory/categories" element={<ModuleRoute path="/inventory/categories" roles={['admin', 'inventory']}><InventoryCategories /></ModuleRoute>} />
        <Route path="inventory/warehouses" element={<ModuleRoute path="/inventory/warehouses" roles={['admin', 'inventory']}><Warehouses /></ModuleRoute>} />
        <Route path="purchasing" element={<ModuleRoute path="/purchasing" roles={['admin', 'procurement', 'inventory']}><Purchasing /></ModuleRoute>} />
        <Route path="users" element={<ModuleRoute path="/users" roles={['admin']}><Users /></ModuleRoute>} />
        <Route path="orders" element={<ModuleRoute path="/orders" roles={['admin', 'sales', 'finance']}><Orders /></ModuleRoute>} />
        <Route path="invoices" element={<ModuleRoute path="/invoices" roles={['admin', 'finance']}><Invoices /></ModuleRoute>} />
        <Route path="payables" element={<ModuleRoute path="/payables" roles={['admin', 'finance']}><Payables /></ModuleRoute>} />
        <Route path="customers" element={<ModuleRoute path="/customers" roles={['admin', 'sales', 'finance', 'service_manager']}><Customers /></ModuleRoute>} />
        <Route path="leads" element={<ModuleRoute path="/leads" roles={['admin', 'sales']}><Leads /></ModuleRoute>} />
        <Route path="field-services" element={<ModuleRoute path="/field-services" roles={['admin', 'service_manager', 'field_tech']}><FieldServices /></ModuleRoute>} />
        <Route path="service-requests" element={<ModuleRoute path="/service-requests" roles={['admin', 'service_manager', 'field_tech']}><ServiceRequests /></ModuleRoute>} />
        <Route path="assets" element={<ModuleRoute path="/assets" roles={['admin', 'service_manager', 'field_tech']}><Assets /></ModuleRoute>} />
        <Route path="contracts" element={<ModuleRoute path="/contracts" roles={['admin', 'sales', 'service_manager', 'field_tech']}><Contracts /></ModuleRoute>} />
        <Route path="*" element={<RoleHome />} />
      </Route>
  </Routes></AuthGate>
}

function RoleHome() {
  const { user } = useAuth()
  return <Navigate to={homeRoute(user.role)} replace />
}
