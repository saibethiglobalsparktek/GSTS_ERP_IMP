/** Configurable tax rules (simple + Indian GST). Replaces hard-coded SALES_TAX_RATE_PERCENT usage. */

export function roundMoney(amount) {
  return Math.round((Number(amount) + Number.EPSILON) * 100) / 100
}

export function envFallbackSimpleRate() {
  const rate = Number(process.env.SALES_TAX_RATE_PERCENT ?? 8)
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) return 8
  return rate
}

export async function loadOrganizationTaxProfile(connection, orgId) {
  const [rows] = await connection.execute(
    `SELECT id, name, gstin, pan, state_code, state_name, tax_regime, invoice_prefix, draft_prefix,
            branch_code, fy_start_month, invoice_number_padding, email, phone, website,
            address_line1, address_line2, city, postal_code, country, logo_url,
            bank_name, bank_account_name, bank_account_no, bank_ifsc, bank_branch, bank_swift,
            payment_upi, payment_link_base, tax_id
     FROM organizations WHERE id=:id`,
    { id: orgId },
  )
  return rows[0] || null
}

export async function listTaxRules(connection, orgId, regime = null) {
  if (regime) {
    const [rows] = await connection.execute(
      `SELECT * FROM tax_rules
       WHERE org_id=:org AND is_active=1 AND (regime=:regime OR regime='simple')
       ORDER BY priority ASC, name ASC`,
      { org: orgId, regime },
    )
    return rows
  }
  const [rows] = await connection.execute(
    `SELECT * FROM tax_rules
     WHERE org_id=:org AND is_active=1
     ORDER BY priority ASC, name ASC`,
    { org: orgId },
  )
  return rows
}

export async function resolveTaxRule(connection, orgId, { regime, productId, hsnSac, gstRate, taxRuleId }) {
  if (taxRuleId) {
    const [byId] = await connection.execute(
      'SELECT * FROM tax_rules WHERE id=:id AND org_id=:org AND is_active=1',
      { id: taxRuleId, org: orgId },
    )
    if (byId[0]) return byId[0]
  }
  if (productId) {
    const [byProduct] = await connection.execute(
      'SELECT * FROM tax_rules WHERE org_id=:org AND product_id=:product AND is_active=1 ORDER BY priority LIMIT 1',
      { org: orgId, product: productId },
    )
    if (byProduct[0]) return byProduct[0]
  }
  if (hsnSac) {
    const [byHsn] = await connection.execute(
      'SELECT * FROM tax_rules WHERE org_id=:org AND hsn_sac=:hsn AND is_active=1 ORDER BY priority LIMIT 1',
      { org: orgId, hsn: hsnSac },
    )
    if (byHsn[0]) return byHsn[0]
  }
  if (regime === 'gst_in' && Number.isFinite(Number(gstRate))) {
    const rate = Number(gstRate)
    const [byRate] = await connection.execute(
      `SELECT * FROM tax_rules
       WHERE org_id=:org AND regime='gst_in' AND gst_rate=:rate AND is_active=1
       ORDER BY priority LIMIT 1`,
      { org: orgId, rate },
    )
    if (byRate[0]) return byRate[0]
    return {
      id: null,
      regime: 'gst_in',
      gst_rate: rate,
      cgst_rate: rate / 2,
      sgst_rate: rate / 2,
      igst_rate: rate,
      cess_rate: 0,
      simple_rate: 0,
      is_exempt: rate === 0 ? 1 : 0,
    }
  }
  const [defaults] = await connection.execute(
    `SELECT * FROM tax_rules
     WHERE org_id=:org AND regime=:regime AND is_active=1
     ORDER BY priority DESC LIMIT 1`,
    { org: orgId, regime: regime === 'gst_in' ? 'gst_in' : 'simple' },
  )
  if (defaults[0]) return defaults[0]
  const fallback = envFallbackSimpleRate()
  return {
    id: null,
    regime: 'simple',
    gst_rate: 0,
    cgst_rate: 0,
    sgst_rate: 0,
    igst_rate: 0,
    cess_rate: 0,
    simple_rate: fallback,
    is_exempt: 0,
  }
}

/**
 * Compute tax for one taxable line amount.
 * Intra-state GST → CGST+SGST; inter-state → IGST.
 */
