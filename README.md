# GSTS Custom ERP

GSTS Custom ERP is a React and Express ERP prototype backed by MySQL. It includes inventory, purchasing, order fulfillment, invoicing, CRM, field service, assets, and service contracts.

## Configure

Copy `.env.example` to `.env`, then set the MySQL host, database, user, and password. Set `AUTH_SECRET` to a private random value of at least 32 characters. You can generate one with:

```cmd
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Keep `.env` private and do not commit it. The checked-in `.env.example` contains placeholders only.

## Database setup

For a **new or disposable database**, `npm run db:init` creates the schema and demo data. It drops and recreates the application's tables, so do not use it on data you need to keep.

For an **existing app database**, apply additive migrations without reseeding or dropping tables:

```cmd
npm run db:migrate
```

The initializer uses `MYSQL_DATABASE` to choose the database for both schema and seed data. The database user needs permission to create/alter tables and the database.

## Start the app

From the project root, run these in separate terminals:

```cmd
npm run server
```

```cmd
npm run dev
```

Open the Vite URL, usually `http://127.0.0.1:5173`. On first visit, create the administrator password. The seeded administrator account is selected automatically. Use **Users & access** to add role-based accounts.

## Current workflows

- CRM users can capture and update sales leads, search and filter the lead list, track follow-up dates and statuses, assign leads to active sales executives, and review assignment and activity history.
- Inventory adjustments and receipts are recorded as stock movements with warehouse balances.
- Procurement submits purchase orders for review; an administrator approves or rejects with a recorded reason, and only approved orders can receive stock into the selected warehouse.
- Finance records supplier invoices against received purchase-order lines; the server performs a three-way match against the approved PO unit cost and remaining received quantity before allowing payment.
- Supplier invoices support partial payments and retain payment method and reference details; the Accounts Payable work area shows overdue balances.
- Sales orders contain product lines, reserve available stock on confirmation, and reduce inventory on shipment.
- Shipped orders can be converted to invoices.
- Invoices inherit the customer's payment terms, accept partial payments with method and reference records, and update customer lifetime value.
- Sales orders are limited to active customer accounts, check credit exposure before reservation, reserve stock by warehouse, and release reservations when cancelled.
- `SALES_TAX_RATE_PERCENT` configures the prototype's single sales tax rate (defaults to 8%). Production tax needs jurisdiction, product, and exemption rules.
- Accounts are protected by sign-in and role checks for ERP administration, order management, procurement, inventory, finance, and service roles.

## Invoice module guide

This section explains the Invoice module in simple terms. An invoice is a bill sent to a customer for a product or service. The module answers three questions:

1. What did we bill the customer?
2. How much has the customer paid?
3. How much is still outstanding and when is it due?

The customer invoice module is available at `/invoices`. Access is available to ERP Administrators and Finance & Receivables users.

### Invoice pages and where to find invoice information

The invoice work is spread across a few screens. Each screen has a different purpose:

| Screen | Purpose | What you normally do there |
| --- | --- | --- |
| **Dashboard** | Quick monitoring | See revenue, overdue invoice totals, and invoices that need collection attention. Select **Invoices** to open the full module. |
| **Orders** | Create an invoice from a sale | Open a shipped sales order and select the invoice action. The order's customer, lines, subtotal, tax, and linked order number are copied into the invoice. |
| **Invoices** | Main customer billing page | Create standalone invoices, search and filter invoices, review balances, issue drafts, and record payments. |
| **Purchasing / Accounts Payable** | Supplier bills | Enter and pay invoices received from vendors. These are not customer invoices and do not belong to the `/invoices` customer page. |

Typical customer billing flow:

`Customer / Product → Order or New Invoice → Sent invoice → Payment → Paid`

If the customer does not pay the full amount, the invoice remains **Partial**. If the due date passes while money is still owed, it is shown as **Overdue**.

### What the Invoice page contains

| Area | What happens there |
| --- | --- |
| Page header | The title and **New invoice** button identify the module and open the invoice creation window. |
| Summary cards | **Invoices** shows the total invoice count and number paid; **Outstanding** shows all unpaid balances; **Overdue** shows overdue invoice count and amount; **Collections queue** shows the number of sent, partial, or overdue invoices. |
| Search box | Filters invoices by invoice number, customer name, or linked sales-order number. |
| Status chips | Filters the table by **All**, **Draft**, **Sent**, **Partial**, **Overdue**, or **Paid**. Each chip also shows the matching invoice count. |
| Invoice table | Shows invoice number, customer, issue and due dates, total, collected amount, balance, and status. Clicking a row selects that invoice. |
| Invoice detail panel | Shows balance, payment progress, dates, linked order, subtotal, tax, total, billing contact, payment terms, and available actions. |
| Collections focus panel | Lists up to five priority open balances, ordered with overdue invoices first and then by due date. |

### What happens when the Invoices page opens

- The page loads invoices, customers, and products/services from the server.
- The first invoice is selected automatically, if invoices exist.
- The first customer is selected in the New invoice form, and its payment terms are used to calculate the initial due date.
- The summary cards are calculated from the complete invoice list, not only from the currently filtered table.
- Search and status filters only change what is displayed in the invoice table and selected detail panel; they do not change invoice data.

### Invoice table and detail panel

