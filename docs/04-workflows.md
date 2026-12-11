# Business Workflows

These are the main end-to-end flows in the application.

## 1. Order-to-Cash (strongest complete flow)

This is the main sales money flow.

```mermaid
flowchart TD
  A[Create or activate customer] --> B[Create draft sales order]
  B --> C[Confirm order and reserve stock]
  C --> D[Ship order and reduce inventory]
  D --> E[Create invoice from shipped order]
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
5. Click **Ship order**.
   - Reserved stock becomes shipped.
   - Inventory on-hand goes down.
6. Click **Create invoice**.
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

## 4. CRM opportunity-to-close

```mermaid
flowchart LR
  A[Create opportunity] --> B[Link customer and estimate value]
  B --> C[Set expected close date]
  C --> D[Update qualification stage]
  D --> E{Outcome}
  E -->|Won| F[Record won]
  E -->|Lost| G[Record lost]
```

Create and edit opportunities from **Opportunities**. Each record is linked to a customer and stores its estimated value, expected close date, stage, and notes.

## 5. Customer activity management

From **Activities**, schedule a follow-up or task, or record a call, meeting, or note. Each activity has a customer, date/time, status, and notes. Change the status as work progresses, add comments, and review the event history on the activity detail panel.

## 6. Field service request-to-resolution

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

## 7. Contract coverage flow

```mermaid
flowchart TD
  A[Create draft contract] --> B[Activate contract]
  B --> C[Contract status becomes active]
  C --> D[New service request can auto-select it]
```

Without activation, a newly created contract stays in **draft** and will not be used automatically by service requests.

## Workflow health summary

| Workflow | Status |
| --- | --- |
| Order-to-cash | Working end-to-end |
| Purchase-to-stock-to-pay | Working end-to-end |
| Lead-to-customer | Working, but conversion is manual |
| Field service resolution | Working for dispatch and parts |
| Service-to-invoice | Not fully built yet |
| Contract recurring billing | Not built yet |
