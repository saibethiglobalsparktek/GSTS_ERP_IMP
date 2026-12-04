import { query } from '../config/database.js'

export function findAssets(org) {
  return query(
    `SELECT a.*, c.name AS customer_name
     FROM assets a
     JOIN customers c ON c.id = a.customer_id
     WHERE a.org_id = :org
     ORDER BY a.asset_tag`,
    { org },
  )
}

export function countAssets(org) {
  return query('SELECT COUNT(*) AS c FROM assets WHERE org_id = :org', { org })
}

export function insertAsset(asset) {
  return query(
    `INSERT INTO assets
     (id, org_id, asset_tag, serial_number, product_name, customer_id, name, status,
      install_date, warranty_end, location_name, health_status)
     VALUES
     (:id, :org, :assetTag, :serialNumber, :productName, :customerId, :name, 'installed',
      :installDate, :warrantyEnd, :location, 'healthy')`,
    asset,
  )
}

export function findAssetById(id) {
  return query(
    `SELECT a.*, c.name AS customer_name
     FROM assets a JOIN customers c ON c.id = a.customer_id
     WHERE a.id = :id`,
    { id },
  )
}
