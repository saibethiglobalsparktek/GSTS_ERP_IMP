# ForgeERP database (MySQL)

MySQL 8 schema for inventory, orders, invoicing, and CRM / field service.

## Setup

1. Ensure MySQL Server is running locally.
2. Copy `.env.example` to `.env` and set credentials:

```
MYSQL_HOST=127.0.0.1
MYSQL_PORT=3306
MYSQL_USER=root
MYSQL_PASSWORD=your_password
MYSQL_DATABASE=forge_erp
```

3. Create schema + seed data:

```bash
npm run db:init
```

Or manually:

```bash
mysql -u root -p < database/schema.mysql.sql
mysql -u root -p < database/seed.mysql.sql
```

4. Start the API:

```bash
npm run server
```

## Entity model

```
Customer
  ├── Contacts
  ├── Sales Orders → Order Lines → Products
  ├── Invoices → Payments
  ├── Assets → Installed Base
  ├── Service Contracts → Contract Assets / Entitlements
  └── Service Requests → Field Work Orders → Technicians
```

Primary SQL files:
- `schema.mysql.sql` — tables, indexes, FKs
- `seed.mysql.sql` — demo organization data
- `schema.sql` — legacy PostgreSQL reference (not used by the app)
