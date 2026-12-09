export function formatCurrency(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value)
}

export function formatCurrencyPrecise(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(value)
}

function parseDateOnly(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim())
  if (!match) return null
  const [, year, month, day] = match
  return new Date(Number(year), Number(month) - 1, Number(day))
}

function parseDateTime(value: string): Date {
  const trimmed = value.trim()
  const dateOnly = parseDateOnly(trimmed)
  if (dateOnly) return dateOnly
  const normalized = trimmed.includes('T') ? trimmed : trimmed.replace(' ', 'T')
  return new Date(normalized)
}

export function formatDate(value: string): string {
  if (!value) return '—'
  const raw = String(value).trim()
  const date = parseDateOnly(raw.slice(0, 10)) ?? parseDateTime(raw)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date)
}

export function formatDateTime(value: string): string {
  if (!value) return '—'
  const date = parseDateTime(String(value))
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date)
}

function parseIndiaDateTime(value: string): Date {
  const normalized = value.includes('T') ? value : value.replace(' ', 'T')
  const hasZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(normalized)
  return new Date(hasZone ? normalized : `${normalized}Z`)
}

export function formatIndiaDateTime(value: string): string {
  if (!value) return '—'
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit', month: 'short', year: 'numeric',
    hour: 'numeric', minute: '2-digit', hour12: true, timeZoneName: 'short',
  }).format(parseIndiaDateTime(value))
}

export function isIndiaDateTimePast(value: string): boolean {
  return Boolean(value) && parseIndiaDateTime(value).getTime() <= Date.now()
}

export function indiaDateTimeInputValue(value: string): string {
  if (!value) return ''
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(parseIndiaDateTime(value))
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? ''
  return `${part('year')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}`
}

export function indiaInputToUtcDateTime(value: string): string | null {
  if (!value) return null
  return new Date(`${value}:00+05:30`).toISOString().slice(0, 19).replace('T', ' ')
}
