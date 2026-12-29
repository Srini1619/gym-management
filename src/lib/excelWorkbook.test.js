import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorkbookBuffer, readMemberWorkbook } from './excelWorkbook.js'
import { validateMemberImportRows } from './memberImport.js'

test('ExcelJS exports a readable xlsx workbook with import-compatible headers', async () => {
  const columns = [
    { header: 'Roll Number', key: 'roll_number', width: 16 },
    { header: 'Member Name', key: 'full_name', width: 24 },
    { header: 'Phone Number', key: 'phone_number', width: 18 },
    { header: 'Join Date', key: 'join_date', width: 16, numberFormat: 'dd-mmm-yyyy' },
    { header: 'Membership Plan', key: 'membership_plan', width: 18 },
    { header: 'Start Date', key: 'membership_start_date', width: 16, numberFormat: 'dd-mmm-yyyy' },
    { header: 'End Date', key: 'membership_end_date', width: 16, numberFormat: 'dd-mmm-yyyy' },
    { header: 'Fees', key: 'membership_fees', width: 15, numberFormat: '₹#,##0.00' },
  ]
  const buffer = await createWorkbookBuffer({
    sheetName: 'Members',
    columns,
    rows: [{
      roll_number: '100',
      full_name: 'Workbook Test',
      phone_number: '9876500000',
      join_date: new Date('2026-01-10T00:00:00Z'),
      membership_plan: 'Monthly',
      membership_start_date: new Date('2026-01-10T00:00:00Z'),
      membership_end_date: new Date('2026-02-10T00:00:00Z'),
      membership_fees: 1200.5,
    }],
  })

  assert.equal(Buffer.from(buffer).subarray(0, 2).toString(), 'PK')

  const rows = await readMemberWorkbook(new Blob([buffer]))
  assert.equal(rows.length, 1)
  assert.equal(rows[0].values.roll_number, '100')
  assert.equal(rows[0].values.full_name, 'Workbook Test')
  const validation = validateMemberImportRows(rows, [{ name: 'Monthly' }])
  assert.deepEqual(validation.errors, [])
  assert.equal(validation.members[0].membership_fees, 1200.5)
})
