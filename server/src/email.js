import nodemailer from 'nodemailer'

export async function sendInvoiceWithAttachment({ to, subject, text, filename, content }) {
  const user = process.env.SMTP_USER?.trim()
  const password = process.env.SMTP_APP_PASSWORD?.replace(/\s/g, '')
  const port = Number(process.env.SMTP_PORT || 465)

  if (!user || !password) {
    throw Object.assign(new Error('Gmail SMTP is not configured. Set SMTP_USER and SMTP_APP_PASSWORD in the server .env file.'), { status: 503 })
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw Object.assign(new Error('SMTP_PORT must be a valid port number.'), { status: 503 })
  }

  const secure = process.env.SMTP_SECURE === undefined
    ? port === 465
    : process.env.SMTP_SECURE.toLowerCase() === 'true'
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port,
    secure,
    auth: { user, pass: password },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
  })

  try {
    await transporter.sendMail({
      from: process.env.SMTP_FROM?.trim() || user,
      to,
      subject,
      text,
      attachments: [{ filename, content, contentType: 'application/pdf' }],
    })
  } catch (error) {
    console.error('Gmail SMTP invoice send failed:', error instanceof Error ? error.message : error)
    throw Object.assign(new Error('Could not send invoice email. Check the Gmail SMTP settings and app password.'), { status: 502 })
  }
}
