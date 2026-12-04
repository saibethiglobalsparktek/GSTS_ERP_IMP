import { query } from '../config/database.js'

export function findProducts(org) {
  return query('SELECT * FROM products WHERE org_id = :org ORDER BY sku', { org })
}

export function insertProduct(product) {
  return query(
    `INSERT INTO products
     (id, org_id, sku, name, category_name, product_type, uom, unit_cost, list_price,
      reorder_point, qty_on_hand, qty_reserved, warehouse_code, is_serialized)
     VALUES
     (:id, :org, :sku, :name, :category, 'stock', 'EA', :unitCost, :listPrice,
      :reorderPoint, :qtyOnHand, 0, :warehouse, 0)`,
    product,
  )
}

export function findProductById(id) {
  return query('SELECT * FROM products WHERE id = :id', { id })
}
