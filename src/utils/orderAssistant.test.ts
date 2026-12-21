import { describe, expect, it } from 'vitest'
import { parseOrderCreation } from './orderAssistant'

const catalog = {
  customers: [{ id: 'customer-1', name: 'Acme Corporation', status: 'active' }],
  products: [
    { id: 'product-1', sku: 'SKU-123', name: 'Controller', productType: 'stock' },
    { id: 'product-2', sku: 'SKU-456', name: 'Sensor', productType: 'stock' },
  ],
  warehouses: [{ code: 'WH-WEST' }],
}

describe('parseOrderCreation', () => {
  it('extracts all required details from an ERP-backed creation request', () => {
    const result = parseOrderCreation(
      'Create an order for Acme with 3 units of SKU-123 at WH-WEST, requested date 2026-12-25',
      catalog,
    )

    expect(result.missing).toEqual([])
    expect(result.draft).toEqual({
      customerId: 'customer-1',
      warehouse: 'WH-WEST',
      requestedDate: '2026-12-25',
      lines: [{ productId: 'product-1', quantity: 3 }],
    })
  })

  it('retains details from a previous turn while gathering missing values', () => {
    const first = parseOrderCreation('Create an order for Acme with 3 units of SKU-123', catalog)
    const second = parseOrderCreation(
      'Warehouse WH-WEST, requested date 2026-12-25',
      catalog,
      first.draft,
    )

    expect(second.missing).toEqual([])
    expect(second.draft.lines).toEqual([{ productId: 'product-1', quantity: 3 }])
  })

  it('parses multiple quantities from a follow-up with a partial customer name', () => {
    const result = parseOrderCreation(
      'Acme — 3 units of SKU-123; 2 units of SKU-456',
      catalog,
    )

    expect(result.missing).toEqual(['warehouse', 'requested date'])
    expect(result.draft.customerId).toBe('customer-1')
    expect(result.draft.lines).toEqual([
      { productId: 'product-1', quantity: 3 },
      { productId: 'product-2', quantity: 2 },
    ])
  })

  it('asks for clarification when a partial customer name is ambiguous', () => {
    const result = parseOrderCreation(
      'Create an order for Acme with 3 units of SKU-123',
      {
        ...catalog,
        customers: [
          { id: 'customer-1', name: 'Acme Corporation', status: 'active' },
          { id: 'customer-2', name: 'Acme Industries', status: 'active' },
        ],
      },
    )

    expect(result.draft.customerId).toBe('')
    expect(result.ambiguousCustomer).toBe('Acme Corporation, Acme Industries')
  })
})
