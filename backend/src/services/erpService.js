import { v4 as uuid } from 'uuid'
import { ORG_ID } from '../utils/constants.js'
import {
  mapAsset,
  mapContract,
  mapCustomer,
  mapInvoice,
  mapOrder,
  mapOrderLine,
  mapProduct,
  mapServiceRequest,
  mapWorkOrder,
} from '../utils/mappers.js'
import { getDashboardRows } from '../models/dashboardModel.js'
import { findCustomers, countCustomers, insertCustomer, findCustomerById } from '../models/customerModel.js'
import { findProducts, insertProduct, findProductById } from '../models/productModel.js'
import {
  findOrders,
  findOrderLines,
  countOrders,
  insertOrder,
  findOrderById,
} from '../models/orderModel.js'
import {
  findInvoices,
  countInvoices,
  insertInvoice,
  markInvoicePaid,
  findInvoiceById,
} from '../models/invoiceModel.js'
import { findAssets, countAssets, insertAsset, findAssetById } from '../models/assetModel.js'
import {
  findContracts,
  countContracts,
  insertContract,
  findContractById,
  findActiveContractForCustomer,
} from '../models/contractModel.js'
import {
  findServiceRequests,
  countServiceRequests,
  findAssetIdByTag,
  insertServiceRequest,
  findServiceRequestById,
} from '../models/serviceRequestModel.js'
import {
  findWorkOrders,
  countWorkOrders,
  findServiceRequestByNumber,
  findTechnicianByName,
  insertWorkOrder,
  findWorkOrderById,
  updateWorkOrderStatus,
  findTechnicians,
} from '../models/workOrderModel.js'
import { checkDatabase } from '../models/healthModel.js'
import { HttpError } from '../utils/httpError.js'

export async function health() {
  await checkDatabase()
  return { status: 'ok', database: 'mysql' }
}

export async function dashboard() {
  const [openOrders, lowStock, overdue, openSr, contracts, workOrders, revenue, inventory] =
    await getDashboardRows(ORG_ID)

  return {
    openOrders: Number(openOrders[0].c),
    lowStockItems: Number(lowStock[0].c),
    overdueInvoices: Number(overdue[0].c),
    openServiceRequests: Number(openSr[0].c),
    activeContracts: Number(contracts[0].c),
    todaysWorkOrders: Number(workOrders[0].c),
    revenueMTD: Number(revenue[0].v),
    inventoryValue: Number(inventory[0].v),
  }
}

export async function listCustomers() {
  return (await findCustomers(ORG_ID)).map(mapCustomer)
}

export async function createCustomer(body = {}) {
  const id = uuid()
  const countRows = await countCustomers(ORG_ID)
  const customerNo = body.customerNo || `CUS-${1000 + Number(countRows[0].c) + 1}`

  await insertCustomer({
    id,
    org: ORG_ID,
    customerNo,
    name: body.name || 'New customer',
    industry: body.industry || 'General',
    email: body.email || null,
    phone: body.phone || null,
    city: body.city || null,
    state: body.state || null,
  })

  const rows = await findCustomerById(id)
  return mapCustomer(rows[0])
}

export async function listProducts() {
  return (await findProducts(ORG_ID)).map(mapProduct)
}

export async function createProduct(body = {}) {
  const id = uuid()
  await insertProduct({
    id,
    org: ORG_ID,
    sku: body.sku || `SKU-${Date.now()}`,
    name: body.name || 'New product',
    category: body.category || 'Controllers',
    unitCost: Number(body.unitCost || 0),
    listPrice: Number(body.listPrice || 0),
    reorderPoint: Number(body.reorderPoint || 0),
    qtyOnHand: Number(body.qtyOnHand || 0),
    warehouse: body.warehouse || 'WH-WEST',
  })

  const rows = await findProductById(id)
  return mapProduct(rows[0])
}

export async function listOrders() {
  return (await findOrders(ORG_ID)).map(mapOrder)
}

export async function listOrderLines(id) {
  return (await findOrderLines(id)).map(mapOrderLine)
}

export async function createOrder(body = {}) {
  const id = uuid()
  const countRows = await countOrders(ORG_ID)
  const orderNo = body.orderNo || `SO-${24080 + Number(countRows[0].c) + 1}`
  const subtotal = Number(body.subtotal || body.totalAmount || 0)
  const taxAmount = subtotal * 0.08
  const shippingAmount = 100
  const totalAmount = subtotal + taxAmount + shippingAmount
  const today = new Date().toISOString().slice(0, 10)

  await insertOrder({
    id,
    org: ORG_ID,
    orderNo,
    customerId: body.customerId,
    orderDate: today,
    requestedDate: body.requestedDate || today,
    warehouse: body.warehouse || 'WH-WEST',
    subtotal,
    taxAmount,
    shippingAmount,
    totalAmount,
  })

  const rows = await findOrderById(id)
  return mapOrder(rows[0])
}

export async function listInvoices() {
  return (await findInvoices(ORG_ID)).map(mapInvoice)
}

export async function createInvoice(body = {}) {
  const id = uuid()
  const countRows = await countInvoices(ORG_ID)
  const invoiceNo = body.invoiceNo || `INV-${3100 + Number(countRows[0].c) + 1}`
  const subtotal = Number(body.subtotal || body.totalAmount || 0)
  const taxAmount = subtotal * 0.08
  const totalAmount = subtotal + taxAmount
  const today = new Date().toISOString().slice(0, 10)

  await insertInvoice({
    id,
    org: ORG_ID,
    invoiceNo,
    customerId: body.customerId,
    invoiceDate: today,
    dueDate: body.dueDate || today,
    subtotal,
    taxAmount,
    totalAmount,
  })

  const rows = await findInvoiceById(id)
  return mapInvoice(rows[0])
}

