import { useEffect, useRef, useState } from 'react'
import {
  CalendarDays,
  CircleAlert,
  ExternalLink,
  History,
  RefreshCw,
  Search,
  X,
} from 'lucide-react'
import {
  formatDate,
  getMembershipStatus,
  localDateISO,
} from '../lib/membership'
import {
  formatAttendanceTime,
  formatDurationMinutes,
  getAttendanceDurationMinutes,
  getAttendancePunchStatus,
  isMembershipEligibleForAttendance,
} from '../lib/attendance'
import { subscribeToAttendanceChanges } from '../lib/attendanceRealtime'
import '../Modules.css'

const PAGE_SIZE = 50
const HISTORY_PAGE_SIZE = 50

const emptySummary = {
  total_members: 0,
  present_members: 0,
  absent_members: 0,
  unmarked_members: 0,
}

function statusLabel(status) {
  return {
    active: 'Active',
    'expiring-soon': 'Expiring soon',
    expired: 'Expired',
    upcoming: 'Upcoming',
  }[status]
}

function errorText(error, fallback) {
  return error instanceof Error ? error.message : fallback
}

export default function AttendancePage({ supabase }) {
  const today = localDateISO()
  const [attendanceDate, setAttendanceDate] = useState(today)
  const [selectedMonth, setSelectedMonth] = useState(today.slice(0, 7))
  const [search, setSearch] = useState('')
  const [members, setMembers] = useState([])
  const [attendanceByMember, setAttendanceByMember] = useState({})
  const [page, setPage] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)
  const [realtimeStatus, setRealtimeStatus] = useState(supabase ? 'connecting' : 'disabled')
  const [loadState, setLoadState] = useState(supabase ? 'loading' : 'unconfigured')
  const [loadError, setLoadError] = useState('')
  const [actionError, setActionError] = useState('')
  const [savingMemberId, setSavingMemberId] = useState(null)
  const [summary, setSummary] = useState(emptySummary)
  const [summaryState, setSummaryState] = useState(supabase ? 'loading' : 'unconfigured')
  const [summaryError, setSummaryError] = useState('')
  const [monthlyRecords, setMonthlyRecords] = useState([])
  const [monthlyState, setMonthlyState] = useState(supabase ? 'loading' : 'unconfigured')
  const [monthlyError, setMonthlyError] = useState('')
  const [historyMember, setHistoryMember] = useState(null)
  const [historyRecords, setHistoryRecords] = useState([])
  const [historyPage, setHistoryPage] = useState(0)
  const [historyHasMore, setHistoryHasMore] = useState(false)
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState('')
  const historyRequest = useRef(0)

  useEffect(() => {
    if (!supabase) {
      return undefined
    }

    const refreshOnFocus = () => setRefreshKey((current) => current + 1)
    return subscribeToAttendanceChanges(
      supabase,
      'admin-attendance-live',
      refreshOnFocus,
      (status) => {
        if (status === 'SUBSCRIBED') {
          setRealtimeStatus('connected')
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setRealtimeStatus('fallback')
        }
      },
    )
  }, [supabase])

  useEffect(() => {
    if (!supabase) {
      return undefined
    }

    let cancelled = false
    const timer = setTimeout(async () => {
      setLoadState('loading')
      setLoadError('')

      try {
        const { data: memberData, error: memberError } = await supabase.rpc('search_members', {
          p_search: search.trim(),
          p_limit: PAGE_SIZE,
          p_offset: page * PAGE_SIZE,
        })

        if (memberError) {
          throw new Error(memberError.message)
        }

        const pageMembers = memberData ?? []
        const memberIds = pageMembers.map((member) => member.id)
        let attendanceRecords = []

        if (memberIds.length > 0) {
          const { data, error } = await supabase
            .from('attendance_records')
            .select('member_id,status,override_authorized,check_in_at,check_out_at')
            .eq('attendance_date', attendanceDate)
            .in('member_id', memberIds)

          if (error) {
            throw new Error(error.message)
          }
          attendanceRecords = data ?? []
        }

        if (cancelled) {
          return
        }

        const recordsByMember = Object.fromEntries(
          attendanceRecords.map((record) => [record.member_id, record]),
        )
        setMembers((current) =>
          page === 0 ? pageMembers : [...current, ...pageMembers],
        )
        setAttendanceByMember((current) =>
          page === 0 ? recordsByMember : { ...current, ...recordsByMember },
        )
        setHasMore(pageMembers.length === PAGE_SIZE)
        setLoadState('ready')
      } catch (error) {
        if (!cancelled) {
          setLoadError(errorText(error, 'Attendance records could not be loaded.'))
          setLoadState('error')
        }
      }
    }, 180)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [supabase, attendanceDate, search, page, refreshKey])

  useEffect(() => {
    if (!supabase) {
      return undefined
    }

    let cancelled = false

    async function loadSummary() {
      try {
        const { data, error } = await supabase.rpc('get_daily_attendance_summary', {
          p_attendance_date: attendanceDate,
        })

        if (error) {
          throw new Error(error.message)
        }

        if (!cancelled) {
          setSummary(data?.[0] ?? emptySummary)
          setSummaryState('ready')
        }
      } catch (error) {
        if (!cancelled) {
          setSummaryError(errorText(error, 'The daily attendance summary could not be loaded.'))
          setSummaryState('error')
        }
      }
    }

    loadSummary()
    return () => {
      cancelled = true
    }
  }, [supabase, attendanceDate, refreshKey])

  useEffect(() => {
    if (!supabase) {
      return undefined
    }

    let cancelled = false

    async function loadMonthlyReport() {
      try {
        const { data, error } = await supabase.rpc('get_monthly_attendance', {
          p_month: `${selectedMonth}-01`,
        })

        if (error) {
          throw new Error(error.message)
        }

        if (!cancelled) {
          setMonthlyRecords(data ?? [])
          setMonthlyState('ready')
        }
      } catch (error) {
        if (!cancelled) {
          setMonthlyError(errorText(error, 'The monthly attendance report could not be loaded.'))
          setMonthlyState('error')
        }
      }
    }

    loadMonthlyReport()
    return () => {
      cancelled = true
    }
  }, [supabase, selectedMonth, refreshKey])

  async function markAttendance(member, status) {
    const overrideAuthorized = !isMembershipEligibleForAttendance(member, attendanceDate)
    setSavingMemberId(member.id)
    setActionError('')

    try {
      const { data, error } = await supabase
        .from('attendance_records')
        .upsert(
          {
            member_id: member.id,
            attendance_date: attendanceDate,
            status,
            override_authorized: overrideAuthorized,
          },
          { onConflict: 'member_id,attendance_date' },
        )
        .select('member_id,status,override_authorized,check_in_at,check_out_at')
        .single()

      if (error) {
        throw new Error(error.message)
      }

      setAttendanceByMember((current) => ({
        ...current,
        [member.id]: data,
      }))
      setSummaryState('loading')
      setSummaryError('')
      setMonthlyState('loading')
      setMonthlyError('')
      setMonthlyRecords([])
      setRefreshKey((current) => current + 1)
    } catch (error) {
      setActionError(errorText(error, 'Attendance could not be saved.'))
    } finally {
      setSavingMemberId(null)
    }
  }

  async function loadMemberHistory(member, nextPage = 0) {
    const requestId = historyRequest.current + 1
    historyRequest.current = requestId
    setHistoryMember(member)
    if (nextPage === 0) {
      setHistoryRecords([])
      setHistoryPage(0)
      setHistoryHasMore(false)
    }
    setHistoryLoading(true)
    setHistoryError('')

    try {
      const { data, error } = await supabase
        .from('attendance_records')
        .select('attendance_date,status,override_authorized,check_in_at,check_out_at')
        .eq('member_id', member.id)
        .order('attendance_date', { ascending: false })
        .range(nextPage * HISTORY_PAGE_SIZE, (nextPage + 1) * HISTORY_PAGE_SIZE - 1)

      if (error) {
        throw new Error(error.message)
      }

      if (historyRequest.current === requestId) {
        const records = data ?? []
        setHistoryRecords((current) =>
          nextPage === 0 ? records : [...current, ...records],
        )
        setHistoryPage(nextPage)
        setHistoryHasMore(records.length === HISTORY_PAGE_SIZE)
      }
    } catch (error) {
      if (historyRequest.current === requestId) {
        setHistoryError(errorText(error, 'Member attendance history could not be loaded.'))
      }
    } finally {
      if (historyRequest.current === requestId) {
        setHistoryLoading(false)
      }
    }
  }

  function closeHistory() {
    historyRequest.current += 1
    setHistoryMember(null)
    setHistoryRecords([])
    setHistoryError('')
  }

  function refreshAttendance() {
    setLoadError('')
    setSummaryError('')
    setRefreshKey((current) => current + 1)
  }

  const summaryCards = [
    { label: 'Present', value: summary.present_members, tone: 'green' },
    { label: 'Absent', value: summary.absent_members, tone: 'red' },
    { label: 'Not marked', value: summary.unmarked_members, tone: 'gold' },
    { label: 'Total members', value: summary.total_members, tone: '' },
  ]

  return (
    <div className="dashboard-content attendance-page">
      <section className="welcome-row attendance-welcome" aria-labelledby="attendance-heading">
        <div>
          <p className="panel-kicker">Daily register</p>
          <h1 id="attendance-heading">Attendance</h1>
          <p className="welcome-subtitle">Mark check-ins and review attendance by date.</p>
        </div>
        <div className="attendance-header-actions">
          <label className="attendance-date-field">
            <span><CalendarDays size={14} aria-hidden="true" />Attendance date</span>
            <input
              aria-label="Attendance date"
              disabled={!supabase}
              onChange={(event) => {
                const value = event.target.value
                if (!value) {
                  return
                }
                setAttendanceDate(value)
                setPage(0)
                setMembers([])
                setAttendanceByMember({})
                setLoadState('loading')
                setSummaryState('loading')
                setSummaryError('')
              }}
              required
              type="date"
              value={attendanceDate}
            />
          </label>
          <button
            aria-label="Refresh attendance"
            className="secondary-button attendance-refresh-button"
            disabled={!supabase}
            onClick={refreshAttendance}
            type="button"
          >
            <RefreshCw size={14} aria-hidden="true" />
            Refresh
          </button>
          <a className="secondary-button attendance-kiosk-link" href="/check-in" rel="noreferrer" target="_blank">
            Public check-in <ExternalLink size={13} aria-hidden="true" />
          </a>
        </div>
      </section>

      {!supabase && (
        <div className="data-notice" role="status">
          <strong>Attendance needs a Supabase connection.</strong>
          <span>Configure Supabase and apply the attendance migration before marking check-ins.</span>
        </div>
      )}
      {realtimeStatus === 'fallback' && (
        <div className="data-notice" role="status">
          <strong>Live attendance updates are unavailable.</strong>
          <span>Use Refresh or return to this tab to reload. Enable Realtime for attendance_records in Supabase for immediate updates.</span>
        </div>
      )}
      {loadState === 'error' && (
        <div className="data-notice data-notice-error" role="alert">
          <strong>Attendance records could not be loaded.</strong>
          <span>{loadError}</span>
        </div>
      )}

      <section className="attendance-summary" aria-label="Attendance summary">
        {summaryCards.map(({ label, value, tone }) => (
          <article className="attendance-summary-card" key={label}>
            <span className={`attendance-summary-mark${tone ? ` tone-${tone}` : ''}`} />
            <div>
              <strong>
                {summaryState === 'ready' ? Number(value).toLocaleString('en-IN') : '—'}
              </strong>
              <span>{label}</span>
            </div>
          </article>
        ))}
      </section>

      {summaryError && (
        <div className="data-notice data-notice-error" role="alert">
          <strong>The attendance summary could not be loaded.</strong>
          <span>{summaryError}</span>
        </div>
      )}

      <section className="panel attendance-register" aria-label="Daily attendance register">
        <div className="attendance-toolbar">
          <div>
            <p className="panel-kicker">{formatDate(attendanceDate)}</p>
            <h2>Member check-ins</h2>
          </div>
          <label className="member-search attendance-search">
            <Search size={16} aria-hidden="true" />
            <input
              aria-label="Search attendance by member name or roll number"
              disabled={!supabase}
              maxLength={100}
              onChange={(event) => {
                setSearch(event.target.value)
                setPage(0)
                setMembers([])
                setAttendanceByMember({})
                setLoadState('loading')
                setLoadError('')
              }}
              placeholder="Search name or roll number (e.g. 100)"
              type="search"
              value={search}
            />
          </label>
        </div>

        {actionError && (
          <div className="data-notice data-notice-error attendance-action-error" role="alert">
            <strong>Attendance could not be saved.</strong>
            <span>{actionError}</span>
          </div>
        )}

        <div className="members-table-wrap">
          <table className="members-table attendance-table">
            <thead>
              <tr>
                <th scope="col">Member</th>
                <th scope="col">Plan dates</th>
                <th scope="col">Attendance</th>
                <th scope="col">In Time</th>
                <th scope="col">Out Time</th>
                <th scope="col">Duration</th>
                <th scope="col">Mark status</th>
                <th scope="col">History</th>
              </tr>
            </thead>
            <tbody>
              {members.map((member) => {
                const membershipStatus = getMembershipStatus(member, attendanceDate)
                const needsOverride = !isMembershipEligibleForAttendance(member, attendanceDate)
                const record = attendanceByMember[member.id]
                const punchStatus = getAttendancePunchStatus(record)

                return (
                  <tr key={member.id}>
                    <td>
                      <div className="attendance-member">
                        <strong>{member.full_name}</strong>
                        <span className={`membership-status status-${membershipStatus}`}>
                          <span className="status-dot" />
                          {statusLabel(membershipStatus)}
                        </span>
                        <small>{member.roll_number}</small>
                      </div>
                    </td>
                    <td className="table-plan">
                      <strong>{member.membership_plan}</strong>
                      <small className="attendance-date-range">
                        {formatDate(member.membership_start_date)} – {formatDate(member.membership_end_date)}
                      </small>
                    </td>
                    <td>
                      <div className="attendance-status-stack">
                        {record ? (
                          <span className={`attendance-result result-${record.status}`}>
                            {record.status === 'present' ? 'Present' : 'Absent'}
                          </span>
                        ) : (
                          <span className="attendance-unmarked">Not marked</span>
                        )}
                        {punchStatus && (
                          <span className={`attendance-punch-badge ${punchStatus}`}>
                            {punchStatus === 'punched-out' ? 'Punched Out' : 'Punched In'}
                          </span>
                        )}
                      </div>
                      {record?.override_authorized && (
                        <small className="attendance-override-label">Admin-authorized exception</small>
                      )}
                    </td>
                    <td>{formatAttendanceTime(record?.check_in_at)}</td>
                    <td>{formatAttendanceTime(record?.check_out_at)}</td>
                    <td>{formatDurationMinutes(getAttendanceDurationMinutes(
                      record?.check_in_at,
                      record?.check_out_at,
                    ))}</td>
                    <td>
                      {needsOverride && (
                        <p className="attendance-override-hint">
                          <CircleAlert size={13} aria-hidden="true" />
                          Admin authorization required
                        </p>
                      )}
                      <div className="attendance-actions">
                        {['present', 'absent'].map((status) => (
                          <button
                            aria-label={`${needsOverride ? 'Authorize and mark' : 'Mark'} ${member.full_name} ${status}`}
                            aria-pressed={record?.status === status}
                            className={`attendance-choice${record?.status === status ? ' is-selected' : ''}${status === 'absent' ? ' choice-absent' : ''}`}
                            disabled={loadState !== 'ready' || Boolean(savingMemberId)}
                            key={status}
                            onClick={() => markAttendance(member, status)}
                            type="button"
                          >
                            {needsOverride ? 'Authorize ' : ''}
                            {status === 'present' ? 'Present' : 'Absent'}
                          </button>
                        ))}
                      </div>
                    </td>
                    <td>
                      <button
                        aria-label={`View attendance history for ${member.full_name}`}
                        className="attendance-history-button"
                        onClick={() => loadMemberHistory(member)}
                        type="button"
                      >
                        <History size={14} aria-hidden="true" />
                        History
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {loadState === 'loading' && <p className="table-message">Loading attendance records…</p>}
        {loadState === 'ready' && members.length === 0 && (
          <p className="table-message">
            {search ? `No members match “${search}”.` : 'No members yet. Add members to take attendance.'}
          </p>
        )}
        {loadState === 'unconfigured' && (
          <p className="table-message">Connect Supabase to load the attendance register.</p>
        )}
        {loadState === 'error' && (
          <p className="table-message table-message-error">Resolve the database error above to load this register.</p>
        )}
        {hasMore && loadState === 'ready' && (
          <div className="members-load-more">
            <button
              className="secondary-button"
              onClick={() => {
                setLoadState('loading')
                setPage((current) => current + 1)
              }}
              type="button"
            >
              Load more members
            </button>
          </div>
        )}
      </section>

      <section className="panel attendance-report" aria-label="Monthly attendance report">
        <div className="attendance-toolbar">
          <div>
            <p className="panel-kicker">Attendance report</p>
            <h2>Monthly totals</h2>
          </div>
          <label className="attendance-date-field attendance-month-field">
            <span>Report month</span>
            <input
              aria-label="Attendance report month"
              disabled={!supabase}
              onChange={(event) => {
                if (event.target.value) {
                  setSelectedMonth(event.target.value)
                  setMonthlyState('loading')
                  setMonthlyError('')
                  setMonthlyRecords([])
                }
              }}
              type="month"
              value={selectedMonth}
            />
          </label>
        </div>

        {monthlyError && (
          <div className="data-notice data-notice-error attendance-action-error" role="alert">
            <strong>The monthly report could not be loaded.</strong>
            <span>{monthlyError}</span>
          </div>
        )}

        <div className="members-table-wrap">
          <table className="members-table attendance-report-table">
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Present</th>
                <th scope="col">Absent</th>
                <th scope="col">Marked</th>
              </tr>
            </thead>
            <tbody>
              {monthlyRecords.map((record) => (
                <tr key={record.attendance_date}>
                  <td>{formatDate(record.attendance_date)}</td>
                  <td><span className="attendance-result result-present">{record.present_count}</span></td>
                  <td><span className="attendance-result result-absent">{record.absent_count}</span></td>
                  <td>{Number(record.present_count) + Number(record.absent_count)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {monthlyState === 'loading' && <p className="table-message">Loading monthly report…</p>}
        {monthlyState === 'ready' && monthlyRecords.length === 0 && (
          <p className="table-message">No attendance has been recorded for this month.</p>
        )}
        {monthlyState === 'unconfigured' && (
          <p className="table-message">Connect Supabase to load the monthly report.</p>
        )}
        {monthlyState === 'error' && (
          <p className="table-message table-message-error">Resolve the database error above to load this report.</p>
        )}
      </section>

      {historyMember && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              closeHistory()
            }
          }}
        >
          <section
            aria-labelledby="attendance-history-heading"
            aria-modal="true"
            className="member-dialog attendance-history-dialog"
            role="dialog"
          >
            <div className="dialog-heading">
              <div>
                <p className="panel-kicker">Member attendance</p>
                <h2 id="attendance-history-heading">{historyMember.full_name}</h2>
                <p className="attendance-history-roll">{historyMember.roll_number}</p>
              </div>
              <button
                aria-label="Close attendance history"
                className="icon-button"
                onClick={closeHistory}
                type="button"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            {historyError && (
              <div className="data-notice data-notice-error" role="alert">
                <strong>Attendance history could not be loaded.</strong>
                <span>{historyError}</span>
              </div>
            )}

            <div className="members-table-wrap">
              <table className="members-table attendance-history-table">
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    <th scope="col">Status</th>
                    <th scope="col">In Time</th>
                    <th scope="col">Out Time</th>
                    <th scope="col">Duration</th>
                    <th scope="col">Authorization</th>
                  </tr>
                </thead>
                <tbody>
                  {historyRecords.map((record) => (
                    <tr key={record.attendance_date}>
                      <td>{formatDate(record.attendance_date)}</td>
                      <td>
                        <span className={`attendance-result result-${record.status}`}>
                          {record.status === 'present' ? 'Present' : 'Absent'}
                        </span>
                      </td>
                      <td>{formatAttendanceTime(record.check_in_at)}</td>
                      <td>{formatAttendanceTime(record.check_out_at)}</td>
                      <td>{formatDurationMinutes(getAttendanceDurationMinutes(
                        record.check_in_at,
                        record.check_out_at,
                      ))}</td>
                      <td>{record.override_authorized ? 'Admin override' : 'Standard'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {historyLoading && <p className="table-message">Loading member history…</p>}
            {!historyLoading && historyRecords.length === 0 && !historyError && (
              <p className="table-message">No attendance history for this member yet.</p>
            )}
            {historyHasMore && !historyLoading && (
              <div className="members-load-more">
                <button
                  className="secondary-button"
                  onClick={() => loadMemberHistory(historyMember, historyPage + 1)}
                  type="button"
                >
                  Load older records
                </button>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  )
}
