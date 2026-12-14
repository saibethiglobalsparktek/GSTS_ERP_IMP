import { Router } from 'express'
import { v4 as uuid } from 'uuid'
import { query, withConnection } from '../db.js'
import { ORG_ID, mapInvoice } from '../mappers.js'
import { loadOrganizationTaxProfile } from './tax.js'
import { buildPaymentReceiptPdf } from './receiptPdf.js'
import {
  applyCustomerCredit,
  assertInvoiceMutable,
  authorizeRefund,
  createCustomerPayment,
  requestRefund,
  reverseCustomerPayment,
} from './paymentService.js'
import {
  insertPreparedInvoice,
  prepareInvoiceLines,
} from './invoiceService.js'

function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next)
}

async function inTransaction(work) {
  return withConnection(async (connection) => {
    await connection.beginTransaction()
    try {
      const result = await work(connection)
      await connection.commit()
      return result
    } catch (error) {
      await connection.rollback()
      throw error
    }
  })
}

function mapCustomerPayment(row) {
  if (!row) return null
  return {
    id: row.id,
    customerId: row.customer_id,
    customerName: row.customer_name || undefined,
    paymentNo: row.payment_no,
    receiptNo: row.receipt_no,
    paymentDate: row.payment_date,
    amount: Number(row.amount),
    unallocatedAmount: Number(row.unallocated_amount || 0),
    method: row.method,
    reference: row.reference || '',
    bankReference: row.bank_reference || '',
    status: row.status,
    isAdvance: Boolean(row.is_advance),
    notes: row.notes || '',
    duplicateWarning: Boolean(row.duplicate_warning),
    createdAt: row.created_at,
  }
}