export async function payInvoice(id) {
  await markInvoicePaid(id, ORG_ID)
  const rows = await findInvoiceById(id)
  return mapInvoice(rows[0])
}

export async function listAssets() {
  return (await findAssets(ORG_ID)).map(mapAsset)
}

export async function createAsset(body = {}) {
  const id = uuid()
  const countRows = await countAssets(ORG_ID)
  const assetTag = body.assetTag || `AST-${8800 + Number(countRows[0].c) + 1}`
  const today = new Date().toISOString().slice(0, 10)

  await insertAsset({
    id,
    org: ORG_ID,
    assetTag,
    serialNumber: body.serialNumber || `SN-${Date.now()}`,
    productName: body.productName || 'Equipment',
    customerId: body.customerId,
    name: body.name || 'Installed asset',
    installDate: today,
    warrantyEnd: '2028-04-03',
    location: body.location || 'Customer site',
  })

  const rows = await findAssetById(id)
  return mapAsset(rows[0])
}

export async function listContracts() {
  return (await findContracts(ORG_ID)).map(mapContract)
}

export async function createContract(body = {}) {
  const id = uuid()
  const countRows = await countContracts(ORG_ID)
  const contractNo = body.contractNo || `CNT-${500 + Number(countRows[0].c) + 1}`

  await insertContract({
    id,
    org: ORG_ID,
    contractNo,
    customerId: body.customerId,
    name: body.name || 'Service agreement',
    contractType: body.contractType || 'maintenance',
    startDate: body.startDate,
    endDate: body.endDate,
    slaResponseHours: Number(body.slaResponseHours || 8),
    slaResolveHours: Number(body.slaResolveHours || 48),
    coverage: body.coverage || '8x5',
    annualValue: Number(body.annualValue || 0),
  })

  const rows = await findContractById(id)
  return mapContract(rows[0])
}

export async function listServiceRequests() {
  return (await findServiceRequests(ORG_ID)).map(mapServiceRequest)
}

export async function createServiceRequest(body = {}) {
  const id = uuid()
  const countRows = await countServiceRequests(ORG_ID)
  const requestNo = body.requestNo || `SR-${9000 + Number(countRows[0].c) + 1}`

  let contractNo = body.contractNo || null
  let contractId = null
  if (!contractNo) {
    const contracts = await findActiveContractForCustomer(body.customerId)
    if (contracts[0]) {
      contractId = contracts[0].id
      contractNo = contracts[0].contract_no
    }
  }

  let assetId = null
  if (body.assetTag) {
    const assets = await findAssetIdByTag(body.assetTag)
    assetId = assets[0]?.id ?? null
  }

  const now = new Date()
  const due = new Date(now.getTime() + 24 * 60 * 60 * 1000)

  await insertServiceRequest({
    id,
    org: ORG_ID,
    requestNo,
    customerId: body.customerId,
    assetId,
    assetTag: body.assetTag || null,
    contractId,
    contractNo,
    priority: body.priority || 'medium',
    requestType: body.requestType || 'break_fix',
    subject: body.subject || 'New service request',
    description: body.description || null,
    reportedAt: now.toISOString().slice(0, 19).replace('T', ' '),
    dueAt: due.toISOString().slice(0, 19).replace('T', ' '),
  })

  const rows = await findServiceRequestById(id)
  return mapServiceRequest(rows[0])
}

export async function listWorkOrders() {
  return (await findWorkOrders(ORG_ID)).map(mapWorkOrder)
}

export async function createWorkOrder(body = {}) {
  const id = uuid()
  const countRows = await countWorkOrders(ORG_ID)
  const workOrderNo = body.workOrderNo || `WO-${4400 + Number(countRows[0].c) + 1}`

  const requests = await findServiceRequestByNumber(body.requestNo)
  const request = requests[0]
  if (!request) throw new HttpError(400, 'Service request not found')

  const techs = await findTechnicianByName(body.technician || 'Jordan Lee')
  const tech = techs[0]

  await insertWorkOrder({
    id,
    org: ORG_ID,
    workOrderNo,
    serviceRequestId: request.id,
    requestNo: request.request_no,
    technicianId: tech?.id ?? null,
    technicianName: body.technician || tech?.full_name || 'Jordan Lee',
    customerName: request.customer_name,
    priority: request.priority || 'medium',
    scheduledStart: (body.scheduledStart || '').replace('T', ' '),
    scheduledEnd: (body.scheduledEnd || '').replace('T', ' '),
    site: body.site || 'Customer site',
  })

  const rows = await findWorkOrderById(id)
  return mapWorkOrder(rows[0])
}

export async function advanceWorkOrder(id) {
  const flow = ['scheduled', 'en_route', 'on_site', 'completed']
  const rows = await findWorkOrderById(id)
  const current = rows[0]
  if (!current) throw new HttpError(404, 'Work order not found')

  const index = flow.indexOf(current.status)
  if (index < 0 || index >= flow.length - 1) return mapWorkOrder(current)

  await updateWorkOrderStatus(id, flow[index + 1])
  const updated = await findWorkOrderById(id)
  return mapWorkOrder(updated[0])
}

export function listTechnicians() {
  return findTechnicians()
}
