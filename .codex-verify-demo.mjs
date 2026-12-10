import { query, dbConfig } from "./server/src/db.js";
try {
 const rows=await query("SELECT o.order_no,o.status AS order_status,c.name AS customer_name,i.invoice_no,i.status AS invoice_status,i.total_amount,i.amount_paid,(i.total_amount-i.amount_paid) AS balance_due,pay.payment_no FROM sales_orders o JOIN customers c ON c.id=o.customer_id LEFT JOIN invoices i ON i.order_id=o.id LEFT JOIN payments pay ON pay.invoice_id=i.id WHERE o.order_no='SO-DEMO-2026-001'");
 console.log(JSON.stringify({database:dbConfig.database,rows}));
} catch(e) { console.log(JSON.stringify({code:e.code||null,message:e.message})); process.exitCode=1; }
