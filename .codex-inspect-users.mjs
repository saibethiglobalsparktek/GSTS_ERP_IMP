import { query } from "./server/src/db.js";
const users=await query("SELECT id,email,full_name,role FROM users WHERE is_active=1 ORDER BY role,email");
const p=await query("SELECT p.id,p.sku,p.name,p.unit_cost,p.qty_on_hand,p.warehouse_code,w.id AS warehouse_id FROM products p JOIN warehouses w ON w.org_id=p.org_id AND w.code=p.warehouse_code WHERE p.id='p1'");
console.log(JSON.stringify({users,product:p}));
