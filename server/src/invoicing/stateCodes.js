const gstStateCodes = new Map([
  ['jammu and kashmir', '01'],
  ['himachal pradesh', '02'],
  ['punjab', '03'],
  ['chandigarh', '04'],
  ['uttarakhand', '05'],
  ['haryana', '06'],
  ['delhi', '07'],
  ['rajasthan', '08'],
  ['uttar pradesh', '09'],
  ['bihar', '10'],
  ['sikkim', '11'],
  ['arunachal pradesh', '12'],
  ['nagaland', '13'],
  ['manipur', '14'],
  ['mizoram', '15'],
  ['tripura', '16'],
  ['meghalaya', '17'],
  ['assam', '18'],
  ['west bengal', '19'],
  ['jharkhand', '20'],
  ['odisha', '21'],
  ['orissa', '21'],
  ['chhattisgarh', '22'],
  ['madhya pradesh', '23'],
  ['gujarat', '24'],
  ['dadra and nagar haveli and daman and diu', '26'],
  ['dadra and nagar haveli', '26'],
  ['daman and diu', '26'],
  ['maharashtra', '27'],
  ['andhra pradesh', '37'],
  ['karnataka', '29'],
  ['goa', '30'],
  ['lakshadweep', '31'],
  ['kerala', '32'],
  ['tamil nadu', '33'],
  ['puducherry', '34'],
  ['pondicherry', '34'],
  ['andaman and nicobar islands', '35'],
  ['telangana', '36'],
  ['ladakh', '38'],
  ['other territory', '97'],
])

export function normalizeGstStateCode(value, fieldName = 'State code') {
  if (value == null || String(value).trim() === '') return null

  const input = String(value).trim()
  const normalizedName = gstStateCodes.get(input.toLowerCase())
  if (normalizedName) return normalizedName
  if (/^\d{1,2}$/.test(input)) return input.padStart(2, '0')
  if (input.length <= 8) return input

  throw Object.assign(
    new Error(`${fieldName} must be a GST state code or a recognized Indian state name`),
    { status: 400 },
  )
}
