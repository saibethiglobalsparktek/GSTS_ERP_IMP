import { query } from "./server/src/db.js";
const rows=await query("SELECT vi.vendor_invoice_no,v.name AS vendor_name,po.po_no,po.status AS po_status,po.approved_by,vi.status,vi.subtotal,vi.amount_paid,(vi.subtotal-vi.amount_paid) AS balance_due,creator.full_name AS recorded_by FROM vendor_invoices vi JOIN vendors v ON v.id=vi.vendor_id JOIN purchase_orders po ON po.id=vi.purchase_order_id JOIN users creator ON creator.id=vi.created_by WHERE vi.vendor_invoice_no='AP-DEMO-2026-001'");
console.log(JSON.stringify(rows));
