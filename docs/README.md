# ERP Application Documentation

This folder explains the ERP application in simple English.

Use these documents to understand what the system does, how the modules connect, how data moves, and how the database is structured.

## Document list

| Document | What it explains |
| --- | --- |
| [01-application-overview.md](./01-application-overview.md) | What the application is and who uses it |
| [02-architecture.md](./02-architecture.md) | How the frontend, API, and database fit together |
| [03-modules.md](./03-modules.md) | What each module is used for |
| [04-workflows.md](./04-workflows.md) | Step-by-step business workflows |
| [05-data-flow.md](./05-data-flow.md) | How data moves from one module to another |
| [06-database.md](./06-database.md) | Database tables, relationships, and ER diagram |
| [07-roles-and-security.md](./07-roles-and-security.md) | Login roles and what each role can do |
| [08-known-gaps.md](./08-known-gaps.md) | Missing or incomplete features for later |
| [order-management-agent-guide.md](./order-management-agent-guide.md) | Order Assistant architecture, typed/voice commands, review gates, and verification |

## Recommended reading order

1. Application overview
2. Architecture
3. Modules
4. Workflows
5. Data flow
6. Database
7. Roles and security
8. Known gaps
9. Order Assistant guide

## Quick start reminder

From the project root:

1. Configure `.env` from `.env.example`
2. Run `npm run db:init` only for a new or disposable database
3. Run `npm run server`
4. Run `npm run dev`
5. Open the Vite URL (usually `http://127.0.0.1:5173`)
6. Sign in with an organization account

Seeded administrator email:

`alex.morgan@forge.example`
