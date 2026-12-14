# Business Workflows

These are the main end-to-end flows in the application.

## 1. Order-to-Cash (strongest complete flow)

This is the main sales money flow.

```mermaid
flowchart TD
  A[Create or activate customer] --> B[Create draft sales order]
  B --> C[Confirm order and reserve stock]
  C --> D[Ship order and reduce inventory]
  D --> E[Invoice shipped quantities in one or more invoices]
  E --> F[Record customer payment]
  F --> G[Invoice becomes paid]
```

### Step-by-step

1. Create a customer and set status to **active**.
2. Set credit limit and payment terms such as Net 30.
3. Go to **Orders** and create a draft order with stock products.
4. Click **Confirm and reserve**.
   - System checks credit exposure.
   - System checks warehouse availability.
   - System reserves stock.
5. Record a shipment with the quantities being shipped; repeat for later shipments.
   - Reserved quantities are reduced as stock ships.
   - Inventory on-hand goes down for each shipment.
6. Create one or more invoices for shipped quantities not yet billed.
7. Go to **Invoices** and record payment.
8. When fully paid, invoice status becomes **paid**.

## 2. Purchase-to-Pay (stock replenishment)

```mermaid
flowchart TD
  A[Create vendor] --> B[Create purchase order]
  B --> C[Administrator approves PO]
  C --> D[Receive stock into warehouse]
  D --> E[Inventory quantity increases]
  E --> F[Enter supplier invoice]
  F --> G[Match against received PO lines]
  G --> H[Pay supplier]
```

### Step-by-step

1. In **Purchasing**, add a vendor if needed.
2. Create a purchase order for a stock product and warehouse.
3. An administrator who did **not** create the PO approves it.
4. Receive quantities into the warehouse.
5. In **Accounts Payable**, enter the supplier invoice against the received PO.
6. Record supplier payment.

## 3. CRM lead-to-customer

```mermaid
flowchart TD
  A[Create lead] --> B[Assign owner and follow up]
  B --> C[Move lead status]
  C --> D{Won?}
  D -->|Yes| E[Manually create customer account]
  D -->|No| F[Mark lost / stop]
  E --> G[Set credit terms and activate]
```

### Important

Lead win does not auto-create a customer. That conversion is intentional and manual in this prototype.

## 4. Field service request-to-resolution

```mermaid
flowchart TD
  A[Customer has asset and optional active contract] --> B[Create service request]
  B --> C[Schedule work order]
  C --> D[Advance: scheduled to en route]
  D --> E[Advance: en route to on site]
  E --> F[Record parts used from inventory]
  F --> G[Complete work order]
  G --> H[Service request becomes resolved]
  H --> I[Close service request]
```

### Step-by-step

1. Register the customer asset if needed.
2. Activate a service contract if coverage should auto-attach.
3. Create a service request for the customer.
4. In Field Services, schedule a technician and visit window.
5. Advance the work order through the visit stages.
6. While on site, record parts used.
7. Complete the work order.
8. Close the service request when finished.
9. An administrator can approve a billable amount for a resolved request; Finance can then create the invoice.

## 5. Contract coverage flow

```mermaid
flowchart TD
  A[Create draft contract] --> B[Activate contract]
  B --> C[Contract status becomes active]
  C --> D[New service request can auto-select it]
```

Without activation, a newly created contract stays in **draft** and will not be used automatically by service requests.
Finance can add named billing milestones to active contracts and create invoices as milestones become billable.

## 6. Accounts receivable collections

1. Review the AR aging dashboard by as-of date, customer and sales executive.
2. Assign a collection owner and record notes, promises to pay and the next follow-up date.
3. Create and complete follow-up tasks from the collection queue.
4. Optionally enable automatic email reminders and configure offsets from the invoice due date (negative values are pre-due; positive values are overdue).
5. Review the reminder and customer email histories. Automatic reminders skip fully paid invoices.
6. If order exposure exceeds the credit limit, Sales can request an override with a reason; a different ERP administrator must approve it before the order can be confirmed.

## Workflow health summary

| Workflow | Status |
| --- | --- |
| Order-to-cash | Working end-to-end |
| Purchase-to-stock-to-pay | Working end-to-end |
| Lead-to-customer | Working, but conversion is manual |
| Field service resolution | Working for dispatch and parts |
| Approved service-request billing | Available for resolved requests after administrator approval |
| Contract milestone billing | Available for active contracts; recurring scheduling is not built |
