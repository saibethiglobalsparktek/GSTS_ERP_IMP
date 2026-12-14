import type { ErpRole } from '../types'

export const roleLabels: Record<ErpRole, string> = {
  admin: 'ERP Administrator',
  sales: 'Sales & Order Management',
  procurement: 'Procurement',
  inventory: 'Inventory Control',
  finance: 'Finance & Receivables',
  service_manager: 'Service Manager',
  field_tech: 'Field Service',
}

export const roleRoutes: Record<ErpRole, string[]> = {
  admin: ['/', '/inventory', '/inventory/categories', '/inventory/warehouses', '/purchasing', '/payables', '/users', '/orders', '/invoices', '/customers', '/leads', '/field-services', '/service-requests', '/assets', '/contracts'],
  sales: ['/', '/orders', '/customers', '/leads', '/contracts'],
  procurement: ['/', '/purchasing', '/inventory'],
  inventory: ['/', '/inventory', '/inventory/categories', '/inventory/warehouses', '/purchasing'],
  finance: ['/', '/invoices', '/payables', '/customers', '/orders'],
  service_manager: ['/', '/field-services', '/service-requests', '/assets', '/contracts', '/customers', '/inventory'],
  field_tech: ['/', '/field-services', '/service-requests', '/assets', '/contracts', '/inventory'],
}

export function canAccessRoute(role: ErpRole, path: string) {
  return roleRoutes[role].includes(path)
}

export function homeRoute(role: ErpRole) {
  return role === 'admin' || role === 'sales' || role === 'finance' ? '/' : roleRoutes[role][1]
}
