import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeGstStateCode } from '../src/invoicing/stateCodes.js'

test('normalizes Indian state names to GST state codes', () => {
  assert.equal(normalizeGstStateCode('Telangana'), '36')
  assert.equal(normalizeGstStateCode('TELANGANA', 'Place of supply'), '36')
})

test('preserves valid GST codes and reports unsupported long values', () => {
  assert.equal(normalizeGstStateCode('9'), '09')
  assert.equal(normalizeGstStateCode('29'), '29')
  assert.throws(
    () => normalizeGstStateCode('Not a recognized state'),
    { status: 400, message: 'State code must be a GST state code or a recognized Indian state name' },
  )
})
