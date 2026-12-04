import type {
  Asset,
  Customer,
  DashboardStats,
  FieldWorkOrder,
  Invoice,
  OrderLine,
  Product,
  SalesOrder,
  ServiceContract,
  ServiceRequest,
} from '../types'

const API_BASE = import.meta.env.VITE_API_URL || '/api'

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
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
  health: () => request<{ status: string }>('/health'),
  dashboard: () => request<DashboardStats>('/dashboard'),

  getCustomers: () => request<Customer[]>('/customers'),
  createCustomer: (body: Partial<Customer>) =>
    request<Customer>('/customers', { method: 'POST', body: JSON.stringify(body) }),

  getProducts: () => request<Product[]>('/products'),
  createProduct: (body: Record<string, unknown>) =>
    request<Product>('/products', { method: 'POST', body: JSON.stringify(body) }),

  getOrders: () => request<SalesOrder[]>('/orders'),
  getOrderLines: (orderId: string) => request<OrderLine[]>(`/orders/${orderId}/lines`),
  createOrder: (body: Record<string, unknown>) =>
    request<SalesOrder>('/orders', { method: 'POST', body: JSON.stringify(body) }),

  getInvoices: () => request<Invoice[]>('/invoices'),
  createInvoice: (body: Record<string, unknown>) =>
    request<Invoice>('/invoices', { method: 'POST', body: JSON.stringify(body) }),
  payInvoice: (id: string) =>
    request<Invoice>(`/invoices/${id}/pay`, { method: 'PATCH' }),

  getAssets: () => request<Asset[]>('/assets'),
  createAsset: (body: Record<string, unknown>) =>
    request<Asset>('/assets', { method: 'POST', body: JSON.stringify(body) }),

  getContracts: () => request<ServiceContract[]>('/contracts'),
  createContract: (body: Record<string, unknown>) =>
    request<ServiceContract>('/contracts', { method: 'POST', body: JSON.stringify(body) }),

  getServiceRequests: () => request<ServiceRequest[]>('/service-requests'),
  createServiceRequest: (body: Record<string, unknown>) =>
    request<ServiceRequest>('/service-requests', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  getWorkOrders: () => request<FieldWorkOrder[]>('/work-orders'),
  createWorkOrder: (body: Record<string, unknown>) =>
    request<FieldWorkOrder>('/work-orders', { method: 'POST', body: JSON.stringify(body) }),
  advanceWorkOrder: (id: string) =>
    request<FieldWorkOrder>(`/work-orders/${id}/advance`, { method: 'PATCH' }),

  getTechnicians: () => request<{ id: string; name: string; is_available: number }[]>('/technicians'),
}
