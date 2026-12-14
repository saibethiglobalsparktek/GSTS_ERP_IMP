import { Router } from 'express'
import { v4 as uuid } from 'uuid'
import { query, withConnection } from '../db.js'
import { ORG_ID, mapInvoice } from '../mappers.js'
import { buildInvoicePdfBuffer } from './pdf.js'
import {
  markEmailClicked,
  markEmailOpened,
  recordEmailEvent,
  sendInvoiceEmail,
} from './email.js'
import {
  buildCreditNoteRegister,
  buildGstInvoiceRegister,
  buildGstr1,
  buildGstr3b,
  toCsv,
} from './gstReports.js'
import { listTaxRules, loadOrganizationTaxProfile, mapTaxRule } from './tax.js'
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

async function loadInvoiceBundle(invoiceId) {
  const invoiceRows = await query(
    `SELECT i.*, c.name AS customer_name, c.email AS customer_email
     FROM invoices i JOIN customers c ON c.id=i.customer_id
     WHERE i.id=:id AND i.org_id=:org`,
    { id: invoiceId, org: ORG_ID },
  )
  if (!invoiceRows[0]) return null
  const lines = await query(
    `SELECT il.*, p.sku, COALESCE(p.name,'') AS product_name
     FROM invoice_lines il
     LEFT JOIN products p ON p.id=il.product_id
     WHERE il.invoice_id=:id ORDER BY il.line_no`,
    { id: invoiceId },
  )
  const customers = await query('SELECT * FROM customers WHERE id=:id AND org_id=:org', {
    id: invoiceRows[0].customer_id, org: ORG_ID,
  })
  const org = await withConnection((connection) => loadOrganizationTaxProfile(connection, ORG_ID))
  return { invoice: invoiceRows[0], lines, customer: customers[0], org }
}

