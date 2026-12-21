# Order Assistant: Technical Notes

## Scope

The Order Assistant is an application feature implemented with TypeScript/React and the existing Express/MySQL API. It uses deterministic parsing and catalog matching. There is no ERP LLM, model training, prompt API, or application-level external AI provider.

It supports:

- typed or spoken sales-order draft creation
- multi-turn collection of missing creation details
- order lookup, summaries, and draft lists
- confirm, ship, cancel, and invoice proposals
- browser voice capture for commands such as “create order” or “ship order”

Proposed writes are executed through existing order endpoints only after the user selects **Run**.

## Architecture

```mermaid
flowchart LR
  UI[Orders.tsx] -->|create request| Parser[orderAssistant.ts]
  UI -->|microphone command| Speech[Browser Speech Recognition]
  Speech -->|recognized text| UI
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

### Voice command

1. The user selects **Voice** in the Order Assistant.
2. `Orders.tsx` checks for `SpeechRecognition` or `webkitSpeechRecognition` on the browser window.
3. The browser requests microphone permission and recognizes speech in `en-US`.
4. Interim text is shown in the assistant input. Final text is submitted automatically.
5. The recognized text follows the same typed-command path, including creation parsing or `POST /api/orders/agent`.
6. The application does not bypass review or backend validation. A creation or mutation still requires **Run**.

Voice availability depends on the browser. Unsupported browsers or denied microphone permission show a message and users can continue by typing. The application itself does not call a separate voice AI API. Browser speech recognition behavior and any browser/vendor processing are controlled by the browser.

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
- Resolves a partial unique customer name, such as `Acme`, to a catalog customer.
- Returns ambiguous customer matches for clarification instead of guessing.
- Parses multiple product quantities in one message, for example `3 units of SKU-123; 2 units of SKU-456`.
- Supports quantity formats including `3 units of SKU-123`, `SKU-123 x 3`, and `SKU-123: 3`.

The parser is pattern-based. It does not infer arbitrary synonyms or learn from user conversations. The **Use working example** button fills the tested catalog prompt shown below; if these catalog records change, replace them with valid values from your ERP.

## Authorization and data integrity

- The API router authenticates requests before applying route authorization.
- The `/orders/agent` endpoint is permitted for sales, finance, and inventory roles; administrators pass the general admin authorization rule.
- The agent route checks action role eligibility before returning a proposal: sales/admin for confirm, ship, and cancel; finance/admin for invoice.
- Creation is available only to sales/admin users in the Order Assistant UI. The backend create-order route remains the final permission and validation boundary.
- The **Run** request still goes through the existing route authorization and transaction logic. The proposal does not bypass it.
- Existing endpoints remain responsible for order status, credit, inventory reservation, shipment, cancellation, and invoice checks.
- Organization scoping is applied to assistant order lookup with the authenticated user's organization ID.

## Main files and interfaces

| File | Responsibility |
|---|---|
| `src/pages/Orders.tsx` | Assistant UI, voice capture, catalog example, multi-turn state, proposal review, and action dispatch |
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

Parser tests cover extraction, follow-up state, multiple product lines, and ambiguous customer matches. The build checks the TypeScript UI and bundles the client. Backend integration with a live MySQL database is separate from these checks.

## User examples

Typed or spoken:

```text
Create an order for Acme with 3 units of SKU-123 at WH-WEST, requested date 2026-12-25

Create an order for Cascade Healthcare at WH-WEST. Add 3 units of CTRL-001. Requested date 2026-12-25.
```

For a multi-turn request:

```text
Create an order for Acme with 3 units of SKU-123
Warehouse WH-WEST, requested date 2026-12-25
```

Voice command:

```text
Ship order
```

“Ship order” applies to the currently selected order. If no order is selected, the assistant asks for an order number or customer name.
