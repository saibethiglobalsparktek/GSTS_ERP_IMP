# Known Gaps and Future Improvements

This document lists what is already solid, what was fixed during review, and what is still missing.

## Fixed during this review

These gaps were corrected so the modules connect more correctly:

- Past-due invoices now show as overdue even if the stored status was still `sent` or `partial`.
- Dashboard overdue count uses the same due-date logic.
- Draft service contracts can now be **activated** or **cancelled**.
- Service requests validate that the customer belongs to the organization.
- Linked assets must belong to the same customer and organization.
- Work orders must use a valid organization service request.
- Closed service requests cannot be scheduled again.
- Duplicate open work orders for the same request are blocked.
- Technician assignment requires a valid technician record.
- Database reset script now also drops vendor invoice/payment tables in the correct order.
- Orders support partial shipments and multiple invoices for shipped quantities.
- Accounts Receivable includes aging reports, collection tasks/notes, email reminders, and credit override approvals.
- Resolved service requests can be approved for billing; active contracts can use one-off billing milestones.

## Working well today

- Customer → sales order → stock reservation → shipment → invoice → payment
- Vendor → purchase order → approval → receipt → inventory increase → supplier invoice → payment
- Service request → work order → status advance → parts consumption
- Role-based menus and API permission checks for the prototype

## Important missing features

These are normal for a full ERP, but not complete in this prototype:

1. **Automatic lead conversion**
   - A won lead does not create a customer account automatically.

2. **Multi-company tenant isolation**
   - The prototype currently scopes most data with a fixed organization ID.
   - Real multi-company production use needs stronger org isolation from the logged-in user.

3. **Full accounting ledger**
   - No general ledger, journal entries, or financial period close.

4. **Advanced inventory**
   - No warehouse transfers UI, cycle counts, lots/serials tracking, or auto replenishment suggestions.

5. **Advanced order fulfillment**
   - Picking documents, returns/RMA, and delivery proof are not implemented.

6. **Contract billing**
   - Contract-asset assignment and entitlement usage are in the schema, but not fully exposed in the UI/API.
   - Milestone invoicing is supported; recurring contract invoicing is not.

7. **Reminder channel coverage**
   - Automated reminders currently use email only. SMS and WhatsApp providers are deferred.

8. **Contacts and address maintenance UI**
   - Contact and address tables exist, but day-to-day screens focus on the customer header fields.

9. **Production hardening**
   - Secure cookie sessions, backups, audit exports, and automated end-to-end tests are still needed.

## Guidance

If you are explaining the system to others:

- Present it as a working ERP **prototype** with real connected workflows.
- Highlight order-to-cash and purchase-to-pay as the strongest demos.
- Be honest that service billing and full accounting are future work.
