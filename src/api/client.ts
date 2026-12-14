import type {
  Asset,
  Customer,
  DashboardStats,
  ErpUser,
  FieldWorkOrder,
  Invoice,
  InvoiceLine,
  InvoicePayment,
  InvoicingSettings,
  CustomerPayment,
  InventoryTransaction,
  OrderLine,
  TaxRule,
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
  ArAgingReport,
  ArCollectionData,
  ArSettings,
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

  getARAging: (asOf?: string) => request<ArAgingReport>(`/ar/aging${asOf ? `?asOf=${encodeURIComponent(asOf)}` : ''}`),
  getARCollections: () => request<ArCollectionData>('/ar/collections'),
  getARCollectionHistory: (customerId: string) => request<Record<string, unknown>>(`/ar/collections/${customerId}/history`),
  addARCollectionNote: (body: Record<string, unknown>) =>
    request<{ id: string }>('/ar/collections/notes', { method: 'POST', body: JSON.stringify(body) }),
  createARCollectionTask: (body: Record<string, unknown>) =>
    request<{ id: string }>('/ar/collections/tasks', { method: 'POST', body: JSON.stringify(body) }),
  updateARCollectionTask: (id: string, status: string) =>
    request<{ id: string; status: string }>(`/ar/collections/tasks/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  setARCollectionOwner: (customerId: string, ownerId: string) =>
    request<{ customerId: string; ownerId: string | null }>(`/ar/collections/${customerId}/owner`, { method: 'PATCH', body: JSON.stringify({ ownerId }) }),
  getARSettings: () => request<ArSettings>('/ar/settings'),
  updateARSettings: (body: Partial<ArSettings>) =>
    request<ArSettings>('/ar/settings', { method: 'PATCH', body: JSON.stringify(body) }),
  getARReminderHistory: () => request<Array<Record<string, unknown>>>('/ar/reminders/history'),
  getCreditOverrideRequests: () => request<Array<Record<string, unknown>>>('/ar/credit-overrides'),
  decideCreditOverride: (id: string, decision: 'approve' | 'reject', note = '') =>
    request<{ id: string; status: string }>(`/ar/credit-overrides/${id}/approval`, { method: 'PATCH', body: JSON.stringify({ decision, note }) }),
  getBillableServiceRequests: () => request<Array<Record<string, unknown>>>('/ar/billable-service-requests'),
  approveServiceRequestBilling: (id: string, amount: number) =>
    request<{ id: string; status: string; amount: number }>(`/ar/service-requests/${id}/billing-approval`, { method: 'PATCH', body: JSON.stringify({ amount }) }),
  invoiceServiceRequest: (id: string) =>
    request<{ id: string; serviceRequestId: string }>(`/ar/service-requests/${id}/invoice`, { method: 'POST' }),
  getBillableMilestones: () => request<Array<Record<string, unknown>>>('/ar/billing-milestones'),
  createContractMilestone: (contractId: string, body: Record<string, unknown>) =>
    request<{ id: string; status: string }>(`/ar/contracts/${contractId}/milestones`, { method: 'POST', body: JSON.stringify(body) }),
  invoiceBillingMilestone: (id: string) =>
    request<{ id: string; milestoneId: string }>(`/ar/billing-milestones/${id}/invoice`, { method: 'POST' }),

  getCustomers: () => request<Customer[]>('/customers'),
  createCustomer: (body: Partial<Customer>) =>
    request<Customer>('/customers', { method: 'POST', body: JSON.stringify(body) }),
  updateCustomer: (id: string, body: Partial<Customer>) =>
    request<Customer>(`/customers/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),

  getProducts: () => request<Product[]>('/products'),
  createProduct: (body: Record<string, unknown>) =>
    request<Product>('/products', { method: 'POST', body: JSON.stringify(body) }),

  getOrders: () => request<SalesOrder[]>('/orders'),
  getOrderLines: (orderId: string) => request<OrderLine[]>(`/orders/${orderId}/lines`),
  getOrderShipments: (orderId: string) => request<Array<Record<string, unknown>>>(`/orders/${orderId}/shipments`),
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
  getInvoicingSettings: () => request<InvoicingSettings>('/invoicing/settings'),
  updateInvoicingSettings: (body: Record<string, unknown>) =>
    request<{ ok: boolean }>('/invoicing/settings', { method: 'PATCH', body: JSON.stringify(body) }),
  getTaxRules: () => request<TaxRule[]>('/tax-rules'),
  createTaxRule: (body: Record<string, unknown>) =>
    request<TaxRule>('/tax-rules', { method: 'POST', body: JSON.stringify(body) }),
  invoicePdfUrl: (id: string, download = false) => {
    const token = sessionStorage.getItem(AUTH_TOKEN_KEY)
    const base = import.meta.env.VITE_API_URL || '/api'
    return `${base}/invoices/${id}/pdf?${download ? 'download=1&' : ''}access_token=${encodeURIComponent(token || '')}`
  },
  fetchInvoicePdfBlob: async (id: string, download = false) => {
    const token = sessionStorage.getItem(AUTH_TOKEN_KEY)
    const base = import.meta.env.VITE_API_URL || '/api'
    const response = await fetch(`${base}/invoices/${id}/pdf${download ? '?download=1' : ''}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
    if (!response.ok) {
      let message = `PDF failed (${response.status})`
      try { const body = await response.json(); if (body?.error) message = body.error } catch { /* ignore */ }
      throw new Error(message)
    }
    return response.blob()
  },
  getInvoiceEmailHistory: (id: string) => request<Array<Record<string, unknown>>>(`/invoices/${id}/email-history`),
  sendInvoiceEmail: (id: string, body: { toEmail: string; subject?: string; message?: string }) =>
    request<{ eventId: string; status: string; message?: string }>(`/invoices/${id}/email`, { method: 'POST', body: JSON.stringify(body) }),
  getInvoiceReminders: (id: string) => request<Array<Record<string, unknown>>>(`/invoices/${id}/reminders`),
  sendInvoiceReminder: (id: string, body: Record<string, unknown>) =>
    request<{ id: string; status: string }>(`/invoices/${id}/reminders`, { method: 'POST', body: JSON.stringify(body) }),
  createCreditNote: (id: string, body: Record<string, unknown> = {}) =>
    request<Invoice>(`/invoices/${id}/credit-note`, { method: 'POST', body: JSON.stringify(body) }),
  exportGstRegister: async (kind: 'invoices' | 'credit-notes' | 'gstr1' | 'gstr3b', from: string, to: string, format: 'json' | 'csv' = 'csv') => {
    const token = sessionStorage.getItem(AUTH_TOKEN_KEY)
    const base = import.meta.env.VITE_API_URL || '/api'
    const path = kind === 'invoices' || kind === 'credit-notes'
      ? `/gst/registers/${kind}`
      : `/gst/exports/${kind}`
    const response = await fetch(`${base}${path}?from=${from}&to=${to}&format=${format}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
    if (!response.ok) throw new Error('Export failed')
    if (format === 'csv') return response.blob()
    return response.json()
  },
  getCustomerPayments: (customerId?: string) =>
    request<CustomerPayment[]>(`/customer-payments${customerId ? `?customerId=${customerId}` : ''}`),
  getCustomerPayment: (id: string) => request<CustomerPayment>(`/customer-payments/${id}`),
  createCustomerPayment: (body: Record<string, unknown>) =>
    request<CustomerPayment & { duplicateWarning?: boolean }>('/customer-payments', { method: 'POST', body: JSON.stringify(body) }),
  reverseCustomerPayment: (id: string, body: Record<string, unknown> = {}) =>
    request<{ id: string; status: string }>(`/customer-payments/${id}/reverse`, { method: 'POST', body: JSON.stringify(body) }),
  fetchPaymentReceiptPdf: async (id: string, download = false) => {
    const token = sessionStorage.getItem(AUTH_TOKEN_KEY)
    const base = import.meta.env.VITE_API_URL || '/api'
    const response = await fetch(`${base}/customer-payments/${id}/receipt.pdf${download ? '?download=1' : ''}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
    if (!response.ok) throw new Error('Receipt PDF failed')
    return response.blob()
  },
  applyCustomerCredit: (customerId: string, body: Record<string, unknown>) =>
    request<{ applied: number; creditBalance: number }>(`/customers/${customerId}/apply-credit`, { method: 'POST', body: JSON.stringify(body) }),
  getCustomerCreditLedger: (customerId: string) =>
    request<Array<Record<string, unknown>>>(`/customers/${customerId}/credit-ledger`),
  getCustomerPaymentHistory: (customerId: string) =>
    request<{ payments: CustomerPayment[]; transactions: Array<Record<string, unknown>>; refunds: Array<Record<string, unknown>> }>(`/customers/${customerId}/payment-history`),
  createPaymentRefund: (body: Record<string, unknown>) =>
    request<{ id: string; refundNo: string; status: string }>('/payment-refunds', { method: 'POST', body: JSON.stringify(body) }),
  getPaymentRefunds: () => request<Array<Record<string, unknown>>>('/payment-refunds'),
  authorizePaymentRefund: (id: string, body: Record<string, unknown>) =>
    request<{ id: string; status: string }>(`/payment-refunds/${id}/authorize`, { method: 'PATCH', body: JSON.stringify(body) }),
  getBankAccounts: () => request<Array<Record<string, unknown>>>('/bank-accounts'),
  importBankStatement: (body: Record<string, unknown>) =>
    request<{ id: string; lineCount: number }>('/bank-statements/import', { method: 'POST', body: JSON.stringify(body) }),
  getBankStatements: () => request<Array<Record<string, unknown>>>('/bank-statements'),
  getBankStatementLines: (id: string) => request<Array<Record<string, unknown>>>(`/bank-statements/${id}/lines`),
  matchBankStatementLine: (id: string, customerPaymentId: string) =>
    request<{ status: string }>(`/bank-statement-lines/${id}/match`, { method: 'POST', body: JSON.stringify({ customerPaymentId }) }),
  createCreditNoteAdvanced: (invoiceId: string, body: Record<string, unknown>) =>
    request<Invoice>(`/invoices/${invoiceId}/credit-notes`, { method: 'POST', body: JSON.stringify(body) }),
  approveCreditNote: (id: string, body: Record<string, unknown> = {}) =>
    request<Invoice>(`/credit-notes/${id}/approval`, { method: 'PATCH', body: JSON.stringify(body) }),
  getInvoiceDocuments: (id: string) => request<Array<Record<string, unknown>>>(`/invoices/${id}/documents`),
  addInvoiceDocument: (id: string, body: Record<string, unknown>) =>
    request<{ id: string }>(`/invoices/${id}/documents`, { method: 'POST', body: JSON.stringify(body) }),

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
  shipOrder: (id: string, lines?: Array<{ lineId: string; quantity: number }>, notes?: string) =>
    request<SalesOrder & { shipmentId: string; shipmentNo: string; fullyShipped: boolean }>(`/orders/${id}/ship`, { method: 'PATCH', body: JSON.stringify({ lines, notes }) }),
  requestCreditOverride: (id: string, reason: string) =>
    request<{ id: string; status: string }>(`/orders/${id}/credit-override`, { method: 'POST', body: JSON.stringify({ reason }) }),
  invoiceOrder: (id: string, lines?: Array<{ orderLineId: string; quantity: number }>) =>
    request<Invoice>(`/orders/${id}/invoice`, { method: 'POST', body: JSON.stringify({ lines }) }),
}

export interface AuthUser { id: string; name: string; email: string; role: ErpRole }
