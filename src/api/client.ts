import type {
  Asset,
  Customer,
  DashboardStats,
  ErpUser,
  FieldWorkOrder,
  Invoice,
  InvoiceLine,
  InvoicePayment,
  InventoryTransaction,
  OrderLine,
  PurchaseOrder,
  PurchaseOrderLine,
  VendorInvoice,
  Product,
  SalesOrder,
  ServiceContract,
  ServiceRequest,
  Vendor,
  Warehouse,
  ErpRole,
  Lead,
  LeadDashboard,
  LeadHistory,
  CustomerActivity,
  CustomerActivityHistory,
  Opportunity,
} from '../types'

const API_BASE = import.meta.env.VITE_API_URL || '/api'
export const AUTH_TOKEN_KEY = 'forge-erp-session'

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const token = sessionStorage.getItem(AUTH_TOKEN_KEY)
  const response = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options?.headers ?? {}),
    },
    ...options,
  })

  if (!response.ok) {
    let message = `Request failed (${response.status})`
    try {
      const body = await response.json()
      if (body?.error) message = body.error
    } catch {
      // ignore
    }
    throw new Error(message)
  }

  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}

export const api = {
  authStatus: () => request<{ needsSetup: boolean }>('/auth/status'),
  login: (body: { email: string; password: string }) =>
    request<{ token: string; user: AuthUser }>('/auth/login', { method: 'POST', body: JSON.stringify(body) }),
  setupAdmin: (body: { password: string }) =>
    request<{ token: string; user: AuthUser }>('/auth/setup', { method: 'POST', body: JSON.stringify(body) }),
  currentUser: () => request<AuthUser>('/auth/me'),
  getUsers: () => request<ErpUser[]>('/users'),
  createUser: (body: Record<string, unknown>) =>
    request<ErpUser>('/users', { method: 'POST', body: JSON.stringify(body) }),
  getWarehouses: () => request<Warehouse[]>('/warehouses'),
  health: () => request<{ status: string }>('/health'),
  dashboard: () => request<DashboardStats>('/dashboard'),
  getLeadDashboard: () => request<LeadDashboard>('/lead-dashboard'),
  getLeads: (filters?: { search?: string; status?: string; owner?: string }) => {
    const params = new URLSearchParams()
    Object.entries(filters ?? {}).forEach(([key, value]) => { if (value) params.set(key, value) })
    return request<Lead[]>(`/leads?${params.toString()}`)
  },
  createLead: (body: Partial<Lead>) => request<Lead>('/leads', { method: 'POST', body: JSON.stringify(body) }),
  updateLead: (id: string, body: Partial<Lead>) => request<Lead>(`/leads/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  assignLead: (id: string, assignedTo: string | null) => request<Lead>(`/leads/${id}/assignment`, { method: 'PATCH', body: JSON.stringify({ assignedTo }) }),
  deleteLead: (id: string) => request<void>(`/leads/${id}`, { method: 'DELETE' }),
  getLeadHistory: (id: string) => request<LeadHistory>(`/leads/${id}/history`),
  getSalesExecutives: () => request<{ id: string; name: string; email: string }[]>('/sales-executives'),

  getCustomers: () => request<Customer[]>('/customers'),
  createCustomer: (body: Partial<Customer>) =>
    request<Customer>('/customers', { method: 'POST', body: JSON.stringify(body) }),
  updateCustomer: (id: string, body: Partial<Customer>) =>
    request<Customer>(`/customers/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteCustomer: (id: string) => request<void>(`/customers/${id}`, { method: 'DELETE' }),

  getActivities: (customerId?: string) => request<CustomerActivity[]>(`/activities${customerId ? `?customerId=${encodeURIComponent(customerId)}` : ''}`),
  createActivity: (body: Partial<CustomerActivity>) => request<CustomerActivity>('/activities', { method: 'POST', body: JSON.stringify(body) }),
  updateActivity: (id: string, body: Partial<CustomerActivity>) => request<CustomerActivity>(`/activities/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  getActivityHistory: (id: string) => request<CustomerActivityHistory[]>(`/activities/${id}/history`),
  addActivityComment: (id: string, details: string) => request<{ status: string }>(`/activities/${id}/comments`, { method: 'POST', body: JSON.stringify({ details }) }),
  getOpportunities: () => request<Opportunity[]>('/opportunities'),
  createOpportunity: (body: Partial<Opportunity>) => request<Opportunity>('/opportunities', { method: 'POST', body: JSON.stringify(body) }),
  updateOpportunity: (id: string, body: Partial<Opportunity>) => request<Opportunity>(`/opportunities/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),

  getProducts: () => request<Product[]>('/products'),
  createProduct: (body: Record<string, unknown>) =>
    request<Product>('/products', { method: 'POST', body: JSON.stringify(body) }),

  getOrders: () => request<SalesOrder[]>('/orders'),
  getOrderLines: (orderId: string) => request<OrderLine[]>(`/orders/${orderId}/lines`),
  createOrder: (body: Record<string, unknown>) =>
    request<SalesOrder>('/orders', { method: 'POST', body: JSON.stringify(body) }),

  getInvoices: () => request<Invoice[]>('/invoices'),
  getInvoiceLines: (id: string) => request<InvoiceLine[]>(`/invoices/${id}/lines`),
  getInvoicePayments: (id: string) => request<InvoicePayment[]>(`/invoices/${id}/payments`),
  createInvoice: (body: Record<string, unknown>) =>
    request<Invoice>('/invoices', { method: 'POST', body: JSON.stringify(body) }),
  updateInvoice: (id: string, body: Record<string, unknown>) =>
    request<Invoice>(`/invoices/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  issueInvoice: (id: string) => request<Invoice>(`/invoices/${id}/issue`, { method: 'PATCH' }),
  voidInvoice: (id: string) => request<Invoice>(`/invoices/${id}/void`, { method: 'PATCH' }),
  payInvoice: (id: string, body: { amount: number; method: string; reference?: string; paymentDate?: string }) =>
    request<Invoice>(`/invoices/${id}/pay`, { method: 'PATCH', body: JSON.stringify(body) }),

  getAssets: () => request<Asset[]>('/assets'),
  createAsset: (body: Record<string, unknown>) =>
    request<Asset>('/assets', { method: 'POST', body: JSON.stringify(body) }),

  getContracts: () => request<ServiceContract[]>('/contracts'),
  createContract: (body: Record<string, unknown>) =>
    request<ServiceContract>('/contracts', { method: 'POST', body: JSON.stringify(body) }),
  activateContract: (id: string) =>
    request<ServiceContract>(`/contracts/${id}/activate`, { method: 'PATCH' }),
  cancelContract: (id: string) =>
    request<ServiceContract>(`/contracts/${id}/cancel`, { method: 'PATCH' }),

  getServiceRequests: () => request<ServiceRequest[]>('/service-requests'),
  createServiceRequest: (body: Record<string, unknown>) =>
    request<ServiceRequest>('/service-requests', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateServiceRequestStatus: (id: string, status: string) =>
    request<ServiceRequest>(`/service-requests/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),

  getWorkOrders: () => request<FieldWorkOrder[]>('/work-orders'),
  createWorkOrder: (body: Record<string, unknown>) =>
    request<FieldWorkOrder>('/work-orders', { method: 'POST', body: JSON.stringify(body) }),
  advanceWorkOrder: (id: string) =>
    request<FieldWorkOrder>(`/work-orders/${id}/advance`, { method: 'PATCH' }),
  recordWorkOrderPart: (id: string, body: { productId: string; quantity: number }) =>
    request<{ status: string }>(`/work-orders/${id}/parts`, { method: 'POST', body: JSON.stringify(body) }),

  getTechnicians: () => request<{ id: string; name: string; is_available: number }[]>('/technicians'),

  getInventoryTransactions: () => request<InventoryTransaction[]>('/inventory/transactions'),
  adjustInventory: (body: Record<string, unknown>) =>
    request<{ status: string }>('/inventory/adjustments', { method: 'POST', body: JSON.stringify(body) }),
  getVendors: () => request<Vendor[]>('/vendors'),
  createVendor: (body: Record<string, unknown>) =>
    request<Vendor>('/vendors', { method: 'POST', body: JSON.stringify(body) }),
  getPurchaseOrders: () => request<PurchaseOrder[]>('/purchase-orders'),
  getPurchaseOrderLines: (id: string) => request<PurchaseOrderLine[]>(`/purchase-orders/${id}/lines`),
  createPurchaseOrder: (body: Record<string, unknown>) =>
    request<PurchaseOrder>('/purchase-orders', { method: 'POST', body: JSON.stringify(body) }),
  receivePurchaseOrder: (id: string, lines: { lineId: string; quantity: number }[]) =>
    request<{ status: string; quantityReceived: number }>(`/purchase-orders/${id}/receive`, { method: 'POST', body: JSON.stringify({ lines }) }),
  reviewPurchaseOrder: (id: string, decision: 'approve' | 'reject', note = '') =>
    request<PurchaseOrder>(`/purchase-orders/${id}/approval`, { method: 'PATCH', body: JSON.stringify({ decision, note }) }),
  getVendorInvoices: () => request<VendorInvoice[]>('/vendor-invoices'),
  createVendorInvoice: (body: Record<string, unknown>) =>
    request<VendorInvoice>('/vendor-invoices', { method: 'POST', body: JSON.stringify(body) }),
  payVendorInvoice: (id: string, body: { amount: number; method: string; reference?: string }) =>
    request<VendorInvoice>(`/vendor-invoices/${id}/pay`, { method: 'PATCH', body: JSON.stringify(body) }),
  confirmOrder: (id: string) =>
    request<SalesOrder>(`/orders/${id}/confirm`, { method: 'PATCH' }),
  cancelOrder: (id: string) =>
    request<SalesOrder>(`/orders/${id}/cancel`, { method: 'PATCH' }),
  shipOrder: (id: string) =>
    request<SalesOrder>(`/orders/${id}/ship`, { method: 'PATCH' }),
  invoiceOrder: (id: string) =>
    request<Invoice>(`/orders/${id}/invoice`, { method: 'POST' }),
}

export interface AuthUser { id: string; name: string; email: string; role: ErpRole }
