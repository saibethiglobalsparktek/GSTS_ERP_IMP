# How Modules Connect and How Data Moves

This page explains the connections between modules in plain language.

## Big picture

```mermaid
flowchart LR
  CRM[CRM / Customers] --> OM[Order Management]
  INV[Inventory] --> OM
  OM --> BILL[Invoicing]
  BILL --> CRM
  PUR[Purchasing] --> INV
  PUR --> AP[Accounts Payable]
  CRM --> FS[Field Service]
  ASSET[Assets / Contracts] --> FS
  FS --> INV
```

## Connection details

### Customers → Orders

- An order must belong to a customer.
- Only **active** customers can receive new sales orders.
- Customer credit limit and open receivables affect confirmation.

### Orders → Inventory

- Confirming an order **reserves** stock.
- Shipping an order **reduces** on-hand stock and clears the reservation.
- Cancelling a reserved order **releases** stock again.

### Orders → Invoices

- A shipped order can be converted into a customer invoice.
- Invoice lines and totals come from the order.
- Customer payment terms decide the invoice due date.

### Invoices → Customers

- Unpaid invoices increase accounts receivable.
- Creating invoices increases customer lifetime value.
- Available credit is reduced by open AR and unbilled confirmed orders.

### Purchasing → Inventory

- Receiving an approved purchase order increases warehouse stock.
- A stock movement transaction is recorded.

### Purchasing → Accounts Payable

- Supplier invoices are matched to received PO quantities and approved unit cost.
- Payments reduce supplier balances.

### Customers / Assets / Contracts → Field Service

- A service request belongs to a customer.
- An asset can be linked if it belongs to that same customer.
- If an active contract exists for the customer, the request can auto-attach it.

### Field Service → Inventory

- Recording parts on a work order reduces inventory.
- A stock movement is posted for the consumed quantity.

## Example: one product moving through the business

1. Purchasing receives 10 controllers into warehouse stock.
2. Inventory now shows 10 available.
3. Sales confirms an order for 3 controllers.
4. Inventory shows 10 on hand, 3 reserved, 7 available.
5. Sales ships the order.
6. Inventory shows 7 on hand and 0 reserved for that order.
7. Finance invoices the customer for the shipped order.
8. Customer pays the invoice.
9. Later, a technician uses 1 spare controller on a service visit.
10. Inventory drops again by 1.

## What is intentionally separate

- Lead records and customer accounts are separate until a person creates the customer.
- Service completion does not automatically create a customer invoice yet.
- Draft contracts do not affect service coverage until activated.
