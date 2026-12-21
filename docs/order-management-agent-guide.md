# Order Assistant: Technical Notes

## Scope

The Order Assistant is an application feature implemented with TypeScript/React and the existing Express/MySQL API. It uses deterministic parsing and catalog matching. There is no LLM, model training, prompt API, or external AI provider in this implementation.

It supports local parsing for sales-order draft creation and a backend endpoint for order lookup, summaries, and action proposals. Proposed writes are executed through existing order endpoints after the user selects **Run**.

## Architecture

```mermaid
flowchart LR
  UI[Orders.tsx] -->|create request| Parser[orderAssistant.ts]
  UI -->|lookup or action request| API[api/client.ts]
  Parser --> Proposal[Review proposal]
  API --> Route[POST /api/orders/agent]
  Route --> DB[(MySQL sales orders)]
  Proposal -->|Run| API
  API -->|create / confirm / ship / cancel / invoice| ExistingRoutes[Existing order routes]
  ExistingRoutes --> DB
```

## Request paths

### Create draft

1. `Orders.tsx` detects a create-order message and passes it, the loaded catalog, and any previous draft to `parseOrderCreation`.
2. The parser resolves a customer, warehouse, requested date, and product quantities. It returns a draft plus a list of missing fields or an ambiguous customer match.
3. The page retains the partial draft in React state (`agentCreationDraft`) to accept follow-up messages.
4. When all fields resolve, the page builds an `AgentCreationProposal` and renders its review details.
5. The user selects **Run create draft**. The page calls `api.createOrder`, which posts to `/api/orders`.

Draft creation parsing currently runs in the browser because it uses catalog records already loaded by the Orders page. Database validation and persistence still happen in the server's existing create-order route.

### Lookup, summary, and status actions

1. `Orders.tsx` sends the text through `api.askOrderAgent` to `POST /api/orders/agent`.
2. The Express route loads the current user's organization orders and applies deterministic rules to recognize order numbers, customer hints, action keywords, summaries, and draft lists.
3. The response contains a human-readable reply and, for an eligible mutation, an action proposal with order ID, number, and status.
4. After the user selects **Run**, the page calls the existing endpoint through `api.client.ts`.

The currently supported mutations are `confirm`, `ship`, `cancel`, and `invoice`.

## Parsing and state model

`OrderCreationDraft` stores normalized IDs and values rather than free-form text:

```ts
interface OrderCreationDraft {
  customerId: string
  warehouse: string
  requestedDate: string
  lines: { productId: string; quantity: number }[]
}
```

The parser:

- Ignores inactive customers and service products.
- Matches customer names exactly or by a unique partial word match; multiple matches are returned as ambiguous.
- Matches warehouse codes after lowercasing and punctuation normalization.
- Accepts dates in `YYYY-MM-DD` format and validates the calendar date.
- Matches product SKU or name next to a quantity expression, such as `3 units of CTRL-001` or `Temperature Controller x 3`.
- Carries previous draft values forward during a multi-message request.

The parser is pattern-based. It does not infer arbitrary synonyms or learn from user conversations. Users can select an in-page catalog example; that example is constructed from the loaded catalog.

## Authorization and data integrity

- The API router authenticates requests before applying route authorization.
- The `/orders/agent` endpoint is permitted for sales, finance, and inventory roles; administrators pass the general admin authorization rule.
- The agent route checks action role eligibility before returning a proposal: sales/admin for confirm, ship, and cancel; finance/admin for invoice.
- The **Run** request still goes through the existing route authorization and transaction logic. The proposal does not bypass it.
- Existing endpoints remain responsible for order status, credit, inventory reservation, shipment, cancellation, and invoice checks.
- Organization scoping is applied to assistant order lookup with the authenticated user's organization ID.

## Main files and interfaces

| File | Responsibility |
|---|---|
| `src/pages/Orders.tsx` | Assistant UI, catalog example, multi-turn state, proposal review, and action dispatch |
| `src/utils/orderAssistant.ts` | Pure order creation parser and catalog entity matching |
| `src/utils/orderAssistant.test.ts` | Parser tests for extraction, follow-ups, multiple lines, and ambiguity |
| `src/api/client.ts` | Typed HTTP methods, including `askOrderAgent` and existing order operations |
| `server/src/routes.js` | `POST /orders/agent` analysis and existing order write routes |
| `server/src/auth.js` | Authentication and role-based route authorization |

Assistant analysis contract:

```ts
type AgentResponse = {
  reply: string
  action: 'confirm' | 'ship' | 'cancel' | 'invoice' | null
  order?: { id: string; orderNo: string; status: string }
}
```

Creation proposals are currently a frontend-only type (`AgentCreationProposal`) and are not returned by `/orders/agent`.

## Verification

From the repository root:

```powershell
npm test
npm run build
```

Parser tests cover extraction and follow-up state. The build checks the TypeScript UI and bundles the client. Backend integration with a live MySQL database is separate from these checks.
