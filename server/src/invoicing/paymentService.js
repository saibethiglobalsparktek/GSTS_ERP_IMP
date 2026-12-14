import { v4 as uuid } from 'uuid'
import { roundMoney } from './tax.js'

function positiveAmount(value, label = 'Amount') {
  const amount = roundMoney(Number(value))
  if (!Number.isFinite(amount) || amount <= 0) {
    throw Object.assign(new Error(`${label} must be greater than zero`), { status: 400 })
  }
  return amount
}

export async function nextPaymentNumbers(connection, orgId) {
  const [countRows] = await connection.execute(
    'SELECT COUNT(*) AS c FROM customer_payments WHERE org_id=:org',
    { org: orgId },
  )
  const n = Number(countRows[0].c) + 1
  return {
    paymentNo: `RCV-${String(n).padStart(5, '0')}`,
    receiptNo: `RCT-${String(n).padStart(5, '0')}`,
  }
}

export async function nextRefundNo(connection, orgId) {
  const [countRows] = await connection.execute(
    'SELECT COUNT(*) AS c FROM payment_refunds WHERE org_id=:org',
    { org: orgId },
  )
  return `REF-${String(Number(countRows[0].c) + 1).padStart(5, '0')}`
}

export async function detectDuplicatePayment(connection, {
  orgId, customerId, amount, paymentDate, reference, method,
}) {
  const [rows] = await connection.execute(
    `SELECT id, payment_no FROM customer_payments
     WHERE org_id=:org AND customer_id=:customer AND status='posted'
       AND payment_date=:paymentDate AND amount=:amount AND method=:method
       AND (
         (:reference IS NOT NULL AND reference=:reference AND reference <> '')
         OR (:reference IS NULL OR :reference = '')
       )
     LIMIT 5`,
    {
      org: orgId,
      customer: customerId,
      paymentDate,
      amount,
      method,
      reference: reference || null,
    },
  )
  return rows
}

async function recordTxn(connection, {
  orgId, customerId, transactionType, referenceId, amount, status, details, createdBy,
}) {
  await connection.execute(
    `INSERT INTO payment_transactions
     (id, org_id, customer_id, transaction_type, reference_id, amount, status, details_json, created_by)
     VALUES (:id,:org,:customer,:type,:ref,:amount,:status,:details,:actor)`,
    {
      id: uuid(), org: orgId, customer: customerId || null, type: transactionType,
      ref: referenceId || null, amount, status,
      details: details ? JSON.stringify(details) : null, actor: createdBy || null,
    },
  )
}

export async function postCreditLedger(connection, {
  orgId, customerId, entryType, amount, invoiceId, creditNoteId, paymentId, refundId, notes, createdBy,
}) {
  const delta = roundMoney(amount)
  const [customers] = await connection.execute(
    'SELECT credit_balance FROM customers WHERE id=:id AND org_id=:org FOR UPDATE',
    { id: customerId, org: orgId },
  )
  if (!customers[0]) throw Object.assign(new Error('Customer not found'), { status: 404 })
  const balanceAfter = roundMoney(Number(customers[0].credit_balance || 0) + delta)
  if (balanceAfter < -0.001) {
    throw Object.assign(new Error('Customer credit balance cannot go negative'), { status: 409 })
  }
  await connection.execute(
    'UPDATE customers SET credit_balance=:balance WHERE id=:id AND org_id=:org',
    { balance: Math.max(0, balanceAfter), id: customerId, org: orgId },
  )
  await connection.execute(
    `INSERT INTO customer_credit_ledger
     (id, org_id, customer_id, entry_type, amount, balance_after, invoice_id, credit_note_id, payment_id, refund_id, notes, created_by)
     VALUES (:id,:org,:customer,:type,:amount,:balance,:invoice,:cn,:payment,:refund,:notes,:actor)`,
    {
      id: uuid(), org: orgId, customer: customerId, type: entryType, amount: delta,
      balance: Math.max(0, balanceAfter), invoice: invoiceId || null, cn: creditNoteId || null,
      payment: paymentId || null, refund: refundId || null, notes: notes || null, actor: createdBy || null,
    },
  )
  return Math.max(0, balanceAfter)
}