export function computeLineTax({
  taxableAmount,
  rule,
  regime,
  companyStateCode,
  placeOfSupply,
  reverseCharge = false,
  isExempt = false,
}) {
  const taxable = roundMoney(taxableAmount)
  if (isExempt || rule?.is_exempt) {
    return {
      taxableAmount: taxable,
      cgstRate: 0, sgstRate: 0, igstRate: 0, cessRate: 0, taxRate: 0,
      cgstAmount: 0, sgstAmount: 0, igstAmount: 0, cessAmount: 0,
      taxAmount: 0,
      lineTotal: taxable,
      supplyType: companyStateCode === placeOfSupply ? 'intra' : 'inter',
      reverseCharge: Boolean(reverseCharge),
    }
  }

  if (regime === 'gst_in') {
    const intra = String(companyStateCode || '') === String(placeOfSupply || '')
    const cessRate = Number(rule.cess_rate || 0)
    if (intra) {
      const cgstRate = Number(rule.cgst_rate ?? (Number(rule.gst_rate || 0) / 2))
      const sgstRate = Number(rule.sgst_rate ?? (Number(rule.gst_rate || 0) / 2))
      const cgstAmount = reverseCharge ? 0 : roundMoney(taxable * cgstRate / 100)
      const sgstAmount = reverseCharge ? 0 : roundMoney(taxable * sgstRate / 100)
      const cessAmount = reverseCharge ? 0 : roundMoney(taxable * cessRate / 100)
      const taxAmount = roundMoney(cgstAmount + sgstAmount + cessAmount)
      return {
        taxableAmount: taxable,
        cgstRate, sgstRate, igstRate: 0, cessRate,
        taxRate: cgstRate + sgstRate,
        cgstAmount, sgstAmount, igstAmount: 0, cessAmount,
        taxAmount,
        lineTotal: roundMoney(taxable + taxAmount),
        supplyType: 'intra',
        reverseCharge: Boolean(reverseCharge),
      }
    }
    const igstRate = Number(rule.igst_rate ?? rule.gst_rate ?? 0)
    const igstAmount = reverseCharge ? 0 : roundMoney(taxable * igstRate / 100)
    const cessAmount = reverseCharge ? 0 : roundMoney(taxable * cessRate / 100)
    const taxAmount = roundMoney(igstAmount + cessAmount)
    return {
      taxableAmount: taxable,
      cgstRate: 0, sgstRate: 0, igstRate, cessRate,
      taxRate: igstRate,
      cgstAmount: 0, sgstAmount: 0, igstAmount, cessAmount,
      taxAmount,
      lineTotal: roundMoney(taxable + taxAmount),
      supplyType: 'inter',
      reverseCharge: Boolean(reverseCharge),
    }
  }

  const simpleRate = Number(rule.simple_rate ?? envFallbackSimpleRate())
  const taxAmount = roundMoney(taxable * simpleRate / 100)
  return {
    taxableAmount: taxable,
    cgstRate: 0, sgstRate: 0, igstRate: 0, cessRate: 0,
    taxRate: simpleRate,
    cgstAmount: 0, sgstAmount: 0, igstAmount: 0, cessAmount: 0,
    taxAmount,
    lineTotal: roundMoney(taxable + taxAmount),
    supplyType: 'simple',
    reverseCharge: false,
  }
}

export function summarizeTaxes(lineTaxes) {
  return lineTaxes.reduce((acc, line) => ({
    taxableAmount: roundMoney(acc.taxableAmount + line.taxableAmount),
    cgstAmount: roundMoney(acc.cgstAmount + line.cgstAmount),
    sgstAmount: roundMoney(acc.sgstAmount + line.sgstAmount),
    igstAmount: roundMoney(acc.igstAmount + line.igstAmount),
    cessAmount: roundMoney(acc.cessAmount + line.cessAmount),
    taxAmount: roundMoney(acc.taxAmount + line.taxAmount),
    totalAmount: roundMoney(acc.totalAmount + line.lineTotal),
  }), {
    taxableAmount: 0, cgstAmount: 0, sgstAmount: 0, igstAmount: 0, cessAmount: 0, taxAmount: 0, totalAmount: 0,
  })
}

export function mapTaxRule(row) {
  if (!row) return null
  return {
    id: row.id,
    name: row.name,
    code: row.code,
    regime: row.regime,
    hsnSac: row.hsn_sac || undefined,
    productId: row.product_id || undefined,
    gstRate: Number(row.gst_rate || 0),
    cgstRate: Number(row.cgst_rate || 0),
    sgstRate: Number(row.sgst_rate || 0),
    igstRate: Number(row.igst_rate || 0),
    cessRate: Number(row.cess_rate || 0),
    simpleRate: Number(row.simple_rate || 0),
    isExempt: Boolean(row.is_exempt),
    reverseCharge: Boolean(row.reverse_charge),
    priority: Number(row.priority || 0),
    isActive: Boolean(row.is_active),
  }
}
