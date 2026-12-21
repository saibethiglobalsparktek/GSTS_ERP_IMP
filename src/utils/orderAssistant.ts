export interface OrderCreationDraft {
  customerId: string
  warehouse: string
  requestedDate: string
  lines: { productId: string; quantity: number }[]
}

interface CreationCatalog {
  customers: { id: string; name: string; status: string }[]
  products: { id: string; sku: string; name?: string; productType: string }[]
  warehouses: { code: string }[]
}

export interface CreationParseResult {
  draft: OrderCreationDraft
  missing: string[]
  ambiguousCustomer?: string
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function validDate(value: string) {
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function normalize(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

function resolveCustomer(message: string, customers: CreationCatalog['customers']) {
  const normalizedMessage = normalize(message)
  const active = customers.filter((customer) => customer.status === 'active')
  const exact = active.filter((customer) => normalizedMessage.includes(normalize(customer.name)))
  if (exact.length === 1) return { id: exact[0].id, ambiguous: undefined }
  if (exact.length > 1) return { id: '', ambiguous: exact.map((customer) => customer.name).join(', ') }

  const messageWords = normalizedMessage.split(' ')
  const partial = active.filter((customer) => {
    const nameWords = normalize(customer.name).split(' ').filter((word) => word.length >= 3)
    return nameWords.some((word) =>
      messageWords.some((messageWord) =>
        messageWord === word || (messageWord.length >= 3 && word.startsWith(messageWord)),
      ),
    )
  })
  if (partial.length === 1) return { id: partial[0].id, ambiguous: undefined }
  if (partial.length > 1) return { id: '', ambiguous: partial.map((customer) => customer.name).join(', ') }
  return { id: '', ambiguous: undefined }
}

export function parseOrderCreation(
  message: string,
  catalog: CreationCatalog,
  current?: OrderCreationDraft,
): CreationParseResult {
  const draft: OrderCreationDraft = {
    customerId: current?.customerId ?? '',
    warehouse: current?.warehouse ?? '',
    requestedDate: current?.requestedDate ?? '',
    lines: current?.lines.map((line) => ({ ...line })) ?? [],
  }

  const customerResolution = resolveCustomer(message, catalog.customers)
  if (customerResolution.id) draft.customerId = customerResolution.id

  const normalizedMessage = normalize(message)
  const warehouseMatch = catalog.warehouses.find((warehouse) =>
    normalizedMessage.includes(normalize(warehouse.code)),
  )
  if (warehouseMatch) draft.warehouse = warehouseMatch.code

  const dateMatch = message.match(/\b(20\d{2}-\d{2}-\d{2})\b/)
  if (dateMatch && validDate(dateMatch[1])) draft.requestedDate = dateMatch[1]

  for (const product of catalog.products) {
    if (product.productType === 'service') continue
    const references = [product.sku, product.name].filter((reference): reference is string => Boolean(reference)).map(escapeRegex)
    const quantityMatch = references.reduce<RegExpMatchArray | null>((found, reference) => found
      ?? message.match(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(?:x|×|units?|pcs?|pieces?|ea|qty|quantity)?\\s*(?:of\\s*)?${reference}`, 'i'))
      ?? message.match(new RegExp(`${reference}\\s*(?:x|×|=|:|qty|quantity)?\\s*(\\d+(?:\\.\\d+)?)`, 'i')), null)
    if (!quantityMatch) continue
    const quantity = Number(quantityMatch[1])
    if (!Number.isFinite(quantity) || quantity <= 0) continue
    const existing = draft.lines.find((line) => line.productId === product.id)
    if (existing) existing.quantity = quantity
    else draft.lines.push({ productId: product.id, quantity })
  }

  const missing: string[] = []
  if (!draft.customerId) missing.push('customer')
  if (!draft.warehouse) missing.push('warehouse')
  if (!draft.requestedDate) missing.push('requested date')
  if (!draft.lines.length) missing.push('product quantities')

  return {
    draft,
    missing,
    ambiguousCustomer: customerResolution.ambiguous,
  }
}
