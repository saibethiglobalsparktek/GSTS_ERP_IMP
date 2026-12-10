import { query } from "./server/src/db.js";
try {
 const v=await query("SELECT id,name FROM vendors ORDER BY name");
 const p=await query("SELECT po_no,status,vendor_id,warehouse_code,subtotal,approved_by FROM purchase_orders ORDER BY created_at DESC LIMIT 20");
 const i=await query("SELECT vendor_invoice_no,status,subtotal,amount_paid FROM vendor_invoices ORDER BY created_at DESC LIMIT 20");
 console.log(JSON.stringify({vendors:v,purchaseOrders:p,vendorInvoices:i}));
} catch(e) {console.log(JSON.stringify({message:e.message,code:e.code||null}));process.exitCode=1}
