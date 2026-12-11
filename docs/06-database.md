# Database Guide and ER Diagram

## Database engine

The live application uses **MySQL**.

Important files:

- `database/schema.mysql.sql` — create tables
- `database/seed.mysql.sql` — demo data
- `database/migrations/` — additive changes after first setup

`database/schema.sql` is an older PostgreSQL-style reference and should not be treated as the live schema.

## Core table groups

### Organization and security

- `organizations`
- `users`
- `audit_log`
- `schema_migrations`

### CRM

- `customers`
- `contacts`
- `addresses`
- `leads`
- `lead_assignment_history`
- `lead_activities`
- `customer_activities`
- `customer_activity_history`
- `opportunities`

### Inventory

- `warehouses`
- `product_categories`
- `products`
- `inventory_balances`
- `inventory_transactions`

### Order management

- `sales_orders`
- `sales_order_lines`

### Invoicing

- `invoices`
- `invoice_lines`
- `payments`

### Purchasing / payables

- `vendors`
- `purchase_orders`
- `purchase_order_lines`
- `vendor_invoices`
- `vendor_invoice_lines`
- `vendor_payments`

### Field service

- `assets`
- `installed_base`
- `service_contracts`
- `service_contract_assets`
- `service_contract_entitlements`
- `service_requests`
- `service_request_notes`
- `field_technicians`
- `field_service_work_orders`
- `work_order_parts`

## ER diagram (main relationships)

```mermaid
erDiagram
  ORGANIZATIONS ||--o{ USERS : has
  ORGANIZATIONS ||--o{ CUSTOMERS : has
  ORGANIZATIONS ||--o{ PRODUCTS : has
  ORGANIZATIONS ||--o{ WAREHOUSES : has
  ORGANIZATIONS ||--o{ SALES_ORDERS : has
  ORGANIZATIONS ||--o{ INVOICES : has
  ORGANIZATIONS ||--o{ SERVICE_REQUESTS : has

  CUSTOMERS ||--o{ CONTACTS : has
  CUSTOMERS ||--o{ SALES_ORDERS : places
  CUSTOMERS ||--o{ INVOICES : billed_by
  CUSTOMERS ||--o{ ASSETS : owns
  CUSTOMERS ||--o{ SERVICE_CONTRACTS : covered_by
  CUSTOMERS ||--o{ SERVICE_REQUESTS : raises

  PRODUCTS ||--o{ INVENTORY_BALANCES : stocked_as
  WAREHOUSES ||--o{ INVENTORY_BALANCES : holds
  PRODUCTS ||--o{ INVENTORY_TRANSACTIONS : moved_by
  WAREHOUSES ||--o{ INVENTORY_TRANSACTIONS : location

  SALES_ORDERS ||--|{ SALES_ORDER_LINES : contains
  PRODUCTS ||--o{ SALES_ORDER_LINES : sold_on
  SALES_ORDERS ||--o{ INVOICES : becomes
  INVOICES ||--|{ INVOICE_LINES : contains
  INVOICES ||--o{ PAYMENTS : settled_by

  VENDORS ||--o{ PURCHASE_ORDERS : supplies
  PURCHASE_ORDERS ||--|{ PURCHASE_ORDER_LINES : contains
  PRODUCTS ||--o{ PURCHASE_ORDER_LINES : purchased_on
  PURCHASE_ORDERS ||--o{ VENDOR_INVOICES : matched_to
  VENDOR_INVOICES ||--o{ VENDOR_PAYMENTS : paid_by

  ASSETS ||--o{ SERVICE_REQUESTS : referenced_by
  SERVICE_CONTRACTS ||--o{ SERVICE_REQUESTS : covers
  SERVICE_REQUESTS ||--o{ FIELD_SERVICE_WORK_ORDERS : dispatched_as
  FIELD_TECHNICIANS ||--o{ FIELD_SERVICE_WORK_ORDERS : assigned_to
  FIELD_SERVICE_WORK_ORDERS ||--o{ WORK_ORDER_PARTS : consumes
  PRODUCTS ||--o{ WORK_ORDER_PARTS : used_as
```

## How to read the diagram

- One customer can have many orders, invoices, assets, and service requests.
- One product can appear on many order lines and many stock movements.
- One sales order can create one invoice.
- One service request can create one or more work orders.
- One work order can consume many parts from inventory.

## Relationship notes

Most important links are enforced with foreign keys in MySQL.

A few columns are stored as helpful copies of data (denormalized), for example:

- order number copied onto an invoice
- customer name copied onto a work order
- warehouse code stored on products/orders

That makes screens easier to load, but the true source of truth is still the linked ID where a foreign key exists.

## Inventory storage note

Stock is stored in two places:

1. `products.qty_on_hand` / `products.qty_reserved` for quick display
2. `inventory_balances` for warehouse-level reservation and receipt checks

Both are updated together by the main inventory workflows. This is an area to watch carefully in future hardening work.
