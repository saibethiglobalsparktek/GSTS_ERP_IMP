import { Router } from 'express'
import * as controller from '../controllers/erpController.js'

export const router = Router()

router.get('/health', controller.health)
router.get('/dashboard', controller.dashboard)

router.get('/customers', controller.listCustomers)
router.post('/customers', controller.createCustomer)

router.get('/products', controller.listProducts)
router.post('/products', controller.createProduct)

router.get('/orders', controller.listOrders)
router.get('/orders/:id/lines', controller.listOrderLines)
router.post('/orders', controller.createOrder)

router.get('/invoices', controller.listInvoices)
router.post('/invoices', controller.createInvoice)
router.patch('/invoices/:id/pay', controller.payInvoice)

router.get('/assets', controller.listAssets)
router.post('/assets', controller.createAsset)

router.get('/contracts', controller.listContracts)
router.post('/contracts', controller.createContract)

router.get('/service-requests', controller.listServiceRequests)
router.post('/service-requests', controller.createServiceRequest)

router.get('/work-orders', controller.listWorkOrders)
router.post('/work-orders', controller.createWorkOrder)
router.patch('/work-orders/:id/advance', controller.advanceWorkOrder)

router.get('/technicians', controller.listTechnicians)