- Click a row in the table to select an invoice.
- **Invoice** identifies the invoice and shows whether it came from an order or was created as a standalone invoice.
- **Dates** shows the invoice date and due date, including days remaining or days late when there is still a balance.
- **Total** is the complete amount including tax.
- **Collected** shows the amount paid and a progress bar.
- **Balance** is the amount still owed.
- The detail panel on the right shows the selected invoice's billing contact, payment terms, linked order, subtotal, tax, total, and available buttons.
- If no row matches the filters, the table shows an empty-state message. Clear the search or choose another status chip to see invoices again.

### Creating a customer invoice

1. Select **New invoice**.
2. Select a customer. The due date is populated from that customer's payment terms, such as Net 30 or Net 45.
3. Enter or change the due date.
4. Enter a description.
5. Either choose a product or service or leave it blank for a description-only invoice.
6. If a product or service is selected, enter its quantity. The subtotal is calculated from the product's list price multiplied by the quantity.
7. If no product or service is selected, enter the subtotal manually.
8. Select **Create invoice**.

The Create invoice window is only a form; it does not immediately record a payment. It records the customer's charge. Payment is entered later with **Record payment**.

The server assigns the next invoice number, applies `SALES_TAX_RATE_PERCENT` (default 8%), calculates tax and the final total, creates the invoice line, and increases the customer's lifetime value by the invoice total.

New standalone invoices are created in **Sent** status. The draft/issue controls exist for invoices already stored with Draft status, but standalone invoices normally do not enter the draft state through this page.

### Invoice lifecycle and status

| Status | Meaning | Actions available |
| --- | --- | --- |
| Draft | The invoice has been created but not issued. | Issue invoice |
| Sent | The invoice is issued but no payment has been recorded. | Record payment |
| Partial | Some, but not all, of the invoice balance has been paid. | Record another payment |
| Overdue | The full or remaining balance is unpaid and the due date has passed. | Record payment |
| Paid | The amount paid equals the invoice total. | No payment action |

An invoice with a remaining balance becomes Overdue when its due date is earlier than today. When the recorded payments bring the amount paid to the total, the status becomes Paid.

### Issuing a draft invoice

For a draft invoice, select **Issue invoice** in the detail panel. The server changes the invoice status from Draft to Sent. Only draft invoices can be issued.

### Recording a payment

1. Select an invoice with Sent, Partial, or Overdue status.
2. Select **Record payment**.
3. Review the remaining balance.
4. Enter the amount received. It must be greater than zero and cannot exceed the remaining balance.
5. Select a method: bank transfer, check, card, cash, or other.
6. Enter an optional transaction or check reference.
7. Select **Save payment**.

The server creates a payment record with a generated payment number and payment date, updates the invoice's amount paid, and changes its status to Partial or Paid. Only issued or already-partial invoices can accept payments.

The Record payment window also prevents saving an invalid amount in the browser: the amount must be greater than zero and must not be higher than the remaining balance. The server validates the same rules again.

### Invoice creation from a sales order

On the **Orders** page, a shipped order can be converted to an invoice. The invoice receives:

- the customer and customer payment terms;
- the sales-order number as a linked order;
- the sales-order subtotal and tax;
- the order line descriptions, quantities, prices, and totals;
- an invoice due date calculated from the customer's payment terms.

The invoice is Sent immediately and increases the customer's lifetime value. An order that already has an invoice cannot be converted again.

### Data and calculations

- The **subtotal** is the invoice value before tax.
- The **tax amount** is calculated as subtotal multiplied by `SALES_TAX_RATE_PERCENT`.
- The **total** is subtotal plus tax.
- The **balance due** is total minus amount paid.
- The **paid percentage** is amount paid divided by total, limited to 0–100%.
- The due-date label is calculated from the customer's due date and shows days remaining or days late.
- Standalone customer invoices are stored in the `invoices` and `invoice_lines` tables.
- Customer payment records are stored in the `payments` table.

### Customer vs. supplier invoices

This guide is for customer invoices at `/invoices`. Supplier invoices are a separate Accounts Payable workflow:

- The supplier invoice page is **Purchasing** for invoice entry.
- Recorded vendor invoices and payments are reviewed at `/payables`.
- Accounts Payable matches supplier invoice quantities and costs against purchase orders and received quantities before payment.

For a detailed supplier-invoice explanation, see the README section [ERP responsibilities](#erp-responsibilities) and the project workflow documentation for Purchasing and Accounts Payable.

## ERP responsibilities

User roles act as ERP responsibilities: each gets a focused navigation menu, direct page access is checked in the client, and API permissions are enforced by the server.

| Responsibility | Main navigation | Authority |
| --- | --- | --- |
| ERP Administrator | All modules, Users & access | Full access and account administration |
| Sales & Order Management | Dashboard, Customers, Leads, Orders, Contracts | Maintain customer accounts, manage prospects, and process sales orders |
| Procurement | Dashboard, Purchasing, Inventory | Maintain vendors and purchase orders; view stock |
| Inventory Control | Dashboard, Inventory, Purchasing | Maintain products and stock; receive purchase orders |
| Finance & Receivables | Dashboard, Customers, Orders, Invoices, Accounts Payable | Manage customer collections and supplier invoices and payments; read purchase-order and receipt details for matching |
| Service Manager | Dashboard, Field Services, Service Requests, Assets, Contracts, Customers, Inventory | Dispatch service work and maintain service records |
| Field Technician | Dashboard, Field Services, Assets, Contracts, Inventory | View assigned work and record progress and parts used |

This project is still a prototype. Before production use, add accounting ledger posting, supplier tax/freight/discount handling, currency configuration, full multi-line shipping UI, audit exports, backup/restore procedures, secure cookie sessions, and end-to-end workflow review.