async function applyAmountToInvoice(connection, invoiceId, amount, orgId) {
  const [invoices] = await connection.execute(
    'SELECT * FROM invoices WHERE id=:id AND org_id=:org FOR UPDATE',
    { id: invoiceId, org: orgId },
  )
  const invoice = invoices[0]
  if (!invoice) throw Object.assign(new Error('Invoice not found'), { status: 404 })
  if (!['sent', 'partial', 'overdue'].includes(invoice.status)) {
    throw Object.assign(new Error(`Invoice ${invoice.invoice_no} cannot accept payments`), { status: 409 })
  }
  const balance = roundMoney(Number(invoice.total_amount) - Number(invoice.amount_paid))
  if (amount - balance > 0.001) {
    throw Object.assign(new Error(`Allocation exceeds balance on ${invoice.invoice_no}`), { status: 409 })
  }
  const nextPaid = roundMoney(Number(invoice.amount_paid) + amount)
  const nextStatus = nextPaid >= Number(invoice.total_amount) - 0.001 ? 'paid' : 'partial'
  await connection.execute(
    'UPDATE invoices SET amount_paid=:paid, status=:status, locked_at=COALESCE(locked_at, CURRENT_TIMESTAMP(3)) WHERE id=:id',
    { paid: nextPaid, status: nextStatus, id: invoice.id },
  )
  return { invoice, nextPaid, nextStatus, balance }
}

/**
 * Create a customer payment with optional multi-invoice allocations.
 * Unallocated remainder becomes advance / customer credit.
 */
export async function createCustomerPayment(connection, {
  orgId, customerId, amount, method, reference, bankReference, paymentDate, notes,
  allocations = [], allowAdvance = true, createdBy, forceDuplicate = false,
}) {
  const total = positiveAmount(amount, 'Payment amount')
  if (!['cash', 'check', 'bank_transfer', 'card', 'upi', 'other'].includes(method)) {
    throw Object.assign(new Error('Choose a valid payment method'), { status: 400 })
  }
  const [customers] = await connection.execute(
    'SELECT id, name, status FROM customers WHERE id=:id AND org_id=:org FOR UPDATE',
    { id: customerId, org: orgId },
  )
  if (!customers[0]) throw Object.assign(new Error('Customer not found'), { status: 404 })

  const duplicates = await detectDuplicatePayment(connection, {
    orgId, customerId, amount: total, paymentDate, reference, method,
  })
  if (duplicates.length && !forceDuplicate) {
    throw Object.assign(new Error(
      `Possible duplicate payment detected (${duplicates.map((d) => d.payment_no).join(', ')}). Resubmit with forceDuplicate=true to continue.`,
    ), { status: 409, code: 'DUPLICATE_PAYMENT', duplicates })
  }

  const allocationTotal = roundMoney(
    (allocations || []).reduce((sum, row) => sum + Number(row.amount || 0), 0),
  )
  if (allocationTotal - total > 0.001) {
    throw Object.assign(new Error('Allocations exceed payment amount'), { status: 400 })
  }
  const unallocated = roundMoney(total - allocationTotal)
  if (unallocated > 0.001 && !allowAdvance) {
    throw Object.assign(new Error('Payment must be fully allocated to invoices'), { status: 400 })
  }

  const { paymentNo, receiptNo } = await nextPaymentNumbers(connection, orgId)
  const paymentId = uuid()
  await connection.execute(
    `INSERT INTO customer_payments
     (id, org_id, customer_id, payment_no, receipt_no, payment_date, amount, unallocated_amount,
      method, reference, bank_reference, status, is_advance, notes, duplicate_warning, created_by)
     VALUES
     (:id,:org,:customer,:paymentNo,:receiptNo,:paymentDate,:amount,:unallocated,
      :method,:reference,:bankReference,'posted',:isAdvance,:notes,:dupWarn,:actor)`,
    {
      id: paymentId, org: orgId, customer: customerId, paymentNo, receiptNo,
      paymentDate, amount: total, unallocated,
      method, reference: reference || null, bankReference: bankReference || null,
      isAdvance: unallocated > 0.001 ? 1 : 0, notes: notes || null,
      dupWarn: duplicates.length ? 1 : 0, actor: createdBy || null,
    },
  )

  for (const allocation of allocations || []) {
    const allocAmount = positiveAmount(allocation.amount, 'Allocation amount')
    await applyAmountToInvoice(connection, allocation.invoiceId, allocAmount, orgId)
    await connection.execute(
      `INSERT INTO customer_payment_allocations
       (id, org_id, customer_payment_id, invoice_id, amount)
       VALUES (:id,:org,:payment,:invoice,:amount)`,
      { id: uuid(), org: orgId, payment: paymentId, invoice: allocation.invoiceId, amount: allocAmount },
    )
    // Legacy payments row for invoice payment history compatibility
    await connection.execute(
      `INSERT INTO payments
       (id, org_id, invoice_id, payment_no, payment_date, amount, method, reference,
        customer_payment_id, customer_id, status)
       VALUES (:id,:org,:invoice,:paymentNo,:paymentDate,:amount,:method,:reference,:cp,:customer,'posted')`,
      {
        id: uuid(), org: orgId, invoice: allocation.invoiceId,
        paymentNo: `${paymentNo}-${allocation.invoiceId.slice(0, 4)}`,
        paymentDate, amount: allocAmount, method, reference: reference || null,
        cp: paymentId, customer: customerId,
      },
    )
  }

  if (unallocated > 0.001) {
    await postCreditLedger(connection, {
      orgId, customerId, entryType: 'advance_payment', amount: unallocated,
      paymentId, notes: 'Unallocated payment held as customer credit', createdBy,
    })
  }

  await recordTxn(connection, {
    orgId, customerId, transactionType: 'customer_payment', referenceId: paymentId,
    amount: total, status: 'posted',
    details: { paymentNo, receiptNo, allocations, unallocated },
    createdBy,
  })

  return { paymentId, paymentNo, receiptNo, unallocated, duplicateWarning: Boolean(duplicates.length) }
}

