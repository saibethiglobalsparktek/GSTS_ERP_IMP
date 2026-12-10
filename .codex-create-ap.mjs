import { randomUUID } from "node:crypto";
import { withConnection, query } from "./server/src/db.js";
const vendorNo="VND-DEMO-001", poNo="PO-AP-DEMO-001", vendorInvoiceNo="AP-DEMO-2026-001";
const procurementUser="dbca7b5e-3c71-43b8-a9ff-5008898f5fac";
const financeUser="734d419c-6c40-4101-a3b4-d71509677558";
const adminUser="22222222-2222-2222-2222-222222222201";
const productId="p1", qty=2, unitCost=820, subtotal=1640, paid=600;
const today=new Date().toISOString().slice(0,10);
let output;
try {
 output=await withConnection(async c=>{
  await c.beginTransaction();
  try {
   const [orgs]=await c.execute("SELECT id FROM organizations WHERE code='FORGE' LIMIT 1");
   const org=orgs[0].id;
   const [already]=await c.execute("SELECT vi.vendor_invoice_no,v.name AS vendor_name,po.po_no,vi.subtotal,vi.amount_paid,vi.status FROM vendor_invoices vi JOIN vendors v ON v.id=vi.vendor_id JOIN purchase_orders po ON po.id=vi.purchase_order_id WHERE vi.org_id=:org AND vi.vendor_invoice_no=:no",{org,no:vendorInvoiceNo});
   if(already.length){await c.rollback();return {existing:true,...already[0],balanceDue:Number(already[0].subtotal)-Number(already[0].amount_paid)}}
   const [vendors]=await c.execute("SELECT id FROM vendors WHERE org_id=:org AND vendor_no=:no",{org,no:vendorNo});
   let vendorId=vendors[0]?.id;
   if(!vendorId){vendorId=randomUUID();await c.execute("INSERT INTO vendors (id,org_id,vendor_no,name,email,phone,status) VALUES (:id,:org,:no,'Apex Industrial Supply','orders@apexindustrial.example','+1-555-0180','active')",{id:vendorId,org,no:vendorNo});}
   const [products]=await c.execute("SELECT * FROM products WHERE id=:id AND org_id=:org AND is_active=1 FOR UPDATE",{id:productId,org});
   const product=products[0];
   const [whs]=await c.execute("SELECT id FROM warehouses WHERE org_id=:org AND code=:code AND is_active=1 LIMIT 1",{org,code:product.warehouse_code});
   const [poDuplicate]=await c.execute("SELECT id FROM purchase_orders WHERE org_id=:org AND po_no=:no",{org,no:poNo});
   if(poDuplicate.length) throw new Error("The demo PO number is already in use; refusing duplicate data");
   const poId=randomUUID(), poLineId=randomUUID(), invoiceId=randomUUID();
   await c.execute("INSERT INTO purchase_orders (id,org_id,po_no,vendor_id,warehouse_code,status,order_date,expected_date,subtotal,created_by,approved_by,approved_at,approval_note) VALUES (:id,:org,:no,:vendor,:warehouse,'received',:date,:date,:subtotal,:creator,:approver,CURRENT_TIMESTAMP(3),'Approved and received for Payables demonstration')",
    {id:poId,org,no:poNo,vendor:vendorId,warehouse:product.warehouse_code,date:today,subtotal,creator:procurementUser,approver:adminUser});
   await c.execute("INSERT INTO purchase_order_lines (id,purchase_order_id,line_no,product_id,quantity,qty_received,unit_cost,line_total) VALUES (:id,:po,1,:product,:qty,:qty,:cost,:total)",
    {id:poLineId,po:poId,product:productId,qty,cost:unitCost,total:subtotal});
   await c.execute("UPDATE products SET qty_on_hand=qty_on_hand+:qty,unit_cost=:cost WHERE id=:id",{qty,cost:unitCost,id:productId});
   const [balances]=await c.execute("SELECT id FROM inventory_balances WHERE product_id=:product AND warehouse_id=:warehouse FOR UPDATE",{product:productId,warehouse:whs[0].id});
   if(balances[0]) await c.execute("UPDATE inventory_balances SET qty_on_hand=qty_on_hand+:qty WHERE id=:id",{qty,id:balances[0].id});
   else await c.execute("INSERT INTO inventory_balances (id,product_id,warehouse_id,qty_on_hand,qty_reserved) VALUES (:id,:product,:warehouse,:qty,0)",{id:randomUUID(),product:productId,warehouse:whs[0].id,qty});
   await c.execute("INSERT INTO inventory_transactions (id,org_id,product_id,warehouse_id,txn_type,quantity,reference_type,reference_id,notes) VALUES (:id,:org,:product,:warehouse,'receipt',:qty,'purchase_order',:po,:notes)",
    {id:randomUUID(),org,product:productId,warehouse:whs[0].id,qty,po:poId,notes:poNo});
   await c.execute("INSERT INTO vendor_invoices (id,org_id,vendor_id,purchase_order_id,vendor_invoice_no,invoice_date,due_date,subtotal,amount_paid,status,created_by) VALUES (:id,:org,:vendor,:po,:invoice,:date,DATE_ADD(:date,INTERVAL 30 DAY),:subtotal,:paid,'partial_paid',:creator)",
    {id:invoiceId,org,vendor:vendorId,po:poId,invoice:vendorInvoiceNo,date:today,subtotal,paid,creator:financeUser});
   await c.execute("INSERT INTO vendor_invoice_lines (id,vendor_invoice_id,purchase_order_line_id,quantity,unit_cost,line_total) VALUES (:id,:invoice,:poLine,:qty,:cost,:total)",
    {id:randomUUID(),invoice:invoiceId,poLine:poLineId,qty,cost:unitCost,total:subtotal});
   await c.execute("INSERT INTO vendor_payments (id,vendor_invoice_id,amount,method,reference,created_by) VALUES (:id,:invoice,:amount,'bank_transfer','AP-DEMO-REMIT-001',:creator)",
    {id:randomUUID(),invoice:invoiceId,amount:paid,creator:financeUser});
   await c.commit();
   return {vendorName:"Apex Industrial Supply",poNo,vendorInvoiceNo,subtotal,amountPaid:paid,balanceDue:subtotal-paid,status:"partial_paid"};
  } catch(e){await c.rollback();throw e;}
 });
 console.log(JSON.stringify(output));
} catch(e){console.error(JSON.stringify({ok:false,message:e.message}));process.exitCode=1;}
