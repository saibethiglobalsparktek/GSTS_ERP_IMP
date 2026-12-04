import { query } from '../config/database.js'

export function findServiceRequests(org) {
  return query(
    `SELECT sr.*, c.name AS customer_name
     FROM service_requests sr
     JOIN customers c ON c.id = sr.customer_id
     WHERE sr.org_id = :org
     ORDER BY sr.reported_at DESC`,
    { org },
  )
}

export function countServiceRequests(org) {
  return query('SELECT COUNT(*) AS c FROM service_requests WHERE org_id = :org', { org })
}

export function findAssetIdByTag(tag) {
  return query('SELECT id FROM assets WHERE asset_tag = :tag LIMIT 1', { tag })
}

export function insertServiceRequest(request) {
  return query(
    `INSERT INTO service_requests
     (id, org_id, request_no, customer_id, asset_id, asset_tag, contract_id, contract_no,
      priority, status, request_type, subject, description, reported_at, due_at)
     VALUES
     (:id, :org, :requestNo, :customerId, :assetId, :assetTag, :contractId, :contractNo,
      :priority, 'open', :requestType, :subject, :description, :reportedAt, :dueAt)`,
    request,
  )
}

export function findServiceRequestById(id) {
  return query(
    `SELECT sr.*, c.name AS customer_name
     FROM service_requests sr JOIN customers c ON c.id = sr.customer_id
     WHERE sr.id = :id`,
    { id },
  )
}