/** Apply existing customer credit balance to one or more invoices */
export async function applyCustomerCredit(connection, {
  orgId, customerId, allocations, createdBy, creditNoteId = null,
}) {
  const total = roundMoney((allocations || []).reduce((sum, row) => sum + Number(row.amount || 0), 0))
  if (total <= 0) throw Object.assign(new Error('Enter credit amounts to apply'), { status: 400 })
  const [customers] = await connection.execute(
    'SELECT credit_balance FROM customers WHERE id=:id AND org_id=:org FOR UPDATE',
    { id: customerId, org: orgId },
  )
  if (!customers[0]) throw Object.assign(new Error('Customer not found'), { status: 404 })
  if (total - Number(customers[0].credit_balance) > 0.001) {
    throw Object.assign(new Error('Applied credit exceeds customer credit balance'), { status: 409 })
  }

  for (const allocation of allocations) {
    const amount = positiveAmount(allocation.amount, 'Credit amount')
    await applyAmountToInvoice(connection, allocation.invoiceId, amount, orgId)
    await connection.execute(
      `INSERT INTO credit_applications
       (id, org_id, customer_id, credit_note_id, invoice_id, amount, created_by)
       VALUES (:id,:org,:customer,:cn,:invoice,:amount,:actor)`,
      {
        id: uuid(), org: orgId, customer: customerId, cn: creditNoteId,
        invoice: allocation.invoiceId, amount, actor: createdBy || null,
      },
    )
  }

  await postCreditLedger(connection, {
    orgId, customerId, entryType: 'credit_applied', amount: -total,
    creditNoteId, notes: 'Credit applied to invoices', createdBy,
  })

  await recordTxn(connection, {
    orgId, customerId, transactionType: 'credit_application', referenceId: creditNoteId,
    amount: total, status: 'posted', details: { allocations }, createdBy,
  })

  return { applied: total }
}

export async function reverseCustomerPayment(connection, {
  orgId, paymentId, reason, createdBy,
}) {
  const [payments] = await connection.execute(
    'SELECT * FROM customer_payments WHERE id=:id AND org_id=:org FOR UPDATE',
    { id: paymentId, org: orgId },
  )
  const payment = payments[0]
  if (!payment) throw Object.assign(new Error('Payment not found'), { status: 404 })
  if (payment.status !== 'posted') throw Object.assign(new Error('Only posted payments can be reversed'), { status: 409 })

  const [allocations] = await connection.execute(
    'SELECT * FROM customer_payment_allocations WHERE customer_payment_id=:id',
    { id: payment.id },
  )
  for (const allocation of allocations) {
    const [invoices] = await connection.execute(
      'SELECT * FROM invoices WHERE id=:id AND org_id=:org FOR UPDATE',
      { id: allocation.invoice_id, org: orgId },
    )
    const invoice = invoices[0]
    if (!invoice) continue
    const nextPaid = roundMoney(Math.max(0, Number(invoice.amount_paid) - Number(allocation.amount)))
    let nextStatus = invoice.status
    if (invoice.status !== 'void') {
      nextStatus = nextPaid <= 0.001 ? 'sent' : 'partial'
    }
    await connection.execute(
      'UPDATE invoices SET amount_paid=:paid, status=:status WHERE id=:id',
      { paid: nextPaid, status: nextStatus, id: invoice.id },
    )
  }

  if (Number(payment.unallocated_amount) > 0) {
    await postCreditLedger(connection, {
      orgId, customerId: payment.customer_id, entryType: 'advance_reversed',
      amount: -Number(payment.unallocated_amount), paymentId: payment.id,
      notes: reason || 'Advance payment reversed', createdBy,
    })
  }

  await connection.execute(
    `UPDATE customer_payments SET status='reversed', reversed_at=CURRENT_TIMESTAMP(3) WHERE id=:id`,
    { id: payment.id },
  )
  await connection.execute(
    `UPDATE payments SET status='reversed', reversed_at=CURRENT_TIMESTAMP(3) WHERE customer_payment_id=:id`,
    { id: payment.id },
  )
  await recordTxn(connection, {
    orgId, customerId: payment.customer_id, transactionType: 'payment_reversal',
    referenceId: payment.id, amount: Number(payment.amount), status: 'reversed',
    details: { reason }, createdBy,
  })
  return payment
}

