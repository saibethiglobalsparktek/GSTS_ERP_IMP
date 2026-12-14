import nodemailer from 'nodemailer'
import { v4 as uuid } from 'uuid'
import { buildInvoicePdfBuffer } from './pdf.js'

function smtpConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS)
}

export function createMailTransport() {
  if (!smtpConfigured()) return null
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: String(process.env.SMTP_SECURE || 'false') === 'true',
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  })
}

export async function recordEmailEvent(connection, {
  orgId, invoiceId, eventType, toEmail, subject, message, status, errorMessage, createdBy, meta,
}) {
  const id = uuid()
  await connection.execute(
    `INSERT INTO invoice_email_events
     (id, org_id, invoice_id, event_type, to_email, subject, message, status, error_message, created_by, meta_json)
     VALUES (:id,:org,:invoice,:type,:toEmail,:subject,:message,:status,:error,:actor,:meta)`,
    {
      id, org: orgId, invoice: invoiceId, type: eventType, toEmail: toEmail || null,
      subject: subject || null, message: message || null, status,
      error: errorMessage || null, actor: createdBy || null,
      meta: meta ? JSON.stringify(meta) : null,
    },
  )
  return id
}

export async function sendInvoiceEmail({
  connection, org, invoice, lines, customer, toEmail, subject, message, actorId, apiPublicBase, eventType = 'send',
}) {
  const eventId = await recordEmailEvent(connection, {
    orgId: org.id,
    invoiceId: invoice.id,
    eventType,
    toEmail,
    subject,
    message,
    status: 'queued',
    createdBy: actorId,
  })

  const pdf = await buildInvoicePdfBuffer({ org, invoice, lines, customer })
  const paymentUrl = invoice.payment_link_url || ''
  const trackOpen = apiPublicBase ? `${apiPublicBase}/public/email-track/${eventId}.gif` : null
  const trackClick = paymentUrl && apiPublicBase
    ? `${apiPublicBase}/public/email-click/${eventId}?to=${encodeURIComponent(paymentUrl)}`
    : paymentUrl

  const html = `
    <div style="font-family:Segoe UI,Arial,sans-serif;color:#222;line-height:1.5">
      <p>${(message || 'Please find your invoice attached.').replace(/\n/g, '<br/>')}</p>
      ${trackClick ? `<p><a href="${trackClick}">Pay online / view payment link</a></p>` : ''}
      <p style="color:#666;font-size:12px">Invoice ${invoice.invoice_no || invoice.invoiceNo} · Balance due included in PDF</p>
      ${trackOpen ? `<img src="${trackOpen}" width="1" height="1" alt="" />` : ''}
    </div>
  `

  const transport = createMailTransport()
  if (!transport) {
    await connection.execute(
      `UPDATE invoice_email_events SET status='simulated', error_message=:err WHERE id=:id`,
      {
        id: eventId,
        err: 'SMTP not configured. Event logged as simulated. Set SMTP_HOST, SMTP_USER, SMTP_PASS to send real email.',
      },
    )
    await connection.execute(
      'UPDATE invoices SET email_last_sent_at=CURRENT_TIMESTAMP(3) WHERE id=:id',
      { id: invoice.id },
    )
    return {
      eventId,
      status: 'simulated',
      message: 'SMTP is not configured. Email was recorded as simulated with PDF generated successfully.',
    }
  }

  try {
    const info = await transport.sendMail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER,
      to: toEmail,
      subject: subject || `Invoice ${invoice.invoice_no || invoice.invoiceNo} from ${org.name}`,
      html,
      attachments: [{
        filename: `${invoice.invoice_no || invoice.invoiceNo || 'invoice'}.pdf`,
        content: pdf,
        contentType: 'application/pdf',
      }],
    })
    await connection.execute(
      `UPDATE invoice_email_events
       SET status='sent', provider_message_id=:mid WHERE id=:id`,
      { id: eventId, mid: info.messageId || null },
    )
    await connection.execute(
      'UPDATE invoices SET email_last_sent_at=CURRENT_TIMESTAMP(3) WHERE id=:id',
      { id: invoice.id },
    )
    return { eventId, status: 'sent', messageId: info.messageId }
  } catch (error) {
    await connection.execute(
      `UPDATE invoice_email_events SET status='failed', error_message=:err WHERE id=:id`,
      { id: eventId, err: String(error.message || error).slice(0, 2000) },
    )
    throw Object.assign(new Error(`Email failed: ${error.message}`), { status: 502, eventId })
  }
}

export async function markEmailOpened(connection, eventId) {
  const [rows] = await connection.execute('SELECT * FROM invoice_email_events WHERE id=:id', { id: eventId })
  const event = rows[0]
  if (!event) return null
  await connection.execute(
    `UPDATE invoice_email_events
     SET opened_at=COALESCE(opened_at, CURRENT_TIMESTAMP(3)), status=IF(status='sent','opened',status)
     WHERE id=:id`,
    { id: eventId },
  )
  await connection.execute(
    'UPDATE invoices SET email_open_count=email_open_count+1 WHERE id=:id',
    { id: event.invoice_id },
  )
  return event
}

export async function markEmailClicked(connection, eventId) {
  const [rows] = await connection.execute('SELECT * FROM invoice_email_events WHERE id=:id', { id: eventId })
  const event = rows[0]
  if (!event) return null
  await connection.execute(
    `UPDATE invoice_email_events
     SET clicked_at=COALESCE(clicked_at, CURRENT_TIMESTAMP(3)) WHERE id=:id`,
    { id: eventId },
  )
  await connection.execute(
    'UPDATE invoices SET email_click_count=email_click_count+1 WHERE id=:id',
    { id: event.invoice_id },
  )
  return event
}
