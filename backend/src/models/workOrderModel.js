import { query } from '../config/database.js'

export function findWorkOrders(org) {
  return query(
    `SELECT * FROM field_service_work_orders
     WHERE org_id = :org
     ORDER BY scheduled_start DESC`,
    { org },
  )
}

export function countWorkOrders(org) {
  return query('SELECT COUNT(*) AS c FROM field_service_work_orders WHERE org_id = :org', { org })
}

export function findServiceRequestByNumber(requestNo) {
  return query(
    `SELECT sr.*, c.name AS customer_name
     FROM service_requests sr
     JOIN customers c ON c.id = sr.customer_id
     WHERE sr.request_no = :requestNo
     LIMIT 1`,
    { requestNo },
  )
}

export function findTechnicianByName(name) {
  return query('SELECT * FROM field_technicians WHERE full_name = :name LIMIT 1', { name })
}

export function insertWorkOrder(workOrder) {
  return query(
    `INSERT INTO field_service_work_orders
     (id, org_id, work_order_no, service_request_id, request_no, technician_id, technician_name,
      customer_name, status, priority, scheduled_start, scheduled_end, site_name)
     VALUES
     (:id, :org, :workOrderNo, :serviceRequestId, :requestNo, :technicianId, :technicianName,
      :customerName, 'scheduled', :priority, :scheduledStart, :scheduledEnd, :site)`,
    workOrder,
  )
}

export function findWorkOrderById(id) {
  return query('SELECT * FROM field_service_work_orders WHERE id = :id', { id })
}

export function updateWorkOrderStatus(id, status) {
  return query('UPDATE field_service_work_orders SET status = :status WHERE id = :id', {
    status,
    id,
  })
}

export function findTechnicians() {
  return query('SELECT id, full_name AS name, is_available FROM field_technicians')
}
