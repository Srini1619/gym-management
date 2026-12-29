import { useEffect, useRef, useState } from 'react'
import { Download, FileSpreadsheet, Upload } from 'lucide-react'
import { getMembershipStatus, localDateISO } from '../lib/membership'
import {
  formatAttendanceTime,
  formatDurationMinutes,
  getAttendanceDurationMinutes,
} from '../lib/attendance'
import { readMemberWorkbook, downloadWorkbook } from '../lib/excelWorkbook'
import { validateMemberImportRows } from '../lib/memberImport'
import '../Modules.css'

const PAGE_SIZE = 500
const MAX_IMPORT_BYTES = 10 * 1024 * 1024
const MAX_IMPORT_ROWS = 500

const MEMBER_COLUMNS = [
  { header: 'Roll Number', key: 'roll_number', width: 18 },
  { header: 'Member Name', key: 'full_name', width: 26 },
  { header: 'Phone Number', key: 'phone_number', width: 20 },
  { header: 'Join Date', key: 'join_date', width: 16, numberFormat: 'dd-mmm-yyyy' },
  { header: 'Membership Plan', key: 'membership_plan', width: 18 },
  { header: 'Start Date', key: 'membership_start_date', width: 16, numberFormat: 'dd-mmm-yyyy' },
  { header: 'End Date', key: 'membership_end_date', width: 16, numberFormat: 'dd-mmm-yyyy' },
  { header: 'Fees', key: 'membership_fees', width: 15, numberFormat: '₹#,##0.00' },
  { header: 'Payment Status', key: 'payment_status', width: 17 },
  { header: 'Membership Status', key: 'membership_status', width: 19 },
]

const ATTENDANCE_COLUMNS = [
  { header: 'Roll Number', key: 'roll_number', width: 18 },
  { header: 'Member Name', key: 'full_name', width: 26 },
  { header: 'Attendance Date', key: 'attendance_date', width: 18, numberFormat: 'dd-mmm-yyyy' },
  { header: 'In Time', key: 'check_in_at', width: 16 },
  { header: 'Out Time', key: 'check_out_at', width: 16 },
  { header: 'Duration', key: 'duration', width: 18 },
  { header: 'Status', key: 'status', width: 14 },
  { header: 'Admin Override', key: 'override_authorized', width: 17 },
]

const PAYMENT_COLUMNS = [
  { header: 'Receipt Number', key: 'receipt_number', width: 20 },
  { header: 'Roll Number', key: 'roll_number', width: 18 },
  { header: 'Member Name', key: 'member_name', width: 26 },
  { header: 'Membership Plan', key: 'membership_plan', width: 18 },
  { header: 'Start Date', key: 'membership_start_date', width: 16, numberFormat: 'dd-mmm-yyyy' },
  { header: 'End Date', key: 'membership_end_date', width: 16, numberFormat: 'dd-mmm-yyyy' },
  { header: 'Payment Date', key: 'payment_date', width: 16, numberFormat: 'dd-mmm-yyyy' },
  { header: 'Method', key: 'method', width: 18 },
  { header: 'Amount', key: 'amount', width: 15, numberFormat: '₹#,##0.00' },
  { header: 'Notes', key: 'notes', width: 32 },
]

function errorText(error, fallback) {
  return error instanceof Error ? error.message : fallback
}

function excelDate(value) {
  return value ? new Date(`${value}T00:00:00Z`) : null
}

async function fetchAllRows(createQuery) {
  const rows = []

  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await createQuery()
      .range(offset, offset + PAGE_SIZE - 1)

    if (error) {
      throw new Error(error.message)
    }

    const pageRows = data ?? []
    rows.push(...pageRows)
    if (pageRows.length < PAGE_SIZE) {
      return rows
    }
  }
}