export async function requestRefund(connection, {
  orgId, customerId, amount, method, reference, reason, customerPaymentId, creditNoteId, invoiceId, createdBy,
}) {
  const refundAmount = positiveAmount(amount, 'Refund amount')
  const refundNo = await nextRefundNo(connection, orgId)
  const id = uuid()
  await connection.execute(
    `INSERT INTO payment_refunds
     (id, org_id, customer_id, refund_no, amount, method, reference, status, reason,
      customer_payment_id, credit_note_id, invoice_id, requested_by)
     VALUES (:id,:org,:customer,:refundNo,:amount,:method,:reference,'pending_authorization',:reason,
      :payment,:cn,:invoice,:actor)`,
    {
      id, org: orgId, customer: customerId, refundNo, amount: refundAmount,
      method, reference: reference || null, reason: reason || null,
      payment: customerPaymentId || null, cn: creditNoteId || null,
      invoice: invoiceId || null, actor: createdBy || null,
    },
  )
  await recordTxn(connection, {
    orgId, customerId, transactionType: 'refund_requested', referenceId: id,
    amount: refundAmount, status: 'pending_authorization', details: { refundNo, reason }, createdBy,
  })
  return { id, refundNo, status: 'pending_authorization' }
}

export async function authorizeRefund(connection, {
  orgId, refundId, decision, rejectedReason, authorizedBy,
}) {
  const [rows] = await connection.execute(
    'SELECT * FROM payment_refunds WHERE id=:id AND org_id=:org FOR UPDATE',
    { id: refundId, org: orgId },
  )
  const refund = rows[0]
  if (!refund) throw Object.assign(new Error('Refund not found'), { status: 404 })
  if (refund.status !== 'pending_authorization') {
    throw Object.assign(new Error('Refund is not awaiting authorization'), { status: 409 })
  }
  if (decision === 'reject') {
    await connection.execute(
      `UPDATE payment_refunds
       SET status='rejected', rejected_reason=:reason, authorized_by=:actor, authorized_at=CURRENT_TIMESTAMP(3)
       WHERE id=:id`,
      { id: refund.id, reason: rejectedReason || 'Rejected', actor: authorizedBy },
    )
    return { ...refund, status: 'rejected' }
  }

  const [customers] = await connection.execute(
    'SELECT credit_balance FROM customers WHERE id=:id AND org_id=:org FOR UPDATE',
    { id: refund.customer_id, org: orgId },
  )
  if (Number(refund.amount) - Number(customers[0]?.credit_balance || 0) > 0.001) {
    throw Object.assign(new Error('Refund exceeds available customer credit balance'), { status: 409 })
  }
  await postCreditLedger(connection, {
    orgId, customerId: refund.customer_id, entryType: 'refund',
    amount: -Number(refund.amount), refundId: refund.id,
    notes: refund.reason || 'Customer refund', createdBy: authorizedBy,
  })
  await connection.execute(
    `UPDATE payment_refunds
     SET status='authorized', authorized_by=:actor, authorized_at=CURRENT_TIMESTAMP(3), paid_at=CURRENT_TIMESTAMP(3)
     WHERE id=:id`,
    { id: refund.id, actor: authorizedBy },
  )
  await recordTxn(connection, {
    orgId, customerId: refund.customer_id, transactionType: 'refund_authorized',
    referenceId: refund.id, amount: Number(refund.amount), status: 'authorized',
    createdBy: authorizedBy,
  })
  return { ...refund, status: 'authorized' }
}

export function assertInvoiceMutable(invoice, action = 'edit') {
  if (!invoice) throw Object.assign(new Error('Invoice not found'), { status: 404 })
  if (invoice.document_type === 'credit_note') {
    if (invoice.approval_status === 'approved' || ['sent', 'partial', 'paid', 'void'].includes(invoice.status)) {
      throw Object.assign(new Error('Approved or issued credit notes cannot be edited or deleted'), { status: 409 })
    }
    return
  }
  if (invoice.status !== 'draft' || invoice.locked_at) {
    throw Object.assign(new Error(`Issued or paid invoices cannot be ${action}ed or deleted. Use credit notes or payment reversals.`), { status: 409 })
  }
}