export function registerAdvancedPaymentRoutes(router) {
  router.get('/customer-payments', asyncHandler(async (req, res) => {
    const customerId = req.query.customerId
    const rows = await query(
      `SELECT cp.*, c.name AS customer_name
       FROM customer_payments cp
       JOIN customers c ON c.id = cp.customer_id
       WHERE cp.org_id=:org ${customerId ? 'AND cp.customer_id=:customer' : ''}
       ORDER BY cp.payment_date DESC, cp.created_at DESC
       LIMIT 300`,
      customerId ? { org: ORG_ID, customer: customerId } : { org: ORG_ID },
    )
    res.json(rows.map(mapCustomerPayment))
  }))

  router.get('/customer-payments/:id', asyncHandler(async (req, res) => {
    const rows = await query(
      `SELECT cp.*, c.name AS customer_name
       FROM customer_payments cp JOIN customers c ON c.id=cp.customer_id
       WHERE cp.id=:id AND cp.org_id=:org`,
      { id: req.params.id, org: ORG_ID },
    )
    if (!rows[0]) return res.status(404).json({ error: 'Payment not found' })
    const allocations = await query(
      `SELECT a.*, i.invoice_no, i.invoice_date, i.total_amount, i.amount_paid, i.status
       FROM customer_payment_allocations a
       JOIN invoices i ON i.id=a.invoice_id
       WHERE a.customer_payment_id=:id`,
      { id: req.params.id },
    )
    res.json({
      ...mapCustomerPayment(rows[0]),
      allocations: allocations.map((row) => ({
        id: row.id,
        invoiceId: row.invoice_id,
        invoiceNo: row.invoice_no,
        invoiceDate: row.invoice_date,
        amount: Number(row.amount),
        invoiceStatus: row.status,
      })),
    })
  }))

  router.post('/customer-payments', asyncHandler(async (req, res) => {
    const body = req.body ?? {}
    if (!body.customerId) return res.status(400).json({ error: 'Choose a customer' })
    const paymentDate = body.paymentDate || new Date().toISOString().slice(0, 10)
    try {
      const created = await inTransaction(async (connection) => createCustomerPayment(connection, {
        orgId: ORG_ID,
        customerId: body.customerId,
        amount: body.amount,
        method: body.method || 'bank_transfer',
        reference: body.reference,
        bankReference: body.bankReference,
        paymentDate,
        notes: body.notes,
        allocations: body.allocations || [],
        allowAdvance: body.allowAdvance !== false,
        createdBy: req.user?.sub,
        forceDuplicate: Boolean(body.forceDuplicate),
      }))
      const rows = await query(
        `SELECT cp.*, c.name AS customer_name FROM customer_payments cp
         JOIN customers c ON c.id=cp.customer_id WHERE cp.id=:id`,
        { id: created.paymentId },
      )
      res.status(201).json({ ...mapCustomerPayment(rows[0]), ...created })
    } catch (error) {
      if (error.code === 'DUPLICATE_PAYMENT') {
        return res.status(409).json({
          error: error.message,
          code: 'DUPLICATE_PAYMENT',
          duplicates: error.duplicates,
        })
      }
      throw error
    }
  }))

  router.get('/customer-payments/:id/receipt.pdf', asyncHandler(async (req, res) => {
    const rows = await query(
      `SELECT cp.*, c.* FROM customer_payments cp
       JOIN customers c ON c.id=cp.customer_id
       WHERE cp.id=:id AND cp.org_id=:org`,
      { id: req.params.id, org: ORG_ID },
    )
    if (!rows[0]) return res.status(404).json({ error: 'Payment not found' })
    const payment = await query('SELECT * FROM customer_payments WHERE id=:id', { id: req.params.id })
    const customer = await query('SELECT * FROM customers WHERE id=:id', { id: payment[0].customer_id })
    const allocations = await query(
      `SELECT a.amount, i.invoice_no, i.invoice_date
       FROM customer_payment_allocations a JOIN invoices i ON i.id=a.invoice_id
       WHERE a.customer_payment_id=:id`,
      { id: req.params.id },
    )
    const org = await withConnection((c) => loadOrganizationTaxProfile(c, ORG_ID))
    const pdf = await buildPaymentReceiptPdf({
      org, payment: payment[0], customer: customer[0], allocations,
    })
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', `${req.query.download === '1' ? 'attachment' : 'inline'}; filename="${payment[0].receipt_no}.pdf"`)
    res.send(pdf)
  }))

  router.post('/customer-payments/:id/reverse', asyncHandler(async (req, res) => {
    const payment = await inTransaction(async (connection) => reverseCustomerPayment(connection, {
      orgId: ORG_ID,
      paymentId: req.params.id,
      reason: req.body?.reason,
      createdBy: req.user?.sub,
    }))
    res.json({ id: payment.id, status: 'reversed', paymentNo: payment.payment_no })
  }))

  router.post('/customers/:id/apply-credit', asyncHandler(async (req, res) => {
    const result = await inTransaction(async (connection) => applyCustomerCredit(connection, {
      orgId: ORG_ID,
      customerId: req.params.id,
      allocations: req.body?.allocations || [],
      creditNoteId: req.body?.creditNoteId || null,
      createdBy: req.user?.sub,
    }))
    const customers = await query('SELECT credit_balance FROM customers WHERE id=:id AND org_id=:org', {
      id: req.params.id, org: ORG_ID,
    })
    res.json({ ...result, creditBalance: Number(customers[0]?.credit_balance || 0) })
  }))

  router.get('/customers/:id/credit-ledger', asyncHandler(async (req, res) => {
    const rows = await query(
      `SELECT * FROM customer_credit_ledger
       WHERE customer_id=:id AND org_id=:org
       ORDER BY created_at DESC LIMIT 200`,
      { id: req.params.id, org: ORG_ID },
    )
    res.json(rows.map((row) => ({
      id: row.id,
      entryType: row.entry_type,
      amount: Number(row.amount),
      balanceAfter: Number(row.balance_after),
      invoiceId: row.invoice_id,
      creditNoteId: row.credit_note_id,
      paymentId: row.payment_id,
      refundId: row.refund_id,
      notes: row.notes,
      createdAt: row.created_at,
    })))
  }))

  router.get('/customers/:id/payment-history', asyncHandler(async (req, res) => {
    const [payments, txns, refunds] = await Promise.all([
      query(`SELECT cp.*, c.name AS customer_name FROM customer_payments cp JOIN customers c ON c.id=cp.customer_id WHERE cp.customer_id=:id AND cp.org_id=:org ORDER BY cp.payment_date DESC`, { id: req.params.id, org: ORG_ID }),
      query(`SELECT * FROM payment_transactions WHERE customer_id=:id AND org_id=:org ORDER BY created_at DESC LIMIT 200`, { id: req.params.id, org: ORG_ID }),
      query(`SELECT * FROM payment_refunds WHERE customer_id=:id AND org_id=:org ORDER BY created_at DESC`, { id: req.params.id, org: ORG_ID }),
    ])
    res.json({
      payments: payments.map(mapCustomerPayment),
      transactions: txns.map((row) => ({
        id: row.id,
        transactionType: row.transaction_type,
        referenceId: row.reference_id,
        amount: Number(row.amount),
        status: row.status,
        details: row.details_json,
        createdAt: row.created_at,
      })),
      refunds: refunds.map((row) => ({
        id: row.id,
        refundNo: row.refund_no,
        amount: Number(row.amount),
        method: row.method,
        status: row.status,
        reason: row.reason,
        createdAt: row.created_at,
        authorizedAt: row.authorized_at,
      })),
    })
  }))

  router.post('/payment-refunds', asyncHandler(async (req, res) => {
    const body = req.body ?? {}
    if (!body.customerId) return res.status(400).json({ error: 'Choose a customer' })
    const created = await inTransaction(async (connection) => requestRefund(connection, {
      orgId: ORG_ID,
      customerId: body.customerId,
      amount: body.amount,
      method: body.method || 'bank_transfer',
      reference: body.reference,
      reason: body.reason,
      customerPaymentId: body.customerPaymentId,
      creditNoteId: body.creditNoteId,
      invoiceId: body.invoiceId,
      createdBy: req.user?.sub,
    }))
    res.status(201).json(created)
  }))

  router.get('/payment-refunds', asyncHandler(async (_req, res) => {
    const rows = await query(
      `SELECT r.*, c.name AS customer_name
       FROM payment_refunds r JOIN customers c ON c.id=r.customer_id
       WHERE r.org_id=:org ORDER BY r.created_at DESC LIMIT 200`,
      { org: ORG_ID },
    )
    res.json(rows.map((row) => ({
      id: row.id,
      refundNo: row.refund_no,
      customerId: row.customer_id,
      customerName: row.customer_name,
      amount: Number(row.amount),
      method: row.method,
      status: row.status,
      reason: row.reason,
      createdAt: row.created_at,
      authorizedAt: row.authorized_at,
    })))
  }))

  router.patch('/payment-refunds/:id/authorize', asyncHandler(async (req, res) => {
    const decision = req.body?.decision === 'reject' ? 'reject' : 'approve'
    const updated = await inTransaction(async (connection) => authorizeRefund(connection, {
      orgId: ORG_ID,
      refundId: req.params.id,
      decision,
      rejectedReason: req.body?.rejectedReason,
      authorizedBy: req.user?.sub,
    }))
    res.json({ id: updated.id, status: updated.status || decision, refundNo: updated.refund_no })
  }))

  // ---- Bank reconciliation ----
  router.get('/bank-accounts', asyncHandler(async (_req, res) => {
    const rows = await query('SELECT * FROM bank_accounts WHERE org_id=:org AND is_active=1', { org: ORG_ID })
    res.json(rows.map((row) => ({
      id: row.id, name: row.name, bankName: row.bank_name, accountNo: row.account_no, ifsc: row.ifsc,
    })))
  }))

  router.post('/bank-statements/import', asyncHandler(async (req, res) => {
    const body = req.body ?? {}
    if (!body.bankAccountId || !Array.isArray(body.lines) || !body.lines.length) {
      return res.status(400).json({ error: 'Provide a bank account and statement lines' })
    }
    const statementId = uuid()
    await inTransaction(async (connection) => {
      await connection.execute(
        `INSERT INTO bank_statements (id, org_id, bank_account_id, statement_date, source_name, imported_by, line_count)
         VALUES (:id,:org,:account,:statementDate,:source,:actor,:count)`,
        {
          id: statementId, org: ORG_ID, account: body.bankAccountId,
          statementDate: body.statementDate || new Date().toISOString().slice(0, 10),
          source: body.sourceName || 'manual_import', actor: req.user?.sub || null,
          count: body.lines.length,
        },
      )
      for (const line of body.lines) {
        await connection.execute(
          `INSERT INTO bank_statement_lines
           (id, org_id, statement_id, line_date, description, reference, amount, direction, status)
           VALUES (:id,:org,:statement,:lineDate,:description,:reference,:amount,:direction,'unmatched')`,
          {
            id: uuid(), org: ORG_ID, statement: statementId,
            lineDate: line.date || body.statementDate || new Date().toISOString().slice(0, 10),
            description: line.description || null, reference: line.reference || null,
            amount: Number(line.amount || 0),
            direction: Number(line.amount || 0) >= 0 ? 'credit' : 'debit',
          },
        )
      }
    })
    res.status(201).json({ id: statementId, lineCount: body.lines.length })
  }))

  router.get('/bank-statements', asyncHandler(async (_req, res) => {
    const rows = await query(
      `SELECT s.*, a.name AS account_name,
              (SELECT COUNT(*) FROM bank_statement_lines l WHERE l.statement_id=s.id AND l.status='unmatched') AS unmatched_count
       FROM bank_statements s
       JOIN bank_accounts a ON a.id=s.bank_account_id
       WHERE s.org_id=:org ORDER BY s.imported_at DESC LIMIT 50`,
      { org: ORG_ID },
    )
    res.json(rows.map((row) => ({
      id: row.id,
      accountName: row.account_name,
      statementDate: row.statement_date,
      sourceName: row.source_name,
      lineCount: row.line_count,
      unmatchedCount: Number(row.unmatched_count),
      importedAt: row.imported_at,
    })))
  }))

  router.get('/bank-statements/:id/lines', asyncHandler(async (req, res) => {
    const rows = await query(
      `SELECT * FROM bank_statement_lines WHERE statement_id=:id AND org_id=:org ORDER BY line_date, id`,
      { id: req.params.id, org: ORG_ID },
    )
    res.json(rows.map((row) => ({
      id: row.id,
      lineDate: row.line_date,
      description: row.description,
      reference: row.reference,
      amount: Number(row.amount),
      direction: row.direction,
      status: row.status,
      matchedPaymentId: row.matched_payment_id,
    })))
  }))

  router.post('/bank-statement-lines/:id/match', asyncHandler(async (req, res) => {
    const paymentId = req.body?.customerPaymentId
    if (!paymentId) return res.status(400).json({ error: 'Select a customer payment to match' })
    await inTransaction(async (connection) => {
      const [lines] = await connection.execute(
        'SELECT * FROM bank_statement_lines WHERE id=:id AND org_id=:org FOR UPDATE',
        { id: req.params.id, org: ORG_ID },
      )
      if (!lines[0]) throw Object.assign(new Error('Statement line not found'), { status: 404 })
      if (lines[0].status !== 'unmatched') throw Object.assign(new Error('Line already matched'), { status: 409 })
      const [payments] = await connection.execute(
        'SELECT * FROM customer_payments WHERE id=:id AND org_id=:org',
        { id: paymentId, org: ORG_ID },
      )
      if (!payments[0]) throw Object.assign(new Error('Payment not found'), { status: 404 })
      await connection.execute(
        `UPDATE bank_statement_lines
         SET status='matched', matched_payment_id=:payment, matched_at=CURRENT_TIMESTAMP(3), matched_by=:actor
         WHERE id=:id`,
        { id: req.params.id, payment: paymentId, actor: req.user?.sub || null },
      )
      await connection.execute(
        'UPDATE customer_payments SET bank_statement_line_id=:line WHERE id=:id',
        { line: req.params.id, id: paymentId },
      )
    })
    res.json({ status: 'matched' })
  }))

  // ---- Enhanced credit notes ----
  router.post('/invoices/:id/credit-notes', asyncHandler(async (req, res) => {
    const sourceId = req.params.id
    const body = req.body ?? {}
    const createdId = await inTransaction(async (connection) => {
      const [invoices] = await connection.execute(
        'SELECT * FROM invoices WHERE id=:id AND org_id=:org FOR UPDATE',
        { id: sourceId, org: ORG_ID },
      )
      const source = invoices[0]
      if (!source) throw Object.assign(new Error('Invoice not found'), { status: 404 })
      if (['draft', 'void'].includes(source.status)) {
        throw Object.assign(new Error('Credit notes require an issued invoice'), { status: 409 })
      }
      if (source.document_type === 'credit_note') {
        throw Object.assign(new Error('Cannot create a credit note against another credit note'), { status: 409 })
      }
      const [customers] = await connection.execute(
        'SELECT * FROM customers WHERE id=:id AND org_id=:org FOR UPDATE',
        { id: source.customer_id, org: ORG_ID },
      )
      const org = await loadOrganizationTaxProfile(connection, ORG_ID)
      const [sourceLines] = await connection.execute(
        'SELECT * FROM invoice_lines WHERE invoice_id=:id ORDER BY line_no',
        { id: source.id },
      )
      const rawLines = Array.isArray(body.lines) && body.lines.length
        ? body.lines.map((line) => ({
          productId: line.productId,
          description: line.description,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          discountPct: line.discountPct || 0,
          hsnSac: line.hsnSac,
          taxRuleId: line.taxRuleId,
          cancelledQty: line.cancelledQty,
          returnedQty: line.returnedQty,
          originalLineId: line.originalLineId,
        }))
        : sourceLines.map((line) => ({
          productId: line.product_id,
          description: line.description,
          quantity: body.fullCredit === false && body.quantityFactor
            ? Number(line.quantity) * Number(body.quantityFactor)
            : line.quantity,
          unitPrice: line.unit_price,
          discountPct: line.discount_pct,
          hsnSac: line.hsn_sac,
          taxRuleId: line.tax_rule_id,
          originalLineId: line.id,
          returnedQty: body.isSalesReturn ? line.quantity : 0,
          cancelledQty: body.creditReasonCode === 'cancellation' ? line.quantity : 0,
        }))

      const prepared = await prepareInvoiceLines(connection, org, customers[0], rawLines, {
        placeOfSupply: source.place_of_supply,
        reverseCharge: Boolean(source.reverse_charge),
      })
      const requireApproval = body.requireApproval !== false
      const asDraft = requireApproval || body.asDraft === true
      const id = await insertPreparedInvoice(connection, {
        org,
        customer: customers[0],
        body: {
          invoiceDate: body.invoiceDate || new Date().toISOString().slice(0, 10),
          dueDate: body.dueDate || new Date().toISOString().slice(0, 10),
          notes: body.notes || `Credit note against ${source.invoice_no}`,
          documentType: 'credit_note',
          poNumber: source.po_number,
        },
        prepared,
        status: asDraft ? 'draft' : 'sent',
        documentType: 'credit_note',
        relatedInvoiceId: source.id,
      })
      await connection.execute(
        `UPDATE invoices
         SET approval_status=:approval, credit_reason=:reason, credit_reason_code=:code,
             is_sales_return=:salesReturn, po_date=:poDate,
             billing_contact_json=:billingContact
         WHERE id=:id`,
        {
          id,
          approval: asDraft ? 'pending_approval' : 'approved',
          reason: body.creditReason || body.reason || 'Invoice correction / credit',
          code: body.creditReasonCode || 'correction',
          salesReturn: body.isSalesReturn ? 1 : 0,
          poDate: source.po_date || null,
          billingContact: source.billing_contact_json || null,
        },
      )
      if (Array.isArray(body.documents)) {
        for (const doc of body.documents) {
          await connection.execute(
            `INSERT INTO invoice_supporting_documents
             (id, org_id, invoice_id, doc_type, file_name, file_url, notes, uploaded_by)
             VALUES (:id,:org,:invoice,:docType,:fileName,:fileUrl,:notes,:actor)`,
            {
              id: uuid(), org: ORG_ID, invoice: id,
              docType: doc.docType || 'supporting',
              fileName: doc.fileName || 'document',
              fileUrl: doc.fileUrl || null,
              notes: doc.notes || null,
              actor: req.user?.sub || null,
            },
          )
        }
      }
      // Stamp cancelled/returned qty onto CN lines when provided
      if (Array.isArray(body.lines)) {
        const [cnLines] = await connection.execute(
          'SELECT id, line_no FROM invoice_lines WHERE invoice_id=:id ORDER BY line_no',
          { id },
        )
        for (let i = 0; i < cnLines.length; i += 1) {
          const src = body.lines[i]
          if (!src) continue
          await connection.execute(
            `UPDATE invoice_lines
             SET cancelled_qty=:cancelled, returned_qty=:returned, original_line_id=:original
             WHERE id=:id`,
            {
              id: cnLines[i].id,
              cancelled: Number(src.cancelledQty || 0),
              returned: Number(src.returnedQty || 0),
              original: src.originalLineId || null,
            },
          )
        }
      }
      return id
    })
    const rows = await query(
      `SELECT i.*, c.name AS customer_name, c.email AS customer_email
       FROM invoices i JOIN customers c ON c.id=i.customer_id WHERE i.id=:id`,
      { id: createdId },
    )
    res.status(201).json(mapInvoice(rows[0]))
  }))

  router.patch('/credit-notes/:id/approval', asyncHandler(async (req, res) => {
    const decision = req.body?.decision === 'reject' ? 'reject' : 'approve'
    const updated = await inTransaction(async (connection) => {
      const [rows] = await connection.execute(
        'SELECT * FROM invoices WHERE id=:id AND org_id=:org FOR UPDATE',
        { id: req.params.id, org: ORG_ID },
      )
      const invoice = rows[0]
      if (!invoice || invoice.document_type !== 'credit_note') {
        throw Object.assign(new Error('Credit note not found'), { status: 404 })
      }
      if (invoice.approval_status !== 'pending_approval' && invoice.status !== 'draft') {
        throw Object.assign(new Error('Credit note is not awaiting approval'), { status: 409 })
      }
      if (decision === 'reject') {
        await connection.execute(
          `UPDATE invoices
           SET approval_status='rejected', status='void', rejected_reason=:reason,
               approved_by=:actor, approved_at=CURRENT_TIMESTAMP(3), locked_at=CURRENT_TIMESTAMP(3)
           WHERE id=:id`,
          { id: invoice.id, reason: req.body?.rejectedReason || 'Rejected', actor: req.user?.sub },
        )
        return { id: invoice.id, status: 'void', approvalStatus: 'rejected' }
      }

      // Approve + issue: allocate final number if still draft, credit customer wallet, optionally apply to source
      const org = await loadOrganizationTaxProfile(connection, ORG_ID)
      if (invoice.status === 'draft') {
        const { issueDraftInvoice } = await import('./invoiceService.js')
        await issueDraftInvoice(connection, org, invoice)
      } else {
        await connection.execute(
          `UPDATE invoices SET approval_status='approved', approved_by=:actor, approved_at=CURRENT_TIMESTAMP(3), locked_at=CURRENT_TIMESTAMP(3) WHERE id=:id`,
          { id: invoice.id, actor: req.user?.sub },
        )
      }
      await connection.execute(
        `UPDATE invoices SET approval_status='approved', approved_by=:actor, approved_at=CURRENT_TIMESTAMP(3), locked_at=CURRENT_TIMESTAMP(3) WHERE id=:id`,
        { id: invoice.id, actor: req.user?.sub },
      )

      const [freshRows] = await connection.execute('SELECT * FROM invoices WHERE id=:id', { id: invoice.id })
      const fresh = freshRows[0]
      const { postCreditLedger } = await import('./paymentService.js')
      await postCreditLedger(connection, {
        orgId: ORG_ID,
        customerId: fresh.customer_id,
        entryType: 'credit_note',
        amount: Number(fresh.total_amount),
        creditNoteId: fresh.id,
        invoiceId: fresh.related_invoice_id,
        notes: fresh.credit_reason || 'Credit note approved',
        createdBy: req.user?.sub,
      })

      if (req.body?.applyToOriginal !== false && fresh.related_invoice_id) {
        const [sourceRows] = await connection.execute(
          'SELECT * FROM invoices WHERE id=:id AND org_id=:org FOR UPDATE',
          { id: fresh.related_invoice_id, org: ORG_ID },
        )
        const source = sourceRows[0]
        if (source && ['sent', 'partial', 'overdue'].includes(source.status)) {
          const balance = Number(source.total_amount) - Number(source.amount_paid)
          const applyAmount = Math.min(balance, Number(fresh.total_amount))
          if (applyAmount > 0) {
            await applyCustomerCredit(connection, {
              orgId: ORG_ID,
              customerId: fresh.customer_id,
              creditNoteId: fresh.id,
              allocations: [{ invoiceId: source.id, amount: applyAmount }],
              createdBy: req.user?.sub,
            })
          }
        }
      }
      return { id: fresh.id, status: 'sent', approvalStatus: 'approved', invoiceNo: fresh.invoice_no }
    })
    const rows = await query(
      `SELECT i.*, c.name AS customer_name, c.email AS customer_email
       FROM invoices i JOIN customers c ON c.id=i.customer_id WHERE i.id=:id`,
      { id: req.params.id },
    )
    res.json({ ...mapInvoice(rows[0]), ...updated })
  }))

  router.get('/invoices/:id/documents', asyncHandler(async (req, res) => {
    const rows = await query(
      `SELECT * FROM invoice_supporting_documents WHERE invoice_id=:id AND org_id=:org ORDER BY created_at DESC`,
      { id: req.params.id, org: ORG_ID },
    )
    res.json(rows.map((row) => ({
      id: row.id, docType: row.doc_type, fileName: row.file_name, fileUrl: row.file_url, notes: row.notes, createdAt: row.created_at,
    })))
  }))

  router.post('/invoices/:id/documents', asyncHandler(async (req, res) => {
    const body = req.body ?? {}
    if (!body.fileName) return res.status(400).json({ error: 'Document file name is required' })
    const id = uuid()
    await query(
      `INSERT INTO invoice_supporting_documents
       (id, org_id, invoice_id, doc_type, file_name, file_url, notes, uploaded_by)
       VALUES (:id,:org,:invoice,:docType,:fileName,:fileUrl,:notes,:actor)`,
      {
        id, org: ORG_ID, invoice: req.params.id,
        docType: body.docType || 'supporting',
        fileName: body.fileName,
        fileUrl: body.fileUrl || null,
        notes: body.notes || null,
        actor: req.user?.sub || null,
      },
    )
    res.status(201).json({ id, fileName: body.fileName })
  }))

  // Hardening: explicit delete rejection
  router.delete('/invoices/:id', asyncHandler(async (req, res) => {
    const rows = await query('SELECT * FROM invoices WHERE id=:id AND org_id=:org', { id: req.params.id, org: ORG_ID })
    assertInvoiceMutable(rows[0], 'delet')
    return res.status(405).json({ error: 'Invoices cannot be deleted. Void drafts or use credit notes for issued documents.' })
  }))
}
