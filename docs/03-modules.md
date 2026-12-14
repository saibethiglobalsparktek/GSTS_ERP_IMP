# Modules Guide

This page explains each main module in simple English.

## 1. Inventory

**Purpose:** Keep track of what products you have and where they are stored.

**Main screen:** Inventory

**What you can do:**

- view products and stock status
- search by SKU, name, category, or warehouse
- add a new product with opening quantity
- adjust stock up or down with a reason
- review recent stock movements

**Important stock ideas:**

- **On hand** = physical quantity in the warehouse
- **Reserved** = quantity held for confirmed sales orders
- **Available** = on hand minus reserved
- **Reorder point** = warning level for low stock

**Connected to:**

- Purchasing receipts increase stock
- Sales order confirmation reserves stock
- Sales order shipment reduces stock
- Field service parts usage reduces stock

## 2. Order Management

**Purpose:** Take customer sales orders and fulfill them.

**Main screen:** Orders

**What you can do:**

- create a draft sales order for an active customer
- choose warehouse and product lines
- confirm the order and reserve stock
- record one or more partial shipments
- cancel a draft/confirmed order and release reserved stock
- create multiple invoices for shipped quantities, including partial quantity invoices

**Order statuses commonly used:**

- draft
- confirmed
- picking (including partially shipped orders)
- shipped
- cancelled

**Connected to:**

- Customers (who is buying)
- Inventory (stock reservation and shipment)
- Invoices (billing after shipment)

## 3. Invoicing

**Purpose:** Bill customers and collect money.

**Main screen:** Invoices

**What you can do:**

- create a standalone invoice
- create multiple invoices from shipped order quantities
- issue draft invoices
- record partial or full payments
- monitor outstanding and overdue balances
- review aging by due-date bucket, customer and sales executive
- configure email reminders, collections and credit override approvals in Accounts Receivable
- create invoices from approved service requests and active-contract billing milestones

**Invoice statuses:**

- draft
- sent
- partial
- paid
- overdue (shown when unpaid and past due date)

**Connected to:**

- Customers (payment terms and credit exposure)
- Orders (order-to-invoice conversion)
- Payments table (money received)

## 4. Accounts Receivable

**Purpose:** Prioritize open balances and coordinate payment collection.

**Main screen:** Accounts Receivable

**What you can do:**

- review Not Due, 1–30, 31–60, 61–90 and Over 90 Days aging
- compare customer-wise and sales-executive-wise outstanding balances
- assign collection owners, record promises to pay and schedule follow-up tasks
- review collection notes and invoice email communication history
- opt in to configurable email reminder schedules and view reminder attempts
- configure sales credit blocking and review administrator-approved override requests
- approve service-request billing and create active-contract billing milestones

## 5. CRM / Customers

**Purpose:** Manage who your customers are and track sales prospects.

**Main screens:**

- Customers
- Lead Management (for sales roles)
- Service Contracts
- Assets / Installed Base

**Customers screen:**

- create and edit customer accounts
- set status: prospect, active, inactive
- set credit limit and payment terms
- view receivables, unbilled orders, available credit, and lifetime value

**Leads screen:**

- capture prospects before they become customers
- assign owners and follow-ups
- move lead status through the sales conversation

**Important CRM point:**

Winning a lead does **not** automatically create a customer. A user still creates the customer account manually.

**Connected to:**

- Orders and Invoices use customer accounts
- Field Service uses customers, assets, and contracts

## 6. Field Service

**Purpose:** Handle customer service work after products are installed.

**Main screens:**

- Service Requests
- Field Services
- Assets
- Contracts

**Service Requests:**

- log a customer issue or maintenance need
- optionally link an asset
- automatically try to attach an active service contract
- move request status through the service lifecycle

**Field Services / Work Orders:**

- schedule a technician visit from a service request
- advance status: scheduled → en route → on site → completed
- record parts used while on site

**Assets:**

- record equipment installed at a customer site

**Contracts:**

- create service agreements
- activate a draft contract so it can be used by service requests
- cancel a contract when needed

**Connected to:**

- Customers and Assets
- Inventory for parts consumption
- Contracts for coverage lookup

## Supporting modules

### Purchasing

Buy products from vendors, approve purchase orders, and receive stock into warehouses.

### Accounts Payable

Match supplier invoices to received purchase orders and pay suppliers.

### Dashboard

Shows open orders, low stock, overdue invoices, open service work, and other live counts.

### Users & access

Admin users create role-based accounts for the rest of the team.
