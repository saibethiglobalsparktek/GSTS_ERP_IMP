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
- ship the order
- cancel a draft/confirmed order and release reserved stock
- create an invoice from a shipped order

**Order statuses commonly used:**

- draft
- confirmed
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
- create an invoice from a shipped sales order
- issue draft invoices
- record partial or full payments
- monitor outstanding and overdue balances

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

## 4. CRM / Customers

**Purpose:** Manage who your customers are and track sales prospects.

**Main screens:**

- Customers
- Lead Management (for sales roles)
- Service Contracts
- Assets / Installed Base

**Customers screen:**

- create and edit customer accounts
- search company and contact details
- view account and commercial details
- delete an account when it has no orders, invoices, or service records; otherwise mark it inactive
- set status: prospect, active, inactive
- set credit limit and payment terms
- view receivables, unbilled orders, available credit, and lifetime value

**Leads screen:**

- capture prospects before they become customers
- assign owners and follow-ups
- move lead status through the sales conversation

**Activities screen:**

- schedule tasks and follow-ups for a customer
- record calls, meetings, and notes with a date and time
- update activity status and add comments
- review the activity's change and comment history

**Opportunities screen:**

- create a potential deal linked to a customer
- estimate deal value and expected closing date
- move a deal through qualification, needs analysis, proposal, and negotiation
- mark a deal won or lost and keep opportunity notes

**Important CRM point:**

Winning a lead does **not** automatically create a customer. A user still creates the customer account manually.

**Connected to:**

- Orders and Invoices use customer accounts
- Field Service uses customers, assets, and contracts

## 5. Field Service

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
