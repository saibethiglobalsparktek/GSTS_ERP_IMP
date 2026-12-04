import { createHmac, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'crypto'
import { promisify } from 'util'

const scrypt = promisify(scryptCallback)
const TOKEN_TTL_SECONDS = 8 * 60 * 60

function secret() {
  if (!process.env.AUTH_SECRET || process.env.AUTH_SECRET.length < 32) {
    throw Object.assign(new Error('AUTH_SECRET must be set to at least 32 characters in .env'), { status: 503 })
  }
  return process.env.AUTH_SECRET
}

export async function hashPassword(password) {
  if (typeof password !== 'string' || password.length < 12 || password.length > 200) {
    throw Object.assign(new Error('Password must be between 12 and 200 characters'), { status: 400 })
  }
  const salt = randomBytes(16).toString('hex')
  const key = await scrypt(password, salt, 64)
  return `${salt}:${key.toString('hex')}`
}

export async function verifyPassword(password, stored) {
  if (typeof password !== 'string' || !stored) return false
  const [salt, expectedHex] = stored.split(':')
  if (!salt || !expectedHex) return false
  const expected = Buffer.from(expectedHex, 'hex')
  const actual = await scrypt(password, salt, expected.length)
  return expected.length === actual.length && timingSafeEqual(expected, actual)
}

export function createToken(user) {
  const payload = Buffer.from(JSON.stringify({
    sub: user.id, org: user.org_id, email: user.email, role: user.role,
    exp: Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS,
  })).toString('base64url')
  const signature = createHmac('sha256', secret()).update(payload).digest('base64url')
  return `${payload}.${signature}`
}

export function authenticate(req, res, next) {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, '')
  if (!token) return res.status(401).json({ error: 'Sign in to continue' })
  try {
    const [payload, signature] = token.split('.')
    if (!payload || !signature) throw new Error('Invalid token')
    const expected = createHmac('sha256', secret()).update(payload).digest()
    const actual = Buffer.from(signature, 'base64url')
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new Error('Invalid token')
    const user = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
    if (user.exp <= Math.floor(Date.now() / 1000)) throw new Error('Session expired')
    req.user = user
    next()
  } catch (error) {
    res.status(error.status || 401).json({ error: error.status ? error.message : 'Session is invalid or expired' })
  }
}

export function authorize(req, res, next) {
  if (req.path === '/health' || req.path === '/auth/me') return next()
  const role = req.user?.role
  if (role === 'admin') return next()
  const path = req.path
  const method = req.method
  const readOnly = method === 'GET'
  let allowed = false
  if (path.startsWith('/dashboard')) allowed = true
  else if (path.startsWith('/customers')) allowed = ['sales', 'finance', 'field_tech'].includes(role)
  else if (path.startsWith('/orders')) allowed = role === 'sales' || (readOnly && ['finance', 'inventory'].includes(role))
  else if (path.startsWith('/invoices')) allowed = role === 'finance' || (readOnly && ['sales', 'field_tech'].includes(role))
  else if (path.startsWith('/warehouses')) allowed = true
  else if (path.startsWith('/products') || path.startsWith('/inventory') || path.startsWith('/vendors') || path.startsWith('/purchase-orders')) allowed = role === 'inventory' || (readOnly && ['sales', 'field_tech'].includes(role))
  else if (path.startsWith('/work-orders')) allowed = readOnly || role === 'sales' || (role === 'field_tech' && (method === 'PATCH' || (method === 'POST' && /\/parts$/.test(path))))
  else if (path.startsWith('/service-requests') || path.startsWith('/assets') || path.startsWith('/contracts') || path.startsWith('/technicians')) allowed = ['field_tech', 'sales'].includes(role) || readOnly
  if (!allowed) return res.status(403).json({ error: 'Your role cannot perform this action' })
  next()
}
