# Application Overview

## What is this application?

This application is a **prototype ERP system**.

ERP means **Enterprise Resource Planning**. In simple words, it is one software system that helps a company manage:

- products and warehouse stock
- customer accounts
- sales orders
- invoices and payments
- suppliers and purchasing
- field service work

The company demo data is based on an industrial/service business that sells products, invoices customers, and sends technicians to customer sites.

## What problem does it solve?

Without ERP software, teams often use separate spreadsheets for stock, sales, invoices, and service tickets. That creates mistakes and delays.

This application connects those areas so that:

- stock reserved for a sales order is not sold twice
- shipped orders can become invoices
- customer credit and payment terms affect billing
- service requests can become technician work orders
- parts used on service visits reduce inventory

## Main business areas in this app

1. **Inventory** — products and warehouse quantities
2. **Order Management** — sales orders from customers
3. **Invoicing** — customer bills and payments
4. **CRM / Customers** — customer accounts and leads
5. **Field Service** — service requests, work orders, and parts used on site

Related supporting areas also exist:

- Purchasing and Accounts Payable
- Assets and Service Contracts
- Users and access roles
- Operations dashboard

## Technology in one sentence

A React website talks to an Express API, and the API stores and updates data in MySQL.

## Important note

This is still a **prototype**. It is good for learning, demos, and process walkthroughs. Before real production use, accounting ledger posting, stronger multi-company security, backups, and more complete service billing are still needed. See [08-known-gaps.md](./08-known-gaps.md).
