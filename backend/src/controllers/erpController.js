import { asyncHandler } from '../middleware/asyncHandler.js'
import * as erpService from '../services/erpService.js'

function respond(handler, status = 200) {
  return asyncHandler(async (req, res) => {
    const result = await handler(req)
    res.status(status).json(result)
  })
}

export const health = respond(() => erpService.health())
export const dashboard = respond(() => erpService.dashboard())
export const listCustomers = respond(() => erpService.listCustomers())
export const createCustomer = respond((req) => erpService.createCustomer(req.body), 201)
export const listProducts = respond(() => erpService.listProducts())
export const createProduct = respond((req) => erpService.createProduct(req.body), 201)
export const listOrders = respond(() => erpService.listOrders())
export const listOrderLines = respond((req) => erpService.listOrderLines(req.params.id))
export const createOrder = respond((req) => erpService.createOrder(req.body), 201)
export const listInvoices = respond(() => erpService.listInvoices())
export const createInvoice = respond((req) => erpService.createInvoice(req.body), 201)
export const payInvoice = respond((req) => erpService.payInvoice(req.params.id))
export const listAssets = respond(() => erpService.listAssets())
export const createAsset = respond((req) => erpService.createAsset(req.body), 201)
export const listContracts = respond(() => erpService.listContracts())
export const createContract = respond((req) => erpService.createContract(req.body), 201)
export const listServiceRequests = respond(() => erpService.listServiceRequests())
export const createServiceRequest = respond((req) => erpService.createServiceRequest(req.body), 201)
export const listWorkOrders = respond(() => erpService.listWorkOrders())
export const createWorkOrder = respond((req) => erpService.createWorkOrder(req.body), 201)
export const advanceWorkOrder = respond((req) => erpService.advanceWorkOrder(req.params.id))
export const listTechnicians = respond(() => erpService.listTechnicians())
