export type EntityStatus =
  | 'active'
  | 'inactive'
  | 'draft'
  | 'open'
  | 'closed'
  | 'cancelled'

export interface Customer {
  id: string
  customerNo: string
  name: string
  type: 'business' | 'individual'
  industry: string
  status: 'active' | 'inactive' | 'prospect'
  email: string
  phone: string
  city: string
  state: string
  accountManager: string
  creditLimit: number
  accountsReceivable: number
  unbilledOrderValue: number
  availableCredit: number
  paymentTerms: string
  openOrders: number
  lifetimeValue: number
}

export interface Product {
  id: string
  sku: string
  name: string
  category: string
  productType: 'stock' | 'service' | 'kit' | 'asset'
  uom: string
  unitCost: number
  listPrice: number
  qtyOnHand: number
  qtyReserved: number
  qtyAvailable: number
  reorderPoint: number
  warehouse: string
  isSerialized: boolean
  status: 'in_stock' | 'low_stock' | 'out_of_stock'
}

export interface SalesOrder {
  id: string
  orderNo: string
  customerId: string
  customerName: string
  status: 'draft' | 'confirmed' | 'picking' | 'shipped' | 'delivered' | 'cancelled' | 'closed'
  orderDate: string
  requestedDate: string
  warehouse: string
  subtotal: number
  taxAmount: number
  shippingAmount: number
  totalAmount: number
  salesRep: string
  lineCount: number
}

export interface OrderLine {
  id: string
  orderId: string
  lineNo: number
  sku: string
  productName: string
  quantity: number
  qtyShipped: number
  unitPrice: number
  lineTotal: number
}

export interface Invoice {
  id: string
  invoiceNo: string
  customerId: string
  customerName: string
  orderNo?: string
  status: 'draft' | 'sent' | 'partial' | 'paid' | 'void' | 'overdue'
  invoiceDate: string
  dueDate: string
  subtotal: number
  taxAmount: number
  totalAmount: number
  amountPaid: number
  balanceDue: number
  notes?: string
}

export interface InvoiceLine {
  id: string
  invoiceId: string
  lineNo: number
  productId?: string
  sku: string
  productName: string
  description: string
  quantity: number
  unitPrice: number
  taxRate: number
  lineTotal: number
}

export interface InvoicePayment {
  id: string
  invoiceId: string
  paymentNo: string
  paymentDate: string
  amount: number
  method: string
  reference: string
}

export interface Asset {
  id: string
  assetTag: string
  serialNumber: string
  name: string
  productName: string
  customerId: string
  customerName: string
  status: 'installed' | 'in_service' | 'under_repair' | 'decommissioned' | 'spare'
  installDate: string
  warrantyEnd: string
  location: string
  healthStatus: 'healthy' | 'warning' | 'critical'
  contractNo?: string
}

export interface ServiceContract {
  id: string
  contractNo: string
  customerId: string
  customerName: string
  name: string
  contractType: 'warranty' | 'maintenance' | 'support' | 'sla'
  status: 'draft' | 'active' | 'expired' | 'cancelled' | 'renewed'
  startDate: string
  endDate: string
  slaResponseHours: number
  slaResolveHours: number
  coverage: string
  annualValue: number
  assetCount: number
}

export interface ServiceRequest {
  id: string
  requestNo: string
  customerId: string
  customerName: string
  assetTag?: string
  contractNo?: string
  priority: 'low' | 'medium' | 'high' | 'critical'
  status: 'open' | 'assigned' | 'in_progress' | 'on_hold' | 'resolved' | 'closed' | 'cancelled'
  requestType: 'break_fix' | 'preventive' | 'install' | 'inspection' | 'consulting'
  subject: string
  description: string
  reportedAt: string
  dueAt: string
  assignee?: string
}

export interface FieldWorkOrder {
  id: string
  workOrderNo: string
  requestNo: string
  customerName: string
  technician: string
  status: 'scheduled' | 'en_route' | 'on_site' | 'completed' | 'cancelled'
  scheduledStart: string
  scheduledEnd: string
  site: string
  priority: 'low' | 'medium' | 'high' | 'critical'
}

export interface DashboardStats {
  openOrders: number
  lowStockItems: number
  overdueInvoices: number
  openServiceRequests: number
  activeContracts: number
  todaysWorkOrders: number
  revenueMTD: number
  inventoryValue: number
}

export interface Lead {
  id: string; leadNo: string; name: string; company: string | null; email: string | null;
  phone: string | null; source: string | null; status: 'new' | 'contacted' | 'qualified' | 'unqualified' | 'won' | 'lost';
  followUpAt: string | null; assignedTo: string | null; assignedName: string | null;
  createdBy: string; createdByName: string; createdAt: string; updatedAt: string;
}
export interface LeadDashboard {
  totalLeads: number; totalCustomers: number; openLeads: number; unassignedLeads: number;
  pendingFollowUps: number; recentActivities: { id: string; type: string; details: string; createdAt: string; leadId: string; leadNo: string; leadName: string; userName: string }[];
}
export interface LeadHistory {
  assignments: { action: string; createdAt: string; assignedByName: string; assignedToName: string | null }[];
  activities: { type: string; details: string; createdAt: string; userName: string }[];
}

export interface CustomerActivity {
  id: string
  customerId: string
  customerName: string
  activityType: 'task' | 'follow_up' | 'call' | 'meeting' | 'note'
  subject: string
  scheduledAt: string
  status: 'scheduled' | 'completed' | 'cancelled'
  notes: string | null
  createdBy: string
  createdByName: string
  createdAt: string
  updatedAt: string
}

export interface CustomerActivityHistory {
  id: string
  eventType: string
  details: string
  createdAt: string
  actorName: string
}

export interface Opportunity {
  id: string
  opportunityNo: string
  customerId: string
  customerName: string
  name: string
  estimatedValue: number
  expectedCloseDate: string | null
  stage: 'qualification' | 'needs_analysis' | 'proposal' | 'negotiation' | 'won' | 'lost'
  notes: string | null
  createdAt: string
  updatedAt: string
}

export interface Vendor {
  id: string
  vendorNo: string
  name: string
  email: string
  phone: string
  status: string
}

export interface PurchaseOrder {
  id: string
  poNo: string
  vendorId: string
  vendorName: string
  warehouse: string
  status: string
  orderDate: string
  expectedDate: string | null
  subtotal: number
  lineCount: number
  createdBy?: string
  approvedBy?: string
  approvedAt?: string | null
  rejectedBy?: string
  rejectedAt?: string | null
  approvalNote?: string | null
}

export interface PurchaseOrderLine {
  id: string
  productId: string
  sku: string
  productName: string
  quantity: number
  qtyReceived: number
  qtyAvailableToInvoice?: number
  unitCost: number
  lineTotal: number
}

export interface VendorInvoice {
  id: string
  vendorName: string
  vendorInvoiceNo: string
  purchaseOrderId: string
  poNo: string
  invoiceDate: string
  dueDate: string
  subtotal: number
  amountPaid: number
  balanceDue: number
  status: 'matched' | 'partial_paid' | 'paid'
  createdBy: string
  createdAt: string
}

export interface InventoryTransaction {
  id: string
  type: string
  quantity: number
  referenceType: string | null
  notes: string | null
  createdAt: string
  sku: string
  productName: string
  warehouse: string
}

export type ErpRole = 'admin' | 'sales' | 'procurement' | 'inventory' | 'finance' | 'service_manager' | 'field_tech'

export interface ErpUser {
  id: string
  email: string
  name: string
  role: ErpRole
  isActive: boolean | number
}

export interface Warehouse { code: string; name: string }
