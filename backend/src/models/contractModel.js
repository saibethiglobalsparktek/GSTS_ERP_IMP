import { query } from '../config/database.js'

export function findContracts(org) {
  return query(
    `SELECT sc.*, c.name AS customer_name
     FROM service_contracts sc
     JOIN customers c ON c.id = sc.customer_id
     WHERE sc.org_id = :org
     ORDER BY sc.start_date DESC`,
    { org },
  )
}

export function countContracts(org) {
  return query('SELECT COUNT(*) AS c FROM service_contracts WHERE org_id = :org', { org })
}

export function insertContract(contract) {
  return query(
    `INSERT INTO service_contracts
     (id, org_id, contract_no, customer_id, name, contract_type, status, start_date, end_date,
      sla_response_hours, sla_resolve_hours, coverage, annual_value, asset_count)
     VALUES
     (:id, :org, :contractNo, :customerId, :name, :contractType, 'draft', :startDate, :endDate,
      :slaResponseHours, :slaResolveHours, :coverage, :annualValue, 0)`,
    contract,
  )
}

export function findContractById(id) {
  return query(
    `SELECT sc.*, c.name AS customer_name
     FROM service_contracts sc JOIN customers c ON c.id = sc.customer_id
     WHERE sc.id = :id`,
    { id },
  )
}

export function findActiveContractForCustomer(customerId) {
  return query(
    `SELECT id, contract_no FROM service_contracts
     WHERE customer_id = :customerId AND status = 'active'
     ORDER BY start_date DESC LIMIT 1`,
    { customerId },
  )
}
