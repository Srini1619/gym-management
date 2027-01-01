import { mapMemberImportHeaders } from './memberImport.js'

const XLSX_MIME_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

function cellValue(value) {
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    if (Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text ?? '').join('')
    }
    if ('text' in value) {
      return value.text
    }
    if ('result' in value) {
      return value.result
    }
  }
  return value
}

export async function readMemberWorkbook(file) {
  const ExcelJS = (await import('exceljs')).default
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.load(await file.arrayBuffer())

  const worksheet = workbook.worksheets[0]
  if (!worksheet || worksheet.rowCount < 1) {
    throw new Error('The workbook has no worksheet or header row.')
  }

  const headerValues = worksheet.getRow(1).values.slice(1)
  const { columns, errors } = mapMemberImportHeaders(headerValues)
  if (errors.length > 0) {
    throw new Error(errors.join(' '))
  }

  const rows = []
  for (let rowNumber = 2; rowNumber <= worksheet.rowCount; rowNumber += 1) {
    const row = worksheet.getRow(rowNumber)
    const values = Object.fromEntries(
      [...columns].map(([field, columnIndex]) => [
        field,
        cellValue(row.getCell(columnIndex + 1).value),
      ]),
    )
    rows.push({ rowNumber, values })
  }
  return rows
}

export async function createWorkbookBuffer({ sheetName, columns, rows }) {
  const ExcelJS = (await import('exceljs')).default
  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'The Royal Fitness Manager'
  workbook.created = new Date()

  const worksheet = workbook.addWorksheet(sheetName)
  worksheet.columns = columns.map(({ header, key, width }) => ({ header, key, width }))
  worksheet.addRows(rows)
  worksheet.views = [{ state: 'frozen', ySplit: 1 }]

  worksheet.autoFilter = {
    from: 'A1',
    to: `${worksheet.getColumn(columns.length).letter}1`,
  }
  worksheet.getRow(1).height = 24
  worksheet.getRow(1).eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFE8D39A' } }
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF151610' } }
    cell.alignment = { vertical: 'middle' }
    cell.border = { bottom: { style: 'medium', color: { argb: 'FFD8B764' } } }
  })

  for (const [index, column] of columns.entries()) {
    const worksheetColumn = worksheet.getColumn(index + 1)
    if (column.numberFormat) {
      worksheetColumn.numFmt = column.numberFormat
    }
    for (let rowNumber = 2; rowNumber <= worksheet.rowCount; rowNumber += 1) {
      const cell = worksheet.getCell(rowNumber, index + 1)
      cell.alignment = { vertical: 'middle' }
      if (rowNumber % 2 === 0) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5F2E8' } }
      }
    }
  }

  return workbook.xlsx.writeBuffer()
}

export async function downloadWorkbook({ filename, sheetName, columns, rows }) {
  const buffer = await createWorkbookBuffer({ sheetName, columns, rows })
  const blob = new Blob([buffer], { type: XLSX_MIME_TYPE })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
