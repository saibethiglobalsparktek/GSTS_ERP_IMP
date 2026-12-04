import { Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from './components/layout/AppShell'
import { Dashboard } from './pages/Dashboard'
import { Inventory } from './pages/Inventory'
import { Orders } from './pages/Orders'
import { Invoices } from './pages/Invoices'
import { Customers } from './pages/Customers'
import { FieldServices } from './pages/FieldServices'
import { ServiceRequests } from './pages/ServiceRequests'
import { Assets } from './pages/Assets'
import { Contracts } from './pages/Contracts'
import { Purchasing } from './pages/Purchasing'
import { AuthGate } from './auth/AuthGate'
import { Users } from './pages/Users'

export default function App() {
  return <AuthGate><Routes>
      <Route element={<AppShell />}>
        <Route index element={<Dashboard />} />
        <Route path="inventory" element={<Inventory />} />
        <Route path="purchasing" element={<Purchasing />} />
        <Route path="users" element={<Users />} />
        <Route path="orders" element={<Orders />} />
        <Route path="invoices" element={<Invoices />} />
        <Route path="customers" element={<Customers />} />
        <Route path="field-services" element={<FieldServices />} />
        <Route path="service-requests" element={<ServiceRequests />} />
        <Route path="assets" element={<Assets />} />
        <Route path="contracts" element={<Contracts />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
  </Routes></AuthGate>
}
