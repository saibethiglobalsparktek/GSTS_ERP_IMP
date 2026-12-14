import { v4 as uuid } from 'uuid'

/** Financial-year / branch / prefix based invoice numbering. Never reuses issued or voided numbers. */

export function financialYearForDate(dateStr, fyStartMonth = 4) {
  const date = new Date(`${dateStr}T00:00:00.000Z`)
  const year = date.getUTCFullYear()
  const month = date.getUTCMonth() + 1
  const startYear = month >= fyStartMonth ? year : year - 1
  const endYear = startYear + 1
  const yy = (y) => String(y).slice(-2)
  return `${yy(startYear)}-${yy(endYear)}`
}

function formatNumber(prefix, branchCode, financialYear, value, padding) {
  const seq = String(value).padStart(Math.max(1, padding || 4), '0')
  const branch = branchCode && branchCode !== 'HQ' ? `/${branchCode}` : ''
  return `${prefix}${branch}/${financialYear}/${seq}`
}

async function lockSequence(connection, {
  orgId, sequenceType, branchCode, financialYear, prefix, padding,
}) {
  const [existing] = await connection.execute(
    `SELECT * FROM invoice_number_sequences
     WHERE org_id=:org AND sequence_type=:type AND branch_code=:branch AND financial_year=:fy
     FOR UPDATE`,
    { org: orgId, type: sequenceType, branch: branchCode, fy: financialYear },
  )
  if (existing[0]) return existing[0]

  const id = uuid()
  await connection.execute(
    `INSERT INTO invoice_number_sequences
     (id, org_id, sequence_type, branch_code, financial_year, prefix, next_value, padding)
     VALUES (:id,:org,:type,:branch,:fy,:prefix,1,:padding)`,
    {
      id, org: orgId, type: sequenceType, branch: branchCode, fy: financialYear,
      prefix, padding: padding || 4,
    },
  )
  const [created] = await connection.execute(
    `SELECT * FROM invoice_number_sequences WHERE id=:id FOR UPDATE`,
    { id },
  )
  return created[0]
}

/**
 * Allocate next number. Call inside a transaction with FOR UPDATE on related rows.
 * sequenceType: 'draft' | 'final' | 'credit_note'
 */
export async function allocateInvoiceNumber(connection, org, {
  sequenceType = 'final',
  invoiceDate,
  documentType = 'tax_invoice',
}) {
  const fyStartMonth = Number(org.fy_start_month || 4)
  const financialYear = financialYearForDate(invoiceDate, fyStartMonth)
  const branchCode = org.branch_code || 'HQ'
  const padding = Number(org.invoice_number_padding || 4)
  let type = sequenceType
  let prefix = org.invoice_prefix || 'INV'
  if (sequenceType === 'draft') {
    prefix = org.draft_prefix || 'DRAFT'
    type = 'draft'
  } else if (documentType === 'credit_note') {
    prefix = `${org.invoice_prefix || 'INV'}-CN`
    type = 'credit_note'
  } else if (documentType === 'debit_note') {
    prefix = `${org.invoice_prefix || 'INV'}-DN`
    type = 'debit_note'
  } else {
    type = 'final'
    prefix = org.invoice_prefix || 'INV'
  }

  const seq = await lockSequence(connection, {
    orgId: org.id,
    sequenceType: type,
    branchCode,
    financialYear,
    prefix,
    padding,
  })
  const value = Number(seq.next_value)
  await connection.execute(
    'UPDATE invoice_number_sequences SET next_value=:next WHERE id=:id',
    { next: value + 1, id: seq.id },
  )
  return {
    number: formatNumber(prefix, branchCode, financialYear, value, padding),
    financialYear,
    branchCode,
    sequenceValue: value,
    sequenceType: type,
  }
}

/** Seed sequence next_value above any existing invoice numbers for the FY (best-effort). */
export async function ensureSequenceFloor(connection, orgId) {
  const [orgRows] = await connection.execute('SELECT * FROM organizations WHERE id=:id', { id: orgId })
  const org = orgRows[0]
  if (!org) return
  const [maxRows] = await connection.execute(
    `SELECT financial_year, branch_code, COUNT(*) AS c, MAX(invoice_no) AS max_no
     FROM invoices WHERE org_id=:org AND is_final_number=1
     GROUP BY financial_year, branch_code`,
    { org: orgId },
  )
  for (const row of maxRows) {
    const fy = row.financial_year || financialYearForDate(new Date().toISOString().slice(0, 10), org.fy_start_month)
    const branch = row.branch_code || org.branch_code || 'HQ'
    const seq = await lockSequence(connection, {
      orgId,
      sequenceType: 'final',
      branchCode: branch,
      financialYear: fy,
      prefix: org.invoice_prefix || 'INV',
      padding: org.invoice_number_padding || 4,
    })
    const floor = Number(row.c || 0) + 1
    if (Number(seq.next_value) < floor) {
      await connection.execute(
        'UPDATE invoice_number_sequences SET next_value=:next WHERE id=:id',
        { next: floor, id: seq.id },
      )
    }
  }
}