function memberReportRows(members, today) {
  return members.map((member) => ({
    roll_number: member.roll_number,
    full_name: member.full_name,
    phone_number: member.phone_number,
    join_date: excelDate(member.join_date),
    membership_plan: member.membership_plan,
    membership_start_date: excelDate(member.membership_start_date),
    membership_end_date: excelDate(member.membership_end_date),
    membership_fees: Number(member.membership_fees),
    payment_status: member.payment_status === 'paid' ? 'Paid' : 'Pending',
    membership_status: {
      active: 'Active',
      'expiring-soon': 'Expiring Soon',
      expired: 'Expired',
      upcoming: 'Upcoming',
    }[getMembershipStatus(member, today)],
  }))
}

export default function ExcelReportsPage({ supabase }) {
  const today = localDateISO()
  const fileInput = useRef(null)
  const [plans, setPlans] = useState([])
  const [plansState, setPlansState] = useState(supabase ? 'loading' : 'unconfigured')
  const [plansError, setPlansError] = useState('')
  const [busyAction, setBusyAction] = useState('')
  const [pageError, setPageError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')
  const [fileName, setFileName] = useState('')
  const [importMembers, setImportMembers] = useState([])
  const [importErrors, setImportErrors] = useState([])
  const [importError, setImportError] = useState('')
  const [importSuccess, setImportSuccess] = useState('')

  useEffect(() => {
    if (!supabase) {
      return undefined
    }

    let cancelled = false

    async function loadPlans() {
      setPlansState('loading')
      setPlansError('')

      try {
        const { data, error } = await supabase
          .from('membership_plans')
          .select('name')
          .order('name', { ascending: true })
        if (error) {
          throw new Error(error.message)
        }
        if (!cancelled) {
          setPlans(data ?? [])
          setPlansState('ready')
        }
      } catch (error) {
        if (!cancelled) {
          setPlansError(errorText(error, 'Membership plans could not be loaded.'))
          setPlansState('error')
        }
      }
    }

    loadPlans()
    return () => {
      cancelled = true
    }
  }, [supabase])

  async function exportReport(reportType) {
    if (!supabase) {
      setPageError('Connect Supabase before exporting reports.')
      return
    }

    setBusyAction(reportType)
    setPageError('')
    setSuccessMessage('')

    try {
      let rows
      let columns
      let sheetName
      let filenamePart

      if (reportType === 'members') {
        const members = await fetchAllRows(() =>
          supabase
            .from('members')
            .select('roll_number,full_name,phone_number,join_date,membership_plan,membership_start_date,membership_end_date,membership_fees,payment_status')
            .order('created_at', { ascending: true }),
        )
        columns = MEMBER_COLUMNS
        rows = memberReportRows(members, today)
        sheetName = 'Members'
        filenamePart = 'members'
      } else if (reportType === 'attendance') {
        const attendance = await fetchAllRows(() =>
          supabase
            .from('attendance_records')
            .select('attendance_date,status,override_authorized,check_in_at,check_out_at,member:members!attendance_records_member_id_fkey(full_name,roll_number)')
            .order('attendance_date', { ascending: true }),
        )
        columns = ATTENDANCE_COLUMNS
        rows = attendance.map((record) => ({
          roll_number: record.member?.roll_number ?? '',
          full_name: record.member?.full_name ?? 'Member record unavailable',
          attendance_date: excelDate(record.attendance_date),
          check_in_at: formatAttendanceTime(record.check_in_at),
          check_out_at: formatAttendanceTime(record.check_out_at),
          duration: formatDurationMinutes(getAttendanceDurationMinutes(
            record.check_in_at,
            record.check_out_at,
          )),
          status: record.status === 'present' ? 'Present' : 'Absent',
          override_authorized: record.override_authorized ? 'Yes' : 'No',
        }))
        sheetName = 'Attendance'
        filenamePart = 'attendance'
      } else {
        const payments = await fetchAllRows(() =>
          supabase
            .from('payments')
            .select('receipt_number,roll_number,member_name,membership_plan,membership_start_date,membership_end_date,payment_date,method,amount,notes')
            .order('payment_date', { ascending: true })
            .order('created_at', { ascending: true }),
        )
        columns = PAYMENT_COLUMNS
        rows = payments.map((payment) => ({
          receipt_number: payment.receipt_number,
          roll_number: payment.roll_number,
          member_name: payment.member_name,
          membership_plan: payment.membership_plan,
          membership_start_date: excelDate(payment.membership_start_date),
          membership_end_date: excelDate(payment.membership_end_date),
          payment_date: excelDate(payment.payment_date),
          method: payment.method,
          amount: Number(payment.amount),
          notes: payment.notes ?? '',
        }))
        sheetName = 'Payments'
        filenamePart = 'payments'
      }

      await downloadWorkbook({
        filename: `gym-${filenamePart}-${today}.xlsx`,
        sheetName,
        columns,
        rows,
      })
      setSuccessMessage(`${rows.length.toLocaleString('en-IN')} ${filenamePart} records exported.`)
    } catch (error) {
      setPageError(errorText(error, 'The Excel report could not be created.'))
    } finally {
      setBusyAction('')
    }
  }

  async function checkExistingRollNumbers(members) {
    const existingRollNumbers = new Set()
    const incomingRollNumbers = members.map((member) => member.sourceRollNumber)
    const existingIdentities = new Set()

    for (let offset = 0; offset < incomingRollNumbers.length; offset += 100) {
      const batch = incomingRollNumbers.slice(offset, offset + 100)
      const { data, error } = await supabase
        .from('members')
        .select('roll_number')
        .in('roll_number', batch)
      if (error) {
        throw new Error(error.message)
      }
      for (const member of data ?? []) {
        existingRollNumbers.add(member.roll_number.toLocaleLowerCase())
      }
    }

    const phoneNumbers = [...new Set(members.map((member) => member.phone_number))]
    for (let offset = 0; offset < phoneNumbers.length; offset += 100) {
      const batch = phoneNumbers.slice(offset, offset + 100)
      const { data, error } = await supabase
        .from('members')
        .select('full_name,phone_number,join_date')
        .in('phone_number', batch)
      if (error) {
        throw new Error(error.message)
      }
      for (const member of data ?? []) {
        existingIdentities.add(
          `${member.full_name.toLocaleLowerCase()}|${member.phone_number.toLocaleLowerCase()}|${member.join_date}`,
        )
      }
    }

    return members.flatMap((member) => {
      const messages = []
      if (existingRollNumbers.has(member.sourceRollNumber.toLocaleLowerCase())) {
        messages.push(`Roll Number ${member.sourceRollNumber} already exists.`)
      }
      const identity =
        `${member.full_name.toLocaleLowerCase()}|${member.phone_number.toLocaleLowerCase()}|${member.join_date}`
      if (existingIdentities.has(identity)) {
        messages.push('A member with the same name, phone, and join date already exists.')
      }
      return messages.length > 0
        ? [{ rowNumber: member.rowNumber, messages }]
        : []
    })
  }

  async function handleFileChange(event) {
    const file = event.target.files?.[0]
    setFileName(file?.name ?? '')
    setImportMembers([])
    setImportErrors([])
    setImportError('')
    setImportSuccess('')
    setPageError('')
    setSuccessMessage('')

    if (!file) {
      return
    }
    if (!/\.xlsx$/i.test(file.name)) {
      setImportError('Choose an Excel .xlsx file. Older .xls files are not supported.')
      return
    }
    if (file.size > MAX_IMPORT_BYTES) {
      setImportError('The workbook must be 10 MB or smaller.')
      return
    }
    if (!supabase) {
      setImportError('Connect Supabase before importing member records.')
      return
    }
    if (plansState !== 'ready' || plans.length === 0) {
      setImportError(plansError || 'Load membership plans before validating an import.')
      return
    }

    setBusyAction('validate')
    try {
      const rows = await readMemberWorkbook(file)
      if (rows.length > MAX_IMPORT_ROWS) {
        throw new Error(`Import up to ${MAX_IMPORT_ROWS} member rows per workbook.`)
      }

      const validation = validateMemberImportRows(rows, plans)
      let errors = validation.errors
      if (errors.length === 0 && validation.members.length > 0) {
        errors = await checkExistingRollNumbers(validation.members)
      }

      if (validation.members.length === 0 && errors.length === 0) {
        setImportError('The workbook contains no member rows to import.')
      }
      setImportMembers(validation.members)
      setImportErrors(errors)
    } catch (error) {
      setImportError(errorText(error, 'The workbook could not be validated.'))
    } finally {
      setBusyAction('')
    }
  }

  async function importValidatedMembers() {
    if (!supabase || importMembers.length === 0 || importErrors.length > 0) {
      return
    }

    setBusyAction('import')
    setImportError('')
    setImportSuccess('')

    const payload = importMembers.map((member) => ({
      full_name: member.full_name,
      phone_number: member.phone_number,
      email: member.email,
      join_date: member.join_date,
      membership_plan: member.membership_plan,
      membership_start_date: member.membership_start_date,
      membership_end_date: member.membership_end_date,
      membership_fees: member.membership_fees,
      payment_status: 'pending',
    }))

    try {
      const { data, error } = await supabase
        .from('members')
        .insert(payload)
        .select('id,roll_number')

      if (error) {
        throw new Error(error.message)
      }
      if (!data || data.length !== payload.length) {
        throw new Error('The database did not confirm every imported member. Refresh the member list before retrying.')
      }

      setImportSuccess(
        `${data.length.toLocaleString('en-IN')} members imported. Supabase assigned new unique roll numbers; payment status starts as Pending.`,
      )
      setImportMembers([])
      setImportErrors([])
      setFileName('')
      if (fileInput.current) {
        fileInput.current.value = ''
      }
    } catch (error) {
      setImportError(errorText(error, 'Members could not be imported.'))
    } finally {
      setBusyAction('')
    }
  }

  return (
    <div className="dashboard-content excel-page">
      <section className="welcome-row excel-welcome" aria-labelledby="excel-heading">
        <div>
          <p className="panel-kicker">Data in and out</p>
          <h1 id="excel-heading">Excel reports</h1>
          <p className="welcome-subtitle">
            Export current records or validate a member workbook before adding new records.
          </p>
        </div>
        <span className="sample-tag live-tag excel-format-tag">.xlsx</span>
      </section>

      {!supabase && (
        <div className="data-notice" role="status">
          <strong>Excel reports need a Supabase connection.</strong>
          <span>Connect the project to read or import member records.</span>
        </div>
      )}
      {pageError && (
        <div className="data-notice data-notice-error" role="alert">
          <strong>Report action failed.</strong>
          <span>{pageError}</span>
        </div>
      )}
      {successMessage && (
        <div className="data-notice excel-success" role="status">
          <strong>Report ready.</strong>
          <span>{successMessage}</span>
        </div>
      )}

      <section className="excel-report-grid" aria-label="Download Excel reports">
        {[
          {
            id: 'members',
            title: 'Members',
            description: 'Member identity, plan dates, fees, and current status.',
            columns: '10 columns',
          },
          {
            id: 'attendance',
            title: 'Attendance',
            description: 'Every attendance record with roll number and override details.',
            columns: '5 columns',
          },
          {
            id: 'payments',
            title: 'Payments',
            description: 'Receipt, member snapshot, collection date, method, and amount.',
            columns: '10 columns',
          },
        ].map((report) => (
          <article className="panel excel-report-card" key={report.id}>
            <div className="excel-report-icon">
              <FileSpreadsheet size={17} aria-hidden="true" />
            </div>
            <div className="excel-report-copy">
              <h2>{report.title}</h2>
              <p>{report.description}</p>
            </div>
            <span className="excel-column-count">{report.columns}</span>
            <button
              className="secondary-button excel-export-button"
              disabled={!supabase || Boolean(busyAction)}
              onClick={() => exportReport(report.id)}
              type="button"
            >
              <Download size={14} aria-hidden="true" />
              {busyAction === report.id ? 'Preparing…' : `Export ${report.title}`}
            </button>
          </article>
        ))}
      </section>

      <section className="panel excel-import-panel" aria-labelledby="excel-import-heading">
        <div className="excel-import-heading">
          <div className="excel-report-icon"><Upload size={17} aria-hidden="true" /></div>
          <div>
            <p className="panel-kicker">Add new records</p>
            <h2 id="excel-import-heading">Import members</h2>
          </div>
        </div>
        <p className="excel-import-copy">
          Choose an .xlsx workbook. Required columns: Roll Number, Member Name, Phone Number,
          Join Date, Membership Plan, Start Date, End Date, and Fees. All rows are validated
          before anything is saved.
        </p>
        <div className="excel-import-notice">
          Imported source roll numbers are checked for duplicates, then Supabase assigns new
          unique roll numbers. Imports add members only; they never update or delete existing
          records. Imported payment status starts as Pending; payments are not imported.
        </div>
        {plansState === 'loading' && <p className="excel-plan-status">Loading membership plans…</p>}
        {plansError && (
          <p className="form-error" role="alert">Membership plans could not be loaded: {plansError}</p>
        )}
        <div className="excel-file-row">
          <label className="secondary-button excel-file-button" htmlFor="member-workbook">
            <Upload size={14} aria-hidden="true" />
            Choose .xlsx file
          </label>
          <input
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="excel-file-input"
            disabled={!supabase || plansState !== 'ready' || Boolean(busyAction)}
            id="member-workbook"
            onChange={handleFileChange}
            ref={fileInput}
            type="file"
          />
          <span className="excel-file-name">{fileName || 'No file selected'}</span>
          {busyAction === 'validate' && <span className="excel-busy">Validating…</span>}
        </div>

        {importError && (
          <div className="data-notice data-notice-error excel-import-message" role="alert">
            <strong>Workbook was not imported.</strong>
            <span>{importError}</span>
          </div>
        )}
        {importSuccess && (
          <div className="data-notice excel-success excel-import-message" role="status">
            <strong>Import complete.</strong>
            <span>{importSuccess}</span>
          </div>
        )}
        {importErrors.length > 0 && (
          <div className="excel-validation-errors" role="alert">
            <strong>{importErrors.length} row{importErrors.length === 1 ? '' : 's'} need attention.</strong>
            <ul>
              {importErrors.slice(0, 20).map((item) => (
                <li key={item.rowNumber}>
                  Row {item.rowNumber}: {item.messages.join(' ')}
                </li>
              ))}
            </ul>
            {importErrors.length > 20 && (
              <p>Showing the first 20 errors. Correct the workbook and choose it again.</p>
            )}
          </div>
        )}
        {importMembers.length > 0 && importErrors.length === 0 && (
          <>
            <div className="excel-preview-heading">
              <div>
                <strong>{importMembers.length.toLocaleString('en-IN')} members passed validation</strong>
                <span>Review the first rows, then add them to Supabase.</span>
              </div>
              <button
                className="primary-button"
                disabled={Boolean(busyAction)}
                onClick={importValidatedMembers}
                type="button"
              >
                {busyAction === 'import' ? 'Importing…' : 'Import validated members'}
              </button>
            </div>
            <div className="members-table-wrap excel-preview-wrap">
              <table className="members-table excel-preview-table">
                <thead>
                  <tr>
                    <th scope="col">Source roll number</th>
                    <th scope="col">Member</th>
                    <th scope="col">Plan</th>
                    <th scope="col">Start</th>
                    <th scope="col">End</th>
                    <th scope="col">Fee</th>
                  </tr>
                </thead>
                <tbody>
                  {importMembers.slice(0, 10).map((member) => (
                    <tr key={`${member.rowNumber}-${member.sourceRollNumber}`}>
                      <td>{member.sourceRollNumber}</td>
                      <td>{member.full_name}</td>
                      <td>{member.membership_plan}</td>
                      <td>{member.membership_start_date}</td>
                      <td>{member.membership_end_date}</td>
                      <td>{member.membership_fees.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {importMembers.length > 10 && (
              <p className="excel-preview-footnote">
                Showing 10 of {importMembers.length.toLocaleString('en-IN')} validated rows.
              </p>
            )}
          </>
        )}
      </section>
    </div>
  )
}