export function registerProfessionalInvoiceRoutes(router) {
  router.get('/invoicing/settings', asyncHandler(async (_req, res) => {
    const org = await withConnection((c) => loadOrganizationTaxProfile(c, ORG_ID))
    const rules = await withConnection((c) => listTaxRules(c, ORG_ID, org?.tax_regime))
    res.json({
      organization: {
        id: org.id,
        name: org.name,
        gstin: org.gstin,
        pan: org.pan,
        stateCode: org.state_code,
        stateName: org.state_name,
        email: org.email,
        phone: org.phone,
        website: org.website,
        addressLine1: org.address_line1,
        addressLine2: org.address_line2,
        city: org.city,
        postalCode: org.postal_code,
        country: org.country,
        logoUrl: org.logo_url,
        bankName: org.bank_name,
        bankAccountName: org.bank_account_name,
        bankAccountNo: org.bank_account_no,
        bankIfsc: org.bank_ifsc,
        bankBranch: org.bank_branch,
        bankSwift: org.bank_swift,
        paymentUpi: org.payment_upi,
        taxRegime: org.tax_regime,
        invoicePrefix: org.invoice_prefix,
        draftPrefix: org.draft_prefix,
        branchCode: org.branch_code,
        fyStartMonth: org.fy_start_month,
        invoiceNumberPadding: org.invoice_number_padding,
        paymentLinkBase: org.payment_link_base,
      },
      taxRules: rules.map(mapTaxRule),
    })
  }))

  router.patch('/invoicing/settings', asyncHandler(async (req, res) => {
    const b = req.body ?? {}
    await query(
      `UPDATE organizations SET
        gstin=COALESCE(:gstin, gstin),
        pan=COALESCE(:pan, pan),
        state_code=COALESCE(:stateCode, state_code),
        state_name=COALESCE(:stateName, state_name),
        email=COALESCE(:email, email),
        phone=COALESCE(:phone, phone),
        website=COALESCE(:website, website),
        address_line1=COALESCE(:addressLine1, address_line1),
        address_line2=COALESCE(:addressLine2, address_line2),
        city=COALESCE(:city, city),
        postal_code=COALESCE(:postalCode, postal_code),
        country=COALESCE(:country, country),
        logo_url=COALESCE(:logoUrl, logo_url),
        bank_name=COALESCE(:bankName, bank_name),
        bank_account_name=COALESCE(:bankAccountName, bank_account_name),
        bank_account_no=COALESCE(:bankAccountNo, bank_account_no),
        bank_ifsc=COALESCE(:bankIfsc, bank_ifsc),
        bank_branch=COALESCE(:bankBranch, bank_branch),
        bank_swift=COALESCE(:bankSwift, bank_swift),
        payment_upi=COALESCE(:paymentUpi, payment_upi),
        tax_regime=COALESCE(:taxRegime, tax_regime),
        invoice_prefix=COALESCE(:invoicePrefix, invoice_prefix),
        draft_prefix=COALESCE(:draftPrefix, draft_prefix),
        branch_code=COALESCE(:branchCode, branch_code),
        fy_start_month=COALESCE(:fyStartMonth, fy_start_month),
        invoice_number_padding=COALESCE(:padding, invoice_number_padding),
        payment_link_base=COALESCE(:paymentLinkBase, payment_link_base)
       WHERE id=:id`,
      {
        id: ORG_ID,
        gstin: b.gstin ?? null,
        pan: b.pan ?? null,
        stateCode: b.stateCode ?? null,
        stateName: b.stateName ?? null,
        email: b.email ?? null,
        phone: b.phone ?? null,
        website: b.website ?? null,
        addressLine1: b.addressLine1 ?? null,
        addressLine2: b.addressLine2 ?? null,
        city: b.city ?? null,
        postalCode: b.postalCode ?? null,
        country: b.country ?? null,
        logoUrl: b.logoUrl ?? null,
        bankName: b.bankName ?? null,
        bankAccountName: b.bankAccountName ?? null,
        bankAccountNo: b.bankAccountNo ?? null,
        bankIfsc: b.bankIfsc ?? null,
        bankBranch: b.bankBranch ?? null,
        bankSwift: b.bankSwift ?? null,
        paymentUpi: b.paymentUpi ?? null,
        taxRegime: b.taxRegime ?? null,
        invoicePrefix: b.invoicePrefix ?? null,
        draftPrefix: b.draftPrefix ?? null,
        branchCode: b.branchCode ?? null,
        fyStartMonth: b.fyStartMonth ?? null,
        padding: b.invoiceNumberPadding ?? null,
        paymentLinkBase: b.paymentLinkBase ?? null,
      },
    )
    const org = await withConnection((c) => loadOrganizationTaxProfile(c, ORG_ID))
    res.json({ ok: true, taxRegime: org.tax_regime, invoicePrefix: org.invoice_prefix })
  }))

  router.get('/tax-rules', asyncHandler(async (_req, res) => {
    const rows = await withConnection((c) => listTaxRules(c, ORG_ID))
    res.json(rows.map(mapTaxRule))
  }))

  router.post('/tax-rules', asyncHandler(async (req, res) => {
    const b = req.body ?? {}
    if (!b.name || !b.code) return res.status(400).json({ error: 'Tax rule name and code are required' })
    const id = uuid()
    await query(
      `INSERT INTO tax_rules
       (id, org_id, name, code, regime, hsn_sac, product_id, gst_rate, cgst_rate, sgst_rate, igst_rate, cess_rate,
        simple_rate, is_exempt, reverse_charge, priority, is_active)
       VALUES (:id,:org,:name,:code,:regime,:hsn,:product,:gst,:cgst,:sgst,:igst,:cess,:simple,:exempt,:rc,:priority,1)`,
      {
        id, org: ORG_ID, name: String(b.name).slice(0, 120), code: String(b.code).slice(0, 64),
        regime: b.regime || 'gst_in', hsn: b.hsnSac || null, product: b.productId || null,
        gst: Number(b.gstRate || 0), cgst: Number(b.cgstRate || 0), sgst: Number(b.sgstRate || 0),
        igst: Number(b.igstRate || 0), cess: Number(b.cessRate || 0), simple: Number(b.simpleRate || 0),
        exempt: b.isExempt ? 1 : 0, rc: b.reverseCharge ? 1 : 0, priority: Number(b.priority || 100),
      },
    )
    const rows = await query('SELECT * FROM tax_rules WHERE id=:id', { id })
    res.status(201).json(mapTaxRule(rows[0]))
  }))

  router.get('/invoices/:id/pdf', asyncHandler(async (req, res) => {
    const bundle = await loadInvoiceBundle(req.params.id)
    if (!bundle) return res.status(404).json({ error: 'Invoice not found' })
    const pdf = await buildInvoicePdfBuffer(bundle)
    const filename = `${bundle.invoice.invoice_no || 'invoice'}.pdf`
    if (req.query.download === '1') {
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
    } else {
      res.setHeader('Content-Disposition', `inline; filename="${filename}"`)
    }
    res.setHeader('Content-Type', 'application/pdf')
    res.send(pdf)
  }))

  router.get('/invoices/:id/email-history', asyncHandler(async (req, res) => {
    const rows = await query(
      `SELECT * FROM invoice_email_events WHERE invoice_id=:id AND org_id=:org ORDER BY created_at DESC`,
      { id: req.params.id, org: ORG_ID },
    )
    res.json(rows.map((row) => ({
      id: row.id,
      eventType: row.event_type,
      toEmail: row.to_email,
      subject: row.subject,
      message: row.message,
      status: row.status,
      errorMessage: row.error_message,
      openedAt: row.opened_at,
      clickedAt: row.clicked_at,
      createdAt: row.created_at,
    })))
  }))

  router.post('/invoices/:id/email', asyncHandler(async (req, res) => {
    const bundle = await loadInvoiceBundle(req.params.id)
    if (!bundle) return res.status(404).json({ error: 'Invoice not found' })
    const toEmail = String(req.body?.toEmail || bundle.customer.email || '').trim()
    if (!toEmail) return res.status(400).json({ error: 'Enter a recipient email address' })
    const subject = String(req.body?.subject || `Invoice ${bundle.invoice.invoice_no} from ${bundle.org.name}`).slice(0, 255)
    const message = String(req.body?.message || `Dear ${bundle.customer.name},\n\nPlease find invoice ${bundle.invoice.invoice_no} attached.\n\nPayment link: ${bundle.invoice.payment_link_url || ''}\n\nThank you.`).slice(0, 5000)
    const apiPublicBase = `${req.protocol}://${req.get('host')}/api`
    const result = await inTransaction(async (connection) => sendInvoiceEmail({
      connection,
      org: bundle.org,
      invoice: bundle.invoice,
      lines: bundle.lines,
      customer: bundle.customer,
      toEmail,
      subject,
      message,
      actorId: req.user?.sub,
      apiPublicBase,
    }))
    res.json(result)
  }))

  router.post('/invoices/:id/reminders', asyncHandler(async (req, res) => {
    const id = uuid()
    const invoiceId = req.params.id
    const rows = await query('SELECT id, invoice_no, due_date, customer_id FROM invoices WHERE id=:id AND org_id=:org', {
      id: invoiceId, org: ORG_ID,
    })
    if (!rows[0]) return res.status(404).json({ error: 'Invoice not found' })
    await query(
      `INSERT INTO invoice_reminders (id, org_id, invoice_id, reminder_type, scheduled_for, status, notes)
       VALUES (:id,:org,:invoice,:type,:scheduled,'pending',:notes)`,
      {
        id, org: ORG_ID, invoice: invoiceId,
        type: req.body?.reminderType || 'payment_due',
        scheduled: req.body?.scheduledFor || rows[0].due_date,
        notes: req.body?.notes || null,
      },
    )
    const bundle = await loadInvoiceBundle(invoiceId)
    const toEmail = String(req.body?.toEmail || bundle.customer.email || '').trim()
    if (toEmail) {
      const apiPublicBase = `${req.protocol}://${req.get('host')}/api`
      await inTransaction(async (connection) => {
        await recordEmailEvent(connection, {
          orgId: ORG_ID,
          invoiceId,
          eventType: 'reminder',
          toEmail,
          subject: req.body?.subject || `Payment reminder: ${rows[0].invoice_no}`,
          message: req.body?.message || `This is a friendly reminder that invoice ${rows[0].invoice_no} is due.`,
          status: 'queued',
          createdBy: req.user?.sub,
        })
        return sendInvoiceEmail({
          connection,
          org: bundle.org,
          invoice: bundle.invoice,
          lines: bundle.lines,
          customer: bundle.customer,
          toEmail,
          subject: req.body?.subject || `Payment reminder: ${rows[0].invoice_no}`,
          message: req.body?.message || `This is a friendly reminder that invoice ${rows[0].invoice_no} is due.\n\nPayment link: ${bundle.invoice.payment_link_url || ''}`,
          actorId: req.user?.sub,
          apiPublicBase,
        })
      })
      await query(`UPDATE invoice_reminders SET status='sent', sent_at=CURRENT_TIMESTAMP(3) WHERE id=:id`, { id })
    }
    res.status(201).json({ id, status: toEmail ? 'sent' : 'pending' })
  }))

  router.get('/invoices/:id/reminders', asyncHandler(async (req, res) => {
    const rows = await query(
      `SELECT * FROM invoice_reminders WHERE invoice_id=:id AND org_id=:org ORDER BY created_at DESC`,
      { id: req.params.id, org: ORG_ID },
    )
    res.json(rows.map((row) => ({
      id: row.id,
      reminderType: row.reminder_type,
      scheduledFor: row.scheduled_for,
      sentAt: row.sent_at,
      status: row.status,
      notes: row.notes,
      createdAt: row.created_at,
    })))
  }))

  router.post('/invoices/:id/credit-note', asyncHandler(async (req, res) => {
    const sourceId = req.params.id
    const createdId = await inTransaction(async (connection) => {
      const [invoices] = await connection.execute(
        'SELECT * FROM invoices WHERE id=:id AND org_id=:org FOR UPDATE',
        { id: sourceId, org: ORG_ID },
      )
      const source = invoices[0]
      if (!source) throw Object.assign(new Error('Invoice not found'), { status: 404 })
      if (['draft', 'void'].includes(source.status)) {
        throw Object.assign(new Error('Credit notes can only be created against issued invoices'), { status: 409 })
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
      const rawLines = (Array.isArray(req.body?.lines) && req.body.lines.length
        ? req.body.lines
        : sourceLines.map((line) => ({
          productId: line.product_id,
          description: line.description,
          quantity: line.quantity,
          unitPrice: line.unit_price,
          discountPct: line.discount_pct,
          hsnSac: line.hsn_sac,
          taxRuleId: line.tax_rule_id,
        })))
      const prepared = await prepareInvoiceLines(connection, org, customers[0], rawLines, {
        placeOfSupply: source.place_of_supply,
        reverseCharge: Boolean(source.reverse_charge),
        documentType: 'credit_note',
      })
      return insertPreparedInvoice(connection, {
        org,
        customer: customers[0],
        body: {
          invoiceDate: req.body?.invoiceDate || new Date().toISOString().slice(0, 10),
          dueDate: req.body?.dueDate || new Date().toISOString().slice(0, 10),
          notes: req.body?.notes || `Credit note against ${source.invoice_no}`,
          documentType: 'credit_note',
          poNumber: source.po_number,
        },
        prepared,
        status: req.body?.asDraft ? 'draft' : 'sent',
        documentType: 'credit_note',
        relatedInvoiceId: source.id,
      })
    })
    const rows = await query(
      `SELECT i.*, c.name AS customer_name, c.email AS customer_email
       FROM invoices i JOIN customers c ON c.id=i.customer_id WHERE i.id=:id`,
      { id: createdId },
    )
    res.status(201).json(mapInvoice(rows[0]))
  }))

  router.get('/gst/registers/invoices', asyncHandler(async (req, res) => {
    const from = req.query.from || '2000-01-01'
    const to = req.query.to || '2099-12-31'
    const rows = await query(
      `SELECT i.*, c.name AS customer_name
       FROM invoices i JOIN customers c ON c.id=i.customer_id
       WHERE i.org_id=:org AND i.invoice_date BETWEEN :from AND :to
       ORDER BY i.invoice_date, i.invoice_no`,
      { org: ORG_ID, from, to },
    )
    const register = buildGstInvoiceRegister(rows)
    if (req.query.format === 'csv') {
      res.setHeader('Content-Type', 'text/csv')
      res.setHeader('Content-Disposition', 'attachment; filename="gst-invoice-register.csv"')
      return res.send(toCsv(Object.keys(register[0] || { invoiceNo: '' }), register))
    }
    res.json(register)
  }))

  router.get('/gst/registers/credit-notes', asyncHandler(async (req, res) => {
    const from = req.query.from || '2000-01-01'
    const to = req.query.to || '2099-12-31'
    const rows = await query(
      `SELECT i.*, c.name AS customer_name, ri.invoice_no AS related_invoice_no
       FROM invoices i
       JOIN customers c ON c.id=i.customer_id
       LEFT JOIN invoices ri ON ri.id=i.related_invoice_id
       WHERE i.org_id=:org AND i.invoice_date BETWEEN :from AND :to
       ORDER BY i.invoice_date, i.invoice_no`,
      { org: ORG_ID, from, to },
    )
    const register = buildCreditNoteRegister(rows)
    if (req.query.format === 'csv') {
      res.setHeader('Content-Type', 'text/csv')
      res.setHeader('Content-Disposition', 'attachment; filename="credit-note-register.csv"')
      return res.send(toCsv(Object.keys(register[0] || { creditNoteNo: '' }), register))
    }
    res.json(register)
  }))

  router.get('/gst/exports/gstr1', asyncHandler(async (req, res) => {
    const from = req.query.from || '2000-01-01'
    const to = req.query.to || '2099-12-31'
    const rows = await query(
      `SELECT i.*, c.name AS customer_name
       FROM invoices i JOIN customers c ON c.id=i.customer_id
       WHERE i.org_id=:org AND i.invoice_date BETWEEN :from AND :to`,
      { org: ORG_ID, from, to },
    )
    const data = buildGstr1(rows)
    if (req.query.format === 'csv') {
      res.setHeader('Content-Type', 'text/csv')
      res.setHeader('Content-Disposition', 'attachment; filename="gstr-1.csv"')
      return res.send(toCsv(Object.keys(data[0] || { invoiceNo: '' }), data))
    }
    res.json(data)
  }))

  router.get('/gst/exports/gstr3b', asyncHandler(async (req, res) => {
    const from = req.query.from || '2000-01-01'
    const to = req.query.to || '2099-12-31'
    const rows = await query(
      `SELECT i.*, c.name AS customer_name
       FROM invoices i JOIN customers c ON c.id=i.customer_id
       WHERE i.org_id=:org AND i.invoice_date BETWEEN :from AND :to`,
      { org: ORG_ID, from, to },
    )
    const data = buildGstr3b(rows)
    if (req.query.format === 'csv') {
      res.setHeader('Content-Type', 'text/csv')
      res.setHeader('Content-Disposition', 'attachment; filename="gstr-3b.csv"')
      return res.send(toCsv(Object.keys(data[0] || { nature: '' }), data))
    }
    res.json(data)
  }))
}

export function registerPublicInvoiceRoutes(app) {
  const pixel = Buffer.from(
    'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
    'base64',
  )

  app.get('/api/public/email-track/:id.gif', asyncHandler(async (req, res) => {
    const eventId = String(req.params.id || '').replace(/\.gif$/i, '')
    await withConnection(async (connection) => {
      await markEmailOpened(connection, eventId)
    })
    res.setHeader('Content-Type', 'image/gif')
    res.setHeader('Cache-Control', 'no-store')
    res.send(pixel)
  }))

  app.get('/api/public/email-click/:id', asyncHandler(async (req, res) => {
    await withConnection(async (connection) => {
      await markEmailClicked(connection, req.params.id)
    })
    const target = String(req.query.to || '/')
    res.redirect(target)
  }))
}
